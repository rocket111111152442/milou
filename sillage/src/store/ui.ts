"use client";

import { create } from "zustand";
import type { OrbState } from "@/components/Orb";

type UI = { orb: OrbState; interim: string; toast: string | null; setOrb: (o: OrbState) => void; setInterim: (t: string) => void; flash: (t: string) => void };

export const useUI = create<UI>((set) => ({
  orb: "idle",
  interim: "",
  toast: null,
  setOrb: (orb) => set({ orb }),
  setInterim: (interim) => set({ interim }),
  flash: (toast) => {
    set({ toast });
    setTimeout(() => set((s) => (s.toast === toast ? { toast: null } : {})), 3200);
  },
}));
