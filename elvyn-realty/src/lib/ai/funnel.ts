/**
 * Elvyn's guided questionnaire (call of 2026-12-08): one question per message, in a fixed order,
 * with buttons wherever the answer is a choice. Contact details come first (name, phone, email),
 * then the property type and the questions specific to that type, the budget, the payment and,
 * at the end, when and how the visitor wants to be contacted.
 *
 * Pure functions only (no I/O): the order, the wording and the reading of answers.
 */
import type { Profile } from "./tools";

export type FLang = "es" | "en" | "fr";
export type Group = "apartment" | "villa" | "land" | "commercial" | "other";
export type StepKey =
  | "intent"
  | "full_name"
  | "whatsapp"
  | "email"
  | "property_type"
  | "stage"
  | "city"
  | "bedrooms"
  | "bathrooms"
  | "parking"
  | "location_pref"
  | "floor"
  | "land_size"
  | "residential"
  | "setting"
  | "sea_view"
  | "pool"
  | "budget"
  | "expected_price"
  | "payment"
  | "financing_type"
  | "show"
  | "next_action"
  | "contact_time"
  | "contact_channel"
  | "free"
  | "done";

/** Internal progress of the questionnaire, stored with the profile (never set by the model). */
export interface FunnelState {
  skipped?: string[];
  asked?: Record<string, number>;
  shown?: boolean;
  /** Listings shown by the questionnaire (for the visit request). */
  slugs?: string[];
  next_action?: "visit" | "info";
  done?: boolean;
  /** Language the visitor writes in, once detected. */
  lang?: string;
  /** Currency the budget ranges are shown in (Elvyn: visitors must be able to choose RD$ or US$). */
  cur?: "USD" | "DOP";
}

/* ------------------------------------------------------------------ text helpers */

export const foldText = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[¿?¡!.,;:()"'«»]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const words = (s: string) => foldText(s).split(" ").filter(Boolean).length;

/* ------------------------------------------------------------------ order */

export function typeGroup(p: Profile): Group | null {
  const t = foldText((p.property_types ?? []).join(" "));
  if (!t) return null;
  if (/apart|apto|penthouse|condo|townhouse|appart/.test(t)) return "apartment";
  if (/villa|casa|house|home|maison/.test(t)) return "villa";
  if (/land|terreno|solar|lote|finca|farm|terrain/.test(t)) return "land";
  if (/commercial|comercial|local|oficina|office|hotel|building|edificio|nave/.test(t)) return "commercial";
  return "other";
}

const CONTACT: StepKey[] = ["full_name", "whatsapp", "email"];
const BUY_DETAILS: Record<Group, StepKey[]> = {
  apartment: ["stage", "city", "bedrooms", "bathrooms", "parking", "location_pref", "floor"],
  villa: ["stage", "city", "bedrooms", "bathrooms", "land_size", "residential", "setting", "location_pref", "pool"],
  land: ["city", "land_size", "sea_view", "setting", "residential"],
  commercial: ["city", "land_size", "location_pref"],
  other: ["city"],
};
const RENT_DETAILS: Record<Group, StepKey[]> = {
  apartment: ["city", "bedrooms"],
  villa: ["city", "bedrooms", "pool"],
  land: ["city", "land_size"],
  commercial: ["city", "land_size"],
  other: ["city"],
};
const FINANCING = /financ|banco|bank|prestamo|loan|hipotec|mortgage|credit|cuota|plan de pago/;

export function funnelState(p: Profile): FunnelState {
  return ((p as { funnel?: FunnelState }).funnel ?? {}) as FunnelState;
}

/** The whole questionnaire for this visitor, in Elvyn's order. */
export function sequence(p: Profile): StepKey[] {
  const f = funnelState(p);
  const g = typeGroup(p) ?? "other";
  const intent = p.intent;
  if (!intent) return ["intent"];
  const end: StepKey[] = f.next_action === "visit" ? ["contact_channel", "done"] : ["contact_time", "contact_channel", "done"];
  if (intent === "other") return ["intent", ...CONTACT, "free"];
  if (intent === "sell") return ["intent", ...CONTACT, "property_type", "city", "expected_price", "contact_time", "contact_channel", "done"];
  const details = (intent === "rent" ? RENT_DETAILS : BUY_DETAILS)[g];
  const pay: StepKey[] = intent === "rent" ? [] : FINANCING.test(foldText(p.payment_method ?? "")) ? ["payment", "financing_type"] : ["payment"];
  return ["intent", ...CONTACT, "property_type", ...details, "budget", ...pay, "show", "next_action", ...end];
}

function answered(step: StepKey, p: Profile): boolean {
  const f = funnelState(p);
  if (f.skipped?.includes(step)) return true;
  const has = (v: unknown) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0);
  switch (step) {
    case "intent": return has(p.intent);
    case "full_name": return has(p.full_name);
    case "whatsapp": return has(p.whatsapp);
    case "email": return has(p.email);
    case "property_type": return has(p.property_types);
    case "stage": return has(p.delivery_stage);
    case "city": return has(p.zones);
    case "bedrooms": return has(p.bedrooms);
    case "bathrooms": return has(p.bathrooms);
    case "parking": return has(p.parking);
    case "location_pref": return has(p.location_pref);
    case "floor": return has(p.floor_pref);
    case "land_size": return has(p.property_size);
    case "residential": return has(p.residential);
    case "setting": return has(p.setting);
    case "sea_view": return has(p.sea_view);
    case "pool": return has(p.pool);
    case "budget": return has(p.budget_max) || has(p.budget_min);
    case "expected_price": return has(p.expected_price);
    case "payment": return has(p.payment_method);
    case "financing_type": return has(p.financing_type);
    case "show": return Boolean(f.shown);
    case "next_action": return has(f.next_action);
    case "contact_time": return has(p.contact_time);
    case "contact_channel": return has(p.contact_channel);
    case "free": return Boolean(f.asked?.free);
    case "done": return Boolean(f.done);
  }
}

/** The next question of the questionnaire, or null when it is complete. */
export function pendingStep(p: Profile): StepKey | null {
  return sequence(p).find((s) => !answered(s, p)) ?? null;
}

/* ------------------------------------------------------------------ wording (formal "usted", Elvyn's request) */

type T = Record<FLang, string>;
const pron = (g: Group | null) => (g === "villa" ? { o: "la", a: "a" } : { o: "lo", a: "o" });

/** Budget ranges shown as buttons (apartments: Elvyn's ranges; the others are proposals to validate). */
type Range = { min: number | null; max: number | null };
/** Budget ranges in US dollars. Sale ranges given by Elvyn on 09/12/2026; rent ranges are a proposal. */
export const BUDGET_RANGES: Record<string, Range[]> = {
  apartment: [{ min: 45_000, max: 99_999 }, { min: 100_000, max: 199_999 }, { min: 200_000, max: null }],
  villa: [{ min: 70_000, max: 149_999 }, { min: 150_000, max: 249_999 }, { min: 250_000, max: 399_999 }, { min: 400_000, max: null }],
  land: [{ min: 10_000, max: 25_000 }, { min: 25_001, max: 50_000 }, { min: 50_001, max: 99_999 }, { min: 100_000, max: null }],
  commercial: [{ min: 10_000, max: 99_999 }, { min: 100_000, max: null }],
  rent: [{ min: null, max: 1_000 }, { min: 1_000, max: 2_000 }, { min: 2_000, max: null }],
};
/** Rounded RD$ per US$ used only to show the ranges in pesos (the search converts with the catalogue's own rate). */
export const DOP_PER_USD = 60;
const toDop = (n: number | null) => (n == null ? null : Math.round((n * DOP_PER_USD) / 50_000) * 50_000 || Math.round(n * DOP_PER_USD));

function rangeLabel(r: Range, cur: "USD" | "DOP", rent: boolean): T {
  const sym = cur === "DOP" ? "RD$" : "US$";
  const n = (x: number) => x.toLocaleString("en-US");
  const nf = (x: number) => x.toLocaleString("en-US").replace(/,/g, " ");
  const m = rent ? { es: " al mes", en: " a month", fr: " par mois" } : { es: "", en: "", fr: "" };
  if (r.min != null && r.max != null) return { es: `${sym}${n(r.min)} – ${n(r.max)}${m.es}`, en: `${sym}${n(r.min)} – ${n(r.max)}${m.en}`, fr: `${nf(r.min)} – ${nf(r.max)} ${sym}${m.fr}` };
  if (r.min != null) return { es: `${sym}${n(r.min)} o más${m.es}`, en: `${sym}${n(r.min)} or more${m.en}`, fr: `${nf(r.min)} ${sym} ou plus${m.fr}` };
  return { es: `Menos de ${sym}${n(r.max!)}${m.es}`, en: `Under ${sym}${n(r.max!)}${m.en}`, fr: `Moins de ${nf(r.max!)} ${sym}${m.fr}` };
}

function budgetCurrency(p: Profile): "USD" | "DOP" {
  return funnelState(p).cur === "DOP" ? "DOP" : "USD";
}
function budgetRanges(p: Profile): { label: T; min: number | null; max: number | null; currency: "USD" | "DOP" }[] {
  const rent = p.intent === "rent";
  const g = typeGroup(p);
  const base = rent ? BUDGET_RANGES.rent : BUDGET_RANGES[g && g !== "other" ? g : "villa"];
  const cur = budgetCurrency(p);
  return base.map((r) => {
    const rr = cur === "DOP" ? { min: toDop(r.min), max: toDop(r.max) } : r;
    return { ...rr, currency: cur, label: rangeLabel(rr, cur, rent) };
  });
}
const CUR_TOGGLE: Record<"USD" | "DOP", T> = {
  USD: { es: "Ver en pesos (RD$)", en: "Show in pesos (RD$)", fr: "Voir en pesos (RD$)" },
  DOP: { es: "Ver en dólares (US$)", en: "Show in dollars (US$)", fr: "Voir en dollars (US$)" },
};

const opt = (es: string, en: string, fr: string): T => ({ es, en, fr });
const ANY = opt("Indiferente", "No preference", "Peu importe");

/** Buttons of each step (the label is also what the visitor "says" when clicking). */
function options(step: StepKey, p: Profile): T[] {
  const g = typeGroup(p);
  const o = pron(g).a;
  switch (step) {
    case "intent": return [opt("Comprar", "Buy", "Acheter"), opt("Alquilar", "Rent", "Louer"), opt("Vender", "Sell", "Vendre"), opt("Otra consulta", "Something else", "Autre demande")];
    case "email": return [opt("Prefiero no indicarlo", "I'd rather not say", "Je préfère ne pas le donner")];
    case "property_type": return [opt("Apartamento", "Apartment", "Appartement"), opt("Villa / Casa", "Villa / House", "Villa / Maison"), opt("Terreno", "Land", "Terrain"), opt("Local comercial", "Commercial space", "Local commercial")];
    case "stage": return [opt(`List${o} para entregar`, "Ready to move in", "Prêt à livrer"), opt("En construcción", "Under construction", "En construction"), opt("En plano", "Off-plan", "Sur plan"), ANY];
    case "city": return [opt("Cabrera", "Cabrera", "Cabrera"), opt("Río San Juan", "Río San Juan", "Río San Juan"), opt("Nagua", "Nagua", "Nagua")];
    case "bedrooms": return [opt("1", "1", "1"), opt("2", "2", "2"), opt("3", "3", "3"), opt("4 o más", "4 or more", "4 ou plus")];
    case "bathrooms": return [opt("1", "1", "1"), opt("2", "2", "2"), opt("3 o más", "3 or more", "3 ou plus"), opt("Uno por habitación", "One per bedroom", "Une par chambre")];
    case "parking": return [opt("1", "1", "1"), opt("2 o más", "2 or more", "2 ou plus"), opt("No necesito", "None needed", "Pas besoin")];
    case "location_pref": return [opt("En la ciudad", "In town", "En ville"), opt("Cerca de la playa", "Near the beach", "Près de la plage"), opt("Frente al mar", "Beachfront", "Face à la mer"), opt("Con vista al mar", "Sea view", "Vue sur la mer"), ANY];
    case "floor": return [opt("Primer piso", "Ground/first floor", "Premier étage"), opt("Piso 2 a 4", "Floors 2 to 4", "Étages 2 à 4"), opt("Piso 5 o más", "Floor 5 or higher", "5e étage ou plus"), ANY];
    case "land_size": return [opt("No estoy seguro", "Not sure yet", "Je ne sais pas encore")];
    case "residential": return [opt("Dentro de un residencial", "Inside a gated community", "Dans une résidence fermée"), opt("Fuera de un residencial", "Outside a gated community", "Hors résidence"), ANY];
    case "setting": return g === "land"
      ? [opt("En la montaña", "In the hills", "En montagne"), opt("En la ciudad", "In town", "En ville"), ANY]
      : [opt("En la montaña", "In the hills", "En montagne"), opt("Terreno llano", "Flat land", "Terrain plat"), ANY];
    case "sea_view": return [opt("Con vista al mar", "With sea view", "Avec vue sur la mer"), opt("Sin vista al mar", "Without sea view", "Sans vue sur la mer"), ANY];
    case "pool": return [opt("Sí, con piscina", "Yes, with a pool", "Oui, avec piscine"), opt("No es necesario", "Not needed", "Pas nécessaire")];
    case "budget": return [...budgetRanges(p).map((r) => r.label), CUR_TOGGLE[budgetCurrency(p)]];
    case "payment": return [opt("Al contado", "Cash", "Comptant"), opt("Con financiamiento", "With financing", "Avec financement")];
    case "financing_type": return [opt("Préstamo bancario", "Bank loan", "Prêt bancaire"), opt("Plan de pagos del proyecto", "Developer payment plan", "Échéancier du promoteur"), opt("Otro", "Other", "Autre")];
    case "next_action": return [opt("Agendar una cita", "Book an appointment", "Prendre rendez-vous"), opt("Más información", "More information", "Plus d'informations")];
    case "contact_time": return [opt("En la mañana", "In the morning", "Le matin"), opt("En la tarde", "In the afternoon", "L'après-midi")];
    case "contact_channel": return [opt("WhatsApp", "WhatsApp", "WhatsApp"), opt("Llamada telefónica", "Phone call", "Appel téléphonique"), opt("Correo electrónico", "Email", "E-mail")];
    default: return [];
  }
}

function questionText(step: StepKey, p: Profile): T {
  const g = typeGroup(p);
  const { o, a } = pron(g);
  const verb = p.intent === "rent" ? opt("alquilar", "rent", "louer") : p.intent === "sell" ? opt("vender", "sell", "vendre") : opt("comprar", "buy", "acheter");
  switch (step) {
    case "intent": return opt("¿En qué podemos ayudarle? ¿Desea comprar, alquilar o vender una propiedad?", "How can we help you? Would you like to buy, rent or sell a property?", "Comment pouvons-nous vous aider ? Souhaitez-vous acheter, louer ou vendre un bien ?");
    case "full_name": return opt("Para atenderle mejor, ¿cuál es su nombre?", "To assist you better, what is your name?", "Pour mieux vous aider, quel est votre nom ?");
    case "whatsapp": return opt("¿Cuál es su número de teléfono o WhatsApp? (con el código de país)", "What is your phone or WhatsApp number? (with country code)", "Quel est votre numéro de téléphone ou WhatsApp ? (avec l'indicatif du pays)");
    case "email": return opt("¿Cuál es su correo electrónico?", "What is your email address?", "Quelle est votre adresse e-mail ?");
    case "property_type": return opt(`¿Qué tipo de propiedad desea ${verb.es}?`, `What type of property would you like to ${verb.en}?`, `Quel type de bien souhaitez-vous ${verb.fr} ?`);
    case "stage": return opt(`¿${o === "la" ? "La" : "Lo"} desea list${a} para entregar, en construcción o en plano?`, "Would you like it ready to move in, under construction or off-plan?", "Le souhaitez-vous prêt à livrer, en construction ou sur plan ?");
    case "city": return p.intent === "sell"
      ? opt("¿En qué ciudad o zona se encuentra su propiedad?", "In which town or area is your property?", "Dans quelle ville ou zone se trouve votre bien ?")
      : opt(`¿En qué ciudad o zona ${o} desea? Puede elegir una opción o escribir otra.`, "In which town or area? Choose an option or type another one.", "Dans quelle ville ou zone ? Choisissez une option ou écrivez-en une autre.");
    case "bedrooms": return opt("¿Cuántas habitaciones desea?", "How many bedrooms would you like?", "Combien de chambres souhaitez-vous ?");
    case "bathrooms": return opt("¿Cuántos baños desea como mínimo?", "How many bathrooms at least?", "Combien de salles de bain au minimum ?");
    case "parking": return opt("¿Cuántos parqueos necesita?", "How many parking spaces do you need?", "De combien de places de parking avez-vous besoin ?");
    case "location_pref": return opt(`¿Dónde ${o} prefiere?`, "Where would you prefer it?", "Où le préférez-vous ?");
    case "floor": return opt("¿En qué piso lo prefiere?", "Which floor would you prefer?", "À quel étage le préférez-vous ?");
    case "land_size": return g === "commercial"
      ? opt("¿Qué tamaño de local necesita? Escriba los metros cuadrados aproximados.", "What size do you need? Type the approximate square metres.", "Quelle surface vous faut-il ? Écrivez les mètres carrés approximatifs.")
      : g === "villa"
        ? opt("¿Qué tamaño de terreno desea para la villa? Escriba los metros cuadrados aproximados.", "What land size would you like for the villa? Type the approximate square metres.", "Quelle taille de terrain souhaitez-vous pour la villa ? Écrivez les mètres carrés approximatifs.")
        : opt("¿Qué tamaño de terreno desea? Escriba los metros cuadrados aproximados.", "What land size would you like? Type the approximate square metres.", "Quelle taille de terrain souhaitez-vous ? Écrivez les mètres carrés approximatifs.");
    case "residential": return opt(`¿${o === "la" ? "La" : "Lo"} desea dentro o fuera de un residencial?`, "Would you like it inside or outside a gated community?", "Le souhaitez-vous dans une résidence fermée ou en dehors ?");
    case "setting": return g === "land"
      ? opt("¿Lo prefiere en la montaña o en la ciudad?", "Would you prefer it in the hills or in town?", "Le préférez-vous en montagne ou en ville ?")
      : opt("¿La prefiere en la montaña o en terreno llano?", "Would you prefer it in the hills or on flat land?", "La préférez-vous en montagne ou sur terrain plat ?");
    case "sea_view": return opt("¿Lo desea con vista al mar?", "Would you like a sea view?", "Le souhaitez-vous avec vue sur la mer ?");
    case "pool": return opt("¿Desea que tenga piscina?", "Would you like it to have a pool?", "Souhaitez-vous une piscine ?");
    case "budget": return p.intent === "rent"
      ? opt("¿Qué presupuesto mensual tiene para el alquiler? Puede elegir un rango o escribir una cantidad.", "What is your monthly budget? Choose a range or type an amount.", "Quel est votre budget mensuel ? Choisissez une fourchette ou écrivez un montant.")
      : opt("¿Qué presupuesto tiene para esta propiedad? Puede elegir un rango o escribir una cantidad.", "What is your budget for this property? Choose a range or type an amount.", "Quel est votre budget pour ce bien ? Choisissez une fourchette ou écrivez un montant.");
    case "expected_price": return opt("¿En qué precio desea venderla? (aproximado, en dólares)", "At what price would you like to sell it? (approximate, in US dollars)", "À quel prix souhaitez-vous le vendre ? (approximatif, en dollars)");
    case "payment": return opt(`¿Cómo desea pagar${o}: al contado o con financiamiento?`, "How would you like to pay: cash or with financing?", "Comment souhaitez-vous payer : comptant ou avec un financement ?");
    case "financing_type": return opt("¿Qué tipo de financiamiento?", "What kind of financing?", "Quel type de financement ?");
    case "next_action": return opt("¿Desea agendar una cita para ver alguna de estas propiedades o prefiere recibir más información?", "Would you like to book an appointment to see one of these properties, or receive more information?", "Souhaitez-vous prendre rendez-vous pour visiter l'un de ces biens ou recevoir plus d'informations ?");
    case "contact_time": return opt("¿En qué momento prefiere que le contactemos?", "When would you prefer us to contact you?", "À quel moment préférez-vous que nous vous contactions ?");
    case "contact_channel": return opt("¿Por qué vía desea que le contactemos?", "How would you like us to contact you?", "Par quel moyen souhaitez-vous être contacté ?");
    case "free": return opt("Gracias. ¿En qué le podemos ayudar?", "Thank you. How can we help you?", "Merci. Comment pouvons-nous vous aider ?");
    default: return opt("", "", "");
  }
}

export function question(step: StepKey, p: Profile, lang: FLang): { text: string; options: string[] } {
  return { text: questionText(step, p)[lang], options: options(step, p).map((o) => o[lang]) };
}

/* ------------------------------------------------------------------ reading answers */

const SKIP = /^(no se|nose|omitir|saltar|prefiero no( (decirlo|indicarlo|darlo|decir|indicar|dar|compartir(lo)?))?|no quiero (darlo|decirlo|dar|decir)|no tengo( correo| email)?|ninguno|n\/a|skip|pass|i d rather not( say)?|i would rather not( say)?|no thanks|je prefere ne pas( le (donner|dire))?|non merci|no estoy seguro|not sure( yet)?|je ne sais pas( encore)?)$/;
const INDIFF = /^(indiferente|cualquiera|me da igual|no importa|da igual|sin preferencia|any|anything|no preference|doesn t matter|whatever|peu importe|indifferent|n importe|ca m est egal)$/;
const NUM_WORDS: Record<string, number> = { un: 1, uno: 1, una: 1, one: 1, une: 1, dos: 2, two: 2, deux: 2, tres: 3, three: 3, trois: 3, cuatro: 4, four: 4, quatre: 4, cinco: 5, five: 5, cinq: 5, seis: 6, six: 6 };
const CITIES = ["Cabrera", "Río San Juan", "Nagua", "El Factor", "Las Terrenas", "Samaná", "Las Galeras", "Puerto Plata", "Sosúa", "Cabarete", "Punta Cana", "Bávaro", "Santo Domingo", "Santiago", "La Romana", "Jarabacoa", "Constanza", "Juan Dolio", "Boca Chica", "Gaspar Hernández", "Abreu", "Playa Grande", "Matancitas"];

function firstNumber(t: string): number | null {
  const d = t.match(/\d{1,2}/);
  if (d) return Number(d[0]);
  const w = foldText(t).split(" ").find((x) => x in NUM_WORDS);
  return w ? NUM_WORDS[w] : null;
}
const title = (s: string) => s.replace(/\s+/g, " ").trim().replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase());

/** Name typed by the visitor ("Me llamo Ana Pérez", "Ana"), or null when the message is not a name. */
export function nameFrom(text: string): string | null {
  const t = text.trim().replace(/^(hola|buenas|buenos dias|buenas tardes|hello|hi|bonjour)[,!.\s]+/i, "");
  const m = t.replace(/^(me llamo|mi nombre es|soy|my name is|i am|i'm|je m'appelle|je suis|moi c'est)\s+/i, "").replace(/[.!]+$/, "").trim();
  if (m.length < 2 || m.length > 60 || /[\d@?/]/.test(m)) return null;
  if (!/^[\p{L}][\p{L}'’. -]*$/u.test(m) || m.split(/\s+/).length > 5) return null;
  const f = foldText(m);
  if (/^(hola|buenas|hello|hi|bonjour|si|no|ok|okay|gracias|thanks|merci|comprar|alquilar|vender|buy|rent|sell)$/.test(f)) return null;
  if (/(villa|casa|apart|terreno|solar|local|propiedad|property|precio|price|quiero|busco|want|looking|cuanto|donde|tiene|playa|cabrera)/.test(f)) return null;
  return title(m);
}

export function phoneFrom(text: string): string | null {
  const m = text.match(/\+?\d[\d\s().-]{5,}\d/);
  if (!m) return null;
  const digits = m[0].replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? m[0].trim() : null;
}

export function emailFrom(text: string): string | null {
  const m = text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/);
  return m ? m[0].toLowerCase() : null;
}

/**
 * Safety net for the CRM profile: when the visitor states a budget and the model did not save it,
 * the amount is read from the message ("hasta 400 mil dólares", "300k", "1.2 millones de pesos").
 */
export function budgetFromText(t: string): { amount: number; currency: "USD" | "DOP" | "EUR" } | null {
  const m = t.match(/(\d+(?:[.,]\d+)*)\s*(mill[oó]n(?:es)?|millions?|k|mil(?![\p{L}])|m(?![\p{L}²2]))?\s*(?:de\s+)?(us\$|usd|d[oó]lares|dollars|\$|rd\$|pesos|dop|€|eur|euros)?/iu);
  if (!m) return null;
  const raw = m[1];
  const unit = (m[2] ?? "").toLowerCase();
  const cur = (m[3] ?? "").toLowerCase();
  if (!unit && !cur && !/\d{4,}/.test(raw.replace(/[.,]/g, ""))) return null;
  const grouped = /^\d{1,3}([.,]\d{3})+$/.test(raw);
  let n = grouped ? Number(raw.replace(/[.,]/g, "")) : Number(raw.replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return null;
  if (unit === "k" || unit === "mil") n *= 1_000;
  else if (unit) n *= 1_000_000;
  if (n < 100) return null;
  const currency = /rd\$|pesos|dop/.test(cur) ? "DOP" : /€|eur/.test(cur) ? "EUR" : "USD";
  return { amount: Math.round(n), currency };
}

export type Answer = { set: Record<string, unknown>; skip?: boolean } | null;

/**
 * Reads the visitor's answer to the pending step. Returns null when the message is not a plain
 * answer (it then goes to the AI, which understands free text). A button label always matches.
 */
export function parseAnswer(step: StepKey, text: string, p: Profile, lang: FLang): Answer {
  const f = foldText(text);
  if (!f) return null;
  const label = options(step, p).find((o) => [o.es, o.en, o.fr].some((l) => foldText(l) === f));
  const short = words(text) <= 4 || Boolean(label);
  const skip = SKIP.test(f) || INDIFF.test(f);
  const any = opt("Indiferente", "Indiferente", "Indiferente").es;
  switch (step) {
    case "intent": {
      if (!short) return null;
      if (/compr|buy|achet|invert|invest/.test(f)) return { set: { intent: "buy" } };
      if (/alquil|rent|renta|louer|location/.test(f)) return { set: { intent: "rent" } };
      if (/vend|sell/.test(f)) return { set: { intent: "sell" } };
      if (/otra|other|autre|consulta|pregunta|question/.test(f)) return { set: { intent: "other" } };
      return null;
    }
    case "full_name": {
      if (SKIP.test(f)) return { set: {}, skip: true };
      const n = words(text) <= 6 ? nameFrom(text) : null;
      return n ? { set: { full_name: n } } : null;
    }
    case "whatsapp": {
      if (SKIP.test(f)) return { set: {}, skip: true };
      const ph = words(text) <= 10 ? phoneFrom(text) : null;
      const em = emailFrom(text);
      if (ph) return { set: { whatsapp: ph, ...(em ? { email: em } : {}) } };
      return null;
    }
    case "email": {
      if (SKIP.test(f) || label) return { set: {}, skip: true };
      const em = words(text) <= 10 ? emailFrom(text) : null;
      return em ? { set: { email: em } } : null;
    }
    case "property_type": {
      if (!short) return null;
      if (/apart|apto|penthouse|condo|appart|estudio|studio/.test(f)) return { set: { property_types: ["apartment"] } };
      if (/villa/.test(f)) return { set: { property_types: ["villa"] } };
      if (/casa|house|maison|home/.test(f)) return { set: { property_types: ["house"] } };
      if (/terreno|solar|lote|land|lot|plot|terrain|finca/.test(f)) return { set: { property_types: ["land"] } };
      if (/local|comercial|commercial|oficina|office|negocio|nave|bureau/.test(f)) return { set: { property_types: ["commercial"] } };
      return null;
    }
    case "stage": {
      if (!short) return null;
      if (skip) return { set: { delivery_stage: any } };
      if (/list|entrega|ready|termin|move in|pret|livr/.test(f)) return { set: { delivery_stage: "Lista para entregar" } };
      if (/constru/.test(f)) return { set: { delivery_stage: "En construcción" } };
      if (/plano|planos|off plan|preventa|sur plan/.test(f)) return { set: { delivery_stage: "En plano" } };
      return null;
    }
    case "city": {
      if (text.includes("?") || /\d/.test(text) || words(text) > 5) return null;
      if (skip) return { set: { zones: [any] } };
      const clean = f.replace(/^(en|de|in|a|au|cerca de|near)\s+/, "");
      const known = CITIES.find((c) => foldText(c) === clean || clean.includes(foldText(c)));
      if (known) return { set: { zones: [known] } };
      if (/(^|\s)(villa|casa|apartamento|terreno|solar|local|playa|beach|quiero|busco|want|si|no|ok|hola|gracias)$/.test(clean) || clean.length < 3) return null;
      return { set: { zones: [title(clean)] } };
    }
    case "bedrooms":
    case "bathrooms":
    case "parking": {
      if (!short) return null;
      if (step === "bathrooms" && /por habitacion|per bedroom|par chambre|cada habitacion|each bedroom/.test(f))
        return p.bedrooms ? { set: { bathrooms: p.bedrooms } } : { set: { bathrooms: 1, must_haves: [...(p.must_haves ?? []), "un baño por habitación"] } };
      if (step === "parking" && /no necesit|ninguno|none|pas besoin|^0$|^no$/.test(f)) return { set: { parking: 0 } };
      if (skip) return { set: {}, skip: true };
      const n = firstNumber(text);
      return n !== null && n >= 0 && n <= 20 ? { set: { [step]: n } } : null;
    }
    case "location_pref": {
      if (!short) return null;
      if (skip) return { set: { location_pref: any } };
      if (/frente|beachfront|face a la mer|primera linea/.test(f)) return { set: { location_pref: "Frente al mar" } };
      if (/vista|view|vue/.test(f)) return { set: { location_pref: "Con vista al mar" } };
      if (/playa|beach|plage/.test(f)) return { set: { location_pref: "Cerca de la playa" } };
      if (/ciudad|pueblo|centro|town|city|ville/.test(f)) return { set: { location_pref: "En la ciudad" } };
      return null;
    }
    case "floor": {
      if (!short) return null;
      if (skip) return { set: { floor_pref: any } };
      if (label) return { set: { floor_pref: label.es } };
      if (/primer|planta baja|ground|first|rez|premier/.test(f)) return { set: { floor_pref: "Primer piso" } };
      const n = firstNumber(text);
      return n !== null ? { set: { floor_pref: `Piso ${n}` } } : null;
    }
    case "land_size": {
      if (SKIP.test(f) || label) return { set: {}, skip: true };
      if (words(text) > 6) return null;
      const m = text.replace(/(\d)[.,](\d{3})/g, "$1$2").match(/\d+(?:[.,]\d+)?/);
      if (!m) return null;
      const n = Number(m[0].replace(",", "."));
      const unit = /tarea/.test(f) ? "tareas" : /hect|\bha\b/.test(f) ? "ha" : /pie|ft|sq/.test(f) ? "pies²" : "m²";
      return { set: { property_size: `${n.toLocaleString("es-DO")} ${unit}` } };
    }
    case "residential": {
      if (!short) return null;
      if (skip) return { set: { residential: any } };
      if (/fuera|outside|hors|no/.test(f)) return { set: { residential: "Fuera de un residencial" } };
      if (/dentro|inside|cerrad|gated|residencial|si|dans/.test(f)) return { set: { residential: "Dentro de un residencial" } };
      return null;
    }
    case "setting": {
      if (!short) return null;
      if (skip) return { set: { setting: any } };
      if (/montan|hill|mountain|montagne|loma/.test(f)) return { set: { setting: "En la montaña" } };
      if (/llano|plano|flat|plat/.test(f)) return { set: { setting: "Terreno llano" } };
      if (/ciudad|town|city|ville|pueblo/.test(f)) return { set: { setting: "En la ciudad" } };
      return null;
    }
    case "sea_view": {
      if (!short) return null;
      if (skip) return { set: { sea_view: any } };
      if (/sin|without|sans|^no/.test(f)) return { set: { sea_view: "Sin vista al mar" } };
      if (/vista|view|vue|^si|^yes|^oui/.test(f)) return { set: { sea_view: "Con vista al mar" } };
      return null;
    }
    case "pool": {
      if (!short) return null;
      if (skip) return { set: { pool: any } };
      if (/^no|not needed|pas necess|sin piscina|without/.test(f)) return { set: { pool: "No es necesario" } };
      if (/^si|^yes|^oui|piscina|pool|piscine/.test(f)) return { set: { pool: "Sí", must_haves: [...new Set([...(p.must_haves ?? []), "piscina"])] } };
      return null;
    }
    case "budget":
    case "expected_price": {
      if (step === "budget") {
        const r = budgetRanges(p).find((x) => [x.label.es, x.label.en, x.label.fr].some((l) => foldText(l) === f));
        if (r) return { set: { budget_min: r.min, budget_max: r.max, currency: r.currency } };
        const toggle = CUR_TOGGLE[budgetCurrency(p)];
        if ([toggle.es, toggle.en, toggle.fr].some((l) => foldText(l) === f)) return { set: { __currency: budgetCurrency(p) === "DOP" ? "USD" : "DOP" } };
        if (/^(en )?(pesos|rd|rd\$|dop|pesos dominicanos)$/.test(f)) return { set: { __currency: "DOP" } };
        if (/^(en )?(dolares|dollars|usd|us|us\$)$/.test(f)) return { set: { __currency: "USD" } };
      }
      if (SKIP.test(f)) return { set: {}, skip: true };
      if (words(text) > 8 || text.includes("?")) return null;
      const b = budgetFromText(text);
      if (!b) return null;
      return step === "budget" ? { set: { budget_max: b.amount, currency: b.currency } } : { set: { expected_price: b.amount, currency: b.currency } };
    }
    case "payment": {
      if (!short) return null;
      if (/contado|cash|efectivo|comptant/.test(f)) return { set: { payment_method: "Contado" } };
      if (/banco|bank|bancaire|hipotec|mortgage/.test(f)) return { set: { payment_method: "Financiamiento", financing_type: "Préstamo bancario" } };
      if (/financ|prestamo|loan|credit|cuotas|plan de pago/.test(f)) return { set: { payment_method: "Financiamiento" } };
      return null;
    }
    case "financing_type": {
      if (label) return { set: { financing_type: label.es } };
      if (SKIP.test(f)) return { set: {}, skip: true };
      if (words(text) > 8 || text.includes("?")) return null;
      if (/banco|bank|bancaire|hipotec|mortgage/.test(f)) return { set: { financing_type: "Préstamo bancario" } };
      if (/proyecto|desarrollador|constructor|developer|promoteur|plan de pago|cuotas/.test(f)) return { set: { financing_type: "Plan de pagos del proyecto" } };
      return { set: { financing_type: text.trim().slice(0, 80) } };
    }
    case "next_action": {
      if (!short) return null;
      if (/cita|agend|visit|ver la|ver el|tour|rendez|appointment|book/.test(f)) return { set: { __next_action: "visit" } };
      if (/info|mas|more|detalle|detail/.test(f)) return { set: { __next_action: "info" } };
      return null;
    }
    case "contact_time": {
      if (!short) return null;
      if (/manana|morning|matin|temprano/.test(f)) return { set: { contact_time: "Mañana" } };
      if (/tarde|afternoon|apres midi|soir|noche|evening/.test(f)) return { set: { contact_time: "Tarde" } };
      if (skip) return { set: { contact_time: "Indiferente" } };
      return null;
    }
    case "contact_channel": {
      if (!short) return null;
      if (/whats|wasap|wa$/.test(f)) return { set: { contact_channel: "WhatsApp" } };
      if (/llamad|telef|phone|call|appel|llamar/.test(f)) return { set: { contact_channel: "Llamada telefónica" } };
      if (/correo|mail/.test(f)) return { set: { contact_channel: "Correo electrónico" } };
      return null;
    }
    default:
      void lang;
      return null;
  }
}

/** Short acknowledgement before the next question (varied, formal). */
export function ack(step: StepKey, p: Profile, lang: FLang): string {
  if (step === "full_name" && p.full_name) {
    const first = p.full_name.split(" ")[0];
    return { es: `Mucho gusto, ${first}.`, en: `Nice to meet you, ${first}.`, fr: `Enchanté, ${first}.` }[lang];
  }
  if (step === "intent") return { es: "Con mucho gusto le ayudamos.", en: "We'll be glad to help you.", fr: "Avec plaisir." }[lang];
  const list = { es: ["Perfecto.", "Muy bien.", "Entendido.", "Excelente."], en: ["Perfect.", "Very good.", "Understood.", "Great."], fr: ["Parfait.", "Très bien.", "Entendu.", "Excellent."] }[lang];
  return list[sequence(p).indexOf(step) % list.length] ?? list[0];
}

/** Elvyn's closing message: thanks, who contacts them and how, and the confidentiality notice. */
export function doneText(p: Profile, lang: FLang): string {
  const first = p.full_name ? `, ${p.full_name.split(" ")[0]}` : "";
  const via = {
    WhatsApp: { es: "por WhatsApp", en: "on WhatsApp", fr: "sur WhatsApp" },
    "Llamada telefónica": { es: "por teléfono", en: "by phone", fr: "par téléphone" },
    "Correo electrónico": { es: "por correo electrónico", en: "by email", fr: "par e-mail" },
  }[p.contact_channel ?? ""]?.[lang];
  const when = p.contact_time === "Mañana" ? { es: "en horario de la mañana", en: "in the morning", fr: "le matin" }[lang] : p.contact_time === "Tarde" ? { es: "en horario de la tarde", en: "in the afternoon", fr: "l'après-midi" }[lang] : null;
  const how = [via, when].filter(Boolean).join(" ");
  const confidential = {
    es: "La información suministrada se considera confidencial y se mantiene en nuestra base de datos de acuerdo con las políticas de privacidad de nuestra empresa.",
    en: "The information you provided is treated as confidential and kept in our database in accordance with our company's privacy policy.",
    fr: "Les informations fournies sont considérées comme confidentielles et conservées dans notre base de données conformément à la politique de confidentialité de notre entreprise.",
  }[lang];
  const reachable = Boolean(p.whatsapp || p.email);
  if (funnelState(p).next_action === "visit")
    return {
      es: `¡Gracias por completar el formulario${first}! Para agendar su cita, elija abajo hasta tres fechas y horas que le convengan y pulse «Enviar a Elvyn». Él le confirmará la cita${via ? ` ${via}` : ""}.\n\n${confidential}`,
      en: `Thank you for completing the form${first}! To book your appointment, choose up to three dates and times below and press “Send to Elvyn”. He will confirm the appointment${via ? ` ${via}` : ""}.\n\n${confidential}`,
      fr: `Merci d'avoir complété le formulaire${first} ! Pour prendre rendez-vous, choisissez ci-dessous jusqu'à trois dates et heures et appuyez sur « Envoyer à Elvyn ». Il vous confirmera le rendez-vous${via ? ` ${via}` : ""}.\n\n${confidential}`,
    }[lang];
  if (!reachable)
    return {
      es: `¡Gracias${first}! Para que un agente le contacte, escríbanos por WhatsApp con el botón de abajo.\n\n${confidential}`,
      en: `Thank you${first}! For an agent to contact you, message us on WhatsApp with the button below.\n\n${confidential}`,
      fr: `Merci${first} ! Pour qu'un agent vous contacte, écrivez-nous sur WhatsApp avec le bouton ci-dessous.\n\n${confidential}`,
    }[lang];
  return {
    es: `¡Gracias por completar el formulario${first}! Un agente se comunicará con usted a la mayor brevedad${how ? `, ${how}` : ""}.\n\n${confidential}`,
    en: `Thank you for completing the form${first}! An agent will contact you as soon as possible${how ? `, ${how}` : ""}.\n\n${confidential}`,
    fr: `Merci d'avoir complété le formulaire${first} ! Un agent vous contactera dans les meilleurs délais${how ? `, ${how}` : ""}.\n\n${confidential}`,
  }[lang];
}
