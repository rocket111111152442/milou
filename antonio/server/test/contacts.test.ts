import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db, schema, closeDb } from "../src/db/client.js";
import { upsertMessages } from "../src/connectors/service.js";
import { processMessage } from "../src/rules/engine.js";
import { runTool } from "../src/agent/tools.js";
import { companyFromEmail, extractContactInfo, listContacts, updateContact } from "../src/contacts/service.js";
import { demoUser } from "./helpers.js";

afterAll(async () => { await closeDb(); });

async function incoming(conn: typeof schema.connections.$inferSelect, id: string, from: { email: string; name: string }, subject: string, body: string) {
  const created = await upsertMessages(conn, [{
    providerMessageId: id, providerThreadId: `t-${id}`, internetMessageId: `<${id}@demo.example>`, from, to: [{ email: conn.accountEmail, name: null }], cc: [],
    subject, snippet: body.slice(0, 120), receivedAt: new Date(), unread: true, inTrash: false, archived: false, isSent: false, labels: ["INBOX"], folderId: null, hasAttachments: false, demoBody: body,
  }]);
  return created[0];
}

const ctxFor = (actor: { userId: string; orgId: string }) => ({ actor, channel: "chat" as const, conversationId: "00000000-0000-0000-0000-000000000000", turnId: "turn-contacts", userUtterance: "", userEmails: [], presentedActionIds: [], presentedRuleIds: [], presentedMemoryIds: [] });

describe("Fiches clients", () => {
  it("repère téléphone, adresse et entreprise", () => {
    const info = extractContactInfo("Cordialement,\nAlain Dubois\nTél. : 06 12 34 56 78\n12 rue des Lilas, 69003 Lyon\nhttps://x.example/?id=0612345678");
    expect(info.phone).toBe("06 12 34 56 78");
    expect(info.address).toBe("12 rue des Lilas, 69003 Lyon");
    expect(companyFromEmail("alain@dubois-renovation.fr")).toBe("Dubois Renovation");
    expect(companyFromEmail("alain.dubois@gmail.com")).toBeNull();
  });

  it("crée la fiche d'un client à partir de son e-mail, sans toucher aux publicités", async () => {
    const { actor, conn } = await demoUser();
    const m1 = await incoming(conn, "c-1", { email: "alain.dubois@dubois-renovation.fr", name: "Alain Dubois" }, "Devis cuisine", "Bonjour, pourriez-vous m'envoyer un devis pour la rénovation de ma cuisine ?\nAlain Dubois\n06 12 34 56 78\n12 rue des Lilas, 69003 Lyon");
    const pub = await incoming(conn, "c-2", { email: "news@boutique.example", name: "Boutique" }, "Black Friday -50%", "Promo. Désabonnement");
    await processMessage(m1); await processMessage(pub);
    const [c] = await db().select().from(schema.contacts).where(and(eq(schema.contacts.userId, actor.userId), eq(schema.contacts.email, "alain.dubois@dubois-renovation.fr")));
    expect(c).toMatchObject({ name: "Alain Dubois", phone: "06 12 34 56 78", address: "12 rue des Lilas, 69003 Lyon", company: "Dubois Renovation", messageCount: 1 });
    expect(c.needs[0].text).toMatch(/^Pourriez-vous m'envoyer un devis/);
    const [p] = await db().select().from(schema.contacts).where(and(eq(schema.contacts.userId, actor.userId), eq(schema.contacts.email, "news@boutique.example")));
    expect(p).toBeUndefined();

    // Un numéro corrigé à la main n'est plus écrasé par l'analyse.
    await updateContact(actor, c.id, { phone: "07 00 00 00 00" });
    const m3 = await incoming(conn, "c-3", { email: "alain.dubois@dubois-renovation.fr", name: "Alain Dubois" }, "Re: Devis", "Merci. Mon fixe : 04 78 00 00 00");
    await processMessage(m3);
    const [after] = await listContacts(actor, "Alain");
    expect(after).toMatchObject({ phone: "07 00 00 00 00", messageCount: 2 });

    // L'assistant retrouve le client, ouvre l'appel et l'itinéraire sur l'appareil.
    const ctx = ctxFor(actor);
    const found = await runTool("find_contacts", { query: "Alain" }, ctx);
    expect((found.output as { count: number }).count).toBe(1);
    const call = await runTool("call_contact", { contact_id: c.id }, ctx);
    expect(call.ui).toEqual([{ type: "open_link", kind: "call", label: "Appeler Alain Dubois", phone: "07 00 00 00 00" }]);
    const route = await runTool("open_directions", { contact_id: c.id }, ctx);
    expect(route.ui[0]).toMatchObject({ type: "open_link", kind: "directions", destination: "12 rue des Lilas, 69003 Lyon" });
    const note = await runTool("update_contact", { contact_id: c.id, add_note: "La comptable a refusé le devis" }, ctx);
    expect((note.output as { updated: string[] }).updated).toEqual(["notes"]);
    const [noted] = await listContacts(actor, "comptable");
    expect(noted.id).toBe(c.id);
  });
});

describe("Mode secrétaire", () => {
  it("répond seul à une demande de rendez-vous avec des créneaux libres, sauf exception", async () => {
    const { actor, conn } = await demoUser();
    const { setMeetingAutoReply } = await import("../src/rules/service.js");
    expect((await setMeetingAutoReply(actor, true)).enabled).toBe(true);
    const simple = await incoming(conn, "rdv-1", { email: "julie@cabinet-martin.fr", name: "Julie Martin" }, "Rendez-vous", "Bonjour, pourriez-vous me proposer un rendez-vous la semaine prochaine ?");
    await processMessage(simple);
    const [a] = await db().select().from(schema.actions).where(and(eq(schema.actions.userId, actor.userId), eq(schema.actions.kind, "email.reply")));
    expect(a.status).toBe("succeeded");
    expect(String(a.params.body)).toContain("créneaux possibles");
    const risky = await incoming(conn, "rdv-2", { email: "paul@client.example", name: "Paul" }, "Rendez-vous contrat", "Pouvons-nous fixer un rendez-vous pour parler du contrat et du prix de 4 000 € ?");
    await processMessage(risky);
    const rows = await db().select().from(schema.actions).where(and(eq(schema.actions.userId, actor.userId), eq(schema.actions.kind, "email.reply")));
    expect(rows.find((r) => r.id !== a.id)?.status).toBe("awaiting_approval");
    expect((await setMeetingAutoReply(actor, false)).enabled).toBe(false);
  });
});

describe("Siri et Raccourcis", () => {
  it("répond à une phrase et renvoie le lien d'appel à ouvrir", async () => {
    const { buildApp } = await import("../src/app.js");
    const { createSession, SESSION_COOKIE } = await import("../src/auth/service.js");
    const app = await buildApp();
    try {
      const { actor, conn } = await demoUser();
      const m = await incoming(conn, "siri-1", { email: "alain.dubois@dubois-renovation.fr", name: "Alain Dubois" }, "Devis", "Pouvez-vous me rappeler ? 06 12 34 56 78");
      await processMessage(m);
      const cookie = `${SESSION_COOKIE}=${await createSession(actor.userId, actor.orgId)}`;
      const read = (await app.inject({ method: "POST", url: "/api/integrations/tokens", headers: { cookie }, payload: { name: "Lecture" } })).json();
      expect((await app.inject({ method: "POST", url: "/api/integrations/ask", headers: { authorization: `Bearer ${read.token}` }, payload: { text: "appelle Alain" } })).statusCode).toBe(403);
      const siri = (await app.inject({ method: "POST", url: "/api/integrations/tokens", headers: { cookie }, payload: { name: "Siri", scope: "assistant" } })).json();
      const res = await app.inject({ method: "POST", url: "/api/integrations/ask", headers: { authorization: `Bearer ${siri.token}` }, payload: { text: "Appelle Alain" } });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ openUrl: "tel:0612345678" });
      expect(res.json().text).toContain("Alain Dubois");
    } finally { await app.close(); }
  });
});
