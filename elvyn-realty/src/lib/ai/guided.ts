import "server-only";
import { env } from "@/config/env";
import type { Lang } from "@/i18n/config";
import { syncChatProfile } from "@/lib/crm/chat-profile";
import { getInventory } from "@/lib/catalog/service";
import {
  ack,
  doneText,
  emailFrom,
  funnelState,
  parseAnswer,
  pendingStep,
  phoneFrom,
  question,
  typeGroup,
  type Answer,
  type FLang,
  type FunnelState,
  type StepKey,
} from "./funnel";
import { ensureCards, executeTool, visitorLang, type Profile, type ToolContext } from "./tools";
import { recordUsage } from "./usage";
import { saveTurn, type ChatSessionState } from "./store";
import type { PageContext, TurnResult } from "./agent";

/** How many times a question may be asked without an answer before the questionnaire moves on. */
const MAX_ASKED = 2;

function setFunnel(p: Profile, patch: Partial<FunnelState>) {
  (p as { funnel?: FunnelState }).funnel = { ...funnelState(p), ...patch };
}

export function applyAnswer(p: Profile, step: StepKey, ans: NonNullable<Answer>) {
  const f = funnelState(p);
  if (ans.skip) setFunnel(p, { skipped: [...new Set([...(f.skipped ?? []), step])] });
  for (const [k, v] of Object.entries(ans.set)) {
    if (k === "__next_action") setFunnel(p, { next_action: v as "visit" | "info" });
    else if (k === "__currency") setFunnel(p, { cur: v as "USD" | "DOP" });
    else (p as Record<string, unknown>)[k] = v;
  }
}

/** Language of the visitor: detected from what they write, remembered for short answers ("2", "Sí"). */
export function funnelLang(p: Profile, userText: string, pageLang: Lang): FLang {
  const detected = visitorLang(userText, "none" as Lang) as string;
  if (detected === "es" || detected === "en" || detected === "fr") {
    if (funnelState(p).lang !== detected) setFunnel(p, { lang: detected });
    return detected;
  }
  const known = funnelState(p).lang;
  return known === "es" || known === "en" || known === "fr" ? known : pageLang;
}

const TYPES_FOR_SEARCH: Record<string, string[]> = { apartment: ["apartment", "penthouse"], villa: ["villa", "house"], land: ["land", "farm"], commercial: ["commercial", "office", "building"] };

function searchInputFrom(p: Profile) {
  const g = typeGroup(p);
  const keywords = [
    p.pool === "Sí" ? "piscina" : null,
    p.location_pref === "Con vista al mar" || p.sea_view === "Con vista al mar" ? "vista al mar" : null,
    p.location_pref === "Frente al mar" ? "frente al mar" : null,
  ].filter(Boolean);
  const zone = p.zones?.[0];
  return {
    operation: p.intent === "rent" ? "rent" : "sale",
    property_types: g && g !== "other" ? TYPES_FOR_SEARCH[g] : (p.property_types ?? null),
    location: zone && zone !== "Indiferente" ? zone : null,
    budget_min: p.budget_min ?? null,
    budget_max: p.budget_max ?? null,
    currency: p.currency === "DOP" ? "DOP" : "USD",
    bedrooms_min: g === "apartment" || g === "villa" ? (p.bedrooms ?? null) : null,
    bathrooms_min: g === "apartment" || g === "villa" ? (p.bathrooms ?? null) : null,
    condition: p.delivery_stage === "Lista para entregar" ? "ready" : p.delivery_stage === "En construcción" ? "construction" : "any",
    keywords: keywords.length ? keywords.join(" ") : null,
    sort: "price_asc",
    limit: 3,
  };
}

/** The "show" step: a real catalogue search with every answer, shown as cards. */
async function showBlock(ctx: ToolContext, lang: FLang): Promise<string> {
  const p = ctx.profile;
  ctx.listingsAllowed = true;
  let total = 0;
  try {
    const r = JSON.parse((await executeTool("search_properties", searchInputFrom(p), ctx)).content) as { total_matches?: number; error?: string };
    total = r.total_matches ?? 0;
  } catch {
    total = 0;
  }
  await ensureCards(ctx, "-");
  setFunnel(p, { shown: true, slugs: ctx.cards.map((c) => c.slug) });
  if (!ctx.cards.length) setFunnel(p, { skipped: [...new Set([...(funnelState(p).skipped ?? []), "next_action"])] });
  const network = {
    es: "Elvyn trabaja con una red de colegas en todo el país y buscará opciones para usted.",
    en: "Elvyn works with a network of agents across the country and will look for options for you.",
    fr: "Elvyn travaille avec un réseau d'agents dans tout le pays et cherchera des options pour vous.",
  }[lang];
  if (total > 0)
    return {
      es: "Según sus criterios, estas son las opciones que tenemos disponibles (Elvyn confirma precio y disponibilidad):",
      en: "Based on your criteria, these are the options we have available (Elvyn confirms price and availability):",
      fr: "Selon vos critères, voici les options disponibles (Elvyn confirme le prix et la disponibilité) :",
    }[lang];
  if (ctx.cards.length)
    return {
      es: `En este momento no tenemos publicada una propiedad que cumpla todos sus criterios. ${network} Mientras tanto, estas son las opciones más cercanas:`,
      en: `We don't have a published property that meets all your criteria right now. ${network} Meanwhile, these are the closest options:`,
      fr: `Nous n'avons pas actuellement de bien publié qui réponde à tous vos critères. ${network} En attendant, voici les options les plus proches :`,
    }[lang];
  return {
    es: `En este momento no tenemos publicada una propiedad con esas características. ${network}`,
    en: `We don't have a published property with those features right now. ${network}`,
    fr: `Nous n'avons pas actuellement de bien publié avec ces caractéristiques. ${network}`,
  }[lang];
}

async function visitHandoff(ctx: ToolContext) {
  const p = ctx.profile;
  const slugs = funnelState(p).slugs ?? [];
  const inv = await getInventory().catch(() => []);
  const titles = slugs.map((s) => inv.find((l) => l.slug === s)?.title ?? s);
  const fmt = (v: unknown) => (Array.isArray(v) ? v.join("/") : v ? String(v) : "no indicado");
  const money = (n?: number | null) => (n ? `${p.currency ?? "USD"} ${n.toLocaleString("en-US")}` : null);
  ctx.handoff = {
    reason: "visit",
    summary: [
      fmt(p.full_name),
      fmt(p.whatsapp ?? p.email),
      p.intent === "rent" ? "Alquiler" : "Compra",
      `${fmt(p.property_types)} en ${fmt(p.zones)}`,
      [money(p.budget_min), money(p.budget_max)].filter(Boolean).join(" – ") || "Presupuesto no indicado",
      fmt(p.payment_method),
      titles.length ? `Propiedades mostradas: ${titles.join(" | ")}` : "Sin propiedad concreta",
      `Contacto preferido: ${fmt(p.contact_channel)}`,
      "Próximo paso: coordinar cita",
    ].join(" · "),
    nextStep: "Coordinar cita",
    includeVisitForm: true,
    propertySlug: slugs.length === 1 ? slugs[0] : null,
    status: "proposed",
  };
}

/**
 * Moves the questionnaire forward: runs the search when its turn comes, closes with Elvyn's
 * thank-you message, or returns the next question (one at a time) with its buttons.
 */
export async function continueFunnel(ctx: ToolContext, lang: FLang): Promise<{ text: string; options: string[] }> {
  const p = ctx.profile;
  const parts: string[] = [];
  for (let guard = 0; guard < 6; guard++) {
    const step = pendingStep(p);
    if (!step) break;
    if (step === "show") {
      parts.push(await showBlock(ctx, lang));
      continue;
    }
    if (step === "done") {
      setFunnel(p, { done: true });
      if (funnelState(p).next_action === "visit") await visitHandoff(ctx);
      parts.push(doneText(p, lang));
      break;
    }
    const q = question(step, p, lang);
    const asked = funnelState(p).asked ?? {};
    setFunnel(p, { asked: { ...asked, [step]: (asked[step] ?? 0) + 1 } });
    parts.push(`**${q.text}**`);
    return { text: parts.join("\n\n"), options: q.options };
  }
  return { text: parts.join("\n\n"), options: [] };
}

/** Removes the questions the model asked itself: the questionnaire asks one question at a time. */
export function stripQuestions(text: string): string {
  return text
    .split(/\n/)
    .map((line) =>
      line
        .split(/(?<=[.!?…])\s+/)
        .filter((s) => !s.includes("?"))
        .join(" "),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * After an AI reply (free text from the visitor): keep what they gave, then append the next question
 * of the questionnaire, so the order Elvyn asked for is kept whatever the visitor writes.
 */
export async function applyFunnel(text: string, ctx: ToolContext, before: Profile, userText: string, lang: FLang): Promise<{ text: string; options: string[] }> {
  const p = ctx.profile;
  if (funnelState(p).done && !pendingStep(p)) return { text, options: [] };
  const pending = pendingStep(before);
  // Safety nets: contact details and plain answers the model did not save.
  if (!p.whatsapp) {
    const ph = phoneFrom(userText);
    if (ph) p.whatsapp = ph;
  }
  if (!p.email) {
    const em = emailFrom(userText);
    if (em) p.email = em;
  }
  if (pending && pending === pendingStep(p)) {
    const ans = parseAnswer(pending, userText, p, lang);
    if (ans) applyAnswer(p, pending, ans);
    // Asked twice and not answered: the visitor does not want to answer it, move on.
    else if ((funnelState(p).asked?.[pending] ?? 0) >= MAX_ASKED && !["intent", "full_name", "whatsapp"].includes(pending))
      setFunnel(p, { skipped: [...new Set([...(funnelState(p).skipped ?? []), pending])] });
  }
  if (ctx.cards.length) setFunnel(p, { shown: true, slugs: ctx.cards.map((c) => c.slug) });
  const next = await continueFunnel(ctx, lang);
  if (!next.text) return { text, options: [] };
  const body = stripQuestions(text);
  return { text: body ? `${body}\n\n${next.text}` : next.text, options: next.options };
}

/**
 * A plain answer to the pending question (a button, a name, a number, an email…) is handled by the
 * site itself, without the AI: instant, free, and exactly in Elvyn's order. Anything else → null.
 */
export async function scriptedTurn(state: ChatSessionState, userText: string, lang: Lang, page: PageContext): Promise<TurnResult | null> {
  const p: Profile = structuredClone(state.profile);
  if (!p.intent && page.type === "listing") return null;
  const step = pendingStep(p);
  if (!step || step === "show" || step === "done" || step === "free") return null;
  const flang = funnelLang(p, userText, lang);
  const ans = parseAnswer(step, userText, p, flang);
  if (!ans) return null;
  applyAnswer(p, step, ans);

  const ctx: ToolContext = {
    lang,
    pageSlug: page.type === "listing" ? (page.slug ?? null) : null,
    profile: p,
    seenSlugs: new Set(state.seenSlugs),
    seenBefore: new Set(state.seenSlugs),
    handoff: state.handoff,
    cards: [],
    executed: new Map(),
    replyLang: flang,
  };
  const intro =
    step === "next_action" && funnelState(p).next_action === "info"
      ? { es: "Perfecto, Elvyn le enviará más información sobre estas propiedades.", en: "Perfect, Elvyn will send you more information about these properties.", fr: "Parfait, Elvyn vous enverra plus d'informations sur ces biens." }[flang]
      : ack(step, p, flang);
  const next = await continueFunnel(ctx, flang);
  // The closing message stands on its own (no "Perfecto." before the thank-you).
  const text = [funnelState(p).done && step !== "next_action" ? null : intro, next.text].filter(Boolean).join("\n\n");

  // Elvyn's rule: name + phone/email → client profile in the CRM, kept up to date.
  const sync = { ...state, profile: p };
  await syncChatProfile(sync);
  state.contactId = sync.contactId;

  const handoffNew = ctx.handoff?.status === "proposed" && JSON.stringify(ctx.handoff) !== JSON.stringify(state.handoff);
  const display = { text, cards: ctx.cards, handoff: handoffNew ? ctx.handoff : null, options: next.options };
  const openai = env.ai.provider === "openai";
  const user = openai ? { role: "user", content: userText } : { role: "user", content: [{ type: "text", text: userText }] };
  const assistant = openai ? { role: "assistant", content: text } : { role: "assistant", content: [{ type: "text", text }] };
  state.profile = p;
  state.seenSlugs = [...ctx.seenSlugs];
  state.handoff = ctx.handoff;
  if (ctx.pageSlug) state.propertySlug = ctx.pageSlug;
  await saveTurn(state, [
    { role: "user", content: openai ? user : user.content, display: { text: userText } },
    { role: "assistant", content: openai ? assistant : assistant.content, display },
  ]);
  await recordUsage(state.id, "questionnaire", {}, "turn").catch(() => undefined);
  return { mode: "ok", text, cards: ctx.cards, handoff: display.handoff, options: next.options };
}
