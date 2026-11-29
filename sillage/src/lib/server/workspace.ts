import "server-only";
import { uid } from "../id";
import { fmtShort } from "../time";
import type { Action, Activity, CalEvent, Client, Draft, Interaction, Mutation, Snapshot } from "../types";

/** Copie de travail des données de l'app : les outils de l'IA lisent et écrivent ici, l'app applique ensuite les mutations. */
export class Workspace {
  actions: Action[] = [];
  mutations: Mutation[] = [];
  constructor(public s: Snapshot) {}

  fullName = (c: Client) => `${c.firstName} ${c.lastName}`.trim();

  findClients(q: string) {
    const n = norm(q);
    if (!n) return this.s.clients.slice(0, 20);
    const words = n.split(" ").filter(Boolean);
    return this.s.clients
      .map((c) => {
        const hay = norm([c.firstName, c.lastName, c.company, c.role, c.email, c.phone, c.address, ...c.tags, ...c.needs].join(" "));
        const score = words.reduce((s, w) => s + (hay.includes(w) ? 1 : 0), 0);
        return { c, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.c);
  }

  client(id: string) {
    return this.s.clients.find((c) => c.id === id);
  }

  upsertClient(patch: Partial<Client> & { id?: string }) {
    const existing = patch.id ? this.client(patch.id) : undefined;
    const merged: Client = existing
      ? {
          ...existing,
          ...strip(patch),
          needs: dedupe([...existing.needs, ...(patch.needs ?? [])]),
          tags: dedupe([...existing.tags, ...(patch.tags ?? [])]),
          history: existing.history,
        }
      : {
          id: uid("c_"),
          firstName: patch.firstName ?? "",
          lastName: patch.lastName ?? "",
          company: patch.company,
          role: patch.role,
          email: patch.email,
          phone: patch.phone,
          address: patch.address,
          needs: dedupe(patch.needs ?? []),
          tags: dedupe(patch.tags ?? ["prospect"]),
          createdAt: this.s.now,
          createdBy: "ia",
          history: [],
        };
    this.s.clients = existing ? this.s.clients.map((c) => (c.id === merged.id ? merged : c)) : [merged, ...this.s.clients];
    this.mutations.push({ op: "upsert_client", client: merged });
    return { client: merged, created: !existing };
  }

  addInteraction(clientId: string, i: Omit<Interaction, "id" | "at"> & { at?: string }) {
    const interaction: Interaction = { id: uid("h_"), at: i.at ?? this.s.now, kind: i.kind, summary: i.summary, auto: i.auto };
    const c = this.client(clientId);
    if (c) c.history = [interaction, ...c.history];
    this.mutations.push({ op: "add_interaction", clientId, interaction });
    return interaction;
  }

  addEvent(e: Omit<CalEvent, "id">) {
    const event: CalEvent = { id: uid("e_"), ...e };
    this.s.events = [...this.s.events, event].sort((a, b) => +new Date(a.start) - +new Date(b.start));
    this.mutations.push({ op: "add_event", event });
    return event;
  }

  addDraft(d: Omit<Draft, "id" | "createdAt">) {
    const draft: Draft = { id: uid("d_"), createdAt: this.s.now, ...d };
    this.mutations.push({ op: "add_draft", draft });
    return draft;
  }

  log(text: string, tone: Activity["tone"] = "info") {
    this.mutations.push({ op: "activity", activity: { id: uid("a_"), at: this.s.now, text, tone } });
  }

  describeClient(c: Client) {
    return {
      id: c.id,
      nom: this.fullName(c),
      entreprise: c.company,
      fonction: c.role,
      email: c.email,
      telephone: c.phone,
      adresse: c.address,
      besoins: c.needs,
      etiquettes: c.tags,
      historique: c.history.slice(0, 8).map((h) => `${fmtShort(h.at, this.s.tz)} · ${h.kind} · ${h.summary}`),
    };
  }
}

export const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9@+.\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const dedupe = (a: string[]) => {
  const seen = new Set<string>();
  return a.filter((x) => {
    const k = norm(x);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

function strip<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== undefined && v !== null && v !== "" && k !== "needs" && k !== "tags" && k !== "history")) as Partial<T>;
}
