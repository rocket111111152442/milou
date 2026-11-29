export type Interaction = {
  id: string;
  at: string; // ISO
  kind: "email_in" | "email_out" | "call" | "meeting" | "note";
  summary: string;
  auto?: boolean; // fait par Sillage sans validation
};

export type Client = {
  id: string;
  firstName: string;
  lastName: string;
  company?: string;
  role?: string;
  email?: string;
  phone?: string;
  address?: string;
  needs: string[];
  tags: string[];
  createdAt: string;
  createdBy: "ia" | "manuel";
  history: Interaction[];
};

export type CalEvent = {
  id: string;
  title: string;
  start: string; // ISO
  end: string; // ISO
  clientId?: string;
  location?: string;
  auto?: boolean;
};

export type Email = {
  id: string;
  from: { name: string; email: string };
  to?: string;
  subject: string;
  body: string;
  receivedAt: string;
  status: "nouveau" | "analysé" | "répondu_auto" | "à_valider" | "ignoré";
  analysis?: EmailAnalysis;
  clientId?: string;
};

export type EmailCategory =
  | "demande_rdv"
  | "confirmation"
  | "question_simple"
  | "information"
  | "demande_devis"
  | "reclamation"
  | "commande"
  | "autre";

export type EmailAnalysis = {
  summary: string;
  category: EmailCategory;
  needs: string[];
  reply: { subject: string; body: string };
  slot?: { start: string; end: string } | null;
  confidence: number;
  sensitive: boolean;
  decision: "envoi_auto" | "à_valider" | "aucune_réponse";
  reason: string;
};

export type Draft = {
  id: string;
  to: string;
  subject: string;
  body: string;
  clientId?: string;
  emailId?: string;
  createdAt: string;
  reason?: string;
  auto?: boolean; // part seul après le délai d'annulation
};

export type Rules = {
  autoSend: boolean;
  categories: EmailCategory[]; // catégories autorisées à partir seules
  minConfidence: number; // 0–1
  workStart: number; // heure
  workEnd: number;
  meetingMinutes: number;
  undoSeconds: number;
  signature: string;
};

export type Activity = { id: string; at: string; text: string; tone: "auto" | "info" | "done" };

/** Ce que l'assistant demande au téléphone de faire (toujours sur un appui de l'utilisateur). */
export type Action =
  | { type: "call"; label: string; phone: string; clientId?: string }
  | { type: "route"; label: string; destination: string }
  | { type: "email"; label: string; draftId: string }
  | { type: "open_client"; label: string; clientId: string }
  | { type: "open_view"; label: string; view: View };

export type View = "accueil" | "clients" | "agenda" | "courrier" | "reglages";

/** Modifications calculées côté serveur, appliquées par l'app. */
export type Mutation =
  | { op: "upsert_client"; client: Client }
  | { op: "add_interaction"; clientId: string; interaction: Interaction }
  | { op: "add_event"; event: CalEvent }
  | { op: "add_draft"; draft: Draft }
  | { op: "update_email"; emailId: string; patch: Partial<Email> }
  | { op: "activity"; activity: Activity };

export type Snapshot = {
  now: string; // ISO de l'appareil
  tz: string;
  owner: { name: string; company: string };
  clients: Client[];
  events: CalEvent[];
  emails: Email[];
  rules: Rules;
};

export type AnalyzeResult = { mutations: Mutation[]; mode: "ia" | "demo"; error?: string };

export type AssistantResult = {
  reply: string;
  actions: Action[];
  mutations: Mutation[];
  mode: "ia" | "demo";
};
