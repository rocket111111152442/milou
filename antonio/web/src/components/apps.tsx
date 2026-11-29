import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import type { AppId, AppIntegrationDTO } from "@antonio/shared";
import { api, queryClient } from "../lib/api";
import { fmtRelative } from "../lib/format";
import { useApp } from "../lib/app-state";

const LOGO: Record<AppId, { letter: string; color: string; what: string }> = {
  hubspot: { letter: "H", color: "#ff7a59", what: "Fiches clients envoyées et importées" },
  pipedrive: { letter: "P", color: "#1a1a1a", what: "Personnes envoyées et importées" },
  salesforce: { letter: "S", color: "#00a1e0", what: "Contacts envoyés et importés" },
  notion: { letter: "N", color: "#2f2f2f", what: "Une page par fiche client" },
  todoist: { letter: "T", color: "#e44332", what: "Vos tâches Waverti copiées" },
  asana: { letter: "A", color: "#f06a6a", what: "Vos tâches Waverti copiées" },
};

export const useApps = () => useQuery({ queryKey: ["apps"], queryFn: () => api<{ apps: AppIntegrationDTO[] }>("/api/apps") });

function AppCard({ a, index }: { a: AppIntegrationDTO; index: number }) {
  const { toast } = useApp();
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [pageUrl, setPageUrl] = useState("");
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["apps"] });
  const connect = useMutation({
    mutationFn: () => api(`/api/apps/${a.app}/connect`, { body: { token, ...(a.needsPage ? { pageUrl } : {}) } }),
    onSuccess: () => { setOpen(false); setToken(""); refresh(); toast(`${a.label} connecté.`); },
  });
  const oauth = useMutation({ mutationFn: () => api<{ url: string }>(`/api/apps/${a.app}/authorize`, { method: "POST" }), onSuccess: (r) => { window.location.href = r.url; }, onError: (e: Error) => toast(e.message) });
  const auto = useMutation({ mutationFn: (v: boolean) => api(`/api/apps/${a.app}`, { method: "PATCH", body: { autoPush: v } }), onSuccess: refresh, onError: (e: Error) => toast(e.message) });
  const remove = useMutation({ mutationFn: () => api(`/api/apps/${a.app}`, { method: "DELETE" }), onSuccess: () => { refresh(); toast(`${a.label} déconnecté.`); } });
  const importC = useMutation({
    mutationFn: () => api<{ imported: number; created: number }>(`/api/apps/${a.app}/import-contacts`, { method: "POST" }),
    onSuccess: (r) => { refresh(); void queryClient.invalidateQueries({ queryKey: ["contacts"] }); toast(`${r.imported} contact(s) lus, ${r.created} nouvelle(s) fiche(s).`); },
    onError: (e: Error) => toast(e.message),
  });
  const exportT = useMutation({
    mutationFn: () => api<{ sent: number; total: number }>(`/api/apps/${a.app}/export-tasks`, { method: "POST" }),
    onSuccess: (r) => { refresh(); toast(`${r.sent} tâche(s) envoyée(s) dans ${a.label}.`); },
    onError: (e: Error) => toast(e.message),
  });
  const logo = LOGO[a.app];
  const autoLabel = a.kind === "tasks" ? "Copier chaque nouvelle tâche" : "Envoyer chaque nouvelle fiche client";
  return (
    <motion.div className={`app-card ${a.connected ? "connected" : ""}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }}>
      <div className="app-card-top">
        <span className="app-logo" style={{ background: logo.color }} aria-hidden>{logo.letter}</span>
        <div className="grow"><strong>{a.label}</strong><p className="small muted">{a.connected ? a.accountLabel : logo.what}</p></div>
        {a.connected ? <span className={`badge ${a.status === "active" ? "ok" : "wait"}`}>{a.status === "active" ? "Connecté" : "À reconnecter"}</span> : !a.available ? <span className="badge">À configurer</span> : null}
      </div>
      {a.lastError && <p className="tiny app-error">{a.lastError}</p>}
      {a.connected ? (
        <div className="app-actions">
          <label className="check small"><input type="checkbox" checked={a.autoPush} onChange={(e) => auto.mutate(e.target.checked)} />{autoLabel}</label>
          <div className="row wrap">
            {a.kind === "crm" && <button className="btn small" disabled={importC.isPending} onClick={() => importC.mutate()}>{importC.isPending ? "Import…" : "Importer ses contacts"}</button>}
            {a.kind === "tasks" && <button className="btn small" disabled={exportT.isPending} onClick={() => exportT.mutate()}>{exportT.isPending ? "Envoi…" : "Envoyer mes tâches"}</button>}
            {a.status !== "active" && <button className="btn small primary" onClick={() => (a.auth === "oauth" ? oauth.mutate() : setOpen(true))}>Reconnecter</button>}
            <button className="btn small ghost" disabled={remove.isPending} onClick={() => remove.mutate()}>Déconnecter</button>
          </div>
          {a.lastSyncAt && <span className="tiny muted">Dernier échange {fmtRelative(a.lastSyncAt)}</span>}
        </div>
      ) : a.auth === "oauth" ? (
        <button className="btn primary small" disabled={!a.available || oauth.isPending} onClick={() => oauth.mutate()} title={a.available ? undefined : a.tokenHelp}>{a.available ? `Connecter ${a.label}` : "Bientôt disponible"}</button>
      ) : (
        <button className="btn primary small" onClick={() => setOpen((v) => !v)}>{open ? "Fermer" : `Connecter ${a.label}`}</button>
      )}
      {open && a.auth === "token" && (
        <form className="app-form" onSubmit={(e) => { e.preventDefault(); connect.mutate(); }}>
          <p className="tiny muted">{a.tokenHelp}</p>
          <input className="input" type="password" required autoComplete="off" placeholder={`Clé ${a.label}`} value={token} onChange={(e) => setToken(e.target.value)} />
          {a.needsPage && <input className="input" required placeholder="Lien de la page Notion (https://www.notion.so/…)" value={pageUrl} onChange={(e) => setPageUrl(e.target.value)} />}
          {connect.error && <div className="danger-box" role="alert">{(connect.error as Error).message}</div>}
          <button className="btn primary" disabled={connect.isPending}>{connect.isPending ? `Vérification auprès de ${a.label}…` : "Vérifier et connecter"}</button>
        </form>
      )}
    </motion.div>
  );
}

export function AppsSection() {
  const { toast } = useApp();
  const [params, setParams] = useSearchParams();
  const q = useApps();
  useEffect(() => {
    if (params.get("connected") === "salesforce") toast("Salesforce connecté.");
    if (params.get("error")) toast(`Connexion impossible : ${params.get("error")}`);
    if (params.get("connected") || params.get("error")) setParams({}, { replace: true });
  }, [params, setParams, toast]);
  if (!q.data) return null;
  const group = (title: string, kinds: AppIntegrationDTO["kind"][]) => (
    <div className="apps-group">
      <h3>{title}</h3>
      <div className="apps-grid">{q.data.apps.filter((a) => kinds.includes(a.kind)).map((a, i) => <AppCard key={a.app} a={a} index={i} />)}</div>
    </div>
  );
  return (
    <div className="stack-16">
      {group("CRM : vos fiches clients", ["crm"])}
      {group("Notes et tâches", ["notes", "tasks"])}
      <div className="apps-group">
        <h3>Documents</h3>
        <div className="app-card">
          <div className="app-card-top"><span className="app-logo" style={{ background: "linear-gradient(135deg,#18c98a,#2f8bff)" }} aria-hidden>D</span><div className="grow"><strong>Google Drive, OneDrive et SharePoint</strong><p className="small muted">Demandez « retrouve le devis Dubois » : l’assistant cherche dans vos documents.</p></div></div>
          <p className="tiny muted">Dans Connexions, sur votre compte Google ou Microsoft, autorisez « Recherche dans vos documents ». Lecture seule.</p>
          <Link className="btn small primary" style={{ alignSelf: "flex-start" }} to="/connexions">Autoriser mes documents →</Link>
        </div>
      </div>
    </div>
  );
}

/** Boutons « Envoyer vers HubSpot / Notion… » sur une fiche client. */
export function PushContactButtons({ contactId }: { contactId: string }) {
  const { toast } = useApp();
  const q = useApps();
  const push = useMutation({
    mutationFn: (app: AppId) => api<{ label: string; updated: boolean }>(`/api/apps/${app}/push-contact`, { body: { contactId } }),
    onSuccess: (r) => toast(`Fiche ${r.updated ? "mise à jour" : "envoyée"} dans ${r.label}.`),
    onError: (e: Error) => toast(e.message),
  });
  const targets = q.data?.apps.filter((a) => a.connected && (a.kind === "crm" || a.kind === "notes")) ?? [];
  if (!targets.length) return null;
  return <div className="row wrap push-targets">{targets.map((a) => <button key={a.app} className="btn small" disabled={push.isPending} onClick={() => push.mutate(a.app)}>Envoyer vers {a.label}</button>)}</div>;
}
