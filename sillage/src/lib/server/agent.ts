import "server-only";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import { fmtShort, freeSlots, isFree, withinHours } from "../time";
import type { AssistantResult, Snapshot } from "../types";
import { claude, FALLBACK, MODEL } from "./claude";
import { Workspace } from "./workspace";

// Prompt système stable (mis en cache) : le contexte variable (date, utilisateur) va dans le message.
const SYSTEM = `Tu es Sillage, la secrétaire personnelle d'un commercial ou d'un dirigeant de PME française, souvent sur la route.
Tu parles français, tu vouvoies si l'utilisateur vouvoie, sinon tu tutoies. Tes réponses sont lues à voix haute : une à trois phrases courtes, sans listes ni markdown, sauf si on te demande un détail.

Ce que tu sais faire, uniquement avec tes outils (n'invente jamais un client, un numéro, une adresse ou un rendez-vous) :
- retrouver un client, sa fiche, ses besoins et l'historique des échanges ;
- lire l'agenda, trouver des créneaux libres, ajouter un rendez-vous ;
- préparer un appel ou un itinéraire : l'outil place un bouton sur l'écran, l'utilisateur n'a qu'à appuyer. Dis simplement « Je vous mets l'appel » ou « L'itinéraire est prêt », ne prétends pas avoir appelé toi-même ;
- créer ou compléter une fiche client, noter un compte rendu ;
- rédiger un email : il reste en brouillon à valider d'un appui, tu ne l'envoies jamais toi-même depuis la conversation.

Quand un nom est ambigu (deux clients possibles), demande lequel. Quand on parle d'une fonction (« la comptable », « le boulanger »), cherche-la dans les fiches (fonction, entreprise, étiquettes).
Les heures sont celles du fuseau de l'utilisateur. Pour « aujourd'hui », « demain », calcule à partir de la date fournie.`;

export async function runAssistant(snapshot: Snapshot, text: string, history: { role: "user" | "assistant"; content: string }[]): Promise<AssistantResult> {
  const ws = new Workspace(structuredClone(snapshot));
  const tz = snapshot.tz;

  const tools = [
    betaZodTool({
      name: "chercher_clients",
      description: "Cherche des clients par nom, prénom, entreprise, fonction (ex. comptable), ville, besoin ou étiquette. Renvoie les fiches correspondantes.",
      inputSchema: z.object({ recherche: z.string().describe("Mots-clés, ex. « Alain », « comptable », « Bandol »") }),
      run: async ({ recherche }) => {
        const found = ws.findClients(recherche).slice(0, 6);
        return found.length ? JSON.stringify(found.map((c) => ws.describeClient(c))) : "Aucun client trouvé.";
      },
    }),
    betaZodTool({
      name: "lire_agenda",
      description: "Liste les rendez-vous entre deux dates (ISO 8601).",
      inputSchema: z.object({ debut: z.string(), fin: z.string() }),
      run: async ({ debut, fin }) => {
        const s = +new Date(debut), e = +new Date(fin);
        const list = ws.s.events.filter((ev) => +new Date(ev.start) < e && +new Date(ev.end) > s);
        return list.length
          ? JSON.stringify(list.map((ev) => ({ id: ev.id, titre: ev.title, debut: fmtShort(ev.start, tz), fin: fmtShort(ev.end, tz), lieu: ev.location, client: ev.clientId && ws.client(ev.clientId) ? ws.fullName(ws.client(ev.clientId)!) : undefined })))
          : "Aucun rendez-vous sur cette période.";
      },
    }),
    betaZodTool({
      name: "creneaux_libres",
      description: "Propose des créneaux libres en heures ouvrées à partir d'une date (ISO).",
      inputSchema: z.object({ a_partir_de: z.string(), duree_minutes: z.number().int().optional() }),
      run: async ({ a_partir_de, duree_minutes }) => {
        const slots = freeSlots(ws.s.events, ws.s.rules, a_partir_de, 5, 6, tz, duree_minutes ?? ws.s.rules.meetingMinutes);
        return JSON.stringify(slots.map((x) => ({ debut: x.start, lisible: fmtShort(x.start, tz) })));
      },
    }),
    betaZodTool({
      name: "ajouter_rendez_vous",
      description: "Ajoute un rendez-vous à l'agenda. Vérifie d'abord qu'il est libre avec lire_agenda ou creneaux_libres.",
      inputSchema: z.object({ titre: z.string(), debut: z.string(), fin: z.string(), client_id: z.string().optional(), lieu: z.string().optional() }),
      run: async ({ titre, debut, fin, client_id, lieu }) => {
        if (!isFree(ws.s.events, debut, fin)) return "Refusé : ce créneau chevauche un autre rendez-vous.";
        const c = client_id ? ws.client(client_id) : undefined;
        const ev = ws.addEvent({ title: titre, start: debut, end: fin, clientId: c?.id, location: lieu ?? c?.address });
        if (c) ws.addInteraction(c.id, { kind: "meeting", summary: `Rendez-vous fixé : ${fmtShort(debut, tz)}.` });
        ws.log(`Rendez-vous ajouté : ${titre}, ${fmtShort(debut, tz)}`, "done");
        ws.actions.push({ type: "open_view", label: "Voir l'agenda", view: "agenda" });
        return `Ajouté (${ev.id}).${withinHours(ws.s.rules, debut, fin, tz) ? "" : " Attention : en dehors des heures ouvrées."}`;
      },
    }),
    betaZodTool({
      name: "preparer_appel",
      description: "Affiche un bouton pour appeler un client depuis le téléphone de l'utilisateur (un appui).",
      inputSchema: z.object({ client_id: z.string() }),
      run: async ({ client_id }) => {
        const c = ws.client(client_id);
        if (!c) return "Client introuvable.";
        if (!c.phone) return "Ce client n'a pas de numéro dans sa fiche.";
        ws.actions.push({ type: "call", label: `Appeler ${ws.fullName(c)}`, phone: c.phone, clientId: c.id });
        return `Bouton d'appel prêt (${c.phone}).`;
      },
    }),
    betaZodTool({
      name: "preparer_itineraire",
      description: "Affiche un bouton qui ouvre l'itinéraire dans l'app de navigation du téléphone. Donner client_id, ou une adresse.",
      inputSchema: z.object({ client_id: z.string().optional(), adresse: z.string().optional() }),
      run: async ({ client_id, adresse }) => {
        const c = client_id ? ws.client(client_id) : undefined;
        const dest = adresse || c?.address;
        if (!dest) return "Pas d'adresse connue pour cette destination.";
        ws.actions.push({ type: "route", label: c ? `Itinéraire vers ${ws.fullName(c)}` : "Ouvrir l'itinéraire", destination: dest });
        return `Itinéraire prêt vers ${dest}.`;
      },
    }),
    betaZodTool({
      name: "enregistrer_client",
      description: "Crée une fiche client, ou complète une fiche existante si client_id est donné. Les besoins s'ajoutent à ceux déjà notés.",
      inputSchema: z.object({
        client_id: z.string().optional(),
        prenom: z.string().optional(),
        nom: z.string().optional(),
        entreprise: z.string().optional(),
        fonction: z.string().optional(),
        email: z.string().optional(),
        telephone: z.string().optional(),
        adresse: z.string().optional(),
        besoins: z.array(z.string()).optional(),
        etiquettes: z.array(z.string()).optional(),
      }),
      run: async (i) => {
        const { client, created } = ws.upsertClient({ id: i.client_id, firstName: i.prenom, lastName: i.nom, company: i.entreprise, role: i.fonction, email: i.email, phone: i.telephone, address: i.adresse, needs: i.besoins, tags: i.etiquettes });
        ws.log(`${created ? "Fiche créée" : "Fiche mise à jour"} : ${ws.fullName(client)}`, "done");
        ws.actions.push({ type: "open_client", label: `Fiche de ${ws.fullName(client)}`, clientId: client.id });
        return `${created ? "Créée" : "Mise à jour"} (${client.id}).`;
      },
    }),
    betaZodTool({
      name: "noter",
      description: "Ajoute une note ou un compte rendu (appel, visite) à l'historique d'un client.",
      inputSchema: z.object({ client_id: z.string(), type: z.enum(["note", "call", "meeting"]), texte: z.string() }),
      run: async ({ client_id, type, texte }) => {
        const c = ws.client(client_id);
        if (!c) return "Client introuvable.";
        ws.addInteraction(c.id, { kind: type, summary: texte });
        return "Noté.";
      },
    }),
    betaZodTool({
      name: "rediger_email",
      description: "Rédige un email en brouillon. L'utilisateur le relit et l'envoie d'un appui.",
      inputSchema: z.object({ a: z.string().describe("Adresse email du destinataire"), objet: z.string(), corps: z.string(), client_id: z.string().optional() }),
      run: async ({ a, objet, corps, client_id }) => {
        const d = ws.addDraft({ to: a, subject: objet, body: corps.includes(ws.s.rules.signature.split("\n")[1] ?? "§") ? corps : `${corps}\n\n${ws.s.rules.signature}`, clientId: client_id, reason: "Rédigé à votre demande" });
        ws.actions.push({ type: "email", label: "Relire et envoyer", draftId: d.id });
        return "Brouillon prêt à valider.";
      },
    }),
    betaZodTool({
      name: "lire_emails",
      description: "Liste les derniers emails reçus (expéditeur, objet, statut, résumé).",
      inputSchema: z.object({ seulement_non_traites: z.boolean().optional() }),
      run: async ({ seulement_non_traites }) => {
        const list = ws.s.emails.filter((m) => !seulement_non_traites || m.status === "nouveau" || m.status === "à_valider").slice(0, 10);
        return JSON.stringify(list.map((m) => ({ de: `${m.from.name} <${m.from.email}>`, objet: m.subject, recu: fmtShort(m.receivedAt, tz), statut: m.status, resume: m.analysis?.summary ?? m.body.slice(0, 220) })));
      },
    }),
  ];

  const context = `Date et heure actuelles : ${new Intl.DateTimeFormat("fr-FR", { dateStyle: "full", timeStyle: "short", timeZone: tz }).format(new Date(snapshot.now))} (fuseau ${tz}, instant ISO ${snapshot.now}).
Utilisateur : ${snapshot.owner.name}, ${snapshot.owner.company}. ${snapshot.clients.length} fiches clients, ${snapshot.events.length} rendez-vous connus.`;

  const final = await claude().beta.messages.toolRunner({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: "low" }, // assistant vocal : la vitesse prime, les outils font le travail
    ...FALLBACK,
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    tools,
    max_iterations: 8,
    messages: [
      ...history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: `<contexte>${context}</contexte>\n\n${text}` },
    ],
  });

  let reply = final.content
    .filter((b) => b.type === "text")
    .map((b) => (b as { text: string }).text)
    .join("\n")
    .trim();
  if (final.stop_reason === "refusal") reply = "Je ne peux pas traiter cette demande.";
  if (!reply) reply = ws.actions.length ? "C'est prêt." : "Je n'ai pas compris, pouvez-vous reformuler ?";

  // une seule action de chaque sorte suffit à l'écran
  const seen = new Set<string>();
  const actions = ws.actions.filter((a) => {
    const k = a.type + ("clientId" in a ? a.clientId : "") + ("destination" in a ? a.destination : "");
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { reply, actions, mutations: ws.mutations, mode: "ia" };
}
