import "server-only";
import Anthropic from "@anthropic-ai/sdk";

export const MODEL = "claude-opus-5-5";
/** Si le modèle principal décline une requête, l'API la rejoue elle-même sur un modèle de repli. */
export const FALLBACK = { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const };

export const hasAI = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

let client: Anthropic | null = null;
export function claude() {
  if (!client) client = new Anthropic({ maxRetries: 2, timeout: 60_000 });
  return client;
}

export function describeError(e: unknown) {
  if (e instanceof Anthropic.AuthenticationError) return "Clé de l'API Claude refusée : vérifiez ANTHROPIC_API_KEY.";
  if (e instanceof Anthropic.RateLimitError) return "Trop de demandes à la fois, réessayez dans un instant.";
  if (e instanceof Anthropic.BadRequestError) return `Requête refusée par l'API : ${e.message}`;
  if (e instanceof Anthropic.APIError) return `Service IA indisponible (${e.status ?? "réseau"}).`;
  return "Erreur inattendue du service IA.";
}
