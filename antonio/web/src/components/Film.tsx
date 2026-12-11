import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { api, queryClient } from "../lib/api";
import type { Me } from "../lib/app-state";
import { Icon } from "./Icons";
import "./film.css";

const FILM = "/waverti-film.mp4";
const POSTER = "/waverti-film-poster.webp";
const BROWSER_SEEN_KEY = "waverti:launch-film-seen";
const seenKey = (userId: string) => `waverti:launch-film-seen:${userId}`;

type FilmRequest = { kind: "welcome"; userId?: string } | { kind: "replay" };

const FilmContext = createContext<{
  open: () => void;
  welcome: (userId?: string, seen?: boolean) => void;
} | null>(null);

function useFilm() {
  const context = useContext(FilmContext);
  if (!context) throw new Error("FilmProvider manquant");
  return context;
}

export function FilmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<FilmRequest | null>(null);
  const browserSeen = useRef(false);
  const handled = useRef(new Set<string>());

  const rememberBrowser = useCallback(() => {
    if (browserSeen.current) return;
    browserSeen.current = true;
    try {
      localStorage.setItem(BROWSER_SEEN_KEY, "1");
    } catch {
      // La page reste utilisable si le navigateur bloque le stockage.
    }
  }, []);

  const remember = useCallback((userId?: string) => {
    rememberBrowser();
    if (!userId || handled.current.has(userId)) return;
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
  }, [rememberBrowser]);

  const welcome = useCallback((userId?: string, seen = false) => {
    if (seen) {
      rememberBrowser();
      return;
    }
    let wasSeenOnThisBrowser = browserSeen.current;
    try {
      wasSeenOnThisBrowser ||= localStorage.getItem(BROWSER_SEEN_KEY) === "1"
        || (userId !== undefined && localStorage.getItem(seenKey(userId)) === "1");
    } catch {
      // Les données du compte et l’état de la session restent accessibles.
    }
    if (wasSeenOnThisBrowser) {
      remember(userId);
      return;
    }
    setRequest((current) => {
      if (current?.kind === "replay") return current;
      if (current?.kind === "welcome" && (!userId || current.userId === userId)) return current;
      return { kind: "welcome", userId };
    });
  }, [remember, rememberBrowser]);

  const open = useCallback(() => setRequest({ kind: "replay" }), []);
  const value = useMemo(() => ({ open, welcome }), [open, welcome]);

  function dismiss() {
    if (request?.kind === "welcome") remember(request.userId);
    setRequest(null);
  }

  return (
    <FilmContext.Provider value={value}>
      {children}
      {request && (
        <FilmDialog
          key={request.kind}
          intro={request.kind === "welcome"}
          onDismiss={dismiss}
        />
      )}
    </FilmContext.Provider>
  );
}

export function FilmWelcome({ userId, seen, ready = true }: { userId?: string; seen?: boolean; ready?: boolean }) {
  const { welcome } = useFilm();
  useLayoutEffect(() => {
    if (ready) welcome(userId, seen);
  }, [ready, userId, seen, welcome]);
  return null;
}

type FilmButtonProps = Omit<ComponentPropsWithoutRef<"button">, "onClick">;

export function FilmButton({ children = "Voir le film", ...props }: FilmButtonProps) {
  const { open } = useFilm();
  return <button {...props} type="button" onClick={open}>{children}</button>;
}

function FilmDialog({ intro, onDismiss }: {
  intro: boolean;
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const titleId = useId();
  const reducedMotion = useReducedMotion();
  const autoPlay = intro && !reducedMotion;
  const [manualStart, setManualStart] = useState(intro && !autoPlay);
  const [muted, setMuted] = useState(autoPlay);
  const [failed, setFailed] = useState(false);

  useLayoutEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const player = video.current;
    if (!autoPlay || !player) return;
    let active = true;
    void player.play().catch(() => {
      if (active && player.paused) setManualStart(true);
    });
    return () => { active = false; };
  }, [autoPlay]);

  function start() {
    void video.current?.play().catch(() => setManualStart(true));
  }

  return (
    <dialog
      ref={dialog}
      className={intro ? "waverti-film-dialog waverti-film-intro" : "waverti-film-dialog"}
      aria-labelledby={titleId}
      onClick={(event) => {
        if (!intro && event.target === event.currentTarget) onDismiss();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
    >
      <div className="waverti-film-card">
        {intro ? (
          <header className="waverti-film-intro-tools">
            <h2 id={titleId} className="waverti-film-intro-title">Bienvenue sur Waverti</h2>
            {muted && !failed && !manualStart && (
              <button type="button" className="waverti-film-sound" onClick={() => {
                if (video.current) video.current.muted = false;
              }}>Activer le son</button>
            )}
            <button type="button" className="waverti-film-skip" onClick={onDismiss} autoFocus>
              Passer <span aria-hidden="true">→</span>
            </button>
          </header>
        ) : (
          <header className="waverti-film-header">
            <h2 id={titleId}>Le film Waverti</h2>
            <button type="button" className="waverti-film-close" onClick={onDismiss} aria-label="Fermer la vidéo" autoFocus>
              <Icon.Close aria-hidden="true" />
            </button>
          </header>
        )}
        <div className="waverti-film-player">
          <video
            ref={video}
            src={FILM}
            poster={POSTER}
            preload="metadata"
            aria-label="Film de présentation de Waverti"
            autoPlay={autoPlay}
            muted={autoPlay}
            controls
            playsInline
            onError={() => setFailed(true)}
            onPlaying={() => setManualStart(false)}
            onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
            onEnded={intro ? onDismiss : undefined}
          />
          {manualStart && !failed && <button type="button" className="waverti-film-start" onClick={start}>Lancer le film</button>}
          {failed && <div className="waverti-film-error" role="alert">
            La vidéo ne se lance pas. <a href={FILM} target="_blank" rel="noreferrer">Ouvrir le film</a>
          </div>}
        </div>
      </div>
    </dialog>
  );
}
