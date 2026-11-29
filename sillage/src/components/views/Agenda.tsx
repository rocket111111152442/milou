"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { routeHref } from "@/lib/links";
import { addDays, dayKey, fmtTime } from "@/lib/time";
import { useApp } from "@/store/app";
import { Icon } from "../Icon";

export function Agenda() {
  const events = useApp((s) => s.events);
  const clients = useApp((s) => s.clients);
  const setOpenClient = useApp((s) => s.setOpenClient);
  const [today, setToday] = useState("");
  const [day, setDay] = useState("");
  const [now, setNow] = useState(0);
  useEffect(() => {
    const k = dayKey(new Date());
    setToday(k);
    setDay(k);
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const days = useMemo(() => (today ? Array.from({ length: 14 }, (_, i) => addDays(today, i)) : []), [today]);
  const list = events.filter((e) => dayKey(e.start) === day);
  const label = (d: string) => new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`)).replace(".", "");

  return (
    <div>
      <header>
        <p className="label">{day ? new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`)) : " "}</p>
        <h1 className="mt-1.5 text-[1.7rem] font-semibold tracking-tight">Agenda</h1>
      </header>

      <div className="-mx-5 mt-5 flex gap-2 overflow-x-auto px-5 pb-1">
        {days.map((d) => {
          const active = d === day;
          const count = events.filter((e) => dayKey(e.start) === d).length;
          return (
            <button key={d} onClick={() => setDay(d)} className={`relative flex w-[54px] shrink-0 flex-col items-center rounded-2xl py-2.5 transition ${active ? "text-night" : "glass text-white/75"}`}>
              {active && <motion.span layoutId="day" className="absolute inset-0 rounded-2xl bg-gradient-to-b from-cyan to-violet" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
              <span className="relative text-[0.68rem] uppercase tracking-wider opacity-70">{d === today ? "auj." : label(d)}</span>
              <span className="relative mt-0.5 font-mono text-[1.15rem] font-medium">{Number(d.slice(8))}</span>
              <span className="relative mt-1 flex h-1.5 gap-0.5">
                {Array.from({ length: Math.min(count, 3) }).map((_, i) => (
                  <span key={i} className={`h-1 w-1 rounded-full ${active ? "bg-night/70" : "bg-cyan"}`} />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.ol key={day} className="mt-6 space-y-3" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}>
          {list.map((e) => {
            const c = clients.find((x) => x.id === e.clientId);
            const past = now > +new Date(e.end);
            const live = now >= +new Date(e.start) && !past;
            return (
              <li key={e.id} className={`glass relative overflow-hidden rounded-[22px] p-4 ${past ? "opacity-45" : ""}`}>
                <span className={`absolute inset-y-3 left-0 w-[3px] rounded-r-full ${live ? "bg-lime shadow-[0_0_12px_#a3e635]" : e.auto ? "bg-violet" : "bg-cyan"}`} />
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-[0.85rem] text-white/60">
                      {fmtTime(e.start)} – {fmtTime(e.end)} {live && <span className="ml-1 text-lime">· en cours</span>}
                    </p>
                    <p className="mt-1 font-medium leading-snug">{e.title}</p>
                    {e.location && <p className="mt-1 truncate text-[0.82rem] text-white/45">{e.location}</p>}
                    {e.auto && <p className="mt-1.5 font-mono text-[0.62rem] uppercase tracking-[0.14em] text-violet-300">Fixé par Sillage</p>}
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    {c && (
                      <button onClick={() => setOpenClient(c.id)} className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-white/70" aria-label="Fiche client">
                        <Icon name="user" className="h-4 w-4" />
                      </button>
                    )}
                    {e.location && !past && (
                      <a href={routeHref(e.location)} target="_blank" rel="noreferrer" className="flex h-9 w-9 items-center justify-center rounded-full bg-cyan/15 text-cyan" aria-label="Itinéraire">
                        <Icon name="route" className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
          {!list.length && day && <li className="py-14 text-center text-white/40">Rien de prévu ce jour-là.</li>}
        </motion.ol>
      </AnimatePresence>
    </div>
  );
}
