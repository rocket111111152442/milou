"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { ask } from "@/lib/ask";
import { dayKey, fmtTime } from "@/lib/time";
import { useApp } from "@/store/app";
import { useUI } from "@/store/ui";
import { Actions } from "../Actions";
import { Orb } from "../Orb";

const SUGGESTIONS = ["Mes rendez-vous du jour", "Appelle Marc", "Itinéraire chez la comptable", "Mes nouveaux mails"];

export function Home({ aiMode }: { aiMode: boolean | null }) {
  const owner = useApp((s) => s.owner);
  const turns = useApp((s) => s.turns);
  const events = useApp((s) => s.events);
  const drafts = useApp((s) => s.drafts);
  const activity = useApp((s) => s.activity);
  const emails = useApp((s) => s.emails);
  const setView = useApp((s) => s.setView);
  const orb = useUI((s) => s.orb);
  const interim = useUI((s) => s.interim);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const last = [...turns].reverse().find((t) => t.role === "assistant");
  const lastUser = [...turns].reverse().find((t) => t.role === "user");
  const hour = now?.getHours() ?? 9;
  const hello = hour < 5 ? "Bonne nuit" : hour < 18 ? "Bonjour" : "Bonsoir";
  const today = now ? dayKey(now) : "";
  const next = now ? events.find((e) => +new Date(e.end) > +now) : undefined;
  const leftToday = now ? events.filter((e) => dayKey(e.start) === today && +new Date(e.end) > +now).length : 0;
  const autoCount = activity.filter((a) => a.tone === "auto").length;
  const fresh = emails.filter((e) => e.status === "nouveau").length;

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex items-start justify-between">
        <div>
          <p className="label">{now ? new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(now) : " "}</p>
          <h1 className="mt-1.5 text-[1.7rem] font-semibold leading-tight tracking-tight">
            {hello}, <span className="grad-text">{owner.name.split(" ")[0]}</span>
          </h1>
        </div>
        {aiMode !== null && (
          <span className={`chip mt-1 ${aiMode ? "" : "border-amber/30 text-amber"}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${aiMode ? "bg-lime shadow-[0_0_8px_#a3e635]" : "bg-amber"}`} />
            {aiMode ? "IA active" : "Mode démo"}
          </span>
        )}
      </header>

      <section className="mt-5 grid grid-cols-3 gap-2.5">
        <Tile onClick={() => setView("agenda")} accent="from-cyan/25" label="Prochain" value={next ? fmtTime(next.start) : "—"} sub={next ? next.title : `${leftToday} restant`} />
        <Tile onClick={() => setView("courrier")} accent="from-rose/25" label="À valider" value={String(drafts.length)} sub={fresh ? `${fresh} mail${fresh > 1 ? "s" : ""} à traiter` : drafts.length ? "réponses prêtes" : "tout est à jour"} />
        <Tile onClick={() => setView("courrier")} accent="from-violet/30" label="Fait seul" value={String(autoCount)} sub="sans vous déranger" />
      </section>

      <section className="flex flex-1 flex-col items-center justify-center py-4 text-center">
        <button onClick={() => window.dispatchEvent(new Event("sillage:listen"))} className="rounded-full outline-none transition active:scale-95" aria-label="Parler à Sillage">
          <Orb state={orb} size={last || orb !== "idle" ? 96 : 132} />
        </button>

        <div className="mt-5 min-h-[7.5rem] w-full max-w-md">
          <AnimatePresence mode="wait">
            {orb === "listening" ? (
              <motion.p key="l" className="text-[1.25rem] leading-snug text-white/90" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                {interim || <span className="text-white/40">Je vous écoute…</span>}
              </motion.p>
            ) : orb === "thinking" ? (
              <motion.div key="t" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <p className="text-sm text-white/40">{lastUser?.text}</p>
                <p className="shimmer mt-3 text-[1.1rem]">Je m&apos;en occupe…</p>
              </motion.div>
            ) : last ? (
              <motion.div key={last.id} initial={{ opacity: 0, y: 12, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
                {lastUser && <p className="mb-2 text-sm text-white/40">« {lastUser.text} »</p>}
                <p className="text-balance text-[1.12rem] leading-snug text-white/95">{last.text}</p>
                {last.actions && last.actions.length > 0 && (
                  <div className="mt-5">
                    <Actions actions={last.actions} center />
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div key="s" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <p className="text-[1.05rem] text-white/60">Touchez l&apos;orbe et parlez, ou écrivez en bas.</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((s, i) => (
                    <motion.button key={s} onClick={() => ask(s)} className="chip hover:bg-white/[0.08]" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.06 }}>
                      {s}
                    </motion.button>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>

    </div>
  );
}

function Tile({ label, value, sub, accent, onClick }: { label: string; value: string; sub: string; accent: string; onClick: () => void }) {
  return (
    <motion.button onClick={onClick} whileTap={{ scale: 0.97 }} className="glass relative flex flex-col items-start overflow-hidden rounded-[20px] p-3 text-left">
      <span className={`pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-gradient-to-br ${accent} to-transparent`} />
      <span className="label relative">{label}</span>
      <span className="relative mt-1.5 block font-mono text-[1.3rem] leading-none tracking-tight">{value}</span>
      <span className="relative mt-1 line-clamp-1 block text-[0.72rem] leading-snug text-white/60">{sub}</span>
      
    </motion.button>
  );
}
