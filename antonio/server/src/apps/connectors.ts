import type { AppId, ContactDTO } from "@antonio/shared";
import { AppError } from "../lib/audit.js";

/**
 * Applications connectées : chaque connecteur appelle l'API publique du service
 * avec la clé personnelle (ou le jeton OAuth) de l'utilisateur.
 */

export interface AppCtx {
  token: string;
  settings: Record<string, unknown>;
}

export interface ContactInput {
  email: string;
  name: string | null;
  company: string | null;
  phone: string | null;
  address: string | null;
}

export interface TaskInput {
  title: string;
  notes: string | null;
  dueAt: Date | null;
}

export class AppAuthError extends Error {}

export interface AppConnector {
  id: AppId;
  label: string;
  kind: "crm" | "tasks" | "notes";
  auth: "token" | "oauth";
  tokenHelp: string;
  needsPage?: boolean;
  /** Vérifie la clé et renvoie le libellé du compte et des réglages utiles (espace de travail…). */
  verify(ctx: AppCtx): Promise<{ accountLabel: string; settings?: Record<string, unknown> }>;
  pushContact?(ctx: AppCtx, c: ContactDTO, remoteId: string | null): Promise<string>;
  importContacts?(ctx: AppCtx): Promise<ContactInput[]>;
  pushTask?(ctx: AppCtx, t: TaskInput): Promise<string>;
}

// ------------------------------------------------------------------ Outils communs
async function http<T>(url: string, init: RequestInit & { token?: string; bearer?: boolean } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.token && init.bearer !== false) headers.set("Authorization", `Bearer ${init.token}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  headers.set("Accept", "application/json");
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(20_000) });
  } catch (e) {
    throw new AppError(502, "app_unreachable", `Service injoignable (${(e as Error).name})`);
  }
  const text = await res.text();
  const json = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (res.status === 401 || res.status === 403) throw new AppAuthError(`Clé refusée par le service (HTTP ${res.status})`);
  if (!res.ok) {
    const detail = typeof json === "object" && json ? (json.message ?? json.error ?? json.errors?.[0]?.message ?? json[0]?.message ?? "") : String(json ?? "");
    throw new AppError(502, "app_error", `Le service a refusé la demande (HTTP ${res.status}${detail ? ` : ${String(detail).slice(0, 200)}` : ""})`);
  }
  return json as T;
}

export function splitName(name: string | null, email: string) {
  const n = (name ?? "").trim();
  if (!n) return { first: "", last: email.split("@")[0] };
  const parts = n.split(/\s+/);
  return parts.length === 1 ? { first: "", last: parts[0] } : { first: parts[0], last: parts.slice(1).join(" ") };
}

export function splitAddress(address: string | null) {
  if (!address) return { street: null, zip: null, city: null };
  const m = address.match(/^(.*?)[,\s]+(\d{5})\s+(.+)$/);
  return m ? { street: m[1].trim(), zip: m[2], city: m[3].trim() } : { street: address, zip: null, city: null };
}

// ------------------------------------------------------------------ HubSpot
const HS = "https://api.hubapi.com";
const hubspot: AppConnector = {
  id: "hubspot",
  label: "HubSpot",
  kind: "crm",
  auth: "token",
  tokenHelp: "HubSpot → Paramètres → Intégrations → Applications privées → Créer (droits : crm.objects.contacts lecture et écriture) → copier le jeton d'accès.",
  async verify({ token }) {
    await http(`${HS}/crm/v3/objects/contacts?limit=1`, { token });
    const info = await http<{ portalId?: number; uiDomain?: string }>(`${HS}/account-info/v3/details`, { token }).catch(() => ({ portalId: undefined, uiDomain: undefined }));
    return { accountLabel: info.portalId ? `HubSpot · compte ${info.portalId}` : "HubSpot" };
  },
  async pushContact({ token }, c, remoteId) {
    const { first, last } = splitName(c.name, c.email);
    const a = splitAddress(c.address);
    const properties: Record<string, string> = { email: c.email, firstname: first, lastname: last };
    if (c.phone) properties.phone = c.phone;
    if (c.company) properties.company = c.company;
    if (a.street) properties.address = a.street;
    if (a.zip) properties.zip = a.zip;
    if (a.city) properties.city = a.city;
    let id = remoteId;
    if (!id) {
      const found = await http<{ results: { id: string }[] }>(`${HS}/crm/v3/objects/contacts/search`, {
        method: "POST", token, body: JSON.stringify({ filterGroups: [{ filters: [{ propertyName: "email", operator: "EQ", value: c.email }] }], limit: 1 }),
      });
      id = found.results[0]?.id ?? null;
    }
    if (id) {
      await http(`${HS}/crm/v3/objects/contacts/${id}`, { method: "PATCH", token, body: JSON.stringify({ properties }) });
      return id;
    }
    const created = await http<{ id: string }>(`${HS}/crm/v3/objects/contacts`, { method: "POST", token, body: JSON.stringify({ properties }) });
    return created.id;
  },
  async importContacts({ token }) {
    const out: ContactInput[] = [];
    let after: string | undefined;
    do {
      const r = await http<{ results: { properties: Record<string, string | null> }[]; paging?: { next?: { after: string } } }>(
        `${HS}/crm/v3/objects/contacts?limit=100&properties=email,firstname,lastname,phone,company,address,zip,city${after ? `&after=${after}` : ""}`,
        { token },
      );
      for (const { properties: p } of r.results) {
        if (!p.email) continue;
        out.push({
          email: p.email,
          name: [p.firstname, p.lastname].filter(Boolean).join(" ") || null,
          company: p.company ?? null,
          phone: p.phone ?? null,
          address: [p.address, [p.zip, p.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || null,
        });
      }
      after = r.paging?.next?.after;
    } while (after && out.length < 500);
    return out;
  },
};

// ------------------------------------------------------------------ Pipedrive
const PD = "https://api.pipedrive.com/v1";
const pd = (path: string, token: string) => `${PD}${path}${path.includes("?") ? "&" : "?"}api_token=${encodeURIComponent(token)}`;
const pipedrive: AppConnector = {
  id: "pipedrive",
  label: "Pipedrive",
  kind: "crm",
  auth: "token",
  tokenHelp: "Pipedrive → photo de profil → Paramètres personnels → API → copier « Votre jeton d'API personnel ».",
  async verify({ token }) {
    const r = await http<{ data: { name?: string; email?: string; company_name?: string } }>(pd("/users/me", token), { token, bearer: false });
    return { accountLabel: `Pipedrive · ${r.data.company_name ?? r.data.email ?? r.data.name ?? "compte"}` };
  },
  async pushContact({ token }, c, remoteId) {
    let id = remoteId;
    if (!id) {
      const found = await http<{ data: { items: { item: { id: number } }[] } }>(pd(`/persons/search?term=${encodeURIComponent(c.email)}&fields=email&exact_match=true&limit=1`, token), { token, bearer: false });
      id = found.data?.items?.[0] ? String(found.data.items[0].item.id) : null;
    }
    const body = { name: c.name ?? c.email, email: [{ value: c.email, primary: true, label: "work" }], ...(c.phone ? { phone: [{ value: c.phone, primary: true, label: "work" }] } : {}) };
    if (id) {
      await http(pd(`/persons/${id}`, token), { method: "PUT", token, bearer: false, body: JSON.stringify(body) });
      return id;
    }
    const created = await http<{ data: { id: number } }>(pd("/persons", token), { method: "POST", token, bearer: false, body: JSON.stringify(body) });
    return String(created.data.id);
  },
  async importContacts({ token }) {
    const out: ContactInput[] = [];
    let start = 0;
    for (;;) {
      const r = await http<{ data: { name: string; email?: { value: string }[]; phone?: { value: string }[]; org_name?: string | null }[] | null; additional_data?: { pagination?: { more_items_in_collection?: boolean; next_start?: number } } }>(
        pd(`/persons?limit=100&start=${start}`, token), { token, bearer: false },
      );
      for (const p of r.data ?? []) {
        const email = p.email?.find((e) => e.value)?.value;
        if (email) out.push({ email, name: p.name ?? null, company: p.org_name ?? null, phone: p.phone?.find((x) => x.value)?.value ?? null, address: null });
      }
      const pg = r.additional_data?.pagination;
      if (!pg?.more_items_in_collection || out.length >= 500) break;
      start = pg.next_start ?? start + 100;
    }
    return out;
  },
};

// ------------------------------------------------------------------ Salesforce (OAuth)
const SF_API = "v61.0";
const sfBase = (settings: Record<string, unknown>) => `${String(settings.instanceUrl)}/services/data/${SF_API}`;
const soql = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
const salesforce: AppConnector = {
  id: "salesforce",
  label: "Salesforce",
  kind: "crm",
  auth: "oauth",
  tokenHelp: "Connexion sécurisée Salesforce. Nécessite une « Connected App » déclarée par l'administrateur de Waverti.",
  async verify({ token, settings }) {
    await http(`${sfBase(settings)}/limits`, { token });
    return { accountLabel: `Salesforce · ${new URL(String(settings.instanceUrl)).hostname}` };
  },
  async pushContact({ token, settings }, c, remoteId) {
    const { first, last } = splitName(c.name, c.email);
    const a = splitAddress(c.address);
    const body = { FirstName: first || null, LastName: last, Email: c.email, Phone: c.phone, MailingStreet: a.street, MailingPostalCode: a.zip, MailingCity: a.city };
    let id = remoteId;
    if (!id) {
      const q = await http<{ records: { Id: string }[] }>(`${sfBase(settings)}/query?q=${encodeURIComponent(`SELECT Id FROM Contact WHERE Email = '${soql(c.email)}' LIMIT 1`)}`, { token });
      id = q.records[0]?.Id ?? null;
    }
    if (id) {
      await http(`${sfBase(settings)}/sobjects/Contact/${id}`, { method: "PATCH", token, body: JSON.stringify(body) });
      return id;
    }
    const created = await http<{ id: string }>(`${sfBase(settings)}/sobjects/Contact`, { method: "POST", token, body: JSON.stringify(body) });
    return created.id;
  },
  async importContacts({ token, settings }) {
    const q = await http<{ records: { FirstName: string | null; LastName: string | null; Email: string; Phone: string | null; MailingStreet: string | null; MailingPostalCode: string | null; MailingCity: string | null; Account?: { Name?: string } | null }[] }>(
      `${sfBase(settings)}/query?q=${encodeURIComponent("SELECT FirstName, LastName, Email, Phone, MailingStreet, MailingPostalCode, MailingCity, Account.Name FROM Contact WHERE Email != null ORDER BY LastModifiedDate DESC LIMIT 500")}`,
      { token },
    );
    return q.records.map((r) => ({
      email: r.Email,
      name: [r.FirstName, r.LastName].filter(Boolean).join(" ") || null,
      company: r.Account?.Name ?? null,
      phone: r.Phone,
      address: [r.MailingStreet, [r.MailingPostalCode, r.MailingCity].filter(Boolean).join(" ")].filter(Boolean).join(", ") || null,
    }));
  },
};

// ------------------------------------------------------------------ Notion
const NOTION = "https://api.notion.com/v1";
const nh = { "Notion-Version": "2022-06-28" };
export function notionPageId(input: string): string | null {
  const hex = input.replace(/-/g, "").match(/([0-9a-f]{32})(?:[?#].*)?$/i)?.[1];
  return hex ? `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}` : null;
}
const rt = (content: string) => [{ type: "text", text: { content: content.slice(0, 1900) } }];
const para = (content: string) => ({ object: "block", type: "paragraph", paragraph: { rich_text: rt(content) } });
const notion: AppConnector = {
  id: "notion",
  label: "Notion",
  kind: "notes",
  auth: "token",
  needsPage: true,
  tokenHelp: "notion.so/my-integrations → Nouvelle intégration interne → copier le « secret ». Puis, dans Notion, ouvrez la page qui recevra vos fiches → ••• → Connexions → ajoutez l'intégration, et collez le lien de la page ici.",
  async verify({ token, settings }) {
    const me = await http<{ name?: string; bot?: { workspace_name?: string } }>(`${NOTION}/users/me`, { token, headers: nh });
    const pageId = String(settings.pageId ?? "");
    if (!pageId) throw new AppError(400, "notion_page_required", "Collez le lien de la page Notion qui recevra vos fiches clients.");
    await http(`${NOTION}/pages/${pageId}`, { token, headers: nh }).catch((e) => {
      throw new AppError(400, "notion_page_denied", `La page Notion n'est pas accessible : ajoutez l'intégration dans « ••• → Connexions » de la page. (${(e as Error).message})`);
    });
    return { accountLabel: `Notion · ${me.bot?.workspace_name ?? me.name ?? "espace"}` };
  },
  async pushContact({ token, settings }, c, remoteId) {
    // Une fiche à jour remplace l'ancienne page (archivée, récupérable dans la corbeille Notion).
    if (remoteId) await http(`${NOTION}/pages/${remoteId}`, { method: "PATCH", token, headers: nh, body: JSON.stringify({ archived: true }) }).catch(() => undefined);
    const children = [
      para(`E-mail : ${c.email}`),
      ...(c.phone ? [para(`Téléphone : ${c.phone}`)] : []),
      ...(c.address ? [para(`Adresse : ${c.address}`)] : []),
      ...(c.company ? [para(`Entreprise : ${c.company}`)] : []),
      ...(c.needs.length ? [{ object: "block", type: "heading_3", heading_3: { rich_text: rt("Besoins") } }, ...c.needs.slice(-10).map((n) => ({ object: "block", type: "bulleted_list_item", bulleted_list_item: { rich_text: rt(n.text) } }))] : []),
      ...(c.notes ? [{ object: "block", type: "heading_3", heading_3: { rich_text: rt("Notes") } }, para(c.notes)] : []),
      para(`Mis à jour par Waverti le ${new Date().toLocaleDateString("fr-FR")}`),
    ];
    const page = await http<{ id: string }>(`${NOTION}/pages`, {
      method: "POST", token, headers: nh,
      body: JSON.stringify({ parent: { page_id: settings.pageId }, icon: { type: "emoji", emoji: "👤" }, properties: { title: { title: rt(c.name ?? c.email) } }, children }),
    });
    return page.id;
  },
};

// ------------------------------------------------------------------ Todoist
const TODOIST = "https://api.todoist.com/api/v1";
const todoist: AppConnector = {
  id: "todoist",
  label: "Todoist",
  kind: "tasks",
  auth: "token",
  tokenHelp: "Todoist → Paramètres → Intégrations → Développeur → copier le « jeton d'API ».",
  async verify({ token }) {
    await http(`${TODOIST}/projects?limit=1`, { token });
    return { accountLabel: "Todoist" };
  },
  async pushTask({ token }, t) {
    const r = await http<{ id: string }>(`${TODOIST}/tasks`, {
      method: "POST", token,
      body: JSON.stringify({ content: t.title.slice(0, 500), description: t.notes ?? "", ...(t.dueAt ? { due_datetime: t.dueAt.toISOString() } : {}) }),
    });
    return String(r.id);
  },
};

// ------------------------------------------------------------------ Asana
const ASANA = "https://app.asana.com/api/1.0";
const asana: AppConnector = {
  id: "asana",
  label: "Asana",
  kind: "tasks",
  auth: "token",
  tokenHelp: "Asana → photo de profil → Paramètres → Applications → Gérer les applications de développeur → Créer un jeton d'accès personnel.",
  async verify({ token }) {
    const me = await http<{ data: { name: string; email: string; workspaces: { gid: string; name: string }[] } }>(`${ASANA}/users/me`, { token });
    const ws = me.data.workspaces[0];
    if (!ws) throw new AppError(400, "asana_workspace", "Aucun espace de travail Asana trouvé.");
    return { accountLabel: `Asana · ${ws.name}`, settings: { workspaceGid: ws.gid } };
  },
  async pushTask({ token, settings }, t) {
    const r = await http<{ data: { gid: string } }>(`${ASANA}/tasks`, {
      method: "POST", token,
      body: JSON.stringify({ data: { name: t.title.slice(0, 500), notes: t.notes ?? "", workspace: settings.workspaceGid, assignee: "me", ...(t.dueAt ? { due_at: t.dueAt.toISOString() } : {}) } }),
    });
    return r.data.gid;
  },
};

export const APP_CONNECTORS: Record<AppId, AppConnector> = { hubspot, pipedrive, salesforce, notion, todoist, asana };

// ------------------------------------------------------------------ Salesforce OAuth (échange et renouvellement)
export async function salesforceToken(loginUrl: string, form: Record<string, string>) {
  const res = await fetch(`${loginUrl}/services/oauth2/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: new URLSearchParams(form), signal: AbortSignal.timeout(20_000) });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; instance_url?: string; error_description?: string };
  if (!res.ok || !json.access_token) throw new AppAuthError(`Salesforce a refusé l'autorisation : ${json.error_description ?? res.status}`);
  return json as { access_token: string; refresh_token?: string; instance_url?: string };
}
