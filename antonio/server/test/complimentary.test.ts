import { afterAll, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { closeDb } from "../src/db/client.js";
import { resetConfigForTests } from "../src/config.js";
import { assertPlanUsage, effectiveSubscription, paidOffer, redeemComplimentaryCode, refreshSubscription, subscriptionFor } from "../src/billing/service.js";
import { makeUser } from "./helpers.js";

afterAll(async () => { await closeDb(); });

describe("Offre offerte par code", () => {
  it("refuse un code inconnu", async () => {
    const actor = await makeUser();
    await expect(redeemComplimentaryCode(actor.userId, "nimportequoi")).rejects.toMatchObject({ code: "invalid_code" });
    expect((await subscriptionFor(actor.userId))?.complimentaryPlan ?? null).toBeNull();
  });
  it("donne l'offre la plus chère, que Stripe ne peut pas écraser, avec la voix", async () => {
    const actor = await makeUser();
    expect(await redeemComplimentaryCode(actor.userId, "  PaffPaffOuiOuiPaff ")).toEqual({ ok: true, plan: "business" });
    const sub = { id: `sub_c_${actor.userId}`, status: "canceled", customer: "cus_c", created: 1, cancel_at_period_end: false, metadata: { waverti_user_id: actor.userId, waverti_plan: "essentiel" }, items: { data: [] } } as unknown as Stripe.Subscription;
    await refreshSubscription(sub.id, { subscriptions: { retrieve: vi.fn(async () => sub) } } as unknown as Stripe);
    const row = (await subscriptionFor(actor.userId))!;
    expect(row.status).toBe("canceled");
    expect(effectiveSubscription(row)).toMatchObject({ plan: "business", status: "active" });
    expect((await paidOffer(actor.userId)).id).toBe("business");
    process.env.BILLING_ENABLED = "true"; process.env.STRIPE_SECRET_KEY = "sk_test_fixture"; process.env.STRIPE_WEBHOOK_SECRET = "whsec_fixture"; resetConfigForTests();
    try { await expect(assertPlanUsage(actor.userId, "voice")).resolves.toBeUndefined(); }
    finally { delete process.env.BILLING_ENABLED; delete process.env.STRIPE_SECRET_KEY; delete process.env.STRIPE_WEBHOOK_SECRET; resetConfigForTests(); }
  });
});
