"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { ask } from "@/lib/ask";
import { useOutbox, useStatus } from "@/lib/engine";
import { useApp } from "@/store/app";
import { useUI } from "@/store/ui";
import { Aurora } from "./Aurora";
import { CommandBar } from "./CommandBar";
import { Dock } from "./Dock";
import { Orb } from "./Orb";
import { Agenda } from "./views/Agenda";
import { ClientSheet, Clients } from "./views/Clients";
import { Courrier, DraftSheet } from "./views/Courrier";
import { Home } from "./views/Home";
import { Reglages } from "./views/Reglages";

export function App() {
  const ready = useApp((s) => s.ready);
  const view = useApp((s) => s.view);
  const outbox = useApp((s) => s.outbox);
  const toast = useUI((s) => s.toast);
  const status = useStatus();
  const handled = useRef(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useOutbox();

  // ouverture depuis Siri / un raccourci : /?q=texte
  useEffect(() => {
    if (!mounted || !ready || handled.current) return;
    handled.current = true;
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) {
      window.history.replaceState(null, "", "/");
      ask(q);
    }
  }, [mounted, ready]);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  if (!mounted || !ready)
    return (
      <div className="flex min-h-[100svh] items-center justify-center">
        <Aurora />
        <Orb state="thinking" size={90} />
      </div>
    );

  return (
    <div className="relative mx-auto flex min-h-[100svh] w-full max-w-[560px] flex-col">
      <Aurora />
      <AnimatePresence>
        {(outbox.length > 0 || toast) && (
          <motion.div className="fixed inset-x-0 top-[calc(10px+var(--safe-t))] z-40 flex justify-center px-4" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }}>
            <button onClick={() => outbox.length && useApp.getState().setView("courrier")} className="glass-strong flex min-w-0 max-w-full items-center gap-2.5 rounded-full px-4 py-2 text-[0.84rem] backdrop-blur-xl sm:max-w-[420px]">
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-violet shadow-[0_0_10px_#8b5cf6]" />
              <span className="min-w-0 truncate">{toast ?? `${outbox.length} réponse${outbox.length > 1 ? "s" : ""} en partance · Annuler`}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="flex-1 px-5 pb-[calc(170px+var(--safe-b))] pt-[calc(22px+var(--safe-t))]">
        <AnimatePresence mode="wait">
          <motion.div
            key={view}
            className="h-full min-h-[calc(100svh-210px)]"
            initial={{ opacity: 0, y: 14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.985 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          >
            {view === "accueil" && <Home aiMode={status ? status.ai : null} />}
            {view === "clients" && <Clients />}
            {view === "agenda" && <Agenda />}
            {view === "courrier" && <Courrier />}
            {view === "reglages" && <Reglages status={status} />}
          </motion.div>
        </AnimatePresence>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-30 space-y-2 bg-gradient-to-t from-night via-night/85 to-transparent px-4 pb-[calc(12px+var(--safe-b))] pt-8">
        <CommandBar />
        <Dock />
      </div>

      <ClientSheet />
      <DraftSheet />
    </div>
  );
}
