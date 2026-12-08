import "server-only";
import { eq } from "drizzle-orm";
import { crmStorageConfigured } from "@/config/env";
import { getDb, schema } from "@/lib/db";
import type { Profile } from "@/lib/ai/tools";
import type { ChatSessionState } from "@/lib/ai/store";
import { log } from "@/lib/log";
import { leadInput } from "./lead-input";
import { createLead, mergeCriteria, summaryLine } from "./leads";

/** Assistant profile (snake_case) → CRM criteria. */
export function criteriaFrom(p: Profile) {
  return {
    intent: p.intent ?? undefined,
    propertyTypes: p.property_types ?? undefined,
    zones: p.zones ?? undefined,
    budgetMin: p.budget_min ?? null,
    budgetMax: p.budget_max ?? null,
    currency: p.currency ?? null,
    paymentMethod: p.payment_method ?? null,
    usage: p.usage ?? null,
    timeline: p.timeline ?? null,
    bedrooms: p.bedrooms ?? null,
    mustHaves: p.must_haves ?? undefined,
    visitPreference: p.visit_preference ?? null,
    availability: p.availability ?? null,
    titleDeslindado: p.title_deslindado ?? null,
    hasMortgage: p.has_mortgage ?? null,
    expectedPrice: p.expected_price ?? null,
    guests: p.guests ?? null,
    dates: p.dates ?? null,
    multipleUnits: p.multiple_units ?? null,
    deliveryStage: p.delivery_stage ?? null,
    bathrooms: p.bathrooms ?? null,
    parking: p.parking ?? null,
    locationPref: p.location_pref ?? null,
    floorPref: p.floor_pref ?? null,
    propertySize: p.property_size ?? null,
    residential: p.residential ?? null,
    setting: p.setting ?? null,
    seaView: p.sea_view ?? null,
    pool: p.pool ?? null,
    financingType: p.financing_type ?? null,
    contactTime: p.contact_time ?? null,
    contactChannel: p.contact_channel ?? null,
  };
}

function profileLead(state: ChatSessionState) {
  const p = state.profile;
  const details = [
    p.property_size ? `Tamaño: ${p.property_size}` : null,
    p.contact_channel || p.contact_time ? `Contactar: ${[p.contact_channel, p.contact_time ? `en la ${p.contact_time.toLowerCase()}` : null].filter(Boolean).join(", ")}` : null,
    p.usage ? `Uso: ${p.usage}` : null,
    p.must_haves?.length ? `Requisitos: ${p.must_haves.join(", ")}` : null,
  ].filter(Boolean);
  const parsed = leadInput.safeParse({
    kind: "chat_profile",
    fullName: p.full_name ?? "",
    email: p.email ?? null,
    phone: p.whatsapp ?? null,
    country: p.country ?? null,
    city: p.city ?? null,
    language: state.lang === "en" ? "en" : "es",
    howFound: p.how_found ?? null,
    criteria: criteriaFrom(p),
    consent: true,
  });
  if (!parsed.success) return null;
  const summary = [
    `Perfil recogido por Realty (asistente web) · ${summaryLine(parsed.data, "tibio").split(" · Nivel")[0]}`,
    ...details,
    "Canal: Web (chat)",
  ].join("\n");
  return { ...parsed.data, summary };
}

/**
 * Elvyn's rule: the assistant builds a client profile with the data it collects. As soon as the
 * visitor has given a name and a WhatsApp/phone or email in the chat (the chat's privacy notice
 * covers this use), the prospect is created in the CRM; later turns keep the profile up to date.
 * Never throws: the conversation must not break because of the CRM.
 */
export async function syncChatProfile(state: ChatSessionState): Promise<boolean> {
  try {
    if (!crmStorageConfigured()) return false;
    const input = profileLead(state);
    if (!input) return Boolean(state.contactId);
    const db = await getDb();
    if (!state.contactId) {
      const r = await createLead(input, { chatSessionId: state.id });
      state.contactId = r.contactId;
      return true;
    }
    const [c] = await db.select().from(schema.contacts).where(eq(schema.contacts.id, state.contactId));
    if (!c) return false;
    const criteria = mergeCriteria(c.criteria ?? {}, input.criteria);
    const patch = {
      fullName: c.fullName || input.fullName,
      email: c.email ?? input.email,
      phone: c.phone ?? input.phone,
      country: c.country ?? input.country,
      city: c.city ?? input.city,
      criteria,
    };
    const changed = JSON.stringify([c.fullName, c.email, c.phone, c.country, c.city, c.criteria]) !== JSON.stringify([patch.fullName, patch.email, patch.phone, patch.country, patch.city, criteria]);
    if (changed) {
      const now = new Date();
      await db.update(schema.contacts).set({ ...patch, summary: input.summary, lastActivityAt: now, updatedAt: now }).where(eq(schema.contacts.id, c.id));
      await db.insert(schema.activities).values({ contactId: c.id, kind: "chat_profile_updated", data: { chatSessionId: state.id } });
    }
    return true;
  } catch (err) {
    log.error("chat.profile_sync_failed", { reason: (err as Error).message.slice(0, 120) });
    return Boolean(state.contactId);
  }
}
