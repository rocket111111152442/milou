import { addDays, atLocal, dayKey, TZ } from "./time";
import type { CalEvent, Client, Email, Rules } from "./types";

export const DEFAULT_RULES: Rules = {
  autoSend: true,
  categories: ["demande_rdv", "confirmation", "information"],
  minConfidence: 0.8,
  workStart: 9,
  workEnd: 18,
  meetingMinutes: 60,
  undoSeconds: 20,
  signature: "Bien cordialement,\nElvin Morel\nMorel Équipements — 06 12 34 56 78",
};

/** Données de démonstration, calées sur le jour courant pour que tout soit « vivant ». */
export function seed(now = new Date()) {
  const today = dayKey(now, TZ);
  const at = (d: number, h: number, m = 0) => atLocal(addDays(today, d), h, m, TZ).toISOString();
  const ago = (hours: number) => new Date(+now - hours * 3600_000).toISOString();

  const clients: Client[] = [
    {
      id: "c_sophie",
      firstName: "Sophie",
      lastName: "Laurent",
      company: "Cabinet Laurent & Associés",
      role: "Comptable",
      email: "s.laurent@cabinet-laurent.fr",
      phone: "04 94 22 18 40",
      address: "12 avenue de la République, 83000 Toulon",
      needs: ["Bilan annuel", "Déclaration de TVA trimestrielle"],
      tags: ["comptable", "partenaire"],
      createdAt: ago(24 * 90),
      createdBy: "manuel",
      history: [
        { id: "h1", at: ago(24 * 6), kind: "email_in", summary: "Demande les factures fournisseurs d'octobre." },
        { id: "h2", at: ago(24 * 5), kind: "email_out", summary: "Factures envoyées en pièce jointe." },
      ],
    },
    {
      id: "c_marc",
      firstName: "Marc",
      lastName: "Ferrand",
      company: "Boulangerie Ferrand",
      role: "Gérant",
      email: "marc@boulangerie-ferrand.fr",
      phone: "06 71 45 22 09",
      address: "3 place de la Liberté, 83140 Six-Fours-les-Plages",
      needs: ["Four mixte 10 niveaux", "Contrat d'entretien"],
      tags: ["client", "chaud"],
      createdAt: ago(24 * 40),
      createdBy: "ia",
      history: [
        { id: "h3", at: ago(24 * 12), kind: "meeting", summary: "Visite de l'atelier, mesure de l'emplacement du four." },
        { id: "h4", at: ago(24 * 3), kind: "call", summary: "Hésite entre deux modèles, attend le devis révisé." },
      ],
    },
    {
      id: "c_julie",
      firstName: "Julie",
      lastName: "Navarro",
      company: "Hôtel Les Embruns",
      role: "Directrice",
      email: "direction@hotel-lesembruns.fr",
      phone: "04 94 07 31 66",
      address: "48 corniche de Tamaris, 83500 La Seyne-sur-Mer",
      needs: ["Rénovation cuisine du restaurant", "Livraison avant mars"],
      tags: ["client"],
      createdAt: ago(24 * 20),
      createdBy: "ia",
      history: [{ id: "h5", at: ago(24 * 9), kind: "email_in", summary: "Premier contact : projet de rénovation de la cuisine." }],
    },
    {
      id: "c_karim",
      firstName: "Karim",
      lastName: "Benali",
      company: "Pizzeria Il Forno",
      email: "ilforno.karim@gmail.com",
      phone: "07 68 12 90 33",
      address: "15 rue Nationale, 83110 Sanary-sur-Mer",
      needs: ["Four à pizza électrique"],
      tags: ["prospect"],
      createdAt: ago(24 * 2),
      createdBy: "ia",
      history: [{ id: "h6", at: ago(24 * 2), kind: "email_in", summary: "Demande une documentation sur les fours à pizza." }],
    },
  ];

  const events: CalEvent[] = [
    { id: "e1", title: "Rendez-vous chez Julie Navarro", start: at(0, 9, 30), end: at(0, 10, 30), clientId: "c_julie", location: clients[2].address },
    { id: "e2", title: "Point bilan avec la comptable", start: at(0, 14), end: at(0, 15), clientId: "c_sophie", location: clients[0].address },
    { id: "e3", title: "Démonstration du four — Boulangerie Ferrand", start: at(0, 16, 30), end: at(0, 17, 30), clientId: "c_marc", location: clients[1].address },
    { id: "e4", title: "Salon Équip'Hôtel — préparation", start: at(1, 10), end: at(1, 12) },
    { id: "e5", title: "Appel fournisseur Rational", start: at(2, 11), end: at(2, 11, 30) },
  ];

  const emails: Email[] = [
    {
      id: "m1",
      from: { name: "Alain Dubois", email: "alain.dubois@brasserie-du-port.fr" },
      subject: "Projet cuisine — Brasserie du Port",
      body: `Bonjour Monsieur Morel,

Je suis Alain Dubois, gérant de la Brasserie du Port à Bandol. Un confrère m'a donné vos coordonnées.
Nous refaisons notre cuisine en début d'année : il nous faudrait une friteuse double bac, une plonge professionnelle et probablement un piano de cuisson.

Seriez-vous disponible jeudi après-midi pour passer voir les lieux ? Sinon vendredi matin me convient aussi.
L'adresse : 7 quai Charles de Gaulle, 83150 Bandol. Vous pouvez me joindre au 06 58 21 47 90.

Cordialement,
Alain Dubois`,
      receivedAt: ago(0.6),
      status: "nouveau",
    },
    {
      id: "m2",
      from: { name: "Julie Navarro", email: "direction@hotel-lesembruns.fr" },
      subject: "Re: Rendez-vous de ce matin",
      body: "Bonjour Elvin, je vous confirme notre rendez-vous de ce matin à 9h30 à l'hôtel. Le chef sera présent. À tout à l'heure, Julie",
      receivedAt: ago(14),
      status: "nouveau",
      clientId: "c_julie",
    },
    {
      id: "m3",
      from: { name: "Marc Ferrand", email: "marc@boulangerie-ferrand.fr" },
      subject: "Devis four — remise ?",
      body: "Bonjour, j'ai bien reçu le devis révisé. C'est encore un peu au-dessus de mon budget : pouvez-vous faire un geste sur le prix ou étaler le paiement sur 12 mois ? Marc",
      receivedAt: ago(3),
      status: "nouveau",
      clientId: "c_marc",
    },
  ];

  return { clients, events, emails };
}
