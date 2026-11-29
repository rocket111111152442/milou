"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";
import { Icon } from "./Icon";

/** Panneau qui monte du bas (mobile) ou s'ouvre à droite (grand écran). */
export function Sheet({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: React.ReactNode; title?: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center sm:items-stretch sm:justify-end" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button className="absolute inset-0 bg-black/60" onClick={onClose} aria-label="Fermer" />
          <motion.div
            role="dialog"
            aria-label={title}
            className="glass-strong relative max-h-[92svh] w-full overflow-y-auto rounded-t-[30px] pb-[calc(24px+var(--safe-b))] sm:max-h-none sm:w-[440px] sm:rounded-none sm:rounded-l-[30px]"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 34 }}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between bg-gradient-to-b from-night-2 via-night-2/95 to-transparent px-5 pb-4 pt-3">
              <span className="mx-auto mt-1 block h-1 w-10 rounded-full bg-white/15 sm:hidden" />
              <button onClick={onClose} className="absolute right-4 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/10" aria-label="Fermer">
                <Icon name="x" className="h-4 w-4" />
              </button>
            </div>
            <div className="px-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
