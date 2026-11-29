"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { uid } from "@/lib/id";
import { DEFAULT_RULES, seed } from "@/lib/seed";
import type { Action, Activity, CalEvent, Client, Draft, Email, Mutation, Rules, Snapshot, View } from "@/lib/types";

export type Turn = { id: string; role: "user" | "assistant"; text: string; actions?: Action[]; at: string };
export type Outgoing = Draft & { sendAt: number };

type State = {
  ready: boolean;
  owner: { name: string; company: string };
  clients: Client[];
  events: CalEvent[];
  emails: Email[];
  drafts: Draft[];
  outbox: Outgoing[];
  activity: Activity[];
  rules: Rules;
  turns: Turn[];
  view: View;
  openClient: string | null;
  openDraft: string | null;
  accessCode: string;
  voice: boolean;

  init: () => void;
  reset: () => void;
  setView: (v: View) => void;
  setOpenClient: (id: string | null) => void;
  setOpenDraft: (id: string | null) => void;
  apply: (m: Mutation[]) => void;
  addTurn: (t: Omit<Turn, "id" | "at">) => void;
  setRules: (r: Partial<Rules>) => void;
  setOwner: (o: Partial<State["owner"]>) => void;
  setAccessCode: (c: string) => void;
  setVoice: (v: boolean) => void;
  addEmails: (m: Email[]) => number;
  updateDraft: (id: string, patch: Partial<Draft>) => void;
  removeDraft: (id: string) => void;
  queue: (d: Draft, delaySec: number) => void;
  cancelOutgoing: (id: string) => void;
  markSent: (id: string, simulated: boolean) => void;
  upsertClient: (c: Client) => void;
  deleteClient: (id: string) => void;
  snapshot: () => Snapshot;
};

const fresh = () => {
  const s = seed();
  return { ...s, drafts: [] as Draft[], outbox: [] as Outgoing[], activity: [] as Activity[], turns: [] as Turn[], rules: DEFAULT_RULES, owner: { name: "Elvin Morel", company: "Morel Équipements" } };
};

export const useApp = create<State>()(
  persist(
    (set, get) => ({
      ready: false,
      ...fresh(),
      view: "accueil",
      openClient: null,
      openDraft: null,
      accessCode: "",
      voice: true,

      init: () => set({ ready: true }),
      reset: () => set({ ...fresh(), view: "accueil", openClient: null, openDraft: null }),
      setView: (view) => set({ view, openClient: null }),
      setOpenClient: (openClient) => set({ openClient }),
      setOpenDraft: (openDraft) => set({ openDraft }),
      addTurn: (t) => set((s) => ({ turns: [...s.turns, { ...t, id: uid("t_"), at: new Date().toISOString() }].slice(-30) })),
      setRules: (r) => set((s) => ({ rules: { ...s.rules, ...r } })),
      setOwner: (o) => set((s) => ({ owner: { ...s.owner, ...o } })),
      setAccessCode: (accessCode) => set({ accessCode }),
      setVoice: (voice) => set({ voice }),

      apply: (muts) =>
        set((s) => {
          let { clients, events, emails, drafts, activity, outbox } = s;
          for (const m of muts) {
            if (m.op === "upsert_client") {
              const prev = clients.find((c) => c.id === m.client.id);
              const c = prev ? { ...m.client, history: prev.history } : m.client;
              clients = prev ? clients.map((x) => (x.id === c.id ? c : x)) : [c, ...clients];
            } else if (m.op === "add_interaction") {
              clients = clients.map((c) => (c.id === m.clientId ? { ...c, history: [m.interaction, ...c.history.filter((h) => h.id !== m.interaction.id)] } : c));
            } else if (m.op === "add_event") {
              events = [...events.filter((e) => e.id !== m.event.id), m.event].sort((a, b) => +new Date(a.start) - +new Date(b.start));
            } else if (m.op === "add_draft") {
              if (m.draft.auto) outbox = [...outbox, { ...m.draft, sendAt: Date.now() + s.rules.undoSeconds * 1000 }];
              else drafts = [m.draft, ...drafts];
            } else if (m.op === "update_email") {
              emails = emails.map((e) => (e.id === m.emailId ? { ...e, ...m.patch } : e));
            } else if (m.op === "activity") {
              activity = [m.activity, ...activity].slice(0, 60);
            }
          }
          return { clients, events, emails, drafts, activity, outbox };
        }),

      addEmails: (list) => {
        const known = new Set(get().emails.map((e) => e.id));
        const fresh = list.filter((e) => !known.has(e.id));
        if (fresh.length) set((s) => ({ emails: [...fresh, ...s.emails].sort((a, b) => +new Date(b.receivedAt) - +new Date(a.receivedAt)) }));
        return fresh.length;
      },
      updateDraft: (id, patch) => set((s) => ({ drafts: s.drafts.map((d) => (d.id === id ? { ...d, ...patch } : d)) })),
      removeDraft: (id) => set((s) => ({ drafts: s.drafts.filter((d) => d.id !== id), openDraft: s.openDraft === id ? null : s.openDraft })),
      queue: (d, delaySec) => set((s) => ({ drafts: s.drafts.filter((x) => x.id !== d.id), outbox: [...s.outbox, { ...d, sendAt: Date.now() + delaySec * 1000 }], openDraft: null })),
      cancelOutgoing: (id) =>
        set((s) => {
          const o = s.outbox.find((x) => x.id === id);
          if (!o) return {};
          const { sendAt: _t, ...draft } = o;
          return {
            outbox: s.outbox.filter((x) => x.id !== id),
            drafts: [{ ...draft, auto: false, reason: "Envoi annulé : à relire" }, ...s.drafts],
            emails: s.emails.map((e) => (e.id === o.emailId ? { ...e, status: "à_valider" } : e)),
            activity: [{ id: uid("a_"), at: new Date().toISOString(), text: `Envoi annulé : ${o.subject}`, tone: "info" as const }, ...s.activity],
          };
        }),
      markSent: (id, simulated) =>
        set((s) => {
          const o = s.outbox.find((x) => x.id === id);
          if (!o) return {};
          const at = new Date().toISOString();
          return {
            outbox: s.outbox.filter((x) => x.id !== id),
            emails: s.emails.map((e) => (e.id === o.emailId ? { ...e, status: o.auto ? "répondu_auto" : "analysé" } : e)),
            clients: s.clients.map((c) => (c.id === o.clientId ? { ...c, history: [{ id: uid("h_"), at, kind: "email_out" as const, summary: `Email envoyé : « ${o.subject} »${simulated ? " (démo)" : ""}`, auto: o.auto }, ...c.history] } : c)),
            activity: [{ id: uid("a_"), at, text: `${o.auto ? "Envoyé seul" : "Envoyé"} à ${o.to}${simulated ? " (simulation)" : ""}`, tone: "done" as const }, ...s.activity],
          };
        }),
      upsertClient: (c) => set((s) => ({ clients: s.clients.some((x) => x.id === c.id) ? s.clients.map((x) => (x.id === c.id ? c : x)) : [c, ...s.clients] })),
      deleteClient: (id) => set((s) => ({ clients: s.clients.filter((c) => c.id !== id), openClient: null })),

      snapshot: () => {
        const s = get();
        return { now: new Date().toISOString(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Paris", owner: s.owner, clients: s.clients, events: s.events, emails: s.emails.map(({ analysis: _a, ...e }) => e), rules: s.rules };
      },
    }),
    {
      name: "sillage-v1",
      version: 1,
      partialize: ({ ready: _r, view: _v, openClient: _c, openDraft: _d, ...rest }) => rest,
      onRehydrateStorage: () => (s) => s?.init(),
    },
  ),
);

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", "x-access-code": useApp.getState().accessCode },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Erreur ${res.status}`), { needCode: !!data.needCode });
  return data as T;
}
