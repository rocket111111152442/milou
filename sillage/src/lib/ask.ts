"use client";

import { api, useApp } from "@/store/app";
import { useUI } from "@/store/ui";
import { speak } from "./speech";
import type { AssistantResult } from "./types";

/** Envoie une demande à la secrétaire, applique ses changements et lit la réponse. */
export async function ask(text: string) {
  const t = text.trim();
  if (!t) return;
  const app = useApp.getState();
  const ui = useUI.getState();
  const history = app.turns.slice(-8).map((x) => ({ role: x.role, content: x.text }));
  app.addTurn({ role: "user", text: t });
  app.setView("accueil");
  ui.setOrb("thinking");
  try {
    const r = await api<AssistantResult & { warning?: string }>("/api/assistant", { text: t, snapshot: app.snapshot(), history });
    useApp.getState().apply(r.mutations);
    useApp.getState().addTurn({ role: "assistant", text: r.reply, actions: r.actions });
    if (r.warning) ui.flash(r.warning);
    if (useApp.getState().voice) {
      ui.setOrb("speaking");
      speak(r.reply, () => useUI.getState().setOrb("idle"));
    } else ui.setOrb("idle");
  } catch (e) {
    const err = e as Error & { needCode?: boolean };
    useApp.getState().addTurn({ role: "assistant", text: err.needCode ? "Entrez le code d'accès dans les Réglages pour m'utiliser." : "Je n'arrive pas à joindre le serveur. Vérifiez la connexion." });
    ui.setOrb("idle");
  }
}
