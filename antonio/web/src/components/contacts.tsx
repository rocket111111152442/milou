import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { directionsUrl, telHref, type ContactDetailDTO, type ContactDTO, type DocumentHit } from "@antonio/shared";
import { api, queryClient } from "../lib/api";
import { fmtDateTime, fmtRelative } from "../lib/format";
import { isAppleDevice, useApp } from "../lib/app-state";
import { Card, Empty, Loading } from "./ui";
import { Icon } from "./Icons";
import { PushContactButtons } from "./apps";

const initials = (c: Pick<ContactDTO, "name" | "email">) =>
  (c.name ?? c.email)
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");

/** Teinte stable par client : chaque fiche a sa couleur. */
const hue = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);

export function ContactAvatar({ c, size = 40 }: { c: Pick<ContactDTO, "name" | "email">; size?: number }) {
  const h = hue(c.email);
  return (
    <span className="contact-avatar" style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, hsl(${h} 85% 62%), hsl(${(h + 60) % 360} 85% 56%))` }} aria-hidden>
      {initials(c)}
    </span>
  );
}

export function ContactRow({ c, active, onOpen }: { c: ContactDTO; active?: boolean; onOpen: () => void }) {
  return (
    <button className={`contact-row ${active ? "active" : ""}`} onClick={onOpen}>
      <ContactAvatar c={c} />
      <span className="contact-row-main">
        <strong>{c.name ?? c.email}</strong>
        <span>{[c.company, c.needs.at(-1)?.text].filter(Boolean).join(" · ") || c.email}</span>
      </span>
      {c.lastMessageAt && <span className="contact-row-when">{fmtRelative(c.lastMessageAt)}</span>}
    </button>
  );
}

export function ContactActions({ c }: { c: Pick<ContactDTO, "phone" | "address" | "email"> }) {
  return (
    <div className="contact-actions">
      {c.phone ? <a className="glow-button call" href={telHref(c.phone)}><Icon.Phone width={16} height={16} />Appeler</a> : <span className="glow-button disabled" title="Aucun numéro dans la fiche"><Icon.Phone width={16} height={16} />Pas de numéro</span>}
      {c.address ? <a className="glow-button route" href={directionsUrl(c.address, isAppleDevice())} target="_blank" rel="noopener noreferrer"><Icon.Route width={16} height={16} />Itinéraire</a> : <span className="glow-button disabled" title="Aucune adresse dans la fiche"><Icon.Route width={16} height={16} />Pas d’adresse</span>}
      <a className="glow-button mail" href={`mailto:${c.email}`}><Icon.Mail width={16} height={16} />E-mail</a>
    </div>
  );
}

const FIELDS: { key: "name" | "company" | "phone" | "address"; label: string; placeholder: string }[] = [
  { key: "name", label: "Nom", placeholder: "Prénom Nom" },
  { key: "company", label: "Entreprise", placeholder: "Entreprise" },
  { key: "phone", label: "Téléphone", placeholder: "06 12 34 56 78" },
  { key: "address", label: "Adresse", placeholder: "12 rue des Lilas, 69003 Lyon" },
];

export function ContactDetail({ id, compact, onClose }: { id: string; compact?: boolean; onClose?: () => void }) {
  const { toast } = useApp();
  const q = useQuery({ queryKey: ["contact", id], queryFn: () => api<ContactDetailDTO>(`/api/contacts/${id}`) });
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  useEffect(() => {
    if (q.data) setForm({ name: q.data.name ?? "", company: q.data.company ?? "", phone: q.data.phone ?? "", address: q.data.address ?? "", notes: q.data.notes ?? "" });
  }, [q.data]);
  const save = useMutation({
    mutationFn: () => api(`/api/contacts/${id}`, { method: "PATCH", body: form }),
    onSuccess: () => { setEditing(false); void queryClient.invalidateQueries({ queryKey: ["contact", id] }); void queryClient.invalidateQueries({ queryKey: ["contacts"] }); toast("Fiche enregistrée."); },
    onError: (e: Error) => toast(e.message),
  });
  if (!q.data) return <Card compact={compact}>{q.isError ? <Empty>Fiche introuvable.</Empty> : <Loading />}</Card>;
  const c = q.data;
  return (
    <Card compact={compact} className="contact-card" title={null} actions={onClose ? <button className="btn ghost icon small" onClick={onClose} aria-label="Fermer la fiche"><Icon.Close /></button> : undefined}>
      <div className="card-body">
      <div className="contact-hero">
        <ContactAvatar c={c} size={compact ? 44 : 64} />
        <div>
          <h2>{c.name ?? c.email}</h2>
          <p>{[c.company, c.email].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      {!compact && <ContactActions c={c} />}
      {!compact && <PushContactButtons contactId={c.id} />}
      {editing ? (
        <form className="contact-form" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          {FIELDS.map((f) => <label key={f.key}><span>{f.label}</span><input className="input" value={form[f.key] ?? ""} placeholder={f.placeholder} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} /></label>)}
          <label><span>Notes</span><textarea className="input" rows={4} value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
          <div className="row"><button className="btn primary" disabled={save.isPending}>Enregistrer</button><button type="button" className="btn ghost" onClick={() => setEditing(false)}>Annuler</button></div>
        </form>
      ) : (
        <dl className="contact-facts">
          <div><dt>Téléphone</dt><dd>{c.phone ?? <span className="muted">—</span>}</dd></div>
          <div><dt>Adresse</dt><dd>{c.address ?? <span className="muted">—</span>}</dd></div>
          {c.notes && <div className="wide"><dt>Notes</dt><dd className="pre">{c.notes}</dd></div>}
          {!compact && <button className="btn small ghost" onClick={() => setEditing(true)}><Icon.Edit width={14} height={14} />Modifier la fiche</button>}
        </dl>
      )}
      {c.needs.length > 0 && (
        <section className="contact-section">
          <h3>Ses besoins</h3>
          <ul className="needs">{[...c.needs].reverse().slice(0, compact ? 2 : 6).map((n) => <li key={`${n.at}${n.text}`}><span>{n.text}</span><small>{fmtRelative(n.at)}</small></li>)}</ul>
        </section>
      )}
      {!compact && (
        <section className="contact-section">
          <h3>Échanges <small>{c.history.length}</small></h3>
          {c.history.length === 0 ? <p className="muted small">Aucun message synchronisé.</p> : (
            <ol className="timeline">
              {c.history.slice(0, 12).map((h, i) => (
                <motion.li key={h.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i * 0.04, 0.4) }} className={h.direction}>
                  <span className="dot" />
                  <div><strong>{h.subject || "(sans objet)"}</strong><p>{h.snippet}</p><small>{h.direction === "sent" ? "Envoyé" : "Reçu"} · {fmtDateTime(h.at)}</small></div>
                </motion.li>
              ))}
            </ol>
          )}
          {c.events.length > 0 && <><h3>Rendez-vous</h3><ul className="needs">{c.events.map((e) => <li key={e.id}><span>{e.title}{e.location ? ` — ${e.location}` : ""}</span><small>{fmtDateTime(e.startAt)}</small></li>)}</ul></>}
        </section>
      )}
      </div>
    </Card>
  );
}

export function ContactsCard({ ids, title, compact, onClose }: { ids: string[]; title: string; compact?: boolean; onClose: () => void }) {
  const { applyUi } = useApp();
  const q = useQuery({ queryKey: ["contacts"], queryFn: () => api<{ contacts: ContactDTO[] }>("/api/contacts") });
  const list = q.data?.contacts.filter((c) => ids.includes(c.id)) ?? [];
  return (
    <Card compact={compact} title={`${title} · ${ids.length}`} actions={<button className="btn ghost icon small" onClick={onClose} aria-label="Fermer"><Icon.Close /></button>}>
      <div className="card-body">{ids.length === 0 ? <Empty>Aucune fiche trouvée.</Empty> : !q.data ? <Loading /> : <div className="contact-list">{list.map((c) => <ContactRow key={c.id} c={c} onOpen={() => applyUi([{ type: "focus_contact", id: c.id }])} />)}</div>}</div>
    </Card>
  );
}

export function LinkCard({ link, label, href, onClose }: { link: "call" | "directions"; label: string; href: string; onClose: () => void }) {
  return (
    <Card className={`link-card ${link}`} title={null} actions={<button className="btn ghost icon small" onClick={onClose} aria-label="Fermer"><Icon.Close /></button>}>
      <div className="card-body link-card-body">
        <span className="link-card-icon">{link === "call" ? <Icon.Phone width={26} height={26} /> : <Icon.Route width={26} height={26} />}</span>
        <div><strong>{label}</strong><p>{link === "call" ? "L’appel s’ouvre sur votre téléphone. Touchez le bouton s’il ne s’est pas lancé." : "L’itinéraire s’ouvre dans votre application de cartes."}</p></div>
        <a className={`glow-button ${link === "call" ? "call" : "route"}`} href={href} target={link === "call" ? undefined : "_blank"} rel="noopener noreferrer">{link === "call" ? "Appeler" : "Y aller"}</a>
      </div>
    </Card>
  );
}

export function DocumentsCard({ hits, title, compact, onClose }: { hits: DocumentHit[]; title: string; compact?: boolean; onClose: () => void }) {
  return (
    <Card compact={compact} title={`${title} · ${hits.length}`} actions={<button className="btn ghost icon small" onClick={onClose} aria-label="Fermer"><Icon.Close /></button>}>
      <div className="card-body">
        {hits.length === 0 ? <Empty>Aucun document trouvé.</Empty> : (
          <div className="doc-list">
            {hits.map((h, i) => (
              <motion.a key={h.url} className="doc-row" href={h.url} target="_blank" rel="noopener noreferrer" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.04, 0.4) }}>
                <span className={`doc-badge ${h.source}`}>{(h.kind ?? "doc").slice(0, 4).toUpperCase()}</span>
                <span className="doc-main"><strong>{h.name}</strong><small>{h.source === "google" ? "Google Drive" : "OneDrive / SharePoint"} · {h.account}{h.modifiedAt ? ` · ${fmtRelative(h.modifiedAt)}` : ""}</small></span>
                <span aria-hidden>↗</span>
              </motion.a>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
