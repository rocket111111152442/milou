"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { ask } from "@/lib/ask";
import { useSpeech } from "@/lib/speech";
import { useUI } from "@/store/ui";
import { Icon } from "./Icon";

export function CommandBar() {
  const [text, setText] = useState("");
  const orb = useUI((s) => s.orb);
  const setOrb = useUI((s) => s.setOrb);
  const setInterim = useUI((s) => s.setInterim);
  const { listening, interim, supported, start, stop } = useSpeech((t) => ask(t));

  useEffect(() => {
    setInterim(interim);
  }, [interim, setInterim]);
  useEffect(() => {
    if (listening) setOrb("listening");
    else if (useUI.getState().orb === "listening") setOrb("idle");
  }, [listening, setOrb]);
  // l'orbe de l'accueil déclenche la dictée
  useEffect(() => {
    const h = () => (listening ? stop() : start());
    window.addEventListener("sillage:listen", h);
    return () => window.removeEventListener("sillage:listen", h);
  }, [listening, start, stop]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    ask(text);
    setText("");
  };
  const busy = orb === "thinking";

  return (
    <form onSubmit={submit} className="glass-strong relative mx-auto flex w-full max-w-[420px] items-center gap-2 rounded-[22px] p-1.5 pl-4 backdrop-blur-xl">
      <AnimatePresence>
        {busy && <motion.span className="pointer-events-none absolute inset-x-6 -bottom-px h-px bg-gradient-to-r from-transparent via-cyan to-transparent" initial={{ opacity: 0, scaleX: 0.2 }} animate={{ opacity: 1, scaleX: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }} />}
      </AnimatePresence>
      <input
        value={listening ? interim : text}
        onChange={(e) => setText(e.target.value)}
        placeholder={listening ? "Je vous écoute…" : "Demandez-moi quelque chose"}
        className="min-w-0 flex-1 bg-transparent py-2.5 text-[0.98rem] text-white outline-none placeholder:text-white/35"
        enterKeyHint="send"
        aria-label="Votre demande"
        readOnly={listening}
      />
      {text.trim() && !listening ? (
        <button type="submit" disabled={busy} className="flex h-11 w-11 items-center justify-center rounded-[16px] bg-gradient-to-br from-violet to-cyan text-night transition active:scale-95 disabled:opacity-50" aria-label="Envoyer">
          <Icon name="send" strokeWidth={2.2} />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => (listening ? stop() : start())}
          disabled={!supported || busy}
          className={`relative flex h-11 w-11 items-center justify-center rounded-[16px] transition active:scale-95 disabled:opacity-40 ${listening ? "bg-rose text-night" : "bg-white/[0.07] text-white/85"}`}
          aria-label={listening ? "Arrêter l'écoute" : "Parler"}
          title={supported ? undefined : "La dictée n'est pas disponible sur ce navigateur"}
        >
          <Icon name="mic" strokeWidth={1.9} />
        </button>
      )}
    </form>
  );
}
