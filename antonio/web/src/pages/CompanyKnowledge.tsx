import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, queryClient } from "../lib/api";
import { useMe } from "../lib/app-state";
import { Card, Loading, PageHead } from "../components/ui";
import { useApp } from "../lib/app-state";

type Knowledge = { context: string; links: string[]; updatedAt?: string | null };

export function CompanyKnowledgePage() {
  const me = useMe();
  const { toast } = useApp();
  const q = useQuery({ queryKey: ["business-knowledge"], queryFn: () => api<{ knowledge: Knowledge }>("/api/business-knowledge") });
  const [context, setContext] = useState("");
  const [links, setLinks] = useState("");
  useEffect(() => {
    if (q.data) { setContext(q.data.knowledge.context); setLinks(q.data.knowledge.links.join("\n")); }
  }, [q.data]);
  const save = useMutation({
    mutationFn: () => api("/api/business-knowledge", { method: "PUT", body: { context, links: links.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) } }),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["business-knowledge"] }); toast("Les informations de l’entreprise sont enregistrées."); },
    onError: (e: Error) => toast(e.message),
  });
  if (!q.data) return <div className="page"><Loading /></div>;
  const canEdit = me.data?.user.role === "owner" || me.data?.user.role === "admin";
  return <div className="page stack-16">
    <PageHead title="Mon entreprise" subtitle="Donnez à Waverti les informations fiables pour vous aider et répondre aux clients." />
    <Card title="Les informations utiles">
      <div className="card-body stack-12">
        <p className="small muted">Présentez votre activité, vos offres, vos clients, vos procédures, vos zones, vos limites et les réponses habituelles. Plus la fiche est précise, moins l’assistant aura besoin de vous interrompre.</p>
        <div className="field"><label htmlFor="company-context">Informations de l’entreprise</label><textarea id="company-context" className="textarea" rows={12} maxLength={30000} value={context} onChange={(e) => setContext(e.target.value)} placeholder="Ex. Nous sommes… Nous proposons… Nos horaires… Pour les demandes de prix… Nous ne promettons jamais…" disabled={!canEdit} /></div>
        <div className="field"><label htmlFor="company-links">Liens utiles (un par ligne)</label><textarea id="company-links" className="textarea" rows={4} value={links} onChange={(e) => setLinks(e.target.value)} placeholder="https://…" disabled={!canEdit} /><span className="tiny muted">Les liens sont enregistrés comme références. Pour que l’assistant utilise leur contenu, collez aussi les informations importantes dans la fiche.</span></div>
        {canEdit ? <button className="btn primary" onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Enregistrement…" : "Enregistrer"}</button> : <p className="tiny muted">Seul le responsable de l’espace peut modifier cette fiche.</p>}
      </div>
    </Card>
    <Card title="Réponses automatiques, sous contrôle">
      <div className="card-body stack-8"><p className="small">Dans <strong>Profil → Ce que l’assistant peut faire seul</strong>, choisissez le mode automatique pour les messages si vous voulez qu’il réponde sans vous attendre.</p><p className="small muted">Il ne répond automatiquement qu’aux demandes simples dont la réponse est clairement dans cette fiche. Les prix, contrats, urgences, pièces jointes, messages suspects ou sujets ambigus restent à valider. Aucun message n’est supprimé.</p></div>
    </Card>
  </div>;
}
