"use client";

import { motion } from "framer-motion";
import type { View } from "@/lib/types";
import { useApp } from "@/store/app";
import { Icon } from "./Icon";

const ITEMS: { v: View; icon: string; label: string }[] = [
  { v: "accueil", icon: "home", label: "Accueil" },
  { v: "clients", icon: "users", label: "Clients" },
  { v: "agenda", icon: "calendar", label: "Agenda" },
  { v: "courrier", icon: "mail", label: "Courrier" },
  { v: "reglages", icon: "settings", label: "Réglages" },
];

export function Dock() {
  const view = useApp((s) => s.view);
  const setView = useApp((s) => s.setView);
  const pending = useApp((s) => s.drafts.length + s.emails.filter((e) => e.status === "nouveau").length);
  return (
    <nav className="glass-strong mx-auto flex w-full max-w-[420px] items-center justify-between rounded-[26px] p-1.5 backdrop-blur-xl" aria-label="Navigation">
      {ITEMS.map((it) => {
        const active = view === it.v;
        return (
          <button key={it.v} onClick={() => setView(it.v)} className="relative flex h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-[20px]" aria-current={active ? "page" : undefined} aria-label={it.label}>
            {active && <motion.span layoutId="dock" className="absolute inset-0 rounded-[20px] bg-gradient-to-br from-violet/35 via-cyan/15 to-rose/25 ring-1 ring-white/10" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
            <Icon name={it.icon} className={`relative h-[21px] w-[21px] transition ${active ? "text-white" : "text-white/45"}`} strokeWidth={active ? 1.9 : 1.6} />
            <span className={`relative text-[0.6rem] transition ${active ? "text-white/90" : "text-white/35"}`}>{it.label}</span>
            {it.v === "courrier" && pending > 0 && <span className="absolute right-[22%] top-1.5 h-2 w-2 rounded-full bg-rose shadow-[0_0_10px_#f472b6]" />}
          </button>
        );
      })}
    </nav>
  );
}
