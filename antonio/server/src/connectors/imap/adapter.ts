import { ImapFlow, type FetchMessageObject, type MessageStructureObject } from "imapflow";
import nodemailer from "nodemailer";
import MailComposer from "nodemailer/lib/mail-composer";
import { simpleParser } from "mailparser";
import type { Capability, ConnectorDescriptor } from "@antonio/shared";
import { ProviderError, type Address, type ConnectionRow, type MessageMeta, type OutgoingMail, type ProviderAdapter } from "../types.js";

/**
 * Boîtes mail standard (IMAP pour lire, SMTP pour envoyer) : Hostinger, OVH, Ionos, o2switch…
 * Le « jeton » est le mot de passe de la boîte, chiffré en base comme les jetons OAuth.
 * Pas d'agenda : IMAP ne transporte que les e-mails.
 */

export interface ImapSettings {
  preset: string;
  username: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
}

export const MAIL_PRESETS: Record<string, { label: string; imapHost: string; imapPort: number; smtpHost: string; smtpPort: number }> = {
  hostinger: { label: "Hostinger Mail", imapHost: "imap.hostinger.com", imapPort: 993, smtpHost: "smtp.hostinger.com", smtpPort: 465 },
  ovh: { label: "OVH Mail", imapHost: "ssl0.ovh.net", imapPort: 993, smtpHost: "ssl0.ovh.net", smtpPort: 465 },
  ionos: { label: "IONOS Mail", imapHost: "imap.ionos.fr", imapPort: 993, smtpHost: "smtp.ionos.fr", smtpPort: 465 },
  icloud: { label: "iCloud Mail", imapHost: "imap.mail.me.com", imapPort: 993, smtpHost: "smtp.mail.me.com", smtpPort: 587 },
  yahoo: { label: "Yahoo Mail", imapHost: "imap.mail.yahoo.com", imapPort: 993, smtpHost: "smtp.mail.yahoo.com", smtpPort: 465 },
};

const CAPS: Capability[] = ["mail.read", "mail.draft", "mail.send", "mail.modify"];
const FIRST_SYNC = { inbox: 300, sent: 150 };
const SNIPPET_BYTES = 96 * 1024;

export function settingsOf(conn: Pick<ConnectionRow, "providerSettings" | "accountEmail">): ImapSettings {
  const s = (conn.providerSettings ?? {}) as Partial<ImapSettings>;
  if (!s.imapHost || !s.smtpHost) throw new ProviderError("Configuration du serveur mail manquante", "invalid");
  return { preset: s.preset ?? "custom", username: s.username ?? conn.accountEmail, imapHost: s.imapHost, imapPort: s.imapPort ?? 993, smtpHost: s.smtpHost, smtpPort: s.smtpPort ?? 465 };
}

// ------------------------------------------------------------------ Identifiants de message
// IMAP n'a pas d'identifiant global : dossier + UIDVALIDITY + UID.
export const encodeId = (path: string, uidValidity: bigint | number | string, uid: number) => `${encodeURIComponent(path)}:${uidValidity}:${uid}`;
export function decodeId(id: string) {
  const [p, v, u] = id.split(":");
  const uid = Number(u);
  if (!p || !Number.isInteger(uid)) throw new ProviderError("Identifiant de message invalide", "not_found");
  return { path: decodeURIComponent(p), uidValidity: v, uid };
}

// ------------------------------------------------------------------ Connexions
function classify(e: unknown): ProviderError {
  if (e instanceof ProviderError) return e;
  const err = e as { authenticationFailed?: boolean; code?: string; responseCode?: number; message?: string; responseText?: string };
  if (err.authenticationFailed || err.code === "EAUTH" || /auth|login|credentials|password/i.test(err.responseText ?? "")) {
    return new ProviderError("Adresse ou mot de passe refusé par le serveur mail", "auth");
  }
  if (["ENOTFOUND", "ECONNREFUSED", "ETIMEDOUT", "ECONNRESET", "EAI_AGAIN", "NoConnection", "ESOCKET", "ETIMEOUT"].includes(err.code ?? "")) {
    return new ProviderError(`Serveur mail injoignable (${err.code})`, "transient");
  }
  return new ProviderError(err.responseText || err.message || "Erreur du serveur mail", "unknown");
}

export async function withImap<T>(settings: ImapSettings, password: string, fn: (c: ImapFlow) => Promise<T>): Promise<T> {
  const client = new ImapFlow({
    host: settings.imapHost,
    port: settings.imapPort,
    secure: settings.imapPort === 993,
    auth: { user: settings.username, pass: password },
    logger: false,
    socketTimeout: 60_000,
  });
  try {
    await client.connect();
  } catch (e) {
    throw classify(e);
  }
  try {
    return await fn(client);
  } catch (e) {
    throw classify(e);
  } finally {
    await client.logout().catch(() => client.close());
  }
}

function smtp(settings: ImapSettings, password: string) {
  return nodemailer.createTransport({
    host: settings.smtpHost,
    port: settings.smtpPort,
    secure: settings.smtpPort === 465,
    requireTLS: settings.smtpPort === 587,
    auth: { user: settings.username, pass: password },
    connectionTimeout: 20_000,
    socketTimeout: 60_000,
  });
}

/** Vérifie les identifiants (lecture et envoi) avant d'enregistrer la connexion. */
export async function verifyMailbox(settings: ImapSettings, password: string) {
  await withImap(settings, password, async (c) => {
    await c.mailboxOpen("INBOX", { readOnly: true });
  });
  try {
    await smtp(settings, password).verify();
  } catch (e) {
    throw classify(e);
  }
}

type Folders = { inbox: string; sent: string | null; trash: string | null; drafts: string | null; archive: string | null };

async function folders(c: ImapFlow): Promise<Folders> {
  const list = await c.list();
  const byUse = (use: string, names: RegExp) => list.find((f) => f.specialUse === use)?.path ?? list.find((f) => names.test(f.name))?.path ?? null;
  return {
    inbox: "INBOX",
    sent: byUse("\\Sent", /^(sent|envoy[ée]s?|[ée]l[ée]ments envoy[ée]s|sent (items|messages))$/i),
    trash: byUse("\\Trash", /^(trash|corbeille|deleted( items| messages)?|[ée]l[ée]ments supprim[ée]s)$/i),
    drafts: byUse("\\Drafts", /^(drafts?|brouillons?)$/i),
    archive: byUse("\\Archive", /^(archives?)$/i),
  };
}

// ------------------------------------------------------------------ Lecture
const addr = (a?: { name?: string; address?: string }): Address => ({ email: (a?.address ?? "").toLowerCase(), name: a?.name?.trim() || null });

function hasAttachment(s?: MessageStructureObject): boolean {
  if (!s) return false;
  if (s.disposition === "attachment") return true;
  return (s.childNodes ?? []).some(hasAttachment);
}

function referencesRoot(headers?: Buffer): string | null {
  if (!headers) return null;
  const m = headers.toString("utf8").replace(/\r?\n[ \t]+/g, " ").match(/^references:\s*(.+)$/im);
  return m?.[1].match(/<[^>]+>/)?.[0] ?? null;
}

async function snippetOf(source?: Buffer): Promise<string> {
  if (!source) return "";
  try {
    const parsed = await simpleParser(source, { skipHtmlToText: false, skipImageLinks: true });
    const text = parsed.text || (typeof parsed.html === "string" ? parsed.html.replace(/<[^>]+>/g, " ") : "");
    return text.replace(/\s+/g, " ").trim().slice(0, 400);
  } catch {
    return "";
  }
}

async function toMeta(msg: FetchMessageObject, path: string, uidValidity: bigint, kind: "inbox" | "sent"): Promise<MessageMeta> {
  const env = msg.envelope ?? {};
  const messageId = env.messageId ?? null;
  const flags = msg.flags ?? new Set<string>();
  const thread = referencesRoot(msg.headers) ?? env.inReplyTo ?? messageId ?? `${path}:${msg.uid}`;
  return {
    providerMessageId: encodeId(path, uidValidity, msg.uid),
    providerThreadId: thread,
    internetMessageId: messageId,
    from: addr(env.from?.[0]),
    to: (env.to ?? []).map(addr),
    cc: (env.cc ?? []).map(addr),
    subject: env.subject ?? "",
    snippet: await snippetOf(msg.source),
    receivedAt: new Date(msg.internalDate ?? env.date ?? Date.now()),
    unread: !flags.has("\\Seen"),
    inTrash: false,
    archived: false,
    isSent: kind === "sent",
    labels: kind === "sent" ? ["SENT"] : ["INBOX"],
    folderId: path,
    hasAttachments: hasAttachment(msg.bodyStructure),
  };
}

type FolderCursor = { v: string; last: number };

async function syncFolder(c: ImapFlow, path: string, kind: "inbox" | "sent", prev: FolderCursor | undefined) {
  const lock = await c.getMailboxLock(path, { readOnly: true });
  try {
    const mb = c.mailbox;
    if (!mb || typeof mb === "boolean") return { metas: [] as MessageMeta[], cursor: prev ?? { v: "0", last: 0 } };
    const v = String(mb.uidValidity);
    const fresh = !prev || prev.v !== v;
    const out: MessageMeta[] = [];
    let last = fresh ? 0 : prev.last;
    if (mb.exists > 0) {
      const query = { uid: true, flags: true, envelope: true, internalDate: true, bodyStructure: true, headers: ["references"], source: { maxLength: SNIPPET_BYTES } };
      const range = fresh ? `${Math.max(1, mb.exists - FIRST_SYNC[kind] + 1)}:*` : `${prev.last + 1}:*`;
      for await (const msg of c.fetch(range, query, { uid: !fresh })) {
        if (!fresh && msg.uid <= prev.last) continue; // « N:* » renvoie toujours le dernier message
        out.push(await toMeta(msg, path, mb.uidValidity, kind));
        last = Math.max(last, msg.uid);
      }
    }
    return { metas: out, cursor: { v, last } };
  } finally {
    lock.release();
  }
}

async function compose(conn: ConnectionRow, mail: OutgoingMail): Promise<Buffer> {
  const composer = new MailComposer({
    from: { name: "", address: conn.accountEmail },
    to: mail.to.map((a) => ({ name: a.name ?? "", address: a.email })),
    cc: mail.cc.map((a) => ({ name: a.name ?? "", address: a.email })),
    subject: mail.subject,
    text: mail.body,
    messageId: mail.internetMessageId,
    ...(mail.inReplyTo?.internetMessageId ? { inReplyTo: mail.inReplyTo.internetMessageId, references: mail.inReplyTo.internetMessageId } : {}),
  });
  return composer.compile().build();
}

async function moveMessage(conn: ConnectionRow, password: string, providerMessageId: string, target: keyof Folders) {
  const { path, uid } = decodeId(providerMessageId);
  return withImap(settingsOf(conn), password, async (c) => {
    const f = await folders(c);
    let dest = f[target];
    if (!dest && target === "archive") {
      await c.mailboxCreate("Archive").catch(() => undefined);
      dest = "Archive";
    }
    if (!dest) throw new ProviderError(`Dossier « ${target} » introuvable sur le serveur`, "invalid");
    if (dest === path) return { from: path, path: dest, uid };
    const lock = await c.getMailboxLock(path);
    try {
      const r = await c.messageMove(String(uid), dest, { uid: true });
      if (!r) throw new ProviderError("Message introuvable sur le serveur", "not_found");
      return { from: path, path: dest, uid: r.uidMap?.get(uid) ?? null };
    } finally {
      lock.release();
    }
  });
}

export const imapAdapter: ProviderAdapter = {
  id: "imap",
  label: "E-mail (IMAP)",
  descriptor(): ConnectorDescriptor {
    return {
      id: "imap",
      label: "Hostinger Mail et autres boîtes IMAP",
      status: "available",
      reads: ["Boîte de réception et éléments envoyés (300 derniers messages au départ, puis les nouveaux)", "Contenu lu à la demande"],
      writes: ["Envoi par SMTP (copie enregistrée dans « Envoyés »)", "Brouillons", "Corbeille, archivage et restauration"],
      unsupported: ["Agenda : une boîte IMAP ne contient pas de calendrier", "Synchronisation instantanée : nouveaux messages relevés toutes les 10 minutes ou à la demande"],
      notes: ["Le mot de passe de la boîte est chiffré ; un mot de passe d'application est conseillé si votre hébergeur en propose."],
    };
  },
  scopesFor: () => [],
  capabilitiesFromScopes: () => CAPS,
  reversibility(kind) {
    if (kind === "email.trash" || kind === "email.archive" || kind === "email.label" || kind === "email.untrash") return "reversible";
    return "irreversible";
  },

  async syncMail(conn, password, cursor) {
    const prev = (cursor.imap ?? {}) as Record<string, FolderCursor>;
    return withImap(settingsOf(conn), password, async (c) => {
      const f = await folders(c);
      const next: Record<string, FolderCursor> = {};
      const upserts: MessageMeta[] = [];
      for (const [path, kind] of [[f.inbox, "inbox"], [f.sent, "sent"]] as const) {
        if (!path) continue;
        const r = await syncFolder(c, path, kind, prev[path]);
        upserts.push(...r.metas);
        next[path] = r.cursor;
      }
      return { upserts, deletedIds: [], cursor: { imap: next }, full: false };
    });
  },

  async getMessageBody(conn, password, providerMessageId) {
    const { path, uid } = decodeId(providerMessageId);
    return withImap(settingsOf(conn), password, async (c) => {
      const lock = await c.getMailboxLock(path, { readOnly: true });
      try {
        const msg = await c.fetchOne(String(uid), { source: true }, { uid: true });
        if (!msg || !msg.source) throw new ProviderError("Message introuvable sur le serveur (déplacé ou supprimé)", "not_found");
        const parsed = await simpleParser(msg.source);
        const text = parsed.text || (typeof parsed.html === "string" ? parsed.html.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") : "");
        return { text: text.trim(), attachments: parsed.attachments.map((a) => ({ name: a.filename ?? "pièce jointe", size: a.size, mimeType: a.contentType })) };
      } finally {
        lock.release();
      }
    });
  },

  async searchMail(conn, password, query) {
    return withImap(settingsOf(conn), password, async (c) => {
      const lock = await c.getMailboxLock("INBOX", { readOnly: true });
      try {
        const mb = c.mailbox;
        const uids = (await c.search({ or: [{ subject: query }, { from: query }, { body: query }] }, { uid: true })) || [];
        return mb && typeof mb !== "boolean" ? uids.slice(-50).map((u) => encodeId("INBOX", mb.uidValidity, u)) : [];
      } finally {
        lock.release();
      }
    });
  },

  async createDraft(conn, password, mail) {
    const raw = await compose(conn, mail);
    return withImap(settingsOf(conn), password, async (c) => {
      const f = await folders(c);
      const drafts = f.drafts ?? "Drafts";
      if (!f.drafts) await c.mailboxCreate(drafts).catch(() => undefined);
      const r = await c.append(drafts, raw, ["\\Draft", "\\Seen"]);
      return { draftId: r && r.uid ? encodeId(drafts, r.uidValidity ?? 0, r.uid) : mail.internetMessageId };
    });
  },

  async sendMail(conn, password, mail) {
    const raw = await compose(conn, mail);
    const settings = settingsOf(conn);
    try {
      await smtp(settings, password).sendMail({ envelope: { from: conn.accountEmail, to: [...mail.to, ...mail.cc].map((a) => a.email) }, raw });
    } catch (e) {
      throw classify(e);
    }
    // Les serveurs SMTP n'enregistrent pas de copie : on la range dans « Envoyés » (sans bloquer l'envoi réussi).
    await withImap(settings, password, async (c) => {
      const f = await folders(c);
      if (f.sent) await c.append(f.sent, raw, ["\\Seen"]);
    }).catch((e) => console.warn("[imap] copie dans Envoyés impossible :", (e as Error).message));
    return { providerMessageId: null, providerThreadId: mail.inReplyTo?.providerThreadId ?? null };
  },

  async findSent(conn, password, internetMessageId) {
    return withImap(settingsOf(conn), password, async (c) => {
      const f = await folders(c);
      if (!f.sent) return null;
      const lock = await c.getMailboxLock(f.sent, { readOnly: true });
      try {
        const mb = c.mailbox;
        const uids = (await c.search({ header: { "message-id": internetMessageId } }, { uid: true })) || [];
        return uids.length && mb && typeof mb !== "boolean" ? { providerMessageId: encodeId(f.sent, mb.uidValidity, uids[0]) } : null;
      } finally {
        lock.release();
      }
    });
  },

  async trash(conn, password, providerMessageId) {
    return { revertInfo: await moveMessage(conn, password, providerMessageId, "trash") };
  },

  async untrash(conn, password, providerMessageId, revertInfo) {
    const info = revertInfo as { from?: string; path?: string; uid?: number | null } | null;
    if (!info?.path || !info.uid) throw new ProviderError("Impossible de retrouver le message dans la corbeille", "not_found");
    await withImap(settingsOf(conn), password, async (c) => {
      const lock = await c.getMailboxLock(info.path!);
      try {
        await c.messageMove(String(info.uid), info.from ?? decodeId(providerMessageId).path, { uid: true });
      } finally {
        lock.release();
      }
    });
  },

  async archive(conn, password, providerMessageId) {
    return { revertInfo: await moveMessage(conn, password, providerMessageId, "archive") };
  },

  async applyLabel(conn, password, providerMessageId, label) {
    const { path, uid } = decodeId(providerMessageId);
    const keyword = label.normalize("NFD").replace(/[^\w-]/g, "_").slice(0, 40) || "Waverti";
    await withImap(settingsOf(conn), password, async (c) => {
      const lock = await c.getMailboxLock(path);
      try {
        await c.messageFlagsAdd(String(uid), [keyword], { uid: true });
      } finally {
        lock.release();
      }
    });
  },

  async syncEvents() {
    return { upserts: [], deletedIds: [], cursor: {}, full: false };
  },
  async freeBusy() {
    return [];
  },
  async createEvent() {
    throw new ProviderError("Ce compte e-mail n'a pas d'agenda. Connectez Google ou Outlook pour les rendez-vous.", "invalid");
  },
  async updateEvent() {
    throw new ProviderError("Ce compte e-mail n'a pas d'agenda.", "invalid");
  },
  async cancelEvent() {
    throw new ProviderError("Ce compte e-mail n'a pas d'agenda.", "invalid");
  },
};
