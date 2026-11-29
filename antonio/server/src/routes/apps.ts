import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { APP_IDS } from "@antonio/shared";
import { actorOf } from "../app.js";
import { config } from "../config.js";
import { completeSalesforce, connectApp, disconnectApp, exportTasksToApp, importContactsFromApp, listApps, pushContactToApp, setAutoPush, startSalesforce } from "../apps/service.js";

const appParam = (req: { params: unknown }) => z.object({ app: z.enum(APP_IDS) }).parse(req.params).app;

export async function appRoutes(app: FastifyInstance) {
  app.get("/api/apps", async (req) => ({ apps: await listApps(actorOf(req)) }));
  app.post("/api/apps/:app/connect", { config: { rateLimit: { max: 10, timeWindow: "5 minutes" } } }, async (req) => {
    const body = z.object({ token: z.string().trim().min(8).max(2000), pageUrl: z.string().max(500).optional() }).parse(req.body);
    return { app: await connectApp(actorOf(req), appParam(req), body) };
  });
  app.patch("/api/apps/:app", async (req) => {
    const { autoPush } = z.object({ autoPush: z.boolean() }).parse(req.body);
    return { app: await setAutoPush(actorOf(req), appParam(req), autoPush) };
  });
  app.delete("/api/apps/:app", async (req) => disconnectApp(actorOf(req), appParam(req)));
  app.post("/api/apps/:app/import-contacts", { config: { rateLimit: { max: 4, timeWindow: "5 minutes" } } }, async (req) => importContactsFromApp(actorOf(req), appParam(req)));
  app.post("/api/apps/:app/export-tasks", { config: { rateLimit: { max: 4, timeWindow: "5 minutes" } } }, async (req) => exportTasksToApp(actorOf(req), appParam(req)));
  app.post("/api/apps/:app/push-contact", async (req) => {
    const { contactId } = z.object({ contactId: z.string().uuid() }).parse(req.body);
    return pushContactToApp(actorOf(req), appParam(req), contactId);
  });
  app.post("/api/apps/salesforce/authorize", async (req) => ({ url: await startSalesforce(actorOf(req)) }));
  app.get("/api/oauth/salesforce/callback", async (req, reply) => {
    const q = req.query as { code?: string; state?: string; error_description?: string; error?: string };
    const back = new URL("/integrations", config().APP_BASE_URL);
    try {
      if (!q.code || !q.state) throw new Error(q.error_description ?? q.error ?? "Autorisation annulée");
      await completeSalesforce(q.code, q.state);
      back.searchParams.set("connected", "salesforce");
    } catch (e) {
      back.searchParams.set("error", (e as Error).message);
    }
    return reply.redirect(back.toString());
  });
}
