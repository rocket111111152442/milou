import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-guard";
import { getStripe } from "@/lib/orders";

export const dynamic = "force-dynamic";

/** Diagnostic Stripe (admin) : état du compte et moyens de paiement actifs, sans exposer de clé. */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  const stripe = getStripe();
  const key = process.env.STRIPE_SECRET_KEY || "";
  if (!stripe) return NextResponse.json({ ok: false, error: "STRIPE_SECRET_KEY absente" });
  const out: Record<string, unknown> = { mode: key.startsWith("sk_live") || key.startsWith("rk_live") ? "live" : "test" };
  try {
    const a = await stripe.accounts.retrieveCurrent();
    out.compte = {
      id: a.id,
      pays: a.country,
      devise: a.default_currency,
      paiements_actives: a.charges_enabled,
      virements_actives: a.payouts_enabled,
      formulaire_complete: a.details_submitted,
      capacites: a.capabilities,
      a_fournir_maintenant: a.requirements?.currently_due,
      en_retard: a.requirements?.past_due,
      en_verification: a.requirements?.pending_verification,
      motif_blocage: a.requirements?.disabled_reason,
    };
  } catch (e) {
    out.compte_erreur = e instanceof Error ? e.message : String(e);
  }
  try {
    const cfgs = await stripe.paymentMethodConfigurations.list({ limit: 10 });
    out.configurations_moyens_paiement = cfgs.data.map((c) => ({
      id: c.id,
      nom: c.name,
      par_defaut: c.is_default,
      active: c.active,
      carte: c.card?.display_preference,
      carte_disponible: c.card?.available,
    }));
  } catch (e) {
    out.configurations_erreur = e instanceof Error ? e.message : String(e);
  }
  return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
}
