import { NextResponse } from "next/server";
import { guard } from "@/lib/server/guard";
import { fetchInbox, mailConfigured } from "@/lib/server/mail";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  if (!mailConfigured()) return NextResponse.json({ emails: [], configured: false });
  try {
    return NextResponse.json({ emails: await fetchInbox(), configured: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Connexion à la boîte mail impossible : vérifiez l'hôte IMAP, l'identifiant et le mot de passe.", configured: true }, { status: 502 });
  }
}
