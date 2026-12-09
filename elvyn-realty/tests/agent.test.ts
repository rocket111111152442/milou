import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { runTurn } from "@/lib/ai/agent";
import { createSession, loadSession, loadTranscript } from "@/lib/ai/store";
import { TOOL_DEFINITIONS, executeTool, ensureHandoff, ensureCards } from "@/lib/ai/tools";
import { loadDemoDetails } from "@/lib/catalog/demo";
import { getDb, schema } from "@/lib/db";
import { reply, scripted, text, tool, lastToolResult } from "./helpers/fake-model";

let sessionId: string;
beforeEach(async () => {
  sessionId = randomUUID();
  await createSession(sessionId, "es");
});
const state = async () => (await loadSession(sessionId))!;

describe("conversational search", () => {
  it("searches the real catalogue in Spanish and shows cards with real data", async () => {
    const m = scripted([
      () => reply([tool("update_prospect_profile", { intent: "buy", property_types: ["apartment"], zones: ["Cabrera"], budget_max: 180000, currency: "USD" }), tool("search_properties", { operation: "sale", property_types: ["apartment"], location: null, budget_min: null, budget_max: 180000, currency: "USD", bedrooms_min: 2, bathrooms_min: null, condition: "any", keywords: null, sort: "recent", limit: 3 })]),
      (p) => {
        const res = lastToolResult(p).content as unknown as { listings: { slug: string }[]; total_matches: number };
        // tool results come back in the same user message
        expect(Array.isArray((p.messages[p.messages.length - 1].content as unknown[]))).toBe(true);
        const slugs = (JSON.parse(((p.messages[p.messages.length - 1].content as { content: string }[])[1]).content) as { listings: { slug: string }[] }).listings.map((l) => l.slug);
        void res;
        return reply([tool("show_properties", { items: slugs.slice(0, 2).map((s) => ({ slug: s, reason: "2 hab. en Cabrera dentro del presupuesto" })) })]);
      },
      () => reply([text("Encontré estas opciones en Cabrera. ¿Quieres que coordine una visita?")]),
    ]);
    const r = await runTurn(await state(), "Busco un apartamento de dos habitaciones en la costa norte, presupuesto 180.000 dólares", "es", { type: "other" }, m.fn);
    expect(r.mode).toBe("ok");
    expect(r.cards.length).toBeGreaterThan(0);
    const inv = await loadDemoDetails();
    for (const c of r.cards) {
      const real = inv.find((l) => l.slug === c.slug)!;
      expect(real).toBeTruthy();
      expect(c.title).toBe(real.title);
      expect(c.url).toBe(`/propiedad/${real.slug}`);
      expect((real.usd.sale ?? real.price.sale?.amount ?? 0) <= 180000).toBe(true);
      expect(real.bedrooms ?? 0).toBeGreaterThanOrEqual(2);
    }
    // system prompt is cached and the page context is a mid-conversation system message
    expect(m.calls[0].system).toMatchObject([{ cache_control: { type: "ephemeral" } }]);
    expect(m.calls[0].messages[1].role).toBe("system");
    expect((await state()).profile).toMatchObject({ intent: "buy", zones: ["Cabrera"], budget_max: 180000 });
  });

  it("works in English and keeps the transcript append-only", async () => {
    const m1 = scripted([() => reply([tool("search_properties", { operation: "sale", property_types: ["villa"], location: null, budget_min: null, budget_max: null, currency: "USD", bedrooms_min: null, bathrooms_min: null, condition: "any", keywords: null, sort: "price_asc", limit: 2 })]), () => reply([text("Here are some villas.")])]);
    await runTurn(await state(), "Show me villas", "en", { type: "other" }, m1.fn);
    const before = await loadTranscript(sessionId);
    const m2 = scripted([(p) => {
      // history replayed verbatim, then the new user message
      expect(JSON.stringify(p.messages.slice(0, before.length))).toBe(JSON.stringify(before.map((x) => ({ role: x.role, content: x.content }))));
      return reply([text("Sure.")]);
    }]);
    const r = await runTurn(await state(), "Cheaper please", "en", { type: "other" }, m2.fn);
    expect(r.text).toMatch(/^Sure\./);
    const after = await loadTranscript(sessionId);
    expect(after.slice(0, before.length)).toEqual(before);
  });

  it("answers about the property being viewed without asking for its reference", async () => {
    const inv = await loadDemoDetails();
    const page = inv.find((l) => l.amenities.length > 0)!;
    const m = scripted([
      (p) => {
        expect(JSON.stringify(p.messages[1].content)).toContain(page.slug);
        return reply([tool("get_property", { slug_or_ref: page.slug })]);
      },
      (p) => {
        const r = lastToolResult(p).content as { found: boolean; title: string; amenities: string[] };
        expect(r.found).toBe(true);
        expect(r.title).toBe(page.title);
        return reply([text(`Tiene: ${r.amenities.slice(0, 2).join(", ")}.`)]);
      },
    ]);
    const r = await runTurn(await state(), "¿Qué amenidades tiene?", "es", { type: "listing", slug: page.slug, title: page.title }, m.fn);
    expect(r.text).toContain(page.amenities[0]);
  });

  it("reports no results with concrete ways to broaden", async () => {
    const m = scripted([
      () => reply([tool("search_properties", { operation: "sale", property_types: ["penthouse"], location: "Cabrera", budget_min: null, budget_max: 5000, currency: "USD", bedrooms_min: 5, bathrooms_min: null, condition: "any", keywords: null, sort: "recent", limit: 3 })]),
      (p) => {
        const r = lastToolResult(p).content as { total_matches: number; broader_options: { change: string; matches: number }[] };
        expect(r.total_matches).toBe(0);
        expect(r.broader_options.map((o) => o.change)).toEqual(expect.arrayContaining(["budget_max +20%", "any location"]));
        return reply([text("No encontré nada exacto. ¿Amplío el presupuesto?")]);
      },
    ]);
    expect((await runTurn(await state(), "penthouse 5 hab por 5000", "es", { type: "other" }, m.fn)).cards).toEqual([]);
  });

  it("refuses to show listings that no tool returned (no invented properties)", async () => {
    const m = scripted([() => reply([tool("show_properties", { items: [{ slug: "villa-inventada-999", reason: "x" }] })]), (p) => {
      expect(lastToolResult(p).is_error).toBe(true);
      return reply([text("Déjame buscar primero.")]);
    }]);
    const r = await runTurn(await state(), "muéstrame algo", "es", { type: "other" }, m.fn);
    expect(r.cards).toEqual([]);
  });

  it("lets the visitor correct a previous answer", async () => {
    const m1 = scripted([() => reply([tool("update_prospect_profile", { budget_max: 150000, zones: ["Nagua"] })]), () => reply([text("Ok")])]);
    await runTurn(await state(), "150k en Nagua", "es", { type: "other" }, m1.fn);
    const m2 = scripted([() => reply([tool("update_prospect_profile", { budget_max: 200000, zones: null })]), (p) => {
      expect((lastToolResult(p).content as { profile: Record<string, unknown> }).profile).toMatchObject({ budget_max: 200000, zones: ["Nagua"] });
      return reply([text("Corregido")]);
    }]);
    await runTurn(await state(), "perdón, son 200k", "es", { type: "other" }, m2.fn);
    expect((await state()).profile).toMatchObject({ budget_max: 200000, zones: ["Nagua"] });
  });
});

describe("hand-off, visits and safety", () => {
  it("proposes a hand-off card but stores nothing in the CRM until the visitor sends it", async () => {
    const db = await getDb();
    const before = (await db.select().from(schema.contacts)).length;
    const m = scripted([() => reply([tool("update_prospect_profile", { full_name: "Luis Gómez", whatsapp: "+1 917 555 0101", intent: "buy" }), tool("propose_handoff", { reason: "visit", summary: "Luis Gómez · +19175550101 · EE. UU. · Compra", next_step: "Coordinar visita", include_visit_form: true, property_slug: null })]), () => reply([text("Te comunico con Elvyn.")])]);
    const r = await runTurn(await state(), "Quiero visitar el sábado", "es", { type: "other" }, m.fn);
    expect(r.handoff).toMatchObject({ reason: "visit", includeVisitForm: true, status: "proposed" });
    expect((await db.select().from(schema.contacts)).length).toBe(before);
  });

  it("the hand-off endpoint creates the prospect and a pending visit after consent", async () => {
    const m = scripted([() => reply([tool("update_prospect_profile", { full_name: "Marta Ruiz", whatsapp: "+34 612 345 678", intent: "buy", zones: ["Cabrera"], budget_max: 250000, currency: "USD", timeline: "en 1 mes", payment_method: "contado" }), tool("propose_handoff", { reason: "visit", summary: "Marta", next_step: "Visita", include_visit_form: true, property_slug: null })]), () => reply([text("ok")])]);
    await runTurn(await state(), "Quiero visitar", "es", { type: "other" }, m.fn);
    const { POST } = await import("@/app/api/chat/handoff/route");
    const { NextRequest } = await import("next/server");
    const req = new NextRequest("http://localhost:3000/api/chat/handoff", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: `ea_chat=${sessionId}`, origin: "http://localhost:3000", host: "localhost:3000" },
      body: JSON.stringify({ fullName: "Marta Ruiz", phone: "+34 612 345 678", consent: true, visit: { type: "virtual", timezone: "Europe/Madrid", slots: ["2026-12-05T10:00"] } }),
    });
    const res = await POST(req);
    expect(await res.json()).toMatchObject({ ok: true, pendingConfirmation: true });
    const db = await getDb();
    const [c] = await db.select().from(schema.contacts).where(eq(schema.contacts.phone, "+34612345678"));
    expect(c.temperature).toBe("caliente");
    expect(c.priority).toBe(true); // budget ≥ US$150,000
    const [ap] = await db.select().from(schema.appointments).where(eq(schema.appointments.contactId, c.id));
    expect(ap.status).toBe("solicitada");
    expect((await state()).handoff?.status).toBe("sent");
    // a second click does not duplicate
    const again = await POST(new NextRequest(req.url, { method: "POST", headers: req.headers, body: JSON.stringify({ fullName: "Marta Ruiz", phone: "+34612345678", consent: true }) }));
    expect(await again.json()).toMatchObject({ ok: true, already: true });
  });

  it("finds features listed only in amenities, with English keywords (regression)", async () => {
    const ctx = { lang: "en" as const, pageSlug: null, profile: {}, seenSlugs: new Set<string>(), handoff: null, cards: [], executed: new Map() };
    const r = JSON.parse((await executeTool("search_properties", { operation: "sale", property_types: ["villa"], location: null, budget_min: null, budget_max: 400000, currency: "USD", bedrooms_min: null, bathrooms_min: null, condition: "any", keywords: "pool", sort: "recent", limit: 6 }, ctx)).content);
    expect(r.total_matches).toBeGreaterThanOrEqual(5);
  });

  it("shows the hand-off card for visit/human requests even if the model forgot (safety net)", () => {
    const mk = () => ({ lang: "es" as const, pageSlug: "lote-x-1", profile: { full_name: "Ana" }, seenSlugs: new Set<string>(), handoff: null, cards: [], executed: new Map() });
    const a = mk();
    ensureHandoff("Quiero visitarlo el sábado", a);
    expect(a.handoff).toMatchObject({ reason: "visit", includeVisitForm: true, propertySlug: "lote-x-1", status: "proposed" });
    const b = mk();
    ensureHandoff("I'd like to talk to a person", b);
    expect(b.handoff).toMatchObject({ reason: "human_request", includeVisitForm: false });
    const c = mk();
    ensureHandoff("¿Cuál es la forma de pago y qué tan cerca está de la playa?", c);
    expect(c.handoff).toBeNull();
  });

  it("attaches cards when the model describes search results without showing them", async () => {
    const inv = await loadDemoDetails();
    const ctx = { lang: "en" as const, pageSlug: null, profile: {}, seenSlugs: new Set<string>(), handoff: null, cards: [] as never[], executed: new Map(), lastSearch: inv.slice(0, 5).map((l) => l.slug) };
    await ensureCards(ctx, "Here are some options");
    expect((ctx.cards as { slug: string }[]).map((c) => c.slug)).toEqual(inv.slice(0, 3).map((l) => l.slug));
  });

  it("exposes no tool that can read prospects, notes or other conversations", async () => {
    const names = TOOL_DEFINITIONS.map((t) => t.name).sort();
    expect(names).toEqual(["get_property", "propose_handoff", "search_properties", "show_properties", "update_prospect_profile"]);
    const ctx = { lang: "es" as const, pageSlug: null, profile: {}, seenSlugs: new Set<string>(), handoff: null, cards: [], executed: new Map() };
    expect((await executeTool("list_contacts", {}, ctx)).isError).toBe(true);
    const bad = await executeTool("search_properties", { operation: "sale; DROP TABLE contacts" }, ctx);
    expect(bad.isError).toBe(true);
  });

  it("returns fallback mode (nothing saved) when the model API fails", async () => {
    const before = await loadTranscript(sessionId);
    const r = await runTurn(await state(), "hola", "es", { type: "other" }, async () => {
      throw new Error("503");
    });
    expect(r.mode).toBe("fallback");
    expect(await loadTranscript(sessionId)).toEqual(before);
  });

  it("handles a refusal with a contact message", async () => {
    const m = scripted([() => reply([], "refusal")]);
    const r = await runTurn(await state(), "…", "es", { type: "other" }, m.fn);
    expect(r.mode).toBe("refusal");
    expect(r.text).toContain("Elvyn");
  });

  it("stops tool loops: the last round forbids tools", async () => {
    const steps = Array.from({ length: 6 }, (_, i) => (p: any) =>
      i < 5 ? reply([tool("search_properties", { operation: "sale", property_types: null, location: `loop${i}`, budget_min: null, budget_max: null, currency: "USD", bedrooms_min: null, bathrooms_min: null, condition: "any", keywords: null, sort: "recent", limit: 1 })]) : (expect(p.tool_choice).toEqual({ type: "none" }), reply([text("Resumen final")])),
    );
    const m = scripted(steps);
    const r = await runTurn(await state(), "busca", "es", { type: "other" }, m.fn);
    expect(r.text).toMatch(/^Resumen final/);
    expect(m.calls).toHaveLength(6);
  });

  it("switches to fallback when the assistant tokens are spent", async () => {
    const db = await getDb();
    await db.insert(schema.aiUsage).values({ day: new Date().toISOString().slice(0, 10), model: "claude-opus-5-5", costUsd: 1000, outcome: "ok" });
    const r = await runTurn(await state(), "hola", "es", { type: "other" }, async () => {
      throw new Error("must not be called");
    });
    expect(r).toMatchObject({ mode: "fallback", reason: "credits_exhausted" });
    await db.delete(schema.aiUsage).where(eq(schema.aiUsage.costUsd, 1000));
  });
});

describe("false claim correction", () => {
  it("keeps honest sentences and removes claims in Spanish and English", async () => {
    const { correctFalseClaims } = await import("@/lib/ai/tools");
    const ctx = (lang: "es" | "en", status?: "proposed" | "sent") => ({ lang, pageSlug: null, profile: {}, seenSlugs: new Set<string>(), handoff: status ? ({ status } as never) : null, cards: [], executed: new Map() });
    // Honest wording is untouched
    for (const t of ["Elvyn confirmará la disponibilidad.", "Para que Elvyn confirme la visita, pulsa el botón de la tarjeta.", "Elvyn will confirm availability.", "La visita queda pendiente de confirmación cuando envíes la tarjeta."])
      expect(correctFalseClaims(t, ctx("es", "proposed"))).toBe(t);
    for (const t of ["Te dejé 4 opciones abajo.", "Te envié las fichas de las villas.", "I've sent you a few listings below."])
      expect(correctFalseClaims(t, ctx("es"))).toBe(t);
    // False claims are removed
    expect(correctFalseClaims("Ya te dejé la solicitud con Elvyn.", ctx("es", "proposed"))).not.toMatch(/dejé/);
    expect(correctFalseClaims("I've sent your request to Elvyn.", ctx("en", "proposed"))).not.toMatch(/I've sent/);
    expect(correctFalseClaims("Listo. Tu visita ha sido confirmada para el sábado. ¿Algo más?", ctx("es", "proposed"))).toMatch(/^Todavía no se ha enviado nada[\s\S]*¿Algo más\?$/);
    expect(correctFalseClaims("He enviado tu solicitud a Elvyn.", ctx("es", "proposed"))).not.toMatch(/He enviado/);
    expect(correctFalseClaims("I've booked your visit for Saturday.", ctx("en", "proposed"))).toMatch(/^Nothing has been sent yet/);
    expect(correctFalseClaims("Your viewing is now confirmed.", ctx("en", "proposed"))).not.toMatch(/confirmed\./);
    // When the card appears, the real next step is always added
    expect(correctFalseClaims("Ya preparé la solicitud para la primera villa.", ctx("es", "proposed"), true)).toMatch(/pulsa el botón de envío/);
    expect(correctFalseClaims("Ya preparé la solicitud para la primera villa.", ctx("es", "proposed"), false)).toBe("Ya preparé la solicitud para la primera villa.");
    // After the visitor really sent it, nothing changes
    expect(correctFalseClaims("He enviado tu solicitud a Elvyn.", ctx("es", "sent"))).toBe("He enviado tu solicitud a Elvyn.");
  });
});


describe("types from the visitor's words", () => {
  it("detects land-only requests", async () => {
    const { typesFromText } = await import("@/lib/ai/tools");
    expect(typesFromText("Do you have land for sale in Río San Juan?")).toEqual(["land"]);
    expect(typesFromText("Busco un solar en Cabrera")).toEqual(["land"]);
    expect(typesFromText("Busco una villa con terreno grande")).toBeUndefined();
    expect(typesFromText("Busco algo en Cabrera")).toBeUndefined();
  });
});

describe("visitor language and forced search", () => {
  it("detects the visitor's language and writes the site's sentences in it", async () => {
    const { visitorLang, correctFalseClaims, PROPERTY_TALK } = await import("@/lib/ai/tools");
    expect(visitorLang("Je voudrais visiter la villa samedi", "es")).toBe("fr");
    expect(visitorLang("Bonjour, je cherche une villa à Las Terrenas", "es")).toBe("fr");
    expect(visitorLang("Do you have land for sale near Río San Juan?", "es")).toBe("en");
    expect(visitorLang("Busco un apartamento en Punta Cana", "en")).toBe("es");
    expect(visitorLang("300000", "es")).toBe("es");
    const ctx = { lang: "es" as const, replyLang: "fr" as const, pageSlug: null, profile: {}, seenSlugs: new Set<string>(), handoff: { status: "proposed" } as never, cards: [], executed: new Map() };
    expect(correctFalseClaims("Parfait.", ctx, true)).toMatch(/appuie sur le bouton d'envoi/);
    expect(PROPERTY_TALK.test("Busco un apartamento en Punta Cana")).toBe(true);
    expect(PROPERTY_TALK.test("How does buying work for a foreigner?")).toBe(false);
  });
});

describe("Elvyn's guided questionnaire", () => {
  it("asks one question at a time in Elvyn's order, specific to each property type", async () => {
    const { sequence, question } = await import("@/lib/ai/funnel");
    expect(sequence({})).toEqual(["intent"]);
    expect(sequence({ intent: "buy", property_types: ["apartment"] })).toEqual([
      "intent", "full_name", "whatsapp", "email", "property_type",
      "stage", "city", "bedrooms", "bathrooms", "parking", "location_pref", "floor",
      "budget", "payment", "show", "next_action", "contact_time", "contact_channel", "done",
    ]);
    expect(sequence({ intent: "buy", property_types: ["land"], payment_method: "Financiamiento" })).toEqual([
      "intent", "full_name", "whatsapp", "email", "property_type",
      "city", "land_size", "sea_view", "setting", "residential",
      "budget", "payment", "financing_type", "show", "next_action", "contact_time", "contact_channel", "done",
    ]);
    expect(sequence({ intent: "buy", property_types: ["villa"] })).toContain("pool");
    expect(sequence({ intent: "buy", property_types: ["villa"] })).not.toContain("floor");
    // formal "usted", with buttons
    const q = question("budget", { intent: "buy", property_types: ["apartment"] }, "es");
    expect(q.options).toEqual(["US$45,000 – 99,999", "US$100,000 – 199,999", "US$200,000 o más", "Ver en pesos (RD$)"]);
    expect(question("stage", { property_types: ["apartment"] }, "es").text).toBe("¿Lo desea listo para entregar, en construcción o en plano?");
    expect(question("stage", { property_types: ["villa"] }, "es").text).toBe("¿La desea lista para entregar, en construcción o en plano?");
    expect(question("contact_time", {}, "es").options).toEqual(["En la mañana", "En la tarde"]);
    expect(question("contact_channel", {}, "es").options).toEqual(["WhatsApp", "Llamada telefónica", "Correo electrónico"]);
  });

  it("reads plain answers and leaves free text to the AI", async () => {
    const { parseAnswer, nameFrom } = await import("@/lib/ai/funnel");
    const apt = { intent: "buy" as const, property_types: ["apartment"], bedrooms: 3 };
    expect(parseAnswer("intent", "Comprar", {}, "es")).toEqual({ set: { intent: "buy" } });
    expect(nameFrom("Me llamo ana pérez")).toBe("Ana Pérez");
    expect(nameFrom("Quiero una villa")).toBeNull();
    expect(parseAnswer("whatsapp", "mi número es +1 809 555 0199", {}, "es")).toEqual({ set: { whatsapp: "+1 809 555 0199" } });
    expect(parseAnswer("email", "Prefiero no indicarlo", {}, "es")).toEqual({ set: {}, skip: true });
    expect(parseAnswer("email", "ana@example.com", {}, "es")).toEqual({ set: { email: "ana@example.com" } });
    expect(parseAnswer("bathrooms", "Uno por habitación", apt, "es")).toEqual({ set: { bathrooms: 3 } });
    expect(parseAnswer("parking", "2 o más", apt, "es")).toEqual({ set: { parking: 2 } });
    expect(parseAnswer("budget", "US$100,000 – 199,999", apt, "es")).toEqual({ set: { budget_min: 100000, budget_max: 199999, currency: "USD" } });
    expect(parseAnswer("budget", "hasta 120 mil dólares", apt, "es")).toEqual({ set: { budget_max: 120000, currency: "USD" } });
    expect(parseAnswer("city", "Río San Juan", apt, "es")).toEqual({ set: { zones: ["Río San Juan"] } });
    expect(parseAnswer("land_size", "1,000 m2", { property_types: ["land"] }, "es")?.set.property_size).toMatch(/^1.000 m²$/);
    // several details at once, or a question: the AI handles it
    expect(parseAnswer("property_type", "Un apartamento en Cabrera de 2 habitaciones con piscina", {}, "es")).toBeNull();
    expect(parseAnswer("city", "¿Tienen algo en Sosúa?", apt, "es")).toBeNull();
  });

  it("holds listings back until the questionnaire reaches them", async () => {
    const { listingsAllowed, executeTool: exec } = await import("@/lib/ai/tools");
    const ctx = (profile = {}, extra = {}) => ({ lang: "es" as const, pageSlug: null, profile, seenSlugs: new Set<string>(), handoff: null, cards: [], executed: new Map(), ...extra });
    expect(listingsAllowed(ctx(), "Busco una villa en Cabrera")).toBe(false);
    expect(listingsAllowed(ctx({ intent: "buy", full_name: "Ana", whatsapp: "+18095550199", property_types: ["villa"] }), "con piscina")).toBe(false);
    expect(listingsAllowed(ctx(), "Muéstrame lo que tienes")).toBe(true);
    expect(listingsAllowed(ctx({}, { pageSlug: "x" }), "¿tiene piscina?")).toBe(true);
    expect(listingsAllowed(ctx({ funnel: { shown: true } }), "otra opción")).toBe(true);
    const held = ctx({}, { listingsAllowed: false }) as any;
    const r = await exec("search_properties", { operation: "sale", property_types: ["villa"], location: "Cabrera", budget_min: null, budget_max: null, currency: "USD", bedrooms_min: null, bathrooms_min: null, condition: "any", keywords: null, sort: "recent", limit: 3 }, held);
    const out = JSON.parse(r.content);
    expect(out.status).toBe("held_until_questionnaire_done");
    expect(out.listings).toBeUndefined();
    expect(held.searchHeld).toBe(true);
  });

  it("runs a whole apartment questionnaire with buttons, without calling the AI, and saves the client in the CRM", async () => {
    const noModel = async () => {
      throw new Error("the AI must not be called for plain answers");
    };
    const say = async (msg: string) => runTurn(await state(), msg, "es", { type: "other" }, noModel as never);
    let r = await say("Comprar");
    expect(r.text).toMatch(/¿cuál es su nombre\?/);
    r = await say("Ana Pérez");
    expect(r.text).toMatch(/^Mucho gusto, Ana\./);
    expect(r.text).toMatch(/WhatsApp/);
    r = await say("+1 809 555 0199");
    // name + phone: the client profile is in Elvyn's CRM
    const contactId = (await state()).contactId;
    expect(contactId).toBeTruthy();
    expect(r.text).toMatch(/correo electrónico\?/);
    r = await say("Prefiero no indicarlo");
    expect(r.options).toEqual(["Apartamento", "Villa / Casa", "Terreno", "Local comercial"]);
    for (const [answer, next] of [
      ["Apartamento", /listo para entregar/],
      ["Lista para entregar", /ciudad o zona/],
      ["Cabrera", /habitaciones/],
      ["2", /baños/],
      ["2", /parqueos/],
      ["1", /Dónde lo prefiere/],
      ["Cerca de la playa", /piso/],
      ["Indiferente", /presupuesto/],
      ["US$200,000 o más", /al contado o con financiamiento/],
    ] as [string, RegExp][]) {
      r = await say(answer);
      expect(r.text).toMatch(next);
      // one question per message
      expect(r.text.match(/\?/g)?.length).toBe(1);
    }
    r = await say("Al contado");
    // the search runs with every answer; then appointment or more information
    expect(r.options).toEqual(r.cards.length ? ["Agendar una cita", "Más información"] : ["En la mañana", "En la tarde"]);
    if (r.cards.length) r = await say("Más información");
    expect(r.text).toMatch(/En qué momento prefiere que le contactemos\?/);
    r = await say("En la tarde");
    r = await say("WhatsApp");
    expect(r.text).toMatch(/^¡Gracias por completar el formulario, Ana! Un agente se comunicará con usted a la mayor brevedad, por WhatsApp en horario de la tarde\./);
    expect(r.text).toMatch(/se considera confidencial/);
    expect(r.options ?? []).toEqual([]);
    const db = await getDb();
    const [c] = await db.select().from(schema.contacts).where(eq(schema.contacts.id, contactId!));
    expect(c.fullName).toBe("Ana Pérez");
    expect(c.criteria).toMatchObject({ intent: "buy", zones: ["Cabrera"], bedrooms: 2, bathrooms: 2, parking: 1, locationPref: "Cerca de la playa", budgetMin: 200000, paymentMethod: "Contado", contactTime: "Tarde", contactChannel: "WhatsApp" });
    expect((await state()).userTurns).toBe(0); // no AI turn used
  });

  it("an appointment request ends with the calendar card (pending Elvyn's confirmation)", async () => {
    const s = await state();
    s.profile = { intent: "buy", full_name: "Luis Gómez", whatsapp: "+18095550123", property_types: ["villa"], delivery_stage: "Indiferente", zones: ["Cabrera"], bedrooms: 3, bathrooms: 2, property_size: "800 m²", residential: "Indiferente", setting: "Indiferente", location_pref: "Indiferente", pool: "Sí", budget_max: 2_000_000, payment_method: "Contado", funnel: { skipped: ["email"], shown: true, slugs: ["x"] } };
    const noModel = async () => {
      throw new Error("no AI");
    };
    let r = await runTurn(s, "Agendar una cita", "es", { type: "other" }, noModel as never);
    expect(r.text).toMatch(/Por qué vía desea que le contactemos\?/);
    r = await runTurn(await state(), "Llamada telefónica", "es", { type: "other" }, noModel as never);
    expect(r.handoff).toMatchObject({ reason: "visit", includeVisitForm: true, status: "proposed" });
    expect(r.text).toMatch(/elija abajo hasta tres fechas/);
  });

  it("free text goes to the AI; its own questions are replaced by the next question of the questionnaire", async () => {
    const s = await state();
    s.profile = { intent: "buy", full_name: "Ana", whatsapp: "+18095550199", funnel: { skipped: ["email"] } };
    const m = scripted([
      () => reply([tool("update_prospect_profile", { property_types: ["villa"], zones: ["Cabrera"], must_haves: ["piscina"] })]),
      () => reply([text("Tenemos varias villas en Cabrera. ¿Cuántas habitaciones busca?")]),
    ]);
    const r = await runTurn(s, "Busco una villa en Cabrera con piscina, ¿tienen?", "es", { type: "other" }, m.fn);
    expect(r.text).toBe("Tenemos varias villas en Cabrera.\n\n**¿La desea lista para entregar, en construcción o en plano?**");
    expect(r.options).toContain("En plano");
    expect(r.cards).toHaveLength(0);
    // the site told the model which question comes next
    expect(JSON.stringify(m.calls[0].messages[1])).toMatch(/guided questionnaire: in progress/);
  });
});

describe("automatic cards", () => {
  it("follow the listings the reply names and are not repeated from earlier turns", async () => {
    const { getInventory } = await import("@/lib/catalog/service");
    const { ensureCards, toCard } = await import("@/lib/ai/tools");
    const inv = (await getInventory()).filter((l) => toCard(l, "es", "").price);
    const [a, b, c] = inv;
    const base = () => ({ lang: "es" as const, pageSlug: null, profile: {}, seenSlugs: new Set<string>(), handoff: null, cards: [] as any[], executed: new Map(), turnResults: [a.slug, b.slug, c.slug], lastSearch: [a.slug, b.slug, c.slug] });
    const ctx1 = base();
    await ensureCards(ctx1, `La mejor es la de ${toCard(b, "es", "").price}.`);
    expect(ctx1.cards.map((x) => x.slug)).toEqual([b.slug]);
    const ctx2 = { ...base(), seenBefore: new Set([b.slug]) };
    await ensureCards(ctx2, `Sigue siendo la de ${toCard(b, "es", "").price}.`);
    expect(ctx2.cards).toHaveLength(0);
  });
});

describe("false claim notice", () => {
  it("mentions a visit only for visit requests", async () => {
    const { correctFalseClaims } = await import("@/lib/ai/tools");
    const ctx = (reason: string) => ({ lang: "es" as const, pageSlug: null, profile: {}, seenSlugs: new Set<string>(), handoff: { reason, summary: "", nextStep: "", includeVisitForm: false, propertySlug: null, status: "proposed" }, cards: [], executed: new Map() }) as any;
    expect(correctFalseClaims("He enviado tu solicitud a Elvyn.", ctx("property_search"))).not.toMatch(/visita/);
    expect(correctFalseClaims("He enviado tu solicitud a Elvyn.", ctx("visit"))).toMatch(/visita quedará pendiente/);
  });
});

describe("budget safety net", () => {
  it("reads the budget the visitor stated", async () => {
    const { budgetFromText } = await import("@/lib/ai/tools");
    expect(budgetFromText("Hasta 400 mil dólares")).toEqual({ amount: 400000, currency: "USD" });
    expect(budgetFromText("unos 300k")).toEqual({ amount: 300000, currency: "USD" });
    expect(budgetFromText("1.5 millones de pesos")).toEqual({ amount: 1500000, currency: "DOP" });
    expect(budgetFromText("US$ 250,000")).toEqual({ amount: 250000, currency: "USD" });
    expect(budgetFromText("250,000 USD")).toEqual({ amount: 250000, currency: "USD" });
    expect(budgetFromText("3 habitaciones")).toBeNull();
    expect(budgetFromText("500 m2")).toBeNull();
  });
});
