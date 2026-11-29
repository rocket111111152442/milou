import "server-only";
import { isFree, withinHours } from "../time";
import type { EmailAnalysis, Rules, Snapshot } from "../types";

const RISKY = /(prix|remise|rabais|tarif|devis|contrat|paiement|payer|factur|rembours|avocat|litige|annul|résili|resili|plainte|urgent|mécontent|mecontent|retard)/i;

/**
 * La décision d'envoyer seul est prise ici, par des règles fixes — pas par l'IA.
 * L'IA propose ; ce code vérifie la catégorie, la confiance, les mots sensibles et, pour un rendez-vous,
 * que le créneau est vraiment libre et en heures ouvrées.
 */
export function decide(a: Omit<EmailAnalysis, "decision" | "reason">, rules: Rules, s: Snapshot, rawText: string): Pick<EmailAnalysis, "decision" | "reason"> {
  if (a.category === "information" && !a.reply.body.trim()) return { decision: "aucune_réponse", reason: "Simple information, pas de réponse nécessaire." };
  if (!rules.autoSend) return { decision: "à_valider", reason: "Envoi automatique désactivé dans les réglages." };
  if (!rules.categories.includes(a.category)) return { decision: "à_valider", reason: "Ce type de demande demande votre avis." };
  if (a.sensitive || RISKY.test(rawText)) return { decision: "à_valider", reason: "Sujet sensible (prix, contrat, litige…) : à valider." };
  if (a.confidence < rules.minConfidence) return { decision: "à_valider", reason: "Demande pas assez claire pour répondre seul." };
  if (a.category === "demande_rdv") {
    if (!a.slot) return { decision: "à_valider", reason: "Aucun créneau sûr à proposer." };
    if (!isFree(s.events, a.slot.start, a.slot.end)) return { decision: "à_valider", reason: "Le créneau demandé n'est pas libre." };
    if (!withinHours(rules, a.slot.start, a.slot.end, s.tz)) return { decision: "à_valider", reason: "Créneau en dehors de vos heures." };
    if (+new Date(a.slot.start) < +new Date(s.now)) return { decision: "à_valider", reason: "Créneau déjà passé." };
  }
  return { decision: "envoi_auto", reason: "Demande simple et créneau libre : réponse envoyée seule." };
}
