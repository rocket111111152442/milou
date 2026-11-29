import { NextResponse } from "next/server";
import { hasAI } from "@/lib/server/claude";
import { mailConfigured } from "@/lib/server/mail";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ ai: hasAI(), mail: mailConfigured(), mailUser: mailConfigured() ? process.env.MAIL_USER : null, locked: !!process.env.APP_ACCESS_CODE });
}
