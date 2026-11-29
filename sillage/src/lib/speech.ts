"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Rec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; abort: () => void; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };

/** Dictée vocale (Chrome, Edge, Safari iOS) et lecture à voix haute des réponses. */
export function useSpeech(onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [supported, setSupported] = useState(false);
  const rec = useRef<Rec | null>(null);
  const finalCb = useRef(onFinal);
  finalCb.current = onFinal;

  useEffect(() => {
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!Ctor) return;
    setSupported(true);
    const r = new Ctor();
    r.lang = "fr-FR";
    r.interimResults = true;
    r.continuous = false;
    let text = "";
    r.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) text += res[0].transcript;
        else live += res[0].transcript;
      }
      setInterim((text + live).trim());
    };
    r.onend = () => {
      setListening(false);
      const t = text.trim();
      text = "";
      setInterim("");
      if (t) finalCb.current(t);
    };
    r.onerror = () => setListening(false);
    rec.current = r;
    return () => r.abort();
  }, []);

  const start = useCallback(() => {
    if (!rec.current) return;
    window.speechSynthesis?.cancel();
    try {
      rec.current.start();
      setListening(true);
    } catch {}
  }, []);
  const stop = useCallback(() => rec.current?.stop(), []);
  return { listening, interim, supported, start, stop };
}

export function speak(text: string, onEnd?: () => void) {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return onEnd?.();
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "fr-FR";
  u.rate = 1.04;
  const v = synth.getVoices().find((x) => x.lang.startsWith("fr") && /Amélie|Audrey|Google|Thomas|Marie/i.test(x.name)) ?? synth.getVoices().find((x) => x.lang.startsWith("fr"));
  if (v) u.voice = v;
  u.onend = () => onEnd?.();
  u.onerror = () => onEnd?.();
  synth.speak(u);
}
