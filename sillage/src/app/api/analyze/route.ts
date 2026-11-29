import { NextResponse } from "next/server";
import * as z from "zod/v4";
import { analyzeEmail } from "@/lib/server/analyze";
import { describeError, hasAI } from "@/lib/server/claude";
import { demoAnalyze } from "@/lib/server/demo";
import { EmailZ, guard, SnapshotZ } from "@/lib/server/guard";
import type { Email, Snapshot } from "@/lib/types";

export const maxDuration = 60;

const Body = z.object({ snapshot: SnapshotZ, email: EmailZ });

export async function POST(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const s = parsed.data.snapshot as Snapshot, m = parsed.data.email as Email;
  if (!hasAI()) return NextResponse.json(demoAnalyze(s, m));
  try {
    return NextResponse.json(await analyzeEmail(s, m));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ ...demoAnalyze(s, m), error: describeError(e) });
  }
}
