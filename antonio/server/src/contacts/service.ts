import { and, desc, eq, gte, ilike, inArray, or, sql } from "drizzle-orm";
import type { ContactDTO, ContactDetailDTO, Extracted } from "@antonio/shared";
import { db, schema } from "../db/client.js";
import { notFound } from "../lib/audit.js";
import type { Actor } from "../connectors/service.js";

/**
 * Fiches clients construites à partir des échanges réels.
 *  - Seuls les messages de personnes sont pris en compte (pas les newsletters, notifications, robots).
 *  - Téléphone, adresse et besoins sont repérés dans le texte ; un champ modifié par
 *    l'utilisateur est verrouillé et n'est plus jamais écrasé par l'analyse.
 */

type ContactRow = typeof schema.contacts.$inferSelect;
type MessageRow = typeof schema.messages.$inferSelect;

const EDITABLE = ["name", "company", "phone", "address", "notes"] as const;
type Editable = (typeof EDITABLE)[number];

const FREE_MAIL = /@(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|mac|orange|wanadoo|free|sfr|neuf|laposte|bbox|numericable|protonmail|proton|gmx|aol|yandex)\./i;
const ROBOT = /(no-?reply|do-?not-?reply|ne-?pas-?repondre|notifications?@|alerts?@|mailer-daemon|bounce|newsletter|news@|marketing|support@|billing@|factur|invoice|receipts?@)/i;
const PERSON_CATEGORIES = ["to_handle", "waiting", "info", "personal", "other"];

const PHONE = /(?<![\d/=?&])(?:(?:\+|00)33[\s.-]?\(?0?\)?[\s.-]?[1-9]|0[1-9])(?:[\s.-]?\d{2}){4}(?!\d)|(?<![\d/=?&])\+(?:3[0-9]|4[0-9]|1)\s?\d(?:[\s.-]?\d{2,3}){3,5}(?!\d)/;
const ADDRESS = /\b\d{1,4}(?:\s?(?:bis|ter))?,?\s+(?:rue|avenue|av\.|boulevard|bd|chemin|all[ée]e|place|impasse|route|quai|cours|square|chauss[ée]e|faubourg|rond-point|lieu-dit)\b[^\n\d]{2,70}?,?\s*\d{5}\s+[A-Za-zÀ-ÿ'’ -]{2,40}/i;

export function extractContactInfo(text: string) {
  const clean = text.replace(/https?:\/\/\S+/g, " ");
  const phone = clean.match(PHONE)?.[0]?.replace(/\s+/g, " ").trim() ?? null;
  const address = clean.match(ADDRESS)?.[0]?.replace(/\s+/g, " ").replace(/[\s,]+$/, "").trim() ?? null;
  return { phone, address };
}

/** « Bonjour Marc, pourriez-vous… » → « Pourriez-vous… » : le besoin sans la formule de politesse. */
export function cleanNeed(text: string | undefined | null) {
  if (!text) return null;
  const t = text.replace(/^\s*(bonjour|bonsoir|hello|salut|coucou|madame|monsieur|cher|ch[èe]re)\b[^,.!?\n]{0,40}[,.!]\s*/i, "").trim();
  if (t.length < 4) return null;
  return (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 220);
}

export function companyFromEmail(email: string): string | null {
  if (FREE_MAIL.test(email)) return null;
  const domain = email.split("@")[1]?.toLowerCase();
  if (!domain) return null;
  const parts = domain.split(".");
  const label = parts.length > 2 && ["co", "com", "gouv"].includes(parts[parts.length - 2]) ? parts[parts.length - 3] : parts[parts.length - 2];
  if (!label) return null;
  return label.split(/[-_]+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

export function isPersonMessage(m: Pick<MessageRow, "fromEmail" | "category" | "isSent">) {
  return !m.isSent && PERSON_CATEGORIES.includes(m.category) && !ROBOT.test(m.fromEmail);
}

const toDTO = (c: ContactRow): ContactDTO => ({
  id: c.id,
  email: c.email,
  name: c.name,
  company: c.company,
  phone: c.phone,
  address: c.address,
  notes: c.notes,
  needs: c.needs,
  messageCount: c.messageCount,
  lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
  createdAt: c.createdAt.toISOString(),
});

async function ownAddresses(userId: string) {
  const rows = await db().select({ email: schema.connections.accountEmail }).from(schema.connections).where(eq(schema.connections.userId, userId));
  const [u] = await db().select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, userId));
  return new Set([...rows.map((r) => r.email.toLowerCase()), ...(u ? [u.email.toLowerCase()] : [])]);
}

/** Crée ou enrichit la fiche de l'expéditeur d'un message reçu. */
export async function recordContactFromMessage(msg: MessageRow, text: string, extracted: Extracted | null) {
  if (!isPersonMessage(msg)) return null;
  const email = msg.fromEmail.toLowerCase();
  if ((await ownAddresses(msg.userId)).has(email)) return null;
  const info = extractContactInfo(text);
  const need = cleanNeed(extracted?.requests?.[0]?.text);

  const [existing] = await db().select().from(schema.contacts).where(and(eq(schema.contacts.userId, msg.userId), eq(schema.contacts.email, email)));
  if (!existing) {
    const [row] = await db()
      .insert(schema.contacts)
      .values({
        orgId: msg.orgId,
        userId: msg.userId,
        email,
        name: msg.fromName?.trim() || null,
        company: companyFromEmail(email),
        phone: info.phone,
        address: info.address,
        needs: need ? [{ text: need, at: msg.receivedAt.toISOString(), messageId: msg.id }] : [],
        messageCount: 1,
        lastMessageAt: msg.receivedAt,
      })
      .onConflictDoNothing({ target: [schema.contacts.userId, schema.contacts.email] })
      .returning();
    if (row) {
      // Nouvelle fiche : envoyée aux CRM / Notion connectés en envoi automatique.
      const { autoPushContact } = await import("../apps/service.js");
      await autoPushContact({ userId: msg.userId, orgId: msg.orgId }, row.id).catch(() => undefined);
      return row;
    }
    return recordContactFromMessage(msg, text, extracted); // créé en parallèle : on enrichit
  }
  const locked = new Set(existing.lockedFields);
  const fill = <K extends Editable>(k: K, v: string | null) => (!locked.has(k) && !existing[k] && v ? { [k]: v } : {});
  const needs = need && !existing.needs.some((n) => n.text === need) ? [...existing.needs, { text: need, at: msg.receivedAt.toISOString(), messageId: msg.id }].slice(-10) : existing.needs;
  const newer = !existing.lastMessageAt || existing.lastMessageAt < msg.receivedAt;
  const [row] = await db()
    .update(schema.contacts)
    .set({
      ...fill("name", msg.fromName?.trim() || null),
      ...fill("phone", info.phone),
      ...fill("address", info.address),
      needs,
      messageCount: sql`${schema.contacts.messageCount} + 1`,
      ...(newer ? { lastMessageAt: msg.receivedAt } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.contacts.id, existing.id))
    .returning();
  return row;
}

/** Première construction des fiches à partir des messages déjà importés (idempotent). */
export async function backfillContacts() {
  const since = new Date(Date.now() - 180 * 86400_000);
  const users = await db().select({ userId: schema.messages.userId }).from(schema.messages).where(gte(schema.messages.receivedAt, since)).groupBy(schema.messages.userId);
  let created = 0;
  for (const { userId } of users) {
    const [already] = await db().select({ id: schema.contacts.id }).from(schema.contacts).where(eq(schema.contacts.userId, userId)).limit(1);
    if (already) continue;
    const rows = await db()
      .select()
      .from(schema.messages)
      .where(and(eq(schema.messages.userId, userId), eq(schema.messages.isSent, false), eq(schema.messages.inTrash, false), inArray(schema.messages.category, PERSON_CATEGORIES), gte(schema.messages.receivedAt, since)))
      .orderBy(schema.messages.receivedAt)
      .limit(2000);
    for (const m of rows) {
      const r = await recordContactFromMessage(m, `${m.subject}\n${m.snippet}`, (m.extracted as Extracted | null) ?? null);
      if (r && r.messageCount === 1) created++;
    }
  }
  return created;
}

export async function listContacts(actor: Actor, q?: string, limit = 200) {
  const term = q?.trim();
  const rows = await db()
    .select()
    .from(schema.contacts)
    .where(and(eq(schema.contacts.userId, actor.userId), term ? or(ilike(schema.contacts.name, `%${term}%`), ilike(schema.contacts.email, `%${term}%`), ilike(schema.contacts.company, `%${term}%`), ilike(schema.contacts.notes, `%${term}%`)) : undefined))
    .orderBy(sql`${schema.contacts.lastMessageAt} DESC NULLS LAST`)
    .limit(limit);
  return rows.map(toDTO);
}

async function ownedContact(actor: Actor, id: string) {
  const [c] = await db().select().from(schema.contacts).where(and(eq(schema.contacts.id, id), eq(schema.contacts.userId, actor.userId)));
  if (!c) throw notFound("Fiche client");
  return c;
}

export async function getContact(actor: Actor, id: string): Promise<ContactDetailDTO> {
  const c = await ownedContact(actor, id);
  const messages = await db()
    .select({ id: schema.messages.id, subject: schema.messages.subject, snippet: schema.messages.snippet, receivedAt: schema.messages.receivedAt, isSent: schema.messages.isSent })
    .from(schema.messages)
    .where(and(eq(schema.messages.userId, actor.userId), eq(schema.messages.inTrash, false), or(eq(schema.messages.fromEmail, c.email), sql`${schema.messages.toList} @> ${JSON.stringify([{ email: c.email }])}::jsonb`)))
    .orderBy(desc(schema.messages.receivedAt))
    .limit(30);
  const events = await db()
    .select({ id: schema.events.id, title: schema.events.title, startAt: schema.events.startAt, location: schema.events.location })
    .from(schema.events)
    .where(and(eq(schema.events.userId, actor.userId), sql`${schema.events.attendees} @> ${JSON.stringify([{ email: c.email }])}::jsonb`))
    .orderBy(desc(schema.events.startAt))
    .limit(20);
  return {
    ...toDTO(c),
    history: messages.map((m) => ({ id: m.id, subject: m.subject, snippet: m.snippet.slice(0, 160), at: m.receivedAt.toISOString(), direction: m.isSent ? "sent" : "received" })),
    events: events.map((e) => ({ id: e.id, title: e.title, startAt: e.startAt.toISOString(), location: e.location })),
  };
}

export async function updateContact(actor: Actor, id: string, patch: Partial<Record<Editable, string | null>>) {
  const c = await ownedContact(actor, id);
  const set: Partial<Record<Editable, string | null>> = {};
  for (const k of EDITABLE) if (k in patch) set[k] = patch[k]?.trim() || null;
  const locked = [...new Set([...c.lockedFields, ...Object.keys(set)])];
  const [row] = await db().update(schema.contacts).set({ ...set, lockedFields: locked, updatedAt: new Date() }).where(eq(schema.contacts.id, c.id)).returning();
  return toDTO(row);
}

export async function createContact(actor: Actor, input: { email: string; name?: string | null; company?: string | null; phone?: string | null; address?: string | null; notes?: string | null }) {
  const email = input.email.trim().toLowerCase();
  const fields = { name: input.name ?? null, company: input.company ?? companyFromEmail(email), phone: input.phone ?? null, address: input.address ?? null, notes: input.notes ?? null };
  const [row] = await db()
    .insert(schema.contacts)
    .values({ orgId: actor.orgId, userId: actor.userId, email, ...fields, lockedFields: Object.entries(fields).filter(([, v]) => v).map(([k]) => k) })
    .onConflictDoUpdate({ target: [schema.contacts.userId, schema.contacts.email], set: { ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v)), updatedAt: new Date() } })
    .returning();
  return toDTO(row);
}

export async function deleteContact(actor: Actor, id: string) {
  const c = await ownedContact(actor, id);
  await db().delete(schema.contacts).where(eq(schema.contacts.id, c.id));
  return { ok: true };
}

/** Import depuis un CRM : crée la fiche si elle n'existe pas, complète seulement les champs vides. */
export async function importContact(actor: Actor, input: { email: string; name: string | null; company: string | null; phone: string | null; address: string | null }) {
  const email = input.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return false;
  const [existing] = await db().select().from(schema.contacts).where(and(eq(schema.contacts.userId, actor.userId), eq(schema.contacts.email, email)));
  if (!existing) {
    const [row] = await db()
      .insert(schema.contacts)
      .values({ orgId: actor.orgId, userId: actor.userId, email, name: input.name, company: input.company ?? companyFromEmail(email), phone: input.phone, address: input.address })
      .onConflictDoNothing({ target: [schema.contacts.userId, schema.contacts.email] })
      .returning();
    return Boolean(row);
  }
  const set: Partial<Record<"name" | "company" | "phone" | "address", string>> = {};
  for (const k of ["name", "company", "phone", "address"] as const) if (!existing[k] && input[k]) set[k] = input[k]!;
  if (Object.keys(set).length) await db().update(schema.contacts).set({ ...set, updatedAt: new Date() }).where(eq(schema.contacts.id, existing.id));
  return false;
}
