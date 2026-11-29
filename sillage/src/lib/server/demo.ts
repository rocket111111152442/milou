import "server-only";
import { dayKey, fmtShort, fmtTime, freeSlots, localHour } from "../time";
import type { AnalyzeResult, AssistantResult, Email, EmailAnalysis, EmailCategory, Snapshot } from "../types";
import { decide } from "./decide";
import { finish } from "./analyze";
import { norm, Workspace } from "./workspace";

/**
 * Mode démo : sans clé d'API, une compréhension par mots-clés pour que l'app reste utilisable.
 * Bien moins fine que l'IA — elle sert à montrer le fonctionnement.
 */
const STOP = new Set("le la les un une des de du d l a au aux et ou pour moi mon ma mes me je j tu te ton ta tes il elle on nous vous avec chez sur dans voir aller appelle appeler appel telephone telephoner itineraire route trajet emmene emmener amene quel quels quelle quelles sont est mes rendez vous rdv agenda aujourd hui demain fiche qui c s y en pas peux peut tu stp svp merci donne donner ouvre ouvrir lance lancer".split(" "));

export function demoAssistant(s: Snapshot, text: string): AssistantResult {
  const ws = new Workspace(structuredClone(s));
  const t = norm(text);
  const tz = s.tz;
  const keywords = t.split(" ").filter((w) => w.length > 2 && !STOP.has(w)).join(" ");
  const who = keywords ? ws.findClients(keywords)[0] : undefined;
  const done = (reply: string): AssistantResult => ({ reply, actions: ws.actions, mutations: ws.mutations, mode: "demo" });

  if (/\b(appel|appelle|appeler|telephone|telephoner|joindre)\b/.test(t)) {
    if (!who) return done("Je ne trouve pas ce contact dans vos fiches.");
    if (!who.phone) return done(`${ws.fullName(who)} n'a pas de numéro enregistré.`);
    ws.actions.push({ type: "call", label: `Appeler ${ws.fullName(who)}`, phone: who.phone, clientId: who.id });
    return done(`Je vous mets l'appel vers ${ws.fullName(who)}, appuyez pour lancer.`);
  }
  if (/\b(itineraire|route|trajet|aller voir|emmene|amene|gps|direction)\b/.test(t)) {
    if (!who?.address) return done(who ? `Je n'ai pas l'adresse de ${ws.fullName(who)}.` : "Je ne trouve pas cette destination dans vos fiches.");
    ws.actions.push({ type: "route", label: `Itinéraire vers ${ws.fullName(who)}`, destination: who.address });
    return done(`L'itinéraire vers ${who.company ?? ws.fullName(who)} est prêt.`);
  }
  if (/\b(rendez|rdv|agenda|planning|programme|journee)\b/.test(t)) {
    const day = /demain/.test(t) ? dayKey(new Date(+new Date(s.now) + 86400_000), tz) : dayKey(s.now, tz);
    const list = s.events.filter((e) => dayKey(e.start, tz) === day);
    ws.actions.push({ type: "open_view", label: "Ouvrir l'agenda", view: "agenda" });
    if (!list.length) return done(`Rien de prévu ${/demain/.test(t) ? "demain" : "aujourd'hui"}.`);
    return done(`${list.length} rendez-vous ${/demain/.test(t) ? "demain" : "aujourd'hui"} : ${list.map((e) => `${fmtTime(e.start, tz)}, ${e.title}`).join(" ; ")}.`);
  }
  if (/\b(mail|mails|email|emails|courrier|message|messages)\b/.test(t)) {
    const n = s.emails.filter((m) => m.status === "nouveau").length;
    const v = s.emails.filter((m) => m.status === "à_valider").length;
    ws.actions.push({ type: "open_view", label: "Ouvrir le courrier", view: "courrier" });
    return done(`${n} email${n > 1 ? "s" : ""} à traiter et ${v} réponse${v > 1 ? "s" : ""} à valider.`);
  }
  if (who) {
    ws.actions.push({ type: "open_client", label: `Fiche de ${ws.fullName(who)}`, clientId: who.id });
    if (who.phone) ws.actions.push({ type: "call", label: "Appeler", phone: who.phone, clientId: who.id });
    if (who.address) ws.actions.push({ type: "route", label: "Itinéraire", destination: who.address });
    return done(`${ws.fullName(who)}${who.company ? `, ${who.company}` : ""}. Besoins : ${who.needs.join(", ") || "non renseignés"}.`);
  }
  return done("Mode démo : je comprends « appelle Marc », « itinéraire chez la comptable », « mes rendez-vous aujourd'hui » ou « mes mails ». Avec la clé IA, je comprends tout le reste.");
}

const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

export function demoAnalyze(s: Snapshot, email: Email): AnalyzeResult {
  const ws = new Workspace(structuredClone(s));
  const tz = s.tz;
  const raw = `${email.subject}\n${email.body}`;
  const t = norm(raw);
  const phone = raw.match(/(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}/)?.[0];
  const address = raw.match(/\d{1,4},?\s(?:bis\s)?(?:rue|avenue|av\.|boulevard|bd|quai|place|chemin|route|allée|impasse|corniche)[^\n,]*,\s?\d{5}\s[\p{L} -]+/iu)?.[0]?.trim();
  const [firstName, ...rest] = email.from.name.split(" ");
  const company = raw.match(/(?:gérant|gerant|directeur|directrice|responsable)\s(?:de\s(?:la|l'|le)?\s?)([\p{Lu}][\p{L}' -]+?)(?:\s(?:à|a)\s|[,.\n])/u)?.[1]?.trim();
  const needs = (raw.match(/(?:il nous faudrait|nous cherchons|besoin d['e]\s?|nous souhaitons)\s([^.\n]+)/i)?.[1] ?? "")
    .split(/,|\set\s/)
    .map((x) => x.trim().replace(/^(?:probablement\s)?(?:(?:une?|des|du|de la)\s|d')/i, "").trim())
    .filter((x) => x.length > 3)
    .slice(0, 5);

  let category: EmailCategory = "autre";
  if (/(probleme|panne|mecontent|reclamation|retard)/.test(t)) category = "reclamation";
  else if (/(devis|tarif|prix|remise)/.test(t)) category = "demande_devis";
  else if (/(je vous confirme|je confirme|c est note|bien recu)/.test(t)) category = "confirmation";
  else if (/(disponible|rendez|rdv|passer voir|rencontrer|creneau)/.test(t)) category = "demande_rdv";

  let slot: EmailAnalysis["slot"] = null;
  if (category === "demande_rdv") {
    const slots = freeSlots(s.events, s.rules, s.now, 8, 40, tz);
    const wanted = DAYS.map((d, i) => ({ d, i, pos: t.indexOf(d) })).filter((x) => x.pos >= 0).sort((a, b) => a.pos - b.pos);
    const dow = (iso: string) => new Date(new Date(iso).toLocaleString("en-US", { timeZone: tz })).getDay();
    for (const w of wanted) {
      const after = t.slice(w.pos, w.pos + 30);
      const half = /apres midi|aprem/.test(after) ? "pm" : /matin/.test(after) ? "am" : null;
      const found = slots.find((x) => dow(x.start) === w.i && (!half || (half === "pm" ? localHour(x.start, tz) >= 13.5 : localHour(x.start, tz) < 12)));
      if (found) {
        slot = found;
        break;
      }
    }
    if (!wanted.length) slot = slots[0] ?? null;
  }

  const greet = `Bonjour ${email.from.name},`;
  let body = "";
  let subject = `Re: ${email.subject}`;
  if (category === "demande_rdv" && slot)
    body = `${greet}\n\nMerci pour votre message. Je vous confirme notre rendez-vous le ${fmtShort(slot.start, tz)}${address ? `, au ${address}` : ""}.\nN'hésitez pas à me prévenir si un imprévu survient.`;
  else if (category === "demande_rdv")
    body = `${greet}\n\nMerci pour votre message. Le créneau demandé n'est malheureusement pas libre. Je peux vous proposer ${freeSlots(s.events, s.rules, s.now, 5, 2, tz).map((x) => fmtShort(x.start, tz)).join(" ou ")}.`;
  else if (category === "confirmation") body = `${greet}\n\nC'est bien noté, merci. À très vite.`;
  else if (category === "demande_devis" || category === "reclamation") body = `${greet}\n\nMerci pour votre message, je l'ai bien reçu. Je regarde cela et je reviens vers vous très rapidement.`;
  else subject = email.subject;

  const base = {
    summary: email.body.replace(/\s+/g, " ").slice(0, 140) + (email.body.length > 140 ? "…" : ""),
    category,
    needs,
    reply: { subject, body },
    slot,
    confidence: category === "demande_rdv" ? (slot ? 0.85 : 0.6) : category === "confirmation" ? 0.9 : 0.5,
    sensitive: category === "demande_devis" || category === "reclamation",
  };
  const analysis: EmailAnalysis = { ...base, ...decide(base, s.rules, s, raw) };
  const existing = s.clients.find((c) => c.email?.toLowerCase() === email.from.email.toLowerCase())?.id;
  return finish(ws, email, analysis, { id: existing, firstName, lastName: rest.join(" "), company, email: email.from.email, phone, address, needs }, "demo");
}
