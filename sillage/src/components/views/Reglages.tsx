"use client";

import { useEffect, useState } from "react";
import type { Status } from "@/lib/engine";
import type { EmailCategory } from "@/lib/types";
import { useApp } from "@/store/app";
import { Icon } from "../Icon";

const CATS: { k: EmailCategory; label: string }[] = [
  { k: "demande_rdv", label: "Demandes de rendez-vous" },
  { k: "confirmation", label: "Confirmations" },
  { k: "information", label: "Accusés de réception" },
  { k: "question_simple", label: "Questions simples" },
];

export function Reglages({ status }: { status: Status | null }) {
  const s = useApp();
  const r = s.rules;
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  return (
    <div className="pb-6">
      <header>
        <p className="label">Sillage</p>
        <h1 className="mt-1.5 text-[1.7rem] font-semibold tracking-tight">Réglages</h1>
      </header>

      <Block title="Vous">
        <div className="grid grid-cols-2 gap-2.5">
          <input className="field" value={s.owner.name} onChange={(e) => s.setOwner({ name: e.target.value })} placeholder="Nom" />
          <input className="field" value={s.owner.company} onChange={(e) => s.setOwner({ company: e.target.value })} placeholder="Entreprise" />
        </div>
        <textarea className="field mt-2.5 min-h-[88px]" value={r.signature} onChange={(e) => s.setRules({ signature: e.target.value })} placeholder="Signature des emails" />
      </Block>

      <Block title="Connexions">
        <Conn name="Intelligence (Claude)" ok={status?.ai} okText="Active" koText="Mode démo — ajoutez ANTHROPIC_API_KEY" />
        <Conn name="Boîte mail IMAP / SMTP" ok={status?.mail} okText={status?.mailUser ?? "Connectée"} koText="Non configurée — emails de démonstration" />
        <p className="mt-1 text-[0.8rem] leading-relaxed text-white/45">
          IMAP couvre Hostinger, OVH, Ionos, iCloud et Gmail (avec un mot de passe d&apos;application). Outlook et Microsoft 365 imposent une connexion OAuth : connecteur à venir.
        </p>
      </Block>

      <Block title="Réponses automatiques">
        <Toggle label="Sillage répond seul aux demandes simples" on={r.autoSend} set={(v) => s.setRules({ autoSend: v })} />
        <div className={`space-y-1 ${r.autoSend ? "" : "pointer-events-none opacity-40"}`}>
          {CATS.map((c) => (
            <Toggle key={c.k} small label={c.label} on={r.categories.includes(c.k)} set={(v) => s.setRules({ categories: v ? [...r.categories, c.k] : r.categories.filter((x) => x !== c.k) })} />
          ))}
          <Range label="Certitude minimale" value={Math.round(r.minConfidence * 100)} min={50} max={95} step={5} unit="%" set={(v) => s.setRules({ minConfidence: v / 100 })} />
          <Range label="Délai pour annuler un envoi" value={r.undoSeconds} min={5} max={120} step={5} unit="s" set={(v) => s.setRules({ undoSeconds: v })} />
        </div>
        <p className="mt-2 text-[0.8rem] leading-relaxed text-white/45">Jamais seul : prix, remises, devis, contrats, paiements, réclamations ou créneau qui n&apos;est pas libre dans l&apos;agenda. Ces emails attendent votre validation.</p>
      </Block>

      <Block title="Agenda">
        <Range label="Début de journée" value={r.workStart} min={6} max={12} step={1} unit="h" set={(v) => s.setRules({ workStart: v })} />
        <Range label="Fin de journée" value={r.workEnd} min={14} max={22} step={1} unit="h" set={(v) => s.setRules({ workEnd: v })} />
        <Range label="Durée d'un rendez-vous" value={r.meetingMinutes} min={15} max={180} step={15} unit="min" set={(v) => s.setRules({ meetingMinutes: v })} />
      </Block>

      <Block title="Voix">
        <Toggle label="Lire les réponses à voix haute" on={s.voice} set={s.setVoice} />
      </Block>

      <Block title="Avec Siri (iPhone)">
        <ol className="list-decimal space-y-1.5 pl-5 text-[0.88rem] leading-relaxed text-white/70">
          <li>Ouvrez l&apos;app Raccourcis, touchez « + ».</li>
          <li>Ajoutez l&apos;action « Dicter le texte » (langue : français).</li>
          <li>Ajoutez « Ouvrir les URL » avec : <code className="break-all rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.78rem] text-cyan">{origin || "https://…"}/?q=</code> suivi de la variable « Texte dicté ».</li>
          <li>Nommez le raccourci « Secrétaire ». Dites ensuite : « Dis Siri, Secrétaire ».</li>
        </ol>
        <p className="mt-2 text-[0.8rem] text-white/45">Sur Android : ajoutez l&apos;app à l&apos;écran d&apos;accueil, puis « Ok Google, ouvre Sillage ».</p>
      </Block>

      {status?.locked && (
        <Block title="Code d'accès">
          <input className="field" type="password" value={s.accessCode} onChange={(e) => s.setAccessCode(e.target.value)} placeholder="Code fourni par votre administrateur" />
        </Block>
      )}

      <Block title="Données">
        <p className="text-[0.85rem] leading-relaxed text-white/50">Version d&apos;essai : les fiches, l&apos;agenda et les emails restent sur cet appareil.</p>
        <button onClick={() => confirm("Effacer vos données et revenir à la démonstration ?") && s.reset()} className="btn-ghost mt-3 w-full">
          <Icon name="refresh" className="h-4 w-4" /> Réinitialiser la démonstration
        </button>
      </Block>
      <p className="mt-8 text-center text-[0.75rem] text-white/30">
        Sillage · conçu par{" "}
        <a href="https://lullin-web.com" target="_blank" rel="noopener" className="underline decoration-white/20 underline-offset-2 hover:text-white/60">
          lullin-web.com
        </a>
      </p>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="glass mt-4 rounded-[24px] p-4">
      <p className="label mb-3">{title}</p>
      {children}
    </section>
  );
}

function Conn({ name, ok, okText, koText }: { name: string; ok?: boolean; okText: string; koText: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="text-[0.92rem]">{name}</span>
      <span className={`flex items-center gap-1.5 text-right text-[0.78rem] ${ok ? "text-lime" : "text-amber/90"}`}>
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${ok ? "bg-lime" : "bg-amber"}`} />
        {ok === undefined ? "…" : ok ? okText : koText}
      </span>
    </div>
  );
}

function Toggle({ label, on, set, small }: { label: string; on: boolean; set: (v: boolean) => void; small?: boolean }) {
  return (
    <button onClick={() => set(!on)} className="flex w-full items-center justify-between gap-4 py-2 text-left" role="switch" aria-checked={on}>
      <span className={small ? "text-[0.88rem] text-white/70" : "text-[0.95rem]"}>{label}</span>
      <span className={`relative h-[26px] w-[44px] shrink-0 rounded-full transition ${on ? "bg-gradient-to-r from-violet to-cyan" : "bg-white/10"}`}>
        <span className={`absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-all duration-300 ease-out ${on ? "left-[21px]" : "left-[3px]"}`} />
      </span>
    </button>
  );
}

function Range({ label, value, min, max, step, unit, set }: { label: string; value: number; min: number; max: number; step: number; unit: string; set: (v: number) => void }) {
  return (
    <label className="block py-2">
      <span className="flex justify-between text-[0.88rem] text-white/70">
        {label}
        <span className="font-mono text-white">
          {value} {unit}
        </span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} className="mt-2 w-full accent-violet" />
    </label>
  );
}
