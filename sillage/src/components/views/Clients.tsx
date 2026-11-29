"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useMemo, useState } from "react";
import { uid } from "@/lib/id";
import { mailHref, routeHref, telHref } from "@/lib/links";
import { fmtShort } from "@/lib/time";
import type { Client, Interaction } from "@/lib/types";
import { useApp } from "@/store/app";
import { Avatar } from "../Avatar";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function Clients() {
  const clients = useApp((s) => s.clients);
  const setOpenClient = useApp((s) => s.setOpenClient);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const list = useMemo(() => {
    const n = norm(q.trim());
    const all = [...clients].sort((a, b) => +new Date(b.history[0]?.at ?? b.createdAt) - +new Date(a.history[0]?.at ?? a.createdAt));
    return n ? all.filter((c) => norm([c.firstName, c.lastName, c.company, c.role, c.address, ...c.needs, ...c.tags].join(" ")).includes(n)) : all;
  }, [clients, q]);

  return (
    <div>
      <header className="flex items-end justify-between">
        <div>
          <p className="label">{clients.length} fiches</p>
          <h1 className="mt-1.5 text-[1.7rem] font-semibold tracking-tight">Clients</h1>
        </div>
        <button onClick={() => setCreating(true)} className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.07] text-white/80 hover:bg-white/10" aria-label="Nouvelle fiche">
          <Icon name="plus" />
        </button>
      </header>
      <label className="glass mt-5 flex items-center gap-2.5 rounded-2xl px-3.5">
        <Icon name="search" className="h-[18px] w-[18px] text-white/40" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, entreprise, ville, besoin…" className="w-full bg-transparent py-3 text-[0.95rem] outline-none placeholder:text-white/30" />
      </label>

      <ul className="mt-4 space-y-2">
        <AnimatePresence initial={false}>
          {list.map((c, i) => (
            <motion.li key={c.id} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ delay: Math.min(i, 10) * 0.03, type: "spring", stiffness: 380, damping: 32 }}>
              <button onClick={() => setOpenClient(c.id)} className="glass flex w-full items-center gap-3.5 rounded-[22px] p-3 text-left transition hover:bg-white/[0.06]">
                <Avatar first={c.firstName} last={c.lastName} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-medium">
                      {c.firstName} {c.lastName}
                    </span>
                    {c.createdBy === "ia" && <span className="rounded-md bg-violet/20 px-1.5 py-0.5 font-mono text-[0.6rem] text-violet-200">IA</span>}
                  </span>
                  <span className="block truncate text-[0.82rem] text-white/50">{[c.role, c.company].filter(Boolean).join(" · ") || c.email}</span>
                  {c.needs[0] && <span className="mt-1 block truncate text-[0.78rem] text-cyan/80">{c.needs[0]}</span>}
                </span>
                {c.phone && (
                  <a href={telHref(c.phone)} onClick={(e) => e.stopPropagation()} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-lime/15 text-lime" aria-label={`Appeler ${c.firstName}`}>
                    <Icon name="phone" className="h-[18px] w-[18px]" />
                  </a>
                )}
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
        {!list.length && <p className="py-10 text-center text-white/40">Aucune fiche ne correspond.</p>}
      </ul>
      <ClientForm open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

const KIND: Record<Interaction["kind"], { label: string; color: string }> = {
  email_in: { label: "Email reçu", color: "#22d3ee" },
  email_out: { label: "Email envoyé", color: "#8b5cf6" },
  call: { label: "Appel", color: "#a3e635" },
  meeting: { label: "Rendez-vous", color: "#fbbf24" },
  note: { label: "Note", color: "#f472b6" },
};

export function ClientSheet() {
  const id = useApp((s) => s.openClient);
  const c = useApp((s) => s.clients.find((x) => x.id === s.openClient));
  const events = useApp((s) => s.events);
  const setOpenClient = useApp((s) => s.setOpenClient);
  const upsert = useApp((s) => s.upsertClient);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const upcoming = c ? events.filter((e) => e.clientId === c.id && +new Date(e.end) > Date.now()) : [];

  const addNote = () => {
    if (!c || !note.trim()) return;
    upsert({ ...c, history: [{ id: uid("h_"), at: new Date().toISOString(), kind: "note", summary: note.trim() }, ...c.history] });
    setNote("");
  };

  return (
    <>
      <Sheet open={!!id && !!c && !editing} onClose={() => setOpenClient(null)} title="Fiche client">
        {c && (
          <div>
            <div className="flex items-center gap-4">
              <Avatar first={c.firstName} last={c.lastName} size={64} />
              <div className="min-w-0">
                <h2 className="text-[1.45rem] font-semibold leading-tight tracking-tight">
                  {c.firstName} {c.lastName}
                </h2>
                <p className="truncate text-white/55">{[c.role, c.company].filter(Boolean).join(" · ")}</p>
                <p className="mt-1 font-mono text-[0.66rem] uppercase tracking-[0.14em] text-white/35">
                  {c.createdBy === "ia" ? "Fiche créée par Sillage" : "Fiche manuelle"} · {fmtShort(c.createdAt)}
                </p>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-2">
              <Quick href={c.phone ? telHref(c.phone) : undefined} icon="phone" label="Appeler" tint="text-lime bg-lime/15" />
              <Quick href={c.address ? routeHref(c.address) : undefined} external icon="route" label="Itinéraire" tint="text-cyan bg-cyan/15" />
              <Quick href={c.email ? mailHref(c.email, "", "") : undefined} icon="mail" label="Écrire" tint="text-violet-300 bg-violet/15" />
            </div>

            {c.needs.length > 0 && (
              <section className="mt-7">
                <p className="label">Besoins</p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {c.needs.map((n) => (
                    <span key={n} className="chip border-cyan/20 text-cyan/90">
                      {n}
                    </span>
                  ))}
                </div>
              </section>
            )}

            <section className="mt-7 space-y-2.5">
              <p className="label">Coordonnées</p>
              <Row label="Téléphone" value={c.phone} />
              <Row label="Email" value={c.email} />
              <Row label="Adresse" value={c.address} />
              <button onClick={() => setEditing(true)} className="mt-1 inline-flex items-center gap-1.5 text-[0.85rem] text-white/55 hover:text-white">
                <Icon name="pen" className="h-4 w-4" /> Modifier la fiche
              </button>
            </section>

            {upcoming.length > 0 && (
              <section className="mt-7">
                <p className="label">À venir</p>
                {upcoming.map((e) => (
                  <p key={e.id} className="mt-2 rounded-2xl border border-amber/20 bg-amber/[0.06] px-3.5 py-2.5 text-[0.9rem]">
                    <span className="font-mono text-amber">{fmtShort(e.start)}</span> · {e.title}
                  </p>
                ))}
              </section>
            )}

            <section className="mt-7">
              <p className="label">Historique</p>
              <div className="mt-3 flex gap-2">
                <input value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addNote()} placeholder="Ajouter une note…" className="field" />
                <button onClick={addNote} className="btn-ghost px-3" aria-label="Ajouter la note">
                  <Icon name="plus" />
                </button>
              </div>
              <ol className="relative mt-4 space-y-4 border-l border-white/10 pl-5">
                {c.history.map((h) => (
                  <li key={h.id} className="relative">
                    <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full" style={{ background: KIND[h.kind].color, boxShadow: `0 0 10px ${KIND[h.kind].color}` }} />
                    <p className="font-mono text-[0.68rem] uppercase tracking-[0.12em] text-white/40">
                      {KIND[h.kind].label} · {fmtShort(h.at)} {h.auto && <span className="text-violet-300">· par Sillage</span>}
                    </p>
                    <p className="mt-0.5 text-[0.92rem] leading-relaxed text-white/80">{h.summary}</p>
                  </li>
                ))}
                {!c.history.length && <li className="text-white/40">Aucun échange pour l&apos;instant.</li>}
              </ol>
            </section>
          </div>
        )}
      </Sheet>
      {c && <ClientForm open={editing} onClose={() => setEditing(false)} client={c} />}
    </>
  );
}

function Quick({ href, icon, label, tint, external }: { href?: string; icon: string; label: string; tint: string; external?: boolean }) {
  const cls = `flex flex-col items-center gap-1.5 rounded-2xl py-3.5 text-[0.8rem] transition active:scale-95 ${href ? tint : "bg-white/[0.03] text-white/25"}`;
  return href ? (
    <a href={href} target={external ? "_blank" : undefined} rel="noreferrer" className={cls}>
      <Icon name={icon} strokeWidth={1.9} />
      {label}
    </a>
  ) : (
    <span className={cls} aria-disabled>
      <Icon name={icon} />
      {label}
    </span>
  );
}

function Row({ label, value }: { label: string; value?: string }) {
  return (
    <p className="flex gap-4 text-[0.92rem]">
      <span className="w-20 shrink-0 text-white/40">{label}</span>
      <span className={value ? "text-white/85" : "text-white/25"}>{value || "—"}</span>
    </p>
  );
}

function ClientForm({ open, onClose, client }: { open: boolean; onClose: () => void; client?: Client }) {
  const upsert = useApp((s) => s.upsertClient);
  const del = useApp((s) => s.deleteClient);
  const setOpenClient = useApp((s) => s.setOpenClient);
  const [f, setF] = useState<Record<string, string>>({});
  const val = (k: keyof Client) => f[k] ?? (client?.[k] as string | undefined) ?? "";
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const needs = f.needs ?? client?.needs.join(", ") ?? "";

  const save = () => {
    const base: Client = client ?? { id: uid("c_"), firstName: "", lastName: "", needs: [], tags: [], createdAt: new Date().toISOString(), createdBy: "manuel", history: [] };
    const next: Client = {
      ...base,
      firstName: val("firstName").trim(),
      lastName: val("lastName").trim(),
      company: val("company").trim() || undefined,
      role: val("role").trim() || undefined,
      phone: val("phone").trim() || undefined,
      email: val("email").trim() || undefined,
      address: val("address").trim() || undefined,
      needs: needs.split(",").map((x) => x.trim()).filter(Boolean),
    };
    if (!next.firstName && !next.lastName) return;
    upsert(next);
    setF({});
    onClose();
    setOpenClient(next.id);
  };

  return (
    <Sheet open={open} onClose={onClose} title={client ? "Modifier la fiche" : "Nouvelle fiche"}>
      <h2 className="text-[1.35rem] font-semibold tracking-tight">{client ? "Modifier la fiche" : "Nouvelle fiche"}</h2>
      <div className="mt-5 grid grid-cols-2 gap-2.5">
        <input className="field" placeholder="Prénom" value={val("firstName")} onChange={set("firstName")} />
        <input className="field" placeholder="Nom" value={val("lastName")} onChange={set("lastName")} />
        <input className="field col-span-2" placeholder="Entreprise" value={val("company")} onChange={set("company")} />
        <input className="field col-span-2" placeholder="Fonction (ex. comptable)" value={val("role")} onChange={set("role")} />
        <input className="field col-span-2" placeholder="Téléphone" inputMode="tel" value={val("phone")} onChange={set("phone")} />
        <input className="field col-span-2" placeholder="Email" inputMode="email" value={val("email")} onChange={set("email")} />
        <input className="field col-span-2" placeholder="Adresse complète" value={val("address")} onChange={set("address")} />
        <input className="field col-span-2" placeholder="Besoins, séparés par des virgules" value={needs} onChange={set("needs")} />
      </div>
      <button onClick={save} className="btn mt-5 w-full bg-gradient-to-r from-violet to-cyan text-night">
        <Icon name="check" strokeWidth={2.2} /> Enregistrer
      </button>
      {client && (
        <button onClick={() => confirm("Supprimer cette fiche ?") && (del(client.id), onClose())} className="btn mt-2 w-full text-rose/80 hover:text-rose">
          <Icon name="trash" /> Supprimer la fiche
        </button>
      )}
    </Sheet>
  );
}
