import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { SMTPServer } from "smtp-server";
import { and, eq } from "drizzle-orm";
import { db, schema, closeDb } from "../src/db/client.js";
import { accessTokenFor, connectMailbox, syncConnection } from "../src/connectors/service.js";
import { imapAdapter } from "../src/connectors/imap/adapter.js";
import { processMessage } from "../src/rules/engine.js";
import { makeUser } from "./helpers.js";

const require = createRequire(import.meta.url);
const hoodiecrow = require("hoodiecrow-imap");

const raw = (from: string, subject: string, body: string, id: string) =>
  `From: ${from}\r\nTo: Moi <moi@exemple.fr>\r\nSubject: ${subject}\r\nMessage-ID: <${id}@exemple.fr>\r\nDate: Sat, 28 Nov 2026 10:00:00 +0100\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body}`;

let imap: { listen: (p: number, cb: () => void) => void; close: (cb: () => void) => void; server: { address: () => AddressInfo } };
let smtp: SMTPServer;
let imapPort = 0;
let smtpPort = 0;
const delivered: string[] = [];

beforeAll(async () => {
  imap = hoodiecrow({
    plugins: ["MOVE", "UIDPLUS", "SPECIAL-USE"],
    storage: {
      INBOX: {
        messages: [
          { raw: raw("Alain Dubois <alain.dubois@dubois-renovation.fr>", "Devis salle de bain", "Bonjour, pourriez-vous m'envoyer un devis ?\r\nAlain Dubois\r\n06 12 34 56 78\r\n12 rue des Lilas, 69003 Lyon", "m1"), flags: [] },
          { raw: raw("Boutique <news@boutique.example>", "Black Friday -50%", "Promo. Désabonnement", "m2"), flags: ["\\Seen"] },
        ],
      },
      "": { separator: "/", folders: { Sent: { "special-use": "\\Sent" }, Trash: { "special-use": "\\Trash" } } },
    },
  });
  await new Promise<void>((r) => imap.listen(0, r));
  imapPort = imap.server.address().port;
  smtp = new SMTPServer({
    secure: false,
    disabledCommands: ["STARTTLS"],
    authOptional: false,
    logger: false,
    onAuth(auth, _s, cb) { cb(auth.password === "testpass" ? null : new Error("Identifiants invalides"), { user: auth.username }); },
    onData(stream, _s, cb) { const c: Buffer[] = []; stream.on("data", (d: Buffer) => c.push(d)); stream.on("end", () => { delivered.push(Buffer.concat(c).toString()); cb(); }); },
  });
  await new Promise<void>((r) => smtp.listen(0, "127.0.0.1", () => r()));
  smtpPort = (smtp.server.address() as AddressInfo).port;
});

afterAll(async () => {
  await new Promise<void>((r) => imap.close(() => r()));
  await new Promise<void>((r) => smtp.close(() => r()));
  await closeDb();
});

const settings = () => ({ preset: "custom", username: "testuser", imapHost: "127.0.0.1", imapPort, smtpHost: "127.0.0.1", smtpPort });

describe("Boîte IMAP / SMTP (Hostinger et autres)", () => {
  it("refuse un mauvais mot de passe sans rien enregistrer", async () => {
    const actor = await makeUser();
    await expect(connectMailbox(actor, { email: "moi@exemple.fr", password: "faux", ...settings() })).rejects.toMatchObject({ code: "mailbox_refused" });
    const rows = await db().select().from(schema.connections).where(and(eq(schema.connections.userId, actor.userId), eq(schema.connections.provider, "imap")));
    expect(rows).toHaveLength(0);
  });

  it("connecte, synchronise, crée la fiche client, envoie et range à la corbeille", async () => {
    const actor = await makeUser();
    const conn = await connectMailbox(actor, { email: "moi@exemple.fr", password: "testpass", ...settings() });
    expect(conn.capabilities).toEqual(["mail.read", "mail.draft", "mail.send", "mail.modify"]);
    expect(conn.accessTokenEnc).not.toContain("testpass");

    await syncConnection(conn.id); // déjà lancée à la connexion (file inline en test) : rien en double
    const [after] = await db().select().from(schema.connections).where(eq(schema.connections.id, conn.id));
    expect(after.lastError).toBeNull();
    const msgs = await db().select().from(schema.messages).where(eq(schema.messages.connectionId, conn.id));
    expect(msgs).toHaveLength(2);
    const alain = msgs.find((m) => m.fromEmail === "alain.dubois@dubois-renovation.fr")!;
    expect(alain).toMatchObject({ subject: "Devis salle de bain", unread: true, isSent: false });
    expect(alain.snippet).toContain("pourriez-vous");

    for (const m of msgs) await processMessage(m.id);
    const [contact] = await db().select().from(schema.contacts).where(and(eq(schema.contacts.userId, actor.userId), eq(schema.contacts.email, "alain.dubois@dubois-renovation.fr")));
    expect(contact).toMatchObject({ name: "Alain Dubois", phone: "06 12 34 56 78", address: "12 rue des Lilas, 69003 Lyon" });
    const [pub] = await db().select().from(schema.messages).where(and(eq(schema.messages.connectionId, conn.id), eq(schema.messages.fromEmail, "news@boutique.example")));
    expect(pub.category).toBe("newsletter");

    // Une seconde synchronisation n'importe rien en double.
    expect((await syncConnection(conn.id))?.newMessageIds).toHaveLength(0);

    const [fresh] = await db().select().from(schema.connections).where(eq(schema.connections.id, conn.id));
    const password = await accessTokenFor(fresh);
    const body = await imapAdapter.getMessageBody(fresh, password, alain.providerMessageId);
    expect(body.text).toContain("12 rue des Lilas");

    await imapAdapter.sendMail(fresh, password, { to: [{ email: alain.fromEmail, name: "Alain Dubois" }], cc: [], subject: "Re: Devis salle de bain", body: "Bonjour Alain, voici le devis.", internetMessageId: "<envoi-1@waverti.test>", inReplyTo: { providerMessageId: alain.providerMessageId, providerThreadId: alain.providerThreadId, internetMessageId: alain.internetMessageId } });
    expect(delivered.at(-1)).toContain("voici le devis");
    expect(delivered.at(-1)).toContain("In-Reply-To: <m1@exemple.fr>");
    expect(await imapAdapter.findSent(fresh, password, "<envoi-1@waverti.test>")).not.toBeNull();
    await syncConnection(conn.id);
    const sent = await db().select().from(schema.messages).where(and(eq(schema.messages.connectionId, conn.id), eq(schema.messages.isSent, true)));
    expect(sent).toHaveLength(1);
    expect(sent[0].providerThreadId).toBe(alain.providerThreadId);

    const t = await imapAdapter.trash(fresh, password, pub.providerMessageId);
    expect(t.revertInfo).toMatchObject({ path: "Trash", from: "INBOX" });
    await imapAdapter.untrash(fresh, password, pub.providerMessageId, t.revertInfo);
  });
});
