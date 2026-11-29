"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { processInbox } from "@/lib/engine";
import { fmtShort } from "@/lib/time";
import type { Email } from "@/lib/types";
import { useApp } from "@/store/app";
import { useUI } from "@/store/ui";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";

const STATUS: Record<Email["status"], { label: string; cls: string }> = {
  nouveau: { label: "Nouveau", cls: "border-white/15 text-white/70" },
  analysé: { label: "Traité", cls: "border-cyan/25 text-cyan" },
  répondu_auto: { label: "Répondu seul", cls: "border-violet/30 text-violet-300" },
  à_valider: { label: "À valider", cls: "border-rose/30 text-rose" },
  ignoré: { label: "Ignoré", cls: "border-white/10 text-white/40" },
};
const CAT: Record<string, string> = { demande_rdv: "Demande de rendez-vous", confirmation: "Confirmation", question_simple: "Question simple", information: "Information", demande_devis: "Demande de devis", reclamation: "Réclamation", commande: "Commande", autre: "Autre" };

export function Courrier() {
  const emails = useApp((s) => s.emails);
  const drafts = useApp((s) => s.drafts);
  const outbox = useApp((s) => s.outbox);
  const activity = useApp((s) => s.activity);
  const setOpenDraft = useApp((s) => s.setOpenDraft);
  const setOpenClient = useApp((s) => s.setOpenClient);
  const flash = useUI((s) => s.flash);
  const [busy, setBusy] = useState<null | { done: number; total: number }>(null);
  const [open, setOpen] = useState<string | null>(null);
  const fresh = emails.filter((e) => e.status === "nouveau").length;

  const run = async () => {
    setBusy({ done: 0, total: fresh });
    const r = await processInbox((done, total) => setBusy({ done, total }));
    setBusy(null);
    flash(r.analysed ? `${r.analysed} email${r.analysed > 1 ? "s" : ""} traité${r.analysed > 1 ? "s" : ""}${r.errors ? `, ${r.errors} en mode simplifié` : ""}.` : r.added ? `${r.added} nouveaux emails.` : "Rien de nouveau.");
  };
  const mail = emails.find((e) => e.id === open);

  return (
    <div>
      <header className="flex items-end justify-between">
        <div>
          <p className="label">{fresh} à traiter</p>
          <h1 className="mt-1.5 text-[1.7rem] font-semibold tracking-tight">Courrier</h1>
        </div>
        <button onClick={run} disabled={!!busy} className="btn relative overflow-hidden bg-gradient-to-r from-violet to-cyan py-2.5 text-night disabled:opacity-80">
          <Icon name={busy ? "spark" : "bolt"} className={`h-[18px] w-[18px] ${busy ? "animate-spin" : ""}`} strokeWidth={2} />
          {busy ? `${busy.done}/${busy.total}` : "Tout traiter"}
        </button>
      </header>

      {outbox.length > 0 && (
        <Section title="Part dans un instant">
          {outbox.map((o) => (
            <OutRow key={o.id} id={o.id} to={o.to} subject={o.subject} sendAt={o.sendAt} reason={o.reason} />
          ))}
        </Section>
      )}

      {drafts.length > 0 && (
        <Section title={`À valider · ${drafts.length}`}>
          {drafts.map((d) => (
            <motion.button key={d.id} layout onClick={() => setOpenDraft(d.id)} className="glass flex w-full items-start gap-3 rounded-[22px] p-3.5 text-left">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-rose shadow-[0_0_10px_#f472b6]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{d.subject}</span>
                <span className="block truncate text-[0.82rem] text-white/50">à {d.to}</span>
                {d.reason && <span className="mt-1 block text-[0.78rem] text-rose/80">{d.reason}</span>}
              </span>
              <Icon name="pen" className="mt-1 h-4 w-4 text-white/40" />
            </motion.button>
          ))}
        </Section>
      )}

      <Section title="Boîte de réception">
        <AnimatePresence initial={false}>
          {emails.map((e) => (
            <motion.button key={e.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} onClick={() => setOpen(e.id)} className="glass flex w-full flex-col rounded-[22px] p-3.5 text-left">
              <span className="flex items-center justify-between gap-3">
                <span className="truncate font-medium">{e.from.name}</span>
                <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[0.68rem] ${STATUS[e.status].cls}`}>{STATUS[e.status].label}</span>
              </span>
              <span className="mt-0.5 truncate text-[0.88rem] text-white/75">{e.subject}</span>
              <span className="mt-1 line-clamp-2 text-[0.8rem] leading-snug text-white/45">{e.analysis?.summary ?? e.body}</span>
              <span className="mt-2 font-mono text-[0.64rem] uppercase tracking-[0.12em] text-white/30">{fmtShort(e.receivedAt)}</span>
            </motion.button>
          ))}
        </AnimatePresence>
      </Section>

      {activity.length > 0 && (
        <Section title="Journal de Sillage">
          <ol className="space-y-2.5 px-1">
            {activity.slice(0, 12).map((a) => (
              <li key={a.id} className="flex gap-3 text-[0.85rem]">
                <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${a.tone === "auto" ? "bg-violet" : a.tone === "done" ? "bg-lime" : "bg-white/40"}`} />
                <span className="text-white/70">
                  {a.text} <span className="font-mono text-[0.7rem] text-white/30">{fmtShort(a.at)}</span>
                </span>
              </li>
            ))}
          </ol>
        </Section>
      )}

      <Sheet open={!!mail} onClose={() => setOpen(null)} title="Email">
        {mail && (
          <div>
            <p className="label">{fmtShort(mail.receivedAt)}</p>
            <h2 className="mt-2 text-[1.3rem] font-semibold leading-snug tracking-tight">{mail.subject}</h2>
            <p className="mt-1 text-white/55">
              {mail.from.name} · {mail.from.email}
            </p>
            {mail.analysis && (
              <div className="mt-5 rounded-2xl border border-violet/25 bg-violet/[0.07] p-4">
                <p className="label text-violet-300/80">Lecture de Sillage</p>
                <p className="mt-2 text-[0.95rem] leading-relaxed">{mail.analysis.summary}</p>
                <p className="mt-3 flex flex-wrap gap-1.5">
                  <span className="chip">{CAT[mail.analysis.category]}</span>
                  <span className="chip">Confiance {Math.round(mail.analysis.confidence * 100)} %</span>
                  {mail.analysis.sensitive && <span className="chip border-rose/30 text-rose">Sensible</span>}
                </p>
                <p className="mt-3 text-[0.85rem] text-white/60">{mail.analysis.reason}</p>
                {mail.clientId && (
                  <button onClick={() => (setOpen(null), setOpenClient(mail.clientId!))} className="mt-3 inline-flex items-center gap-1.5 text-[0.85rem] text-cyan">
                    <Icon name="user" className="h-4 w-4" /> Voir la fiche client
                  </button>
                )}
              </div>
            )}
            <pre className="mt-5 whitespace-pre-wrap font-sans text-[0.95rem] leading-relaxed text-white/80">{mail.body}</pre>
          </div>
        )}
      </Sheet>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <p className="label mb-2.5 px-1">{title}</p>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function OutRow({ id, to, subject, sendAt, reason }: { id: string; to: string; subject: string; sendAt: number; reason?: string }) {
  const cancel = useApp((s) => s.cancelOutgoing);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const t = () => setLeft(Math.max(0, Math.ceil((sendAt - Date.now()) / 1000)));
    t();
    const i = setInterval(t, 250);
    return () => clearInterval(i);
  }, [sendAt]);
  return (
    <div className="glass flex items-center gap-3 rounded-[22px] p-3.5">
      <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet/15 font-mono text-[0.85rem] text-violet-200">{left || <Icon name="send" className="h-4 w-4" />}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{subject}</span>
        <span className="block truncate text-[0.8rem] text-white/50">à {to}{reason ? ` · ${reason}` : ""}</span>
      </span>
      <button onClick={() => cancel(id)} className="rounded-full border border-white/15 px-3 py-1.5 text-[0.8rem] text-white/80 hover:bg-white/10">
        Annuler
      </button>
    </div>
  );
}

export function DraftSheet() {
  const d = useApp((s) => s.drafts.find((x) => x.id === s.openDraft));
  const setOpenDraft = useApp((s) => s.setOpenDraft);
  const update = useApp((s) => s.updateDraft);
  const remove = useApp((s) => s.removeDraft);
  const queue = useApp((s) => s.queue);
  return (
    <Sheet open={!!d} onClose={() => setOpenDraft(null)} title="Brouillon">
      {d && (
        <div>
          <p className="label">Réponse préparée</p>
          {d.reason && <p className="mt-2 text-[0.88rem] text-rose/85">{d.reason}</p>}
          <label className="mt-4 block text-[0.8rem] text-white/45">À</label>
          <input className="field mt-1" value={d.to} onChange={(e) => update(d.id, { to: e.target.value })} />
          <label className="mt-3 block text-[0.8rem] text-white/45">Objet</label>
          <input className="field mt-1" value={d.subject} onChange={(e) => update(d.id, { subject: e.target.value })} />
          <label className="mt-3 block text-[0.8rem] text-white/45">Message</label>
          <textarea className="field mt-1 min-h-[240px] leading-relaxed" value={d.body} onChange={(e) => update(d.id, { body: e.target.value })} />
          <button onClick={() => queue(d, 5)} className="btn mt-4 w-full bg-gradient-to-r from-violet to-rose text-white">
            <Icon name="send" strokeWidth={2} /> Envoyer
          </button>
          <button onClick={() => remove(d.id)} className="btn mt-1 w-full text-white/50 hover:text-white">
            Ne pas répondre
          </button>
        </div>
      )}
    </Sheet>
  );
}
