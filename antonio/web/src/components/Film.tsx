import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { api, queryClient } from "../lib/api";
import type { Me } from "../lib/app-state";
import { Icon } from "./Icons";
import "./film.css";

const FILM = "/waverti-film.mp4";
const POSTER = "/waverti-film-poster.webp";
const seenKey = (userId: string) => `waverti:launch-film-seen:${userId}`;

type FilmRequest = { kind: "welcome"; userId: string } | { kind: "replay" };

const FilmContext = createContext<{
  open: () => void;
  welcome: (userId: string, seen: boolean) => void;
} | null>(null);

function useFilm() {
  const context = useContext(FilmContext);
  if (!context) throw new Error("FilmProvider manquant");
  return context;
}

export function FilmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<FilmRequest | null>(null);
  const handled = useRef(new Set<string>());

  const remember = useCallback((userId: string) => {
    if (handled.current.has(userId)) return;
    handled.current.add(userId);
    try {
      localStorage.setItem(seenKey(userId), "1");
    } catch {
      // La session et le compte fonctionnent aussi sans accès au stockage local.
    }
    queryClient.setQueryData<Me>(["me"], (me) =>
      me?.user.id === userId ? { ...me, launchFilmSeen: true } : me,
    );
    // En cas de coupure, la copie locale permet de synchroniser à la prochaine visite.
    void api("/api/auth/launch-film-seen", { body: { userId } }).catch(() => undefined);
  }, []);

  const welcome = useCallback((userId: string, seen: boolean) => {
    if (seen || handled.current.has(userId)) return;
    let wasSeenOnThisBrowser = false;
    try {
      wasSeenOnThisBrowser = localStorage.getItem(seenKey(userId)) === "1";
    } catch {
      // Le serveur reste la source de vérité si ce navigateur refuse le stockage.
    }
    if (wasSeenOnThisBrowser) {
      remember(userId);
      return;
    }
    setRequest((current) => current?.kind === "welcome" && current.userId === userId
      ? current
      : { kind: "welcome", userId });
  }, [remember]);

  const open = useCallback(() => setRequest({ kind: "replay" }), []);
  const value = useMemo(() => ({ open, welcome }), [open, welcome]);

  function finishWelcome() {
    if (request?.kind === "welcome") remember(request.userId);
  }

  function dismiss() {
    finishWelcome();
    setRequest(null);
  }

  return (
    <FilmContext.Provider value={value}>
      {children}
      {request && (
        <FilmDialog
          key={request.kind === "welcome" ? request.userId : "replay"}
          intro={request.kind === "welcome"}
          onDismiss={dismiss}
          onFinish={finishWelcome}
        />
      )}
    </FilmContext.Provider>
  );
}

export function FilmWelcome({ userId, seen }: { userId: string; seen: boolean }) {
  const { welcome } = useFilm();
  useEffect(() => welcome(userId, seen), [userId, seen, welcome]);
  return null;
}

type FilmButtonProps = Omit<ComponentPropsWithoutRef<"button">, "onClick">;

export function FilmButton({ children = "Voir le film", ...props }: FilmButtonProps) {
  const { open } = useFilm();
  return <button {...props} type="button" onClick={open}>{children}</button>;
}

function FilmDialog({ intro, onDismiss, onFinish }: {
  intro: boolean;
  onDismiss: () => void;
  onFinish: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const reducedMotion = useReducedMotion();
  const [finished, setFinished] = useState(false);
  const [failed, setFailed] = useState(false);
  const autoPlay = intro && !reducedMotion;

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="waverti-film-dialog"
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget) onDismiss();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
    >
      <div className="waverti-film-card">
        <header className="waverti-film-header">
          <div>
            <h2 id={titleId}>{intro ? "Bienvenue sur Waverti" : "Le film Waverti"}</h2>
            {intro && <p>Votre journée, en clair.</p>}
          </div>
          <button type="button" className="waverti-film-close" onClick={onDismiss} aria-label="Fermer la vidéo" autoFocus>
            <Icon.Close aria-hidden="true" />
          </button>
        </header>
        <div className="waverti-film-player">
          <video
            src={FILM}
            poster={POSTER}
            preload="metadata"
            aria-label="Film de présentation de Waverti"
            autoPlay={autoPlay}
            muted={autoPlay}
            controls
            playsInline
            onError={() => setFailed(true)}
            onEnded={() => {
              setFinished(true);
              onFinish();
            }}
          />
          {failed && <div className="waverti-film-error" role="alert">
            La vidéo ne se lance pas. <a href={FILM} target="_blank" rel="noreferrer">Ouvrir le film</a>
          </div>}
        </div>
        {intro && <footer className="waverti-film-footer">
          {autoPlay && !failed && <span>Activez le son dans le lecteur.</span>}
          <button type="button" onClick={onDismiss}>{finished || failed ? "Continuer sur Waverti" : "Passer l’introduction"}</button>
        </footer>}
      </div>
    </dialog>
  );
}
