import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { db, schema, closeDb } from "../src/db/client.js";
import { connectApp, disconnectApp, exportTasksToApp, importContactsFromApp, listApps, pushContactToApp } from "../src/apps/service.js";
import { createContact } from "../src/contacts/service.js";
import { notionPageId, splitAddress } from "../src/apps/connectors.js";
import { makeUser } from "./helpers.js";

afterAll(async () => { await closeDb(); });
afterEach(() => { vi.unstubAllGlobals(); });

type Call = { method: string; url: string; body: unknown; auth: string | null };
function fakeApi(routes: [RegExp, (c: Call) => [number, unknown]][]) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const call = { method: init.method ?? "GET", url: String(url), body: init.body ? JSON.parse(String(init.body)) : null, auth: new Headers(init.headers).get("Authorization") };
    calls.push(call);
    const route = routes.find(([re]) => re.test(`${call.method} ${call.url}`));
    const [status, json] = route ? route[1](call) : [404, { message: "inconnu" }];
    return new Response(JSON.stringify(json), { status, headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}

describe("Applications connectées", () => {
  it("outils : identifiant de page Notion et adresse", () => {
    expect(notionPageId("https://www.notion.so/Mes-clients-0123456789abcdef0123456789abcdef?pvs=4")).toBe("01234567-89ab-cdef-0123-456789abcdef");
    expect(notionPageId("pas un lien")).toBeNull();
    expect(splitAddress("12 rue des Lilas, 69003 Lyon")).toEqual({ street: "12 rue des Lilas", zip: "69003", city: "Lyon" });
  });

  it("HubSpot : refuse une mauvaise clé, crée puis met à jour la fiche, importe les contacts", async () => {
    const actor = await makeUser();
    fakeApi([[/GET .*\/crm\/v3\/objects\/contacts\?limit=1/, () => [401, { message: "bad" }]]]);
    await expect(connectApp(actor, "hubspot", { token: "pat-na1-faux-123" })).rejects.toMatchObject({ code: "app_token_refused" });

    let created = 0;
    const calls = fakeApi([
      [/GET .*\/crm\/v3\/objects\/contacts\?limit=1$/, () => [200, { results: [] }]],
      [/GET .*account-info/, () => [200, { portalId: 4242 }]],
      [/POST .*\/contacts\/search/, () => [200, { results: [] }]],
      [/POST .*\/crm\/v3\/objects\/contacts$/, () => { created++; return [201, { id: "hs-1" }]; }],
      [/PATCH .*\/contacts\/hs-1/, () => [200, { id: "hs-1" }]],
      [/GET .*\/crm\/v3\/objects\/contacts\?limit=100/, () => [200, { results: [{ properties: { email: "julie@leroy.fr", firstname: "Julie", lastname: "Leroy", phone: "0611223344", company: "Leroy SA", address: "3 rue Neuve", zip: "75002", city: "Paris" } }, { properties: { email: null } }] }]],
    ]);
    const app = await connectApp(actor, "hubspot", { token: "pat-na1-vrai-123" });
    expect(app).toMatchObject({ connected: true, accountLabel: "HubSpot · compte 4242", autoPush: true });
    const [row] = await db().select().from(schema.appIntegrations).where(eq(schema.appIntegrations.userId, actor.userId));
    expect(row.tokenEnc).not.toContain("pat-na1-vrai-123");

    const c = await createContact(actor, { email: "alain@dubois.fr", name: "Alain Dubois", phone: "06 12 34 56 78", address: "12 rue des Lilas, 69003 Lyon" });
    expect((await pushContactToApp(actor, "hubspot", c.id)).updated).toBe(false);
    const post = calls.find((x) => x.method === "POST" && /objects\/contacts$/.test(x.url))!;
    expect(post.auth).toBe("Bearer pat-na1-vrai-123");
    expect(post.body).toMatchObject({ properties: { email: "alain@dubois.fr", firstname: "Alain", lastname: "Dubois", phone: "06 12 34 56 78", address: "12 rue des Lilas", zip: "69003", city: "Lyon" } });
    expect((await pushContactToApp(actor, "hubspot", c.id)).updated).toBe(true);
    expect(created).toBe(1);

    expect(await importContactsFromApp(actor, "hubspot")).toEqual({ imported: 1, created: 1 });
    const [julie] = await db().select().from(schema.contacts).where(and(eq(schema.contacts.userId, actor.userId), eq(schema.contacts.email, "julie@leroy.fr")));
    expect(julie).toMatchObject({ name: "Julie Leroy", address: "3 rue Neuve, 75002 Paris" });

    // Clé révoquée chez HubSpot : l'application passe « à reconnecter ».
    fakeApi([[/POST .*\/contacts\/search|PATCH/, () => [401, {}]]]);
    await expect(pushContactToApp(actor, "hubspot", julie.id)).rejects.toMatchObject({ code: "app_auth" });
    expect((await listApps(actor)).find((a) => a.app === "hubspot")?.status).toBe("expired");
    await disconnectApp(actor, "hubspot");
    expect((await listApps(actor)).find((a) => a.app === "hubspot")?.connected).toBe(false);
  });

  it("Pipedrive, Notion, Todoist et Asana", async () => {
    const actor = await makeUser();
    const calls = fakeApi([
      [/GET .*pipedrive.*\/users\/me/, () => [200, { data: { company_name: "Atelier" } }]],
      [/GET .*pipedrive.*\/persons\/search/, () => [200, { data: { items: [] } }]],
      [/POST .*pipedrive.*\/persons/, () => [201, { data: { id: 77 } }]],
      [/GET .*notion.*\/users\/me/, () => [200, { bot: { workspace_name: "Mon espace" } }]],
      [/GET .*notion.*\/pages\//, () => [200, { id: "p" }]],
      [/POST .*notion.*\/pages$/, () => [200, { id: "page-1" }]],
      [/GET .*todoist.*\/projects/, () => [200, { results: [] }]],
      [/POST .*todoist.*\/tasks/, () => [200, { id: "td-1" }]],
      [/GET .*asana.*\/users\/me/, () => [200, { data: { name: "Moi", email: "m@x.fr", workspaces: [{ gid: "ws1", name: "Atelier" }] } }]],
      [/POST .*asana.*\/tasks/, () => [201, { data: { gid: "as-1" } }]],
    ]);
    await connectApp(actor, "pipedrive", { token: "pd-token-123456" });
    await expect(connectApp(actor, "notion", { token: "secret_abcdefgh" })).rejects.toMatchObject({ code: "bad_request" });
    await connectApp(actor, "notion", { token: "secret_abcdefgh", pageUrl: "https://www.notion.so/Clients-0123456789abcdef0123456789abcdef" });
    const c = await createContact(actor, { email: "alain@dubois.fr", name: "Alain Dubois", notes: "La comptable a refusé" });
    expect((await pushContactToApp(actor, "pipedrive", c.id)).remoteId).toBe("77");
    expect(calls.find((x) => /pipedrive.*persons$/.test(x.url.split("?")[0]))?.url).toContain("api_token=pd-token-123456");
    await pushContactToApp(actor, "notion", c.id);
    const notionPost = calls.find((x) => x.method === "POST" && /notion.*\/pages$/.test(x.url))!;
    expect(notionPost.body).toMatchObject({ parent: { page_id: "01234567-89ab-cdef-0123-456789abcdef" } });
    expect(JSON.stringify(notionPost.body)).toContain("La comptable a refusé");

    await connectApp(actor, "todoist", { token: "td-token-123456" });
    await connectApp(actor, "asana", { token: "1/asana-token-123" });
    await db().insert(schema.tasks).values({ orgId: actor.orgId, userId: actor.userId, title: "Rappeler Alain", dueAt: new Date("2026-12-02T09:00:00Z") });
    expect(await exportTasksToApp(actor, "todoist")).toEqual({ sent: 1, total: 1 });
    expect(await exportTasksToApp(actor, "todoist")).toEqual({ sent: 0, total: 1 }); // pas de doublon
    expect(await exportTasksToApp(actor, "asana")).toEqual({ sent: 1, total: 1 });
    expect(calls.find((x) => /asana.*\/tasks/.test(x.url))?.body).toMatchObject({ data: { name: "Rappeler Alain", workspace: "ws1", assignee: "me", due_at: "2026-12-02T09:00:00.000Z" } });
  });
});
