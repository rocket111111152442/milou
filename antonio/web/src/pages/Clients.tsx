import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import type { ContactDTO } from "@antonio/shared";
import { api, queryClient } from "../lib/api";
import { useApp } from "../lib/app-state";
import { ContactDetail, ContactRow } from "../components/contacts";
import { Empty, Loading } from "../components/ui";
import { Icon } from "../components/Icons";

export function ClientsPage() {
  const { toast } = useApp();
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: "", email: "", phone: "", address: "" });
  const list = useQuery({ queryKey: ["contacts"], queryFn: () => api<{ contacts: ContactDTO[] }>("/api/contacts") });
  const secretary = useQuery({ queryKey: ["secretary"], queryFn: () => api<{ enabled: boolean }>("/api/secretary/meetings") });
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => api<{ enabled: boolean }>("/api/secretary/meetings", { method: "PUT", body: { enabled } }),
    onSuccess: (r) => { queryClient.setQueryData(["secretary"], r); toast(r.enabled ? "Mode secrétaire activé : les demandes de rendez-vous simples reçoivent vos créneaux libres." : "Mode secrétaire en pause."); },
    onError: (e: Error) => toast(e.message),
  });
  const create = useMutation({
    mutationFn: () => api<ContactDTO>("/api/contacts", { body: draft }),
    onSuccess: (c) => { setAdding(false); setDraft({ name: "", email: "", phone: "", address: "" }); setSelected(c.id); void queryClient.invalidateQueries({ queryKey: ["contacts"] }); },
    onError: (e: Error) => toast(e.message),
  });
  const term = q.trim().toLowerCase();
  const contacts = useMemo(() => (list.data?.contacts ?? []).filter((c) => !term || [c.name, c.email, c.company, c.notes].some((v) => v?.toLowerCase().includes(term))), [list.data, term]);
  const current = selected ?? contacts[0]?.id ?? null;

  return (
    <div className="page clients-page">
      <div className="page-head clients-head">
        <div className="stack-8">
          <h1>Clients</h1>
          <p className="muted small">Vos fiches se créent toutes seules à partir de vos e-mails. Dites « appelle Alain » ou « itinéraire chez Alain ».</p>
        </div>
        <label className={`secretary-switch ${secretary.data?.enabled ? "on" : ""}`}>
          <input type="checkbox" checked={Boolean(secretary.data?.enabled)} disabled={toggle.isPending || !secretary.data} onChange={(e) => toggle.mutate(e.target.checked)} />
          <span className="switch-track"><span /></span>
          <span><strong>Mode secrétaire</strong><small>Répond seul aux demandes de rendez-vous</small></span>
        </label>
      </div>
      <div className="clients-layout">
        <aside className="clients-list">
          <div className="clients-search"><Icon.People width={16} height={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un client…" aria-label="Chercher un client" /><button className="btn small" onClick={() => setAdding((v) => !v)}>{adding ? "Fermer" : "+ Nouveau"}</button></div>
          <AnimatePresence>{adding && <motion.form className="contact-form compact" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
            <input className="input" required type="email" placeholder="E-mail" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
            <input className="input" placeholder="Nom" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <input className="input" placeholder="Téléphone" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
            <input className="input" placeholder="Adresse" value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} />
            <button className="btn primary" disabled={create.isPending}>Créer la fiche</button>
          </motion.form>}</AnimatePresence>
          {list.isLoading ? <Loading /> : contacts.length === 0 ? <Empty>{term ? "Aucun client ne correspond." : "Vos fiches clients apparaîtront ici dès vos prochains e-mails."}</Empty> : (
            <div className="contact-list">
              {contacts.map((c, i) => <motion.div key={c.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.025, 0.3) }}><ContactRow c={c} active={c.id === current} onOpen={() => setSelected(c.id)} /></motion.div>)}
            </div>
          )}
        </aside>
        <section className="clients-detail">
          <AnimatePresence mode="wait">
            {current ? <motion.div key={current} initial={{ opacity: 0, y: 10, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6 }} transition={{ type: "spring", stiffness: 260, damping: 28 }}><ContactDetail id={current} /></motion.div> : null}
          </AnimatePresence>
        </section>
      </div>
    </div>
  );
}
