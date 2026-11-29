import { NextResponse } from "next/server";
import * as z from "zod/v4";
import { guard } from "@/lib/server/guard";
import { mailConfigured, sendMail } from "@/lib/server/mail";

const Body = z.object({ to: z.email(), subject: z.string().min(1).max(300), body: z.string().min(1).max(20_000) });

export async function POST(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Email invalide." }, { status: 400 });
  // sans boîte configurée, l'envoi est simulé (démo)
  if (!mailConfigured()) return NextResponse.json({ sent: false, simulated: true });
  try {
    const id = await sendMail(parsed.data.to, parsed.data.subject, parsed.data.body);
    return NextResponse.json({ sent: true, id });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Envoi impossible (SMTP)." }, { status: 502 });
  }
}
