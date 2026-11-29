import { and, eq, inArray } from "drizzle-orm";
import { APP_IDS, type AppId, type AppIntegrationDTO } from "@antonio/shared";
import { db, schema } from "../db/client.js";
import { AppError, audit, badRequest, notFound } from "../lib/audit.js";
import { decryptSecret, encryptSecret, pkceChallenge, randomToken } from "../lib/crypto.js";
import { apiPublicUrl, config } from "../config.js";
import type { Actor } from "../connectors/service.js";
import { getContact, importContact } from "../contacts/service.js";
import { APP_CONNECTORS, AppAuthError, notionPageId, salesforceToken, type AppCtx, type TaskInput } from "./connectors.js";

type Row = typeof schema.appIntegrations.$inferSelect;

export const salesforceConfigured = () => Boolean(config().SALESFORCE_CLIENT_ID && config().SALESFORCE_CLIENT_SECRET);
const salesforceRedirect = () => `${apiPublicUrl()}/api/oauth/salesforce/callback`;

async function rowFor(userId: string, app: AppId) {
  const [r] = await db().select().from(schema.appIntegrations).where(and(eq(schema.appIntegrations.userId, userId), eq(schema.appIntegrations.app, app)));
  return r ?? null;
}

export async function listApps(actor: Actor): Promise<AppIntegrationDTO[]> {
  const rows = await db().select().from(schema.appIntegrations).where(eq(schema.appIntegrations.userId, actor.userId));
  return APP_IDS.map((id) => {
    const def = APP_CONNECTORS[id];
    const r = rows.find((x) => x.app === id && x.status !== "revoked");
    return {
      app: id,
      label: def.label,
      kind: def.kind,
      auth: def.auth,
      available: id === "salesforce" ? salesforceConfigured() : true,
      connected: Boolean(r),
      status: r?.status ?? null,
      accountLabel: r?.accountLabel ?? null,
      autoPush: Boolean(r?.settings.autoPush),
      lastSyncAt: r?.lastSyncAt?.toISOString() ?? null,
      lastError: r?.lastError ?? null,
      tokenHelp: def.tokenHelp,
      needsPage: def.needsPage,
    };
  });
}

async function save(actor: Actor, app: AppId, values: { token: string; refreshToken?: string | null; accountLabel: string; settings: Record<string, unknown> }) {
  const set = {
    status: "active",
    accountLabel: values.accountLabel,
    tokenEnc: encryptSecret(values.token),
    refreshTokenEnc: values.refreshToken ? encryptSecret(values.refreshToken) : null,
    settings: { autoPush: true, ...values.settings },
    lastError: null,
    updatedAt: new Date(),
  };
  const [row] = await db()
    .insert(schema.appIntegrations)
    .values({ orgId: actor.orgId, userId: actor.userId, app, ...set })
    .onConflictDoUpdate({ target: [schema.appIntegrations.userId, schema.appIntegrations.app], set })
    .returning();
  await audit("app.connected", { orgId: actor.orgId, userId: actor.userId, meta: { app } });
  return row;
}

/** Connexion par clé personnelle : la clé est vérifiée auprès du service avant d'être chiffrée et enregistrée. */
export async function connectApp(actor: Actor, app: AppId, input: { token: string; pageUrl?: string }) {
  const def = APP_CONNECTORS[app];
  if (def.auth !== "token") throw badRequest(`${def.label} se connecte par autorisation sécurisée, pas par clé.`);
  const settings: Record<string, unknown> = {};
  if (def.needsPage) {
    const pageId = notionPageId(input.pageUrl ?? "");
    if (!pageId) throw badRequest("Collez le lien complet de la page Notion (il se termine par un identifiant de 32 caractères).");
    settings.pageId = pageId;
  }
  const token = input.token.trim();
  let verified: Awaited<ReturnType<typeof def.verify>>;
  try {
    verified = await def.verify({ token, settings });
  } catch (e) {
    if (e instanceof AppAuthError) throw new AppError(400, "app_token_refused", `${def.label} a refusé cette clé. Vérifiez qu'elle est complète et qu'elle a les bons droits.`);
    throw e;
  }
  const row = await save(actor, app, { token, accountLabel: verified.accountLabel, settings: { ...settings, ...verified.settings } });
  return (await listApps(actor)).find((a) => a.app === row.app)!;
}

export async function setAutoPush(actor: Actor, app: AppId, autoPush: boolean) {
  const r = await rowFor(actor.userId, app);
  if (!r) throw notFound("Application");
  await db().update(schema.appIntegrations).set({ settings: { ...r.settings, autoPush }, updatedAt: new Date() }).where(eq(schema.appIntegrations.id, r.id));
  return (await listApps(actor)).find((a) => a.app === app)!;
}

export async function disconnectApp(actor: Actor, app: AppId) {
  const r = await rowFor(actor.userId, app);
  if (!r) return { ok: true };
  await db().delete(schema.appIntegrations).where(eq(schema.appIntegrations.id, r.id));
  await audit("app.disconnected", { orgId: actor.orgId, userId: actor.userId, meta: { app } });
  return { ok: true };
}

// ------------------------------------------------------------------ Salesforce OAuth
export async function startSalesforce(actor: Actor) {
  if (!salesforceConfigured()) throw new AppError(503, "salesforce_not_configured", "Salesforce n'est pas encore configuré sur ce serveur (Connected App à déclarer).");
  const state = randomToken(24);
  const verifier = randomToken(48);
  await db().insert(schema.oauthStates).values({ state, userId: actor.userId, orgId: actor.orgId, provider: "salesforce", capabilities: [], codeVerifier: encryptSecret(verifier), expiresAt: new Date(Date.now() + 10 * 60_000) });
  const q = new URLSearchParams({ response_type: "code", client_id: config().SALESFORCE_CLIENT_ID!, redirect_uri: salesforceRedirect(), scope: "api refresh_token", state, code_challenge: pkceChallenge(verifier), code_challenge_method: "S256" });
  return `${config().SALESFORCE_LOGIN_URL}/services/oauth2/authorize?${q}`;
}

export async function completeSalesforce(code: string, state: string) {
  const [st] = await db().delete(schema.oauthStates).where(eq(schema.oauthStates.state, state)).returning();
  if (!st || st.provider !== "salesforce" || st.expiresAt < new Date()) throw badRequest("Autorisation Salesforce expirée, recommencez.");
  const t = await salesforceToken(config().SALESFORCE_LOGIN_URL, {
    grant_type: "authorization_code", code, client_id: config().SALESFORCE_CLIENT_ID!, client_secret: config().SALESFORCE_CLIENT_SECRET!, redirect_uri: salesforceRedirect(), code_verifier: decryptSecret(st.codeVerifier),
  });
  const settings = { instanceUrl: t.instance_url };
  const verified = await APP_CONNECTORS.salesforce.verify({ token: t.access_token, settings });
  await save({ userId: st.userId, orgId: st.orgId }, "salesforce", { token: t.access_token, refreshToken: t.refresh_token ?? null, accountLabel: verified.accountLabel, settings });
}

// ------------------------------------------------------------------ Exécution avec la clé de l'utilisateur
async function withApp<T>(r: Row, fn: (ctx: AppCtx) => Promise<T>): Promise<T> {
  if (!r.tokenEnc || r.status === "revoked") throw new AppError(400, "app_not_connected", "Application non connectée.");
  const ctx = { token: decryptSecret(r.tokenEnc), settings: r.settings };
  try {
    const out = await fn(ctx);
    await db().update(schema.appIntegrations).set({ lastSyncAt: new Date(), lastError: null, status: "active" }).where(eq(schema.appIntegrations.id, r.id));
    return out;
  } catch (e) {
    if (e instanceof AppAuthError && r.app === "salesforce" && r.refreshTokenEnc && salesforceConfigured()) {
      const t = await salesforceToken(config().SALESFORCE_LOGIN_URL, { grant_type: "refresh_token", refresh_token: decryptSecret(r.refreshTokenEnc), client_id: config().SALESFORCE_CLIENT_ID!, client_secret: config().SALESFORCE_CLIENT_SECRET! }).catch(() => null);
      if (t) {
        await db().update(schema.appIntegrations).set({ tokenEnc: encryptSecret(t.access_token), updatedAt: new Date() }).where(eq(schema.appIntegrations.id, r.id));
        return withApp({ ...r, tokenEnc: encryptSecret(t.access_token) }, fn);
      }
    }
    const message = e instanceof AppAuthError ? `${APP_CONNECTORS[r.app as AppId].label} : clé refusée ou expirée, reconnectez l'application.` : (e as Error).message;
    await db().update(schema.appIntegrations).set({ lastError: message.slice(0, 500), ...(e instanceof AppAuthError ? { status: "expired" } : {}) }).where(eq(schema.appIntegrations.id, r.id));
    throw e instanceof AppAuthError ? new AppError(400, "app_auth", message) : e;
  }
}

async function remoteIdOf(integrationId: string, localType: string, localId: string) {
  const [l] = await db().select().from(schema.appLinks).where(and(eq(schema.appLinks.integrationId, integrationId), eq(schema.appLinks.localType, localType), eq(schema.appLinks.localId, localId)));
  return l?.remoteId ?? null;
}
async function link(integrationId: string, localType: string, localId: string, remoteId: string) {
  await db().insert(schema.appLinks).values({ integrationId, localType, localId, remoteId }).onConflictDoUpdate({ target: [schema.appLinks.integrationId, schema.appLinks.localType, schema.appLinks.localId], set: { remoteId, updatedAt: new Date() } });
}

/** Envoie (ou met à jour) une fiche client dans un CRM ou dans Notion. */
export async function pushContactToApp(actor: Actor, app: AppId, contactId: string) {
  const def = APP_CONNECTORS[app];
  if (!def.pushContact) throw badRequest(`${def.label} ne reçoit pas de fiches clients.`);
  const r = await rowFor(actor.userId, app);
  if (!r) throw badRequest(`${def.label} n'est pas connecté. Connectez-le dans Intégrations.`);
  const contact = await getContact(actor, contactId);
  const previous = await remoteIdOf(r.id, "contact", contact.id);
  const remoteId = await withApp(r, (ctx) => def.pushContact!(ctx, contact, previous));
  await link(r.id, "contact", contact.id, remoteId);
  return { app, label: def.label, contact: contact.name ?? contact.email, remoteId, updated: Boolean(previous) };
}

/** Importe les contacts du CRM dans les fiches (sans écraser ce que vous avez déjà). */
export async function importContactsFromApp(actor: Actor, app: AppId) {
  const def = APP_CONNECTORS[app];
  if (!def.importContacts) throw badRequest(`${def.label} n'a pas de contacts à importer.`);
  const r = await rowFor(actor.userId, app);
  if (!r) throw badRequest(`${def.label} n'est pas connecté.`);
  const list = await withApp(r, (ctx) => def.importContacts!(ctx));
  let created = 0;
  for (const c of list) if (await importContact(actor, c)) created++;
  return { imported: list.length, created };
}

async function pushTask(r: Row, task: typeof schema.tasks.$inferSelect) {
  const def = APP_CONNECTORS[r.app as AppId];
  if (!def.pushTask || (await remoteIdOf(r.id, "task", task.id))) return false;
  const input: TaskInput = { title: task.title, notes: task.notes, dueAt: task.dueAt };
  const remoteId = await withApp(r, (ctx) => def.pushTask!(ctx, input));
  await link(r.id, "task", task.id, remoteId);
  return true;
}

/** Envoie les tâches ouvertes qui n'y sont pas encore. */
export async function exportTasksToApp(actor: Actor, app: AppId) {
  const def = APP_CONNECTORS[app];
  if (!def.pushTask) throw badRequest(`${def.label} ne reçoit pas de tâches.`);
  const r = await rowFor(actor.userId, app);
  if (!r) throw badRequest(`${def.label} n'est pas connecté.`);
  const tasks = await db().select().from(schema.tasks).where(and(eq(schema.tasks.userId, actor.userId), eq(schema.tasks.status, "open")));
  let sent = 0;
  for (const t of tasks.slice(0, 100)) if (await pushTask(r, t)) sent++;
  return { sent, total: tasks.length };
}

// ------------------------------------------------------------------ Envois automatiques (jamais bloquants)
async function autoRows(userId: string, kinds: ("crm" | "tasks" | "notes")[]) {
  const apps = APP_IDS.filter((a) => kinds.includes(APP_CONNECTORS[a].kind));
  const rows = await db().select().from(schema.appIntegrations).where(and(eq(schema.appIntegrations.userId, userId), eq(schema.appIntegrations.status, "active"), inArray(schema.appIntegrations.app, apps)));
  return rows.filter((r) => r.settings.autoPush);
}

export async function autoPushContact(actor: Actor, contactId: string) {
  for (const r of await autoRows(actor.userId, ["crm", "notes"])) {
    await pushContactToApp(actor, r.app as AppId, contactId).catch((e) => console.warn(`[apps] ${r.app} : fiche non envoyée — ${(e as Error).message}`));
  }
}

export async function autoPushTask(task: typeof schema.tasks.$inferSelect) {
  for (const r of await autoRows(task.userId, ["tasks"])) {
    await pushTask(r, task).catch((e) => console.warn(`[apps] ${r.app} : tâche non envoyée — ${(e as Error).message}`));
  }
}
