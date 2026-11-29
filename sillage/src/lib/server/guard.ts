import "server-only";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import * as z from "zod/v4";

/** Si APP_ACCESS_CODE est défini, chaque appel doit le présenter (en-tête x-access-code). */
export function guard(req: Request) {
  const code = process.env.APP_ACCESS_CODE;
  if (!code) return null;
  const got = req.headers.get("x-access-code") ?? "";
  const a = Buffer.from(got), b = Buffer.from(code);
  if (a.length === b.length && timingSafeEqual(a, b)) return null;
  return NextResponse.json({ error: "Code d'accès requis.", needCode: true }, { status: 401 });
}

const Interaction = z.object({ id: z.string(), at: z.string(), kind: z.enum(["email_in", "email_out", "call", "meeting", "note"]), summary: z.string(), auto: z.boolean().optional() });
const Client = z.object({
  id: z.string(), firstName: z.string(), lastName: z.string(), company: z.string().optional(), role: z.string().optional(), email: z.string().optional(), phone: z.string().optional(), address: z.string().optional(),
  needs: z.array(z.string()), tags: z.array(z.string()), createdAt: z.string(), createdBy: z.enum(["ia", "manuel"]), history: z.array(Interaction),
});
const Event = z.object({ id: z.string(), title: z.string(), start: z.string(), end: z.string(), clientId: z.string().optional(), location: z.string().optional(), auto: z.boolean().optional() });
const Category = z.enum(["demande_rdv", "confirmation", "question_simple", "information", "demande_devis", "reclamation", "commande", "autre"]);
export const EmailZ = z.object({
  id: z.string(), from: z.object({ name: z.string(), email: z.string() }), to: z.string().optional(), subject: z.string(), body: z.string().max(60_000), receivedAt: z.string(),
  status: z.enum(["nouveau", "analysé", "répondu_auto", "à_valider", "ignoré"]), clientId: z.string().optional(), analysis: z.any().optional(),
});
export const SnapshotZ = z.object({
  now: z.string(), tz: z.string(),
  owner: z.object({ name: z.string(), company: z.string() }),
  clients: z.array(Client).max(5000), events: z.array(Event).max(5000), emails: z.array(EmailZ).max(500),
  rules: z.object({ autoSend: z.boolean(), categories: z.array(Category), minConfidence: z.number(), workStart: z.number(), workEnd: z.number(), meetingMinutes: z.number(), undoSeconds: z.number(), signature: z.string() }),
});
