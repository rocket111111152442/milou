import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { FilmButton } from "./Film";
import { PaperPhones } from "./PaperPhones";

type PaperKind = "mail" | "agenda" | "notes";
type Placement = readonly [x: number, y: number, tilt: number, size: number, layer: number];

function paper(
  id: string, from: string, detail: string, meta: string, tone: string,
  desktop: Placement, mobile?: Placement,
) {
  return { id, from, detail, meta, tone, desktop, mobile };
}

const groups = [
  { kind: "mail", title: "Messages", notes: [
    paper("sophie", "Sophie Martin", "Un créneau pour jeudi ?", "08:42", "pink", [15, 20, -16, 1.18, 9], [24, 10, -15, 1.13, 8]),
    paper("atelier", "Atelier Lumen", "Retour sur la proposition", "08:38", "lilac", [89, 76, 14, 1.05, 8], [78, 84, 14, 1.06, 8]),
    paper("karim", "Karim B.", "Compte rendu de réunion", "08:29", "mint", [27, 89, 12, .93, 6]),
    paper("hugo", "Hugo", "Tu as reçu le brief ?", "08:16", "blue", [80, 18, -21, .84, 4], [58, 5, 14, .8, 2]),
    paper("emma", "Emma", "Les fichiers sont prêts", "07:58", "pink", [2, 66, -25, .89, 4]),
    paper("compta", "La compta", "Le reçu de novembre", "Hier", "paper", [6, 15, 18, .9, 3]),
    paper("camille", "Camille", "On fait le point ?", "Hier", "yellow", [95, 46, -18, .97, 5], [93, 75, -22, .83, 3]),
    paper("paul", "Paul", "Merci pour ton retour", "Hier", "paper", [45, 5, 17, .82, 4]),
  ] },
  { kind: "agenda", title: "Agenda", notes: [
    paper("cafe", "Café avec Alex", "Au café du coin", "08:45", "paper", [33, 11, -14, .74, 5]),
    paper("chef", "Le chef", "Point d’équipe", "09:30", "blue", [88, 25, 18, 1.13, 9], [77, 13, 16, 1.06, 7]),
    paper("planning", "Planning équipe", "Revoir la semaine", "10:30", "mint", [99, 32, -8, 1.03, 3], [3, 21, 17, .75, 2]),
    paper("design", "Revue design", "Avec l’équipe créa", "11:30", "pink", [2, 37, 10, .87, 4]),
    paper("client", "Client Dumas", "Rendez-vous", "14:00", "lilac", [14, 72, -12, 1.13, 10], [24, 83, -15, 1.14, 9]),
    paper("equipe", "L’équipe", "Présentation", "15:00", "pink", [60, 10, -8, .91, 5]),
    paper("atelier-rdv", "Atelier Lumen", "Visio de suivi", "16:00", "blue", [70, 89, -20, .86, 6], [57, 92, -13, .74, 3]),
    paper("cal-course", "Cours de sport", "Penser au sac", "18:00", "yellow", [3, 92, 21, .96, 4]),
  ] },
  { kind: "notes", title: "Bloc-notes", notes: [
    paper("maman", "Maman", "Tu m’appelles ce soir ?", "Ce soir", "yellow", [13, 43, 13, 1.15, 10], [31, 24, 13, 1.05, 10]),
    paper("banque", "La banque", "Régler la facture", "Aujourd’hui", "mint", [86, 52, -14, 1.15, 10], [73, 23, -16, 1.12, 9]),
    paper("lea", "Léa", "Préparer le dossier client", "À faire", "yellow", [62, 96, -12, 1.07, 9], [14, 74, 19, .79, 2]),
    paper("commande", "Fournisseur", "Suivre la livraison", "À faire", "paper", [16, 58, -19, .8, 7]),
    paper("devis", "Devis", "Relire avant envoi", "À faire", "peach", [97, 65, 23, .88, 4]),
    paper("liste", "Liste du matin", "Envoyer les pièces", "Aujourd’hui", "blue", [93, 12, 8, .88, 3]),
    paper("cadeau", "Anniversaire", "Trouver une idée", "Cette semaine", "peach", [13, 96, -16, .88, 4], [96, 93, 19, .79, 4]),
    paper("appel", "Rappel", "Appeler l’atelier", "À faire", "lilac", [96, 87, -22, .86, 6]),
  ] },
] as const;

// Alterne les destinations pour montrer les trois écrans se remplir ensemble.
const scattered = groups[0].notes.flatMap((_, index) =>
  groups.map(({ kind, notes }) => ({ ...notes[index], kind })),
);

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (value: number) => value * value * (3 - 2 * value);
const step = (value: number, start: number, end: number) => ease(clamp((value - start) / (end - start)));

interface PaperSound { context: AudioContext; buffer: AudioBuffer }

function buildPaperSound(): PaperSound {
  const context = new AudioContext();
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.082), context.sampleRate);
  const samples = buffer.getChannelData(0);
  let noise = 0;
  for (let index = 0; index < samples.length; index++) {
    const t = index / context.sampleRate;
    noise = noise * 0.52 + (Math.random() * 2 - 1) * 0.48;
    samples[index] = (noise * 0.64 + Math.sin(2 * Math.PI * 167 * t) * 0.23)
      * Math.min(t * 900, 1) * Math.exp(-t * 80);
  }
  return { context, buffer };
}

function tick(sound: PaperSound, delay: number, index: number) {
  const { context, buffer } = sound;
  if (context.state !== "running") return;
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  source.playbackRate.value = 0.93 + (index % 5) * 0.055;
  gain.gain.value = 0.24;
  source.connect(gain).connect(context.destination);
  source.onended = () => { source.disconnect(); gain.disconnect(); };
  source.start(context.currentTime + delay);
}

function Arrow({ down = false }: { down?: boolean }) {
  return <span aria-hidden className={down ? "paper-arrow paper-arrow-down" : "paper-arrow"}>→</span>;
}

export function PaperStory({ destination, signedIn }: { destination: string; signedIn: boolean }) {
  const track = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const arrival = useRef<HTMLDivElement>(null);
  const flying = useRef(new Map<string, HTMLDivElement>());
  const slots = useRef(new Map<string, HTMLDivElement>());
  const mobileTargets = useRef(new Map<PaperKind, HTMLButtonElement>());
  const sound = useRef<PaperSound | null>(null);
  const audible = useRef(false);
  const soundIntent = useRef(false);
  const [soundOn, setSoundOn] = useState(false);
  const [soundError, setSoundError] = useState(false);
  const [sorted, setSorted] = useState(false);
  const [settled, setSettled] = useState(false);
  const [reduced, setReduced] = useState(false);

  async function toggleSound() {
    soundIntent.current = !soundIntent.current;
    if (!soundIntent.current) {
      audible.current = false;
      setSoundOn(false);
      return;
    }
    try {
      sound.current ??= buildPaperSound();
      await sound.current.context.resume();
      audible.current = soundIntent.current && sound.current.context.state === "running";
      setSoundOn(audible.current);
    } catch {
      audible.current = false;
      soundIntent.current = false;
      setSoundOn(false);
      setSoundError(true);
    }
  }

  useEffect(() => () => {
    soundIntent.current = false;
    audible.current = false;
    if (sound.current) void sound.current.context.close().catch(() => {});
    sound.current = null;
  }, []);

  useEffect(() => {
    const story = track.current;
    const canvas = stage.current;
    if (!story || !canvas) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mobile = window.matchMedia("(max-width: 700px)");
    type Flight = {
      node: HTMLDivElement; slot: HTMLDivElement; dx: number; dy: number;
      sx: number; sy: number; start: number; end: number; tilt: number; tab: HTMLButtonElement | null;
    };
    let flights: Flight[] = [];
    let staticSlots: HTMLDivElement[] = [];
    let needsLayout = true;
    let frame = 0;
    let previous = -1;
    let wasSorted = false;
    let wasSettled = false;
    let active = true;

    function render() {
      frame = 0;
      if (!story || !canvas || media.matches) return;
      const trackBox = story.getBoundingClientRect();
      const stageBox = canvas.getBoundingClientRect();
      const progress = clamp((stageBox.top - trackBox.top) / Math.max(1, trackBox.height - stageBox.height));
      if (needsLayout) {
        staticSlots = [];
        flights = scattered.flatMap((note, index) => {
          const node = flying.current.get(note.id);
          const slot = slots.current.get(note.id);
          if (!node || !slot) return [];
          if (!node.offsetWidth) {
            staticSlots.push(slot);
            return [];
          }
          const tab = mobileTargets.current.get(note.kind);
          const target = slot.offsetWidth ? slot : tab;
          if (!target?.offsetWidth) return [];
          const box = target.getBoundingClientRect();
          const start = 0.13 + index * 0.021;
          const placement = mobile.matches && note.mobile ? note.mobile : note.desktop;
          return [{
            node, slot, dx: box.left + box.width / 2 - stageBox.left - node.offsetLeft,
            dy: box.top + box.height / 2 - stageBox.top - node.offsetTop,
            sx: Math.min(box.width / node.offsetWidth, target === tab ? .57 : 3),
            sy: Math.min(box.height / node.offsetHeight, target === tab ? .38 : 3),
            start, end: start + 0.215, tilt: placement[2], tab: target === tab ? tab : null,
          }];
        });
        needsLayout = false;
      }
      if (progress === previous) return;

      const introGone = step(progress, 0.05, 0.27);
      canvas.style.setProperty("--intro-opacity", String(1 - introGone));
      canvas.style.setProperty("--intro-shift", `${-58 * introGone}px`);
      canvas.style.setProperty("--dock-opacity", String(step(progress, 0.23, 0.53)));
      canvas.style.setProperty("--paper-progress", String(progress));

      let beats = 0;
      for (const [index, flight] of flights.entries()) {
        const t = step(progress, flight.start, flight.end);
        const arc = Math.sin(t * Math.PI);
        const docked = progress >= flight.end;
        flight.node.dataset.docked = String(docked);
        flight.node.dataset.moving = String(t > 0 && t < 1);
        flight.slot.dataset.docked = String(docked);
        flight.node.style.setProperty("--flight-x", `${flight.dx * t}px`);
        flight.node.style.setProperty("--flight-y", `${flight.dy * t - arc * (48 + (index % 7) * 11)}px`);
        flight.node.style.setProperty("--flight-tilt", `${flight.tilt * (1 - t) + arc * (index % 2 ? 8 : -8)}deg`);
        flight.node.style.setProperty("--flight-turn", `${arc * (index % 2 ? 42 : -42)}deg`);
        flight.node.style.setProperty("--flight-scale-x", String(1 + arc * 0.035 + (flight.sx - 1) * t));
        flight.node.style.setProperty("--flight-scale-y", String(1 + arc * 0.035 + (flight.sy - 1) * t));
        if (previous >= 0 && previous < flight.end && docked && progress - previous < 0.3) {
          if (audible.current && sound.current) tick(sound.current, beats++ * 0.027, index);
          flight.tab?.animate([
            { transform: "scale(1)" }, { transform: "scale(1.09)" }, { transform: "scale(1)" },
          ], { duration: 240, easing: "ease-out" });
        }
      }
      for (const slot of staticSlots) slot.dataset.docked = String(progress >= 0.82);
      const nowSorted = progress >= 0.27;
      if (nowSorted !== wasSorted) {
        wasSorted = nowSorted;
        setSorted(nowSorted);
      }
      const nowSettled = progress >= 0.84;
      if (nowSettled !== wasSettled) {
        wasSettled = nowSettled;
        setSettled(nowSettled);
      }
      previous = progress;
    }
    const queue = () => { if (active && !frame && !media.matches) frame = requestAnimationFrame(render); };
    const relayout = () => { needsLayout = true; previous = -1; queue(); };
    const preference = () => { setReduced(media.matches); relayout(); };
    const observer = new ResizeObserver(relayout);
    observer.observe(canvas);
    if (arrival.current) observer.observe(arrival.current);
    const tabsObserver = new MutationObserver(relayout);
    if (arrival.current) tabsObserver.observe(arrival.current, {
      attributes: true, attributeFilter: ["data-paper-active"], subtree: true,
    });
    media.addEventListener("change", preference);
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", relayout);
    void document.fonts.ready.then(relayout);
    preference();
    return () => {
      active = false;
      observer.disconnect();
      tabsObserver.disconnect();
      media.removeEventListener("change", preference);
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", relayout);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <section ref={track} className="paper-story" aria-labelledby="paper-title">
      <span id="comment" className="paper-story-anchor" aria-hidden="true" />
      <div ref={stage} className="paper-stage">
        <div className="paper-hero-copy" inert={sorted && !reduced} aria-hidden={sorted && !reduced}>
          <h1 id="paper-title">Votre journée,<br /><em>en clair.</em></h1>
          <p>Vos messages, vos rendez-vous et vos tâches.<br className="paper-desktop-break" /> Waverti organise la suite, vous gardez la main.</p>
          <div className="paper-hero-actions">
            <Link to={destination} className="paper-btn paper-btn-primary">{signedIn ? "Ouvrir Waverti" : "Créer mon compte"}<Arrow /></Link>
            <FilmButton className="paper-btn paper-btn-video"><span className="paper-play" aria-hidden="true">▶</span>Voir le film</FilmButton>
          </div>
          {!signedIn && <p className="paper-account-note">Gratuit pour commencer · Sans carte bancaire</p>}
        </div>
        <div ref={arrival} className={`paper-arrival${settled || reduced ? " is-interactive" : ""}`}
          inert={!sorted && !reduced} aria-hidden={!sorted && !reduced}>
          <div className="paper-arrival-heading">
            <h2>Tout à sa place.</h2>
            <p>Les messages à lire, les rendez-vous et les prochaines actions.</p>
          </div>
          <PaperPhones groups={groups} interactive={settled || reduced} attachSlot={(id, node) => {
            if (node) slots.current.set(id, node); else slots.current.delete(id);
          }} attachMobileTarget={(kind, node) => {
            if (node) mobileTargets.current.set(kind, node); else mobileTargets.current.delete(kind);
          }} />
          <p className="paper-dock-caption">Aperçu illustratif</p>
        </div>
        <div className="paper-scatter" aria-hidden="true">
          {scattered.map((note, index) => {
            const [x, y, tilt, size, layer] = note.desktop;
            const [mx, my, mt, ms, ml] = note.mobile ?? note.desktop;
            return <div key={note.id} ref={(node) => {
              if (node) flying.current.set(note.id, node); else flying.current.delete(note.id);
            }} className={`paper-flight paper-slip-${note.kind} paper-tone-${note.tone}${note.mobile ? "" : " paper-desktop-note"}`}
              style={{
                "--start-x": `${x}%`, "--start-y": `${y}%`, "--desktop-tilt": `${tilt}deg`,
                "--desktop-size": size, "--desktop-layer": layer,
                "--mobile-x": `${mx}%`, "--mobile-y": `${my}%`, "--mobile-tilt": `${mt}deg`,
                "--mobile-size": ms, "--mobile-layer": ml, "--entry-delay": `${index * 17}ms`,
              } as CSSProperties}>
              <div className="paper-card-surface"><strong>{note.from}</strong><span>{note.detail}</span>
                <small>{note.meta}</small></div>
            </div>;
          })}
        </div>
        <div className="paper-stage-controls">
          <a className="paper-scroll-cue" href={sorted || reduced ? "#fonctionnalites" : "#comment"}><Arrow down />{sorted || reduced ? "Découvrir les fonctions" : "Voir les post-it se ranger"}</a>
          {!reduced && <button className="paper-sound" type="button" onClick={() => void toggleSound()}
            aria-pressed={soundOn} disabled={soundError}>
            <span className="paper-sound-bars" aria-hidden="true"><i /><i /><i /><i /></span>
            {soundError ? "Son indisponible" : soundOn ? "Son activé" : "Activer le son"}
          </button>}
        </div>
        <div className="paper-stage-progress" aria-hidden="true"><i /></div>
      </div>
    </section>
  );
}
