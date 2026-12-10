import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "react-router-dom";
import { BrandMark } from "../components/Shell";
import { FilmButton } from "../components/Film";
import { Icon } from "../components/Icons";
import { PaperStory } from "../components/PaperStory";
import { api } from "../lib/api";
import { useMe } from "../lib/app-state";
import { LandingSections } from "./LandingSections";
import "../paper-home.css";

export interface PublicStatus {
  billingEnabled: boolean;
  services: { ai: boolean; voice: boolean; google: boolean; microsoft: boolean; automationApi: boolean };
}

export const usePublicStatus = () => useQuery({
  queryKey: ["public-status"],
  queryFn: () => api<PublicStatus>("/api/public/status"),
  staleTime: 60_000,
});

export function Brand() {
  const { pathname } = useLocation();
  return <Link className="paper-brand" to="/" aria-label="Waverti, accueil" onClick={(event) => {
    if (pathname === "/" && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }}>
    <span className="paper-brand-mark" aria-hidden="true"><BrandMark size={26} /></span>
    <span>Waverti<span className="paper-brand-dot">.</span></span>
  </Link>;
}

const navLinks = [
  ["#comment", "Comment ça marche"], ["#fonctionnalites", "Fonctionnalités"],
  ["#integrations", "Intégrations"], ["#tarifs", "Tarifs"],
] as const;

export function LandingPage() {
  const me = useMe();
  const status = usePublicStatus();
  const { hash } = useLocation();
  const [menu, setMenu] = useState(false);
  const signedIn = Boolean(me.data);
  const destination = signedIn ? "/app" : "/inscription";

  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Waverti — Votre journée, en clair.";
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setMenu(false); };
    window.addEventListener("keydown", close);
    return () => {
      document.title = previousTitle;
      window.removeEventListener("keydown", close);
    };
  }, []);

  useEffect(() => {
    if (!hash) return;
    const frame = requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [hash]);

  return <div className="paper-page">
    <a className="paper-skip" href="#contenu">Aller au contenu</a>
    <header className="paper-header">
      <div className="paper-nav">
        <Brand />
        <nav id="paper-menu" className={menu ? "paper-nav-links is-open" : "paper-nav-links"} aria-label="Présentation">
          {navLinks.map(([url, label]) => <a key={url} href={url} onClick={() => setMenu(false)}>{label}</a>)}
        </nav>
        <div className="paper-nav-actions">
          <Link className="paper-login" to={signedIn ? "/app" : "/connexion"}>{signedIn ? "Mon espace" : "Connexion"}</Link>
          <Link className="paper-btn paper-btn-primary paper-nav-cta" to={destination}>
            {signedIn ? "Ouvrir Waverti" : "Créer mon compte"}<span aria-hidden="true">↗</span>
          </Link>
          <button className="paper-menu-toggle" type="button" aria-label={menu ? "Fermer le menu" : "Ouvrir le menu"}
            aria-controls="paper-menu" aria-expanded={menu} onClick={() => setMenu((open) => !open)}>
            {menu ? <Icon.Close /> : <Icon.Menu />}
          </button>
        </div>
      </div>
    </header>
    <main id="contenu">
      <PaperStory destination={destination} signedIn={signedIn} />
      <LandingSections billingEnabled={Boolean(status.data?.billingEnabled)} isSignedIn={signedIn} services={status.data?.services} />
      <section id="demonstration" className="paper-film-section" aria-labelledby="paper-film-title">
        <div className="paper-film-copy">
          <span className="paper-film-duration">Le film · 49 s</span>
          <h2 id="paper-film-title">Une journée<br />avec Waverti.</h2>
          <p>D’une boîte qui déborde à une journée bien rangée.</p>
          <FilmButton className="paper-btn paper-btn-video"><span className="paper-play" aria-hidden="true">▶</span>Voir le film</FilmButton>
        </div>
        <FilmButton className="paper-film-card" aria-label="Voir le film Waverti">
          <img src="/waverti-film-poster.webp" width="1280" height="720" alt="" loading="lazy" decoding="async" />
          <span className="paper-film-card-play" aria-hidden="true">▶</span>
        </FilmButton>
      </section>
    </main>
    <footer className="paper-footer">
      <div><Brand /><p>Votre journée, en clair.</p></div>
      <nav aria-label="Liens de pied de page">
        <a href="#fonctionnalites">Fonctionnalités</a>
        <a href="#tarifs">Tarifs</a>
        <a href="#confidentialite">Vos données</a>
        <a href="#faq">FAQ</a>
        <FilmButton>Revoir le film</FilmButton>
      </nav>
      <span>© {new Date().getFullYear()} Waverti</span>
    </footer>
  </div>;
}
