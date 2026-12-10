import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { OFFERS, offerFor } from "@antonio/shared";
import { api, queryClient } from "../lib/api";
import { Icon } from "../components/Icons";
import "./account.css";

function AccountStory() {
  return (
    <aside className="wav-account-story" aria-labelledby="wav-account-story-title">
      <div className="wav-account-story-copy">
        <h2 id="wav-account-story-title">Votre journée,<br /><span>en clair.</span></h2>
        <p>Vos e-mails, vos rendez-vous et vos tâches, au même endroit.</p>
      </div>
      <div className="wav-account-art" aria-hidden="true">
        <div className="wav-account-note wav-account-note-pink">
          <Icon.Mail /><strong>Maman</strong><span>Tu m’appelles ce soir ?</span>
        </div>
        <div className="wav-account-note wav-account-note-blue">
          <Icon.Calendar /><strong>Sophie Martin</strong><span>On se voit jeudi ?</span>
        </div>
        <div className="wav-account-note wav-account-note-yellow">
          <Icon.Tasks /><strong>Ton chef</strong><span>Le devis avant 17 h.</span>
        </div>
        <div className="wav-account-board">
          <header>
            <span className="wav-account-board-mark">✦</span>
            <strong>Votre point du jour</strong>
            <Icon.Sun />
          </header>
          <div className="wav-account-board-row">
            <span className="wav-account-board-icon is-lilac"><Icon.Mail /></span>
            <span><strong>Réponse à Sophie</strong><small>Prête à relire</small></span>
          </div>
          <div className="wav-account-board-row">
            <span className="wav-account-board-icon is-blue"><Icon.Calendar /></span>
            <span><strong>Rendez-vous jeudi</strong><small>14 h 30 · Agenda</small></span>
          </div>
          <div className="wav-account-board-row">
            <span className="wav-account-board-icon is-yellow"><Icon.Tasks /></span>
            <span><strong>Relire le devis</strong><small>Aujourd’hui · Avant 17 h</small></span>
          </div>
        </div>
      </div>
      <div className="wav-account-story-footer"><Icon.Shield /> Vous choisissez ce que Waverti peut faire.</div>
    </aside>
  );
}

function AccountLayout({ mode, children }: { mode: "login" | "register"; children: ReactNode }) {
  return (
    <div className={'wav-account-page wav-account-' + mode}>
      <header className="wav-account-header">
        <Link to="/" className="wav-account-brand" aria-label="Accueil Waverti">
          <span aria-hidden="true" className="wav-account-brand-mark">✦</span>
          <span>Waverti<span className="wav-account-brand-dot">.</span></span>
        </Link>
        <Link to="/" className="wav-account-return"><span aria-hidden="true">←</span> Retour à l’accueil</Link>
      </header>
      <div className="wav-account-layout">
        <AccountStory />
        <main className="wav-account-main" aria-labelledby="wav-account-title">{children}</main>
      </div>
    </div>
  );
}

function PasswordField({ value, onChange, register = false }: { value: string; onChange: (value: string) => void; register?: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="wav-account-field">
      <label htmlFor="pw">Mot de passe</label>
      <div className="wav-account-password">
        <input
          id="pw"
          name="password"
          type={visible ? "text" : "password"}
          autoComplete={register ? "new-password" : "current-password"}
          minLength={register ? 10 : undefined}
          aria-describedby={register ? "pw-hint" : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
        />
        <button type="button" onClick={() => setVisible((current) => !current)} aria-controls="pw">
          {visible ? "Masquer" : "Afficher"}<span className="sr-only"> le mot de passe</span>
        </button>
      </div>
      {register && <small id="pw-hint">10 caractères minimum</small>}
    </div>
  );
}

function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <button className="wav-account-submit" type="submit" disabled={pending}>
      {children}<span aria-hidden="true">→</span>
    </button>
  );
}

export function LoginPage() {
  const nav = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  useEffect(() => { document.title = "Connexion — Waverti"; }, []);
  const m = useMutation({
    mutationFn: () => api("/api/auth/login", { body: { email, password } }),
    onSuccess: async () => {
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "public-status" });
      await queryClient.fetchQuery({ queryKey: ["me"], queryFn: () => api("/api/auth/me") });
      const from = location.state?.from;
      nav(typeof from === "string" && from.startsWith("/") && !from.startsWith("//") && from !== "/connexion" ? from : "/app", { replace: true });
    },
  });
  return (
    <AccountLayout mode="login">
      <form className="wav-account-form" aria-busy={m.isPending} onSubmit={(e) => { e.preventDefault(); if (!m.isPending) m.mutate(); }}>
        <div className="wav-account-intro">
          <h1 id="wav-account-title">Bon retour !</h1>
          <p>Connectez-vous pour retrouver votre espace Waverti.</p>
        </div>
        <div className="wav-account-fields">
          <div className="wav-account-field">
            <label htmlFor="em">Adresse e-mail</label>
            <input id="em" name="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <PasswordField value={password} onChange={setPassword} />
        </div>
        {m.error && <div role="alert" className="wav-account-error">{(m.error as Error).message}</div>}
        <SubmitButton pending={m.isPending}>{m.isPending ? "Connexion en cours…" : "Me connecter"}</SubmitButton>
        <p className="wav-account-switch">Pas encore de compte ? <Link to="/inscription">Créer mon espace</Link></p>
      </form>
    </AccountLayout>
  );
}

export function RegisterPage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [f, setF] = useState({
    displayName: "", email: "", password: "", organizationName: "",
    withDemo: params.get("demo") === "1", requestedPlan: offerFor(params.get("offre")).id,
  });
  useEffect(() => { document.title = "Créer mon compte — Waverti"; }, []);
  const m = useMutation({
    mutationFn: () => api("/api/auth/register", { body: f }),
    onSuccess: async () => {
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "public-status" });
      await queryClient.fetchQuery({ queryKey: ["me"], queryFn: () => api("/api/auth/me") });
      nav("/bienvenue", { replace: true });
    },
  });
  return (
    <AccountLayout mode="register">
      <form className="wav-account-form" aria-busy={m.isPending} onSubmit={(e) => { e.preventDefault(); if (!m.isPending) m.mutate(); }}>
        <div className="wav-account-intro">
          <h1 id="wav-account-title">Créez votre espace.</h1>
          <p>La création du compte est gratuite, sans carte bancaire.</p>
        </div>
        <div className="wav-account-fields">
          <div className="wav-account-field">
            <label htmlFor="dn">Votre nom</label>
            <input id="dn" name="displayName" autoComplete="name" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} required />
          </div>
          <div className="wav-account-field">
            <label htmlFor="em">Adresse e-mail</label>
            <input id="em" name="email" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
          </div>
          <PasswordField register value={f.password} onChange={(password) => setF({ ...f, password })} />
          <div className="wav-account-field">
            <label htmlFor="org">Entreprise <small>Facultatif</small></label>
            <input id="org" name="organizationName" autoComplete="organization" value={f.organizationName} onChange={(e) => setF({ ...f, organizationName: e.target.value })} />
          </div>
          <div className="wav-account-field">
            <label htmlFor="plan">L’offre qui vous intéresse</label>
            <select id="plan" name="requestedPlan" value={f.requestedPlan} onChange={(e) => setF({ ...f, requestedPlan: offerFor(e.target.value).id })}>
              {OFFERS.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.euros} €/mois</option>)}
            </select>
            <small>Le choix d’une offre ne déclenche aucun abonnement.</small>
          </div>
        </div>
        <label className="wav-account-checkbox">
          <input type="checkbox" name="withDemo" checked={f.withDemo} onChange={(e) => setF({ ...f, withDemo: e.target.checked })} />
          Ajouter des données fictives pour essayer la démo
        </label>
        {m.error && <div role="alert" className="wav-account-error">{(m.error as Error).message}</div>}
        <SubmitButton pending={m.isPending}>{m.isPending ? "Création de votre espace…" : "Créer mon espace gratuitement"}</SubmitButton>
        <p className="wav-account-switch">Déjà un compte ? <Link to="/connexion">Se connecter</Link></p>
        <p className="wav-account-data"><Link to="/#confidentialite">En savoir plus sur vos données</Link></p>
      </form>
    </AccountLayout>
  );
}
