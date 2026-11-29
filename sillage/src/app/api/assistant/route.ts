import { NextResponse } from "next/server";
import * as z from "zod/v4";
import { runAssistant } from "@/lib/server/agent";
import { describeError, hasAI } from "@/lib/server/claude";
import { demoAssistant } from "@/lib/server/demo";
import { guard, SnapshotZ } from "@/lib/server/guard";
import type { Snapshot } from "@/lib/types";

export const maxDuration = 60;

const Body = z.object({
  text: z.string().min(1).max(2000),
  snapshot: SnapshotZ,
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) })).max(20).default([]),
});

export async function POST(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const { text, snapshot, history } = parsed.data;
  if (!hasAI()) return NextResponse.json(demoAssistant(snapshot as Snapshot, text));
  try {
    return NextResponse.json(await runAssistant(snapshot as Snapshot, text, history));
  } catch (e) {
    console.error(e);
    // si l'IA tombe, on garde au moins la compréhension simple
    const r = demoAssistant(snapshot as Snapshot, text);
    return NextResponse.json({ ...r, warning: describeError(e) });
  }
}
