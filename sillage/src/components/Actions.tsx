"use client";

import { motion } from "framer-motion";
import { routeHref, telHref } from "@/lib/links";
import type { Action } from "@/lib/types";
import { useApp } from "@/store/app";
import { Icon } from "./Icon";

const tone: Record<Action["type"], string> = {
  call: "from-lime/90 to-cyan/90 text-night",
  route: "from-cyan/90 to-violet/90 text-night",
  email: "from-violet/90 to-rose/90 text-white",
  open_client: "",
  open_view: "",
};
const icon: Record<Action["type"], string> = { call: "phone", route: "route", email: "pen", open_client: "user", open_view: "spark" };

/** Boutons proposés par l'assistant : un appui ouvre l'app Téléphone, la navigation ou le brouillon. */
export function Actions({ actions, center }: { actions: Action[]; center?: boolean }) {
  const { setOpenClient, setView, setOpenDraft } = useApp();
  if (!actions.length) return null;
  return (
    <div className={`flex flex-wrap gap-2 ${center ? "justify-center" : ""}`}>
      {actions.map((a, i) => {
        const strong = a.type === "call" || a.type === "route" || a.type === "email";
        const cls = strong ? `btn bg-gradient-to-r ${tone[a.type]} shadow-[0_10px_40px_-12px_rgba(139,92,246,0.7)]` : "btn-ghost";
        const inner = (
          <>
            <Icon name={icon[a.type]} className="h-[18px] w-[18px]" strokeWidth={1.9} />
            {a.label}
          </>
        );
        const anim = { initial: { opacity: 0, y: 10, scale: 0.96 }, animate: { opacity: 1, y: 0, scale: 1 }, transition: { delay: 0.08 * i, type: "spring" as const, stiffness: 380, damping: 26 } };
        if (a.type === "call")
          return (
            <motion.a key={i} {...anim} href={telHref(a.phone)} className={cls}>
              {inner}
            </motion.a>
          );
        if (a.type === "route")
          return (
            <motion.a key={i} {...anim} href={routeHref(a.destination)} target="_blank" rel="noreferrer" className={cls}>
              {inner}
            </motion.a>
          );
        const onClick = () => (a.type === "email" ? setOpenDraft(a.draftId) : a.type === "open_client" ? setOpenClient(a.clientId) : setView(a.view));
        return (
          <motion.button key={i} {...anim} onClick={onClick} className={cls}>
            {inner}
          </motion.button>
        );
      })}
    </div>
  );
}
