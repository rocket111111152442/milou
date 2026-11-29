import { createHash } from "node:crypto";
import { createDAVClient, type DAVCalendar, type DAVCalendarObject } from "tsdav";
import ICAL from "ical.js";
import type { Capability, ConnectorDescriptor } from "@antonio/shared";
import { ProviderError, type ConnectionRow, type EventMeta, type NewEvent, type ProviderAdapter } from "../types.js";

/**
 * Agendas CalDAV : iCloud Calendar, Yahoo Agenda, Fastmail, Nextcloud, OVH…
 * Le « jeton » est le mot de passe (d'application) chiffré en base.
 */

export interface CaldavSettings {
  preset: string;
  serverUrl: string;
  username: string;
}

export const CALENDAR_PRESETS: Record<string, { label: string; serverUrl: string; help: string }> = {
  icloud: { label: "iCloud Calendar", serverUrl: "https://caldav.icloud.com", help: "Identifiant Apple + mot de passe pour app (appleid.apple.com → Connexion et sécurité)" },
  yahoo: { label: "Yahoo Agenda", serverUrl: "https://caldav.calendar.yahoo.com", help: "Adresse Yahoo + mot de passe d'application (Sécurité du compte Yahoo)" },
  fastmail: { label: "Fastmail", serverUrl: "https://caldav.fastmail.com/dav/calendars", help: "Adresse Fastmail + mot de passe d'application" },
};

const CAPS: Capability[] = ["calendar.read", "calendar.write"];

export function caldavSettingsOf(conn: Pick<ConnectionRow, "providerSettings" | "accountEmail">): CaldavSettings {
  const s = (conn.providerSettings ?? {}) as Partial<CaldavSettings>;
  if (!s.serverUrl) throw new ProviderError("Adresse du serveur d'agenda manquante", "invalid");
  return { preset: s.preset ?? "custom", serverUrl: s.serverUrl, username: s.username ?? conn.accountEmail };
}

function classify(e: unknown): ProviderError {
  if (e instanceof ProviderError) return e;
  const msg = (e as Error).message ?? String(e);
  if (/401|403|unauthori[sz]ed|invalid credentials|forbidden/i.test(msg)) return new ProviderError("Identifiant ou mot de passe refusé par le serveur d'agenda", "auth");
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|fetch failed|network/i.test(msg)) return new ProviderError("Serveur d'agenda injoignable", "transient");
  return new ProviderError(msg || "Erreur du serveur d'agenda", "unknown");
}

async function client(settings: CaldavSettings, password: string) {
  try {
    return await createDAVClient({ serverUrl: settings.serverUrl, credentials: { username: settings.username, password }, authMethod: "Basic", defaultAccountType: "caldav" });
  } catch (e) {
    throw classify(e);
  }
}

const eventCalendars = (cals: DAVCalendar[]) => cals.filter((c) => !c.components || c.components.includes("VEVENT"));

/** Vérifie les identifiants et la présence d'au moins un agenda. */
export async function verifyCalendar(settings: CaldavSettings, password: string) {
  const c = await client(settings, password);
  const cals = eventCalendars(await c.fetchCalendars().catch((e) => { throw classify(e); }));
  if (!cals.length) throw new ProviderError("Aucun agenda trouvé sur ce compte", "invalid");
  return cals.map((x) => String(x.displayName ?? x.url));
}

// ------------------------------------------------------------------ iCalendar
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function buildIcs(uid: string, ev: NewEvent, organizer: string) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Waverti//Assistant//FR",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${utc(new Date())}`,
    `DTSTART:${utc(ev.start)}`,
    `DTEND:${utc(ev.end)}`,
    `SUMMARY:${esc(ev.title)}`,
    ...(ev.location ? [`LOCATION:${esc(ev.location)}`] : []),
    ...(ev.description ? [`DESCRIPTION:${esc(ev.description)}`] : []),
    ...(ev.attendees.length ? [`ORGANIZER:mailto:${organizer}`] : []),
    ...ev.attendees.map((a) => `ATTENDEE;${a.name ? `CN="${a.name.replace(/"/g, "")}";` : ""}ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${a.email}`),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n") + "\r\n";
}

const PARTSTAT: Record<string, string> = { ACCEPTED: "accepted", DECLINED: "declined", TENTATIVE: "tentative", "NEEDS-ACTION": "needsAction" };

/** Événements d'un objet iCalendar dans la fenêtre (occurrences des événements récurrents comprises). */
export function eventsFromIcs(data: string, objectUrl: string, calendarId: string, window: { from: Date; to: Date }): EventMeta[] {
  let comp: ICAL.Component;
  try {
    comp = new ICAL.Component(ICAL.parse(data));
  } catch {
    return [];
  }
  const out: EventMeta[] = [];
  const vevents = comp.getAllSubcomponents("vevent");
  const overrides = vevents.filter((v) => v.hasProperty("recurrence-id"));
  for (const v of vevents) {
    if (v.hasProperty("recurrence-id")) continue;
    const ev = new ICAL.Event(v);
    for (const o of overrides) if (o.getFirstPropertyValue("uid") === ev.uid) ev.relateException(o);
    const attendees = ev.attendees.map((p) => ({
      email: String(p.getFirstValue()).replace(/^mailto:/i, "").toLowerCase(),
      name: (p.getParameter("cn") as string | undefined) ?? null,
      response: PARTSTAT[String(p.getParameter("partstat") ?? "NEEDS-ACTION").toUpperCase()] ?? "needsAction",
    }));
    const organizer = v.getFirstPropertyValue("organizer");
    const transparent = String(v.getFirstPropertyValue("transp") ?? "").toUpperCase() === "TRANSPARENT";
    const status = String(v.getFirstPropertyValue("status") ?? "CONFIRMED").toUpperCase();
    const base = {
      calendarId,
      title: ev.summary || "(sans titre)",
      allDay: ev.startDate.isDate,
      timezone: ev.startDate.zone?.tzid && ev.startDate.zone.tzid !== "floating" ? ev.startDate.zone.tzid : null,
      location: ev.location || null,
      onlineMeetingUrl: (ev.description ?? "").match(/https:\/\/[^\s]*(meet|zoom|teams|whereby|webex)[^\s]*/i)?.[0] ?? null,
      attendees,
      organizerEmail: organizer ? String(organizer).replace(/^mailto:/i, "").toLowerCase() : null,
      status: (status === "CANCELLED" ? "cancelled" : status === "TENTATIVE" ? "tentative" : "confirmed") as EventMeta["status"],
      showAs: (transparent ? "free" : "busy") as EventMeta["showAs"],
    };
    if (!ev.isRecurring()) {
      const start = ev.startDate.toJSDate();
      const end = ev.endDate.toJSDate();
      if (end >= window.from && start <= window.to) out.push({ ...base, providerEventId: objectUrl, start, end, recurring: false });
      continue;
    }
    const it = ev.iterator();
    for (let n = 0, next = it.next(); next && n < 400; n++, next = it.next()) {
      const occ = ev.getOccurrenceDetails(next);
      const start = occ.startDate.toJSDate();
      if (start > window.to) break;
      const end = occ.endDate.toJSDate();
      if (end < window.from) continue;
      out.push({ ...base, title: occ.item.summary || base.title, location: occ.item.location || base.location, providerEventId: `${objectUrl}#${start.toISOString()}`, start, end, recurring: true });
    }
  }
  return out;
}

const objectUrlOf = (providerEventId: string) => providerEventId.split("#")[0];

async function findObject(conn: ConnectionRow, password: string, providerEventId: string) {
  const c = await client(caldavSettingsOf(conn), password);
  const url = objectUrlOf(providerEventId);
  const cals = eventCalendars(await c.fetchCalendars());
  const cal = cals.find((x) => url.startsWith(x.url)) ?? cals[0];
  const [obj] = await c.fetchCalendarObjects({ calendar: cal, objectUrls: [url] });
  if (!obj?.data) throw new ProviderError("Rendez-vous introuvable dans l'agenda", "not_found");
  return { c, cal, obj: obj as DAVCalendarObject };
}

export const caldavAdapter: ProviderAdapter = {
  id: "caldav",
  label: "Agenda (CalDAV)",
  descriptor(): ConnectorDescriptor {
    return {
      id: "caldav",
      label: "iCloud Calendar, Yahoo Agenda et autres agendas CalDAV",
      status: "available",
      reads: ["Rendez-vous de tous vos agendas (30 jours passés, 4 mois à venir), récurrences comprises", "Disponibilités"],
      writes: ["Création, modification et annulation de rendez-vous dans le premier agenda"],
      unsupported: ["Synchronisation instantanée : mise à jour toutes les 10 minutes ou à la demande", "Visioconférence automatique"],
      notes: ["Un mot de passe d'application est nécessaire pour iCloud et Yahoo."],
    };
  },
  scopesFor: () => [],
  capabilitiesFromScopes: () => CAPS,
  reversibility(kind) {
    return kind === "calendar.create" || kind === "calendar.update" ? "partial" : "irreversible";
  },

  async syncMail() {
    return { upserts: [], deletedIds: [], cursor: {}, full: false };
  },
  async getMessageBody() {
    throw new ProviderError("Ce compte est un agenda, sans messagerie", "invalid");
  },
  async searchMail() {
    return [];
  },
  async createDraft() {
    throw new ProviderError("Ce compte est un agenda, sans messagerie", "invalid");
  },
  async sendMail() {
    throw new ProviderError("Ce compte est un agenda, sans messagerie", "invalid");
  },
  async findSent() {
    return null;
  },
  async trash() {
    throw new ProviderError("Ce compte est un agenda, sans messagerie", "invalid");
  },
  async untrash() {
    throw new ProviderError("Ce compte est un agenda, sans messagerie", "invalid");
  },
  async archive() {
    throw new ProviderError("Ce compte est un agenda, sans messagerie", "invalid");
  },
  async applyLabel() {
    throw new ProviderError("Ce compte est un agenda, sans messagerie", "invalid");
  },

  async syncEvents(conn, password, _cursor, window) {
    try {
      const c = await client(caldavSettingsOf(conn), password);
      const upserts: EventMeta[] = [];
      for (const cal of eventCalendars(await c.fetchCalendars())) {
        const objects = await c.fetchCalendarObjects({ calendar: cal, timeRange: { start: window.from.toISOString(), end: window.to.toISOString() } });
        for (const o of objects) if (o.data) upserts.push(...eventsFromIcs(String(o.data), o.url, cal.url, window));
      }
      // Fenêtre complète à chaque passage : les rendez-vous supprimés disparaissent (full = true).
      return { upserts, deletedIds: [], cursor: {}, full: true };
    } catch (e) {
      throw classify(e);
    }
  },

  async freeBusy(conn, password, from, to) {
    const r = await caldavAdapter.syncEvents(conn, password, {}, { from, to });
    return r.upserts.filter((e) => e.showAs === "busy" && e.status !== "cancelled").map((e) => ({ start: e.start, end: e.end }));
  },

  async createEvent(conn, password, ev, idempotencyKey) {
    const settings = caldavSettingsOf(conn);
    const c = await client(settings, password);
    const cal = eventCalendars(await c.fetchCalendars())[0];
    if (!cal) throw new ProviderError("Aucun agenda disponible pour créer le rendez-vous", "invalid");
    const uid = `${createHash("sha256").update(idempotencyKey).digest("hex").slice(0, 32)}@waverti`;
    const filename = `${uid.replace("@", "-")}.ics`;
    const res = await c.createCalendarObject({ calendar: cal, filename, iCalString: buildIcs(uid, ev, conn.accountEmail) });
    // 412 : l'objet existe déjà (même clé) → création idempotente, pas de doublon.
    if (!res.ok && res.status !== 412) throw classify(new Error(`HTTP ${res.status}`));
    const url = new URL(filename, cal.url.endsWith("/") ? cal.url : `${cal.url}/`).toString();
    return {
      providerEventId: url, calendarId: cal.url, title: ev.title, start: ev.start, end: ev.end, allDay: false, timezone: ev.timezone, location: ev.location,
      onlineMeetingUrl: null, attendees: ev.attendees.map((a) => ({ email: a.email, name: a.name, response: "needsAction" })), organizerEmail: conn.accountEmail,
      status: "confirmed", recurring: false, showAs: "busy",
    };
  },

  async updateEvent(conn, password, providerEventId, patch) {
    const { c, cal, obj } = await findObject(conn, password, providerEventId);
    const comp = new ICAL.Component(ICAL.parse(String(obj.data)));
    const v = comp.getFirstSubcomponent("vevent");
    if (!v) throw new ProviderError("Rendez-vous illisible", "invalid");
    const ev = new ICAL.Event(v);
    if (patch.title) ev.summary = patch.title;
    if (patch.location !== undefined) ev.location = patch.location ?? "";
    if (patch.start) ev.startDate = ICAL.Time.fromJSDate(patch.start, true);
    if (patch.end) ev.endDate = ICAL.Time.fromJSDate(patch.end, true);
    const res = await c.updateCalendarObject({ calendarObject: { ...obj, data: comp.toString() } });
    if (!res.ok) throw classify(new Error(`HTTP ${res.status}`));
    const window = { from: new Date(Date.now() - 400 * 86400_000), to: new Date(Date.now() + 800 * 86400_000) };
    const updated = eventsFromIcs(comp.toString(), obj.url, cal.url, window)[0];
    if (!updated) throw new ProviderError("Rendez-vous modifié mais illisible", "unknown");
    return updated;
  },

  async cancelEvent(conn, password, providerEventId) {
    const { c, obj } = await findObject(conn, password, providerEventId);
    const res = await c.deleteCalendarObject({ calendarObject: obj });
    if (!res.ok && res.status !== 404) throw classify(new Error(`HTTP ${res.status}`));
  },
};
