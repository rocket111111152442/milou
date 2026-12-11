import { useEffect, useId, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { formatCreditsFromMicros, type ConnectionDTO, type ViewId } from "@antonio/shared";
import { api, queryClient } from "../lib/api";
import { useApp, useMe, useRealtime } from "../lib/app-state";
import { Icon } from "./Icons";
import { FilmButton } from "./Film";
import "../assistant-home.css";

export const VIEW_PATHS: Record<ViewId, string> = { workspace: "/app", briefing: "/point", inbox: "/messages", agenda: "/agenda", tasks: "/taches", approvals: "/validations", history: "/historique", templates: "/modeles", rules: "/regles", connections: "/connexions", settings: "/profil", usage: "/consommation", clients: "/clients" };

type Item = { to: string; label: string; icon: ReactNode; badge?: number };

/** Marque : étoile vectorielle (plus d'emoji ni de caractère spécial comme icône). */
export function BrandMark({ size = 22 }: { size?: number }) {
  const gid = `brand-grad-${useId().replace(/:/g, "")}`;
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c4b5fd" />
          <stop offset=".55" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <path fill={`url(#${gid})`} d="M12 1.5c.5 4.6 2.3 7.6 5.3 9 1.2.6 2.9 1 5.2 1.5-2.3.5-4 .9-5.2 1.5-3 1.4-4.8 4.4-5.3 9-.5-4.6-2.3-7.6-5.3-9-1.2-.6-2.9-1-5.2-1.5 2.3-.5 4-.9 5.2-1.5 3-1.4 4.8-4.4 5.3-9Z" />
    </svg>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const me = useMe();
  const { setNavigator, toasts } = useApp();
  const navigate = useNavigate();
  const loc = useLocation();
  const reduce = useReducedMotion();
  const [moreOpen, setMoreOpen] = useState(false);
  useRealtime(Boolean(me.data));
  useEffect(() => setNavigator((v) => navigate(VIEW_PATHS[v])), [navigate, setNavigator]);
  useEffect(() => setMoreOpen(false), [loc.pathname]);
  useEffect(() => {
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") setMoreOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  const conns = useQuery({ queryKey: ["connections"], queryFn: () => api<{ connections: ConnectionDTO[] }>("/api/connections"), enabled: Boolean(me.data) });
  const billing = useQuery({ queryKey: ["billing"], queryFn: () => api<{ creditBalanceMicros: number }>("/api/billing"), enabled: Boolean(me.data), refetchInterval: 60_000 });
  const pending = useQuery({ queryKey: ["actions", "pending-count"], queryFn: () => api<{ actions: unknown[] }>("/api/actions?status=awaiting_approval"), enabled: Boolean(me.data), refetchInterval: 60_000 });
  const logout = useMutation({ mutationFn: () => api("/api/auth/logout", { method: "POST" }), onSuccess: () => { queryClient.clear(); navigate("/connexion"); } });
  const hasDemo = conns.data?.connections.some((c) => c.isDemo);
  const broken = conns.data?.connections.filter((c) => c.status === "expired" || c.status === "error") ?? [];
  const nPending = pending.data?.actions.length ?? 0;
  const name = me.data?.assistantName ?? "Waverti";
  const displayName = me.data?.user.displayName ?? "";
  const credit = billing.data ? formatCreditsFromMicros(billing.data.creditBalanceMicros) : "…";
  useEffect(() => { document.title = `${name} — Mon espace`; }, [name, loc.pathname]);

  const primary: Item[] = [
    { to: "/app", label: "Assistant", icon: <Icon.Spark /> },
    { to: "/clients", label: "Clients", icon: <Icon.People /> },
    { to: "/agenda", label: "Agenda", icon: <Icon.Calendar /> },
    { to: "/messages", label: "Messages", icon: <Icon.Inbox /> },
    { to: "/validations", label: "À valider", icon: <Icon.Shield />, badge: nPending },
  ];
  const work: Item[] = [
    { to: "/point", label: "Point du jour", icon: <Icon.Sun /> },
    { to: "/taches", label: "Tâches", icon: <Icon.Tasks /> },
    { to: "/historique", label: "Historique", icon: <Icon.History /> },
  ];
  const tune: Item[] = [
    { to: "/regles", label: "Règles", icon: <Icon.Rule /> },
    { to: "/modeles", label: "Modèles", icon: <Icon.Template /> },
    { to: "/entreprise", label: "Mon entreprise", icon: <Icon.Building /> },
    { to: "/connexions", label: "Connexions", icon: <Icon.Plug /> },
    { to: "/integrations", label: "Intégrations", icon: <Icon.Grid /> },
  ];
  const account: Item[] = [
    { to: "/profil", label: "Profil et préférences", icon: <Icon.User /> },
    { to: "/abonnement", label: "Compte et facturation", icon: <Icon.Card /> },
  ];

  const link = (it: Item) => (
    <NavLink key={it.to} to={it.to} end={it.to === "/app"} className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
      <span className="nav-icon">{it.icon}</span>
      <span className="nav-label">{it.label}</span>
      {it.badge ? <span className="nav-badge" aria-label={`${it.badge} en attente`}>{it.badge}</span> : null}
    </NavLink>
  );
  const group = (title: string, items: Item[]) => (
    <div className="nav-group">
      <div className="nav-group-title">{title}</div>
      {items.map(link)}
    </div>
  );
  const creditLink = (
    <NavLink to="/consommation" className="credit-chip" title="Votre crédit IA disponible">
      <Icon.Gauge /><span>Crédit IA</span><strong>{credit}</strong>
    </NavLink>
  );
  const filmButton = (
    <FilmButton className="nav-item film-nav-button">
      <span className="nav-icon"><Icon.Video /></span><span className="nav-label">Revoir le film</span>
    </FilmButton>
  );

  return (
    <div className={`shell studio-shell app-shell ${loc.pathname === "/app" ? "is-workspace" : ""}`}>
      <a className="skip-link" href="#contenu">Aller au contenu</a>

      {/* Ordinateur : barre latérale */}
      <aside className="app-sidebar" aria-label="Navigation">
        <NavLink className="sidebar-brand" to="/app" aria-label={`${name}, accueil`}><BrandMark size={26} /><span>{name}</span></NavLink>
        <nav className="sidebar-nav" aria-label="Navigation principale">
          <div className="nav-group">{primary.map(link)}</div>
          {group("Votre journée", work)}
          {group("Personnaliser", tune)}
          <div className="nav-group">{filmButton}</div>
        </nav>
        <div className="sidebar-foot">
          {creditLink}
          <NavLink to="/abonnement" className="account-row" aria-label="Compte et facturation">
            <span className="avatar" aria-hidden="true">{displayName.charAt(0).toUpperCase() || "A"}</span>
            <span className="account-text"><strong>{displayName || "Mon compte"}</strong><small>{me.data?.user.email}</small></span>
          </NavLink>
          <div className="sidebar-links">
            <NavLink to="/profil">Préférences</NavLink>
            <button type="button" onClick={() => logout.mutate()}>Se déconnecter</button>
          </div>
        </div>
      </aside>

      <div className="app-main studio-main">
        {/* Téléphone et tablette : barre du haut */}
        <header className="app-topbar">
          <NavLink className="sidebar-brand" to="/app" aria-label={`${name}, accueil`}><BrandMark size={22} /><span>{name}</span></NavLink>
          <div className="topbar-right">
            {nPending > 0 && <NavLink to="/validations" className="pending-pill" aria-label={`${nPending} action(s) à valider`}><span className="pending-dot" />{nPending}</NavLink>}
            <NavLink to="/abonnement" className="avatar" aria-label="Compte et facturation">{displayName.charAt(0).toUpperCase() || "A"}</NavLink>
            <button className="studio-menu-button icon-button" aria-label="Ouvrir tous les espaces" aria-expanded={moreOpen} onClick={() => setMoreOpen(true)}><Icon.Menu /></button>
          </div>
        </header>

        {(hasDemo || me.data?.engine === "demo" || broken.length > 0) && (
          <div className="status-strip" role="status">
            {hasDemo && <span className="status-chip warn">Démonstration · données fictives · aucun envoi réel</span>}
            {me.data?.engine === "demo" && <span className="status-chip">IA et voix non connectées</span>}
            {broken.length > 0 && <NavLink className="status-chip bad" to="/connexions">{broken.length} connexion(s) à rétablir</NavLink>}
          </div>
        )}

        <AnimatePresence mode="wait" initial={false}>
          <motion.main
            id="contenu"
            key={loc.pathname}
            className="studio-page-content"
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -6, transition: { duration: 0.14 } }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            {children}
          </motion.main>
        </AnimatePresence>
      </div>

      {/* Téléphone : barre d'onglets (5 entrées maximum) */}
      <nav className="app-tabbar" aria-label="Navigation principale">
        {primary.slice(0, 4).map((it) => (
          <NavLink key={it.to} to={it.to} end={it.to === "/app"} className={({ isActive }) => `tab ${isActive ? "active" : ""}`}>
            {it.icon}<span>{it.label}</span>
          </NavLink>
        ))}
        <button type="button" className={`tab ${moreOpen ? "active" : ""}`} aria-expanded={moreOpen} onClick={() => setMoreOpen(true)}>
          <span className="tab-icon-wrap"><Icon.Menu />{nPending > 0 && <span className="tab-badge">{nPending}</span>}</span><span>Plus</span>
        </button>
      </nav>

      <AnimatePresence>
        {moreOpen && (
          <>
            <motion.button className="sheet-scrim" aria-label="Fermer" onClick={() => setMoreOpen(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            <motion.nav
              className="sheet"
              aria-label="Tous les espaces"
              initial={reduce ? { opacity: 0 } : { y: "100%" }}
              animate={reduce ? { opacity: 1 } : { y: 0 }}
              exit={reduce ? { opacity: 0 } : { y: "100%", transition: { duration: 0.18 } }}
              transition={{ type: "spring", stiffness: 380, damping: 36 }}
            >
              <div className="sheet-handle" aria-hidden="true" />
              <div className="sheet-head"><strong>Tous les espaces</strong><button className="icon-button" aria-label="Fermer" onClick={() => setMoreOpen(false)}><Icon.Close /></button></div>
              <div className="sheet-scroll">
                {group("Essentiel", primary)}
                {group("Votre journée", work)}
                {group("Personnaliser", tune)}
                {group("Compte", account)}
                {filmButton}
                {creditLink}
                <div className="sheet-foot"><span className="tiny muted">{me.data?.user.email}</span><button className="btn ghost small" onClick={() => logout.mutate()}>Se déconnecter</button></div>
              </div>
            </motion.nav>
          </>
        )}
      </AnimatePresence>

      <div className="toast-zone" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} className="toast" initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, transition: { duration: 0.15 } }}>{t.text}</motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
