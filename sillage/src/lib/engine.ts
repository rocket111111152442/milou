"use client";

import { useEffect, useRef, useState } from "react";
import { api, useApp } from "@/store/app";
import type { AnalyzeResult, Email } from "./types";

export type Status = { ai: boolean; mail: boolean; mailUser: string | null; locked: boolean };

export function useStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => {
    api<Status>("/api/status").then(setStatus).catch(() => setStatus({ ai: false, mail: false, mailUser: null, locked: false }));
  }, []);
  return status;
}

/** Envoie les emails de la file une fois le délai d'annulation écoulé. */
export function useOutbox() {
  const busy = useRef(new Set<string>());
  useEffect(() => {
    const tick = async () => {
      const { outbox, markSent } = useApp.getState();
      for (const o of outbox) {
        if (o.sendAt > Date.now() || busy.current.has(o.id)) continue;
        busy.current.add(o.id);
        try {
          const r = await api<{ sent: boolean; simulated?: boolean }>("/api/mail/send", { to: o.to, subject: o.subject, body: o.body });
          markSent(o.id, !!r.simulated);
        } catch {
          // on remet le brouillon à valider plutôt que de perdre le message
          useApp.getState().cancelOutgoing(o.id);
        } finally {
          busy.current.delete(o.id);
        }
      }
    };
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
}

/** Relève la boîte (si configurée) puis analyse les nouveaux emails un par un. */
export async function processInbox(onProgress?: (done: number, total: number) => void) {
  const st = useApp.getState();
  let added = 0;
  try {
    const r = await api<{ emails: Email[]; configured: boolean }>("/api/mail/sync", {});
    if (r.configured) added = st.addEmails(r.emails);
  } catch {}
  const todo = useApp.getState().emails.filter((e) => e.status === "nouveau");
  let errors = 0;
  for (let i = 0; i < todo.length; i++) {
    onProgress?.(i, todo.length);
    try {
      const r = await api<AnalyzeResult>("/api/analyze", { snapshot: useApp.getState().snapshot(), email: todo[i] });
      useApp.getState().apply(r.mutations);
      if (r.error) errors++;
    } catch {
      errors++;
    }
  }
  onProgress?.(todo.length, todo.length);
  return { added, analysed: todo.length, errors };
}
