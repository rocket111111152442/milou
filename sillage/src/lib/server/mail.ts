import "server-only";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import nodemailer from "nodemailer";
import type { Email } from "../types";

/**
 * Connecteur IMAP/SMTP : fonctionne avec Hostinger, OVH, Ionos, o2switch, iCloud,
 * Gmail (mot de passe d'application) et tout hébergeur mail standard.
 * Outlook / Microsoft 365 exigent désormais OAuth : connecteur dédié à venir.
 */
const env = () => ({
  imapHost: process.env.MAIL_IMAP_HOST,
  imapPort: Number(process.env.MAIL_IMAP_PORT || 993),
  smtpHost: process.env.MAIL_SMTP_HOST,
  smtpPort: Number(process.env.MAIL_SMTP_PORT || 465),
  user: process.env.MAIL_USER,
  pass: process.env.MAIL_PASSWORD,
  fromName: process.env.MAIL_FROM_NAME || "",
});

export const mailConfigured = () => {
  const e = env();
  return !!(e.imapHost && e.smtpHost && e.user && e.pass);
};

export async function fetchInbox(sinceDays = 7, limit = 25): Promise<Email[]> {
  const e = env();
  const client = new ImapFlow({ host: e.imapHost!, port: e.imapPort, secure: e.imapPort === 993, auth: { user: e.user!, pass: e.pass! }, logger: false });
  await client.connect();
  const out: Email[] = [];
  const lock = await client.getMailboxLock("INBOX");
  try {
    const since = new Date(Date.now() - sinceDays * 86400_000);
    const uids = (await client.search({ since }, { uid: true })) || [];
    const last = uids.slice(-limit);
    if (last.length) {
      for await (const msg of client.fetch(last, { source: true, uid: true }, { uid: true })) {
        if (!msg.source) continue;
        const p = await simpleParser(msg.source);
        const from = p.from?.value?.[0];
        if (!from?.address || from.address.toLowerCase() === e.user!.toLowerCase()) continue;
        out.push({
          id: `imap_${msg.uid}_${(p.messageId ?? "").slice(0, 40)}`,
          from: { name: from.name || from.address, email: from.address },
          subject: p.subject || "(sans objet)",
          body: (p.text || "").slice(0, 20_000),
          receivedAt: (p.date ?? new Date()).toISOString(),
          status: "nouveau",
        });
      }
    }
  } finally {
    lock.release();
    await client.logout().catch(() => {});
  }
  return out.sort((a, b) => +new Date(b.receivedAt) - +new Date(a.receivedAt));
}

export async function sendMail(to: string, subject: string, text: string) {
  const e = env();
  const t = nodemailer.createTransport({ host: e.smtpHost, port: e.smtpPort, secure: e.smtpPort === 465, auth: { user: e.user, pass: e.pass } });
  const info = await t.sendMail({ from: e.fromName ? `"${e.fromName}" <${e.user}>` : e.user, to, subject, text });
  return info.messageId;
}
