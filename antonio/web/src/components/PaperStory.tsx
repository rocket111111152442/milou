import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { FilmButton } from "./Film";
import { PaperPhones } from "./PaperPhones";
import "../paper-story-motion.css";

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

const laneFor = { mail: 0, agenda: 1, notes: 2 } as const;
const settledAt = .93;

function flightTiming(index: number, mobile: boolean) {
  const row = Math.floor(index / groups.length);
  const group = index % groups.length;
  const lift = .035 + row * .011 + group * .017;
  const gathered = .31 + row * .01 + group * .012;
  const start = .385 + row * .035 + group * .03;
  return { lift, gathered, start, end: start + (mobile ? .20 : .225) };
}

// Les points d’arrivée restent fixes quand les téléphones pivotent en entrant.
function layoutCenter(node: HTMLElement, stage: HTMLElement) {
  let x = node.offsetWidth / 2;
  let y = node.offsetHeight / 2;
  for (let current: HTMLElement | null = node; current && current !== stage;) {
    const parent: HTMLElement | null = current.offsetParent as HTMLElement | null;
    x += current.offsetLeft + (parent && parent !== stage ? parent.clientLeft : 0);
    y += current.offsetTop + (parent && parent !== stage ? parent.clientTop : 0);
    current = parent;
  }
  return { x, y };
}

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
  const finish = useRef<HTMLSpanElement>(null);
  const arrival = useRef<HTMLDivElement>(null);
  const progressText = useRef<HTMLSpanElement>(null);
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
  const guidedScroll = useRef<AbortController | null>(null);

  function followStory(event: MouseEvent<HTMLAnchorElement>) {
    const end = finish.current;
    if (!end || settled || reduced || window.matchMedia("(prefers-reduced-motion: reduce)").matches
      || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const origin = window.scrollY;
    const margin = Number.parseFloat(getComputedStyle(end).scrollMarginTop) || 0;
    const distance = end.getBoundingClientRect().top - margin;
    if (distance < 24) return;

    event.preventDefault();
    guidedScroll.current?.abort();
    const controller = new AbortController();
    guidedScroll.current = controller;
    const duration = Math.min(2950, Math.max(900, distance * 1.55));
    let frame = 0;
    let start: number | undefined;
    const cancel = () => controller.abort();
    const abortOptions = { once: true, passive: true, signal: controller.signal };
    window.addEventListener("wheel", cancel, abortOptions);
    window.addEventListener("touchstart", cancel, abortOptions);
    window.addEventListener("pointerdown", cancel, abortOptions);
    window.addEventListener("keydown", cancel, abortOptions);
    controller.signal.addEventListener("abort", () => cancelAnimationFrame(frame), { once: true });

    function advance(time: number) {
      start ??= time;
      const position = clamp((time - start) / duration);
      window.scrollTo({ top: origin + distance * ease(position), behavior: "instant" });
      if (position < 1) frame = requestAnimationFrame(advance);
      else controller.abort();
    }
    frame = requestAnimationFrame(advance);
  }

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
    guidedScroll.current?.abort();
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
      gatherX: number; gatherY: number; gatherTilt: number; drift: number;
      sx: number; sy: number; lift: number; gathered: number; start: number; end: number;
      tilt: number; tab: HTMLButtonElement | null; lane: number; order: number;
    };
    let flights: Flight[] = [];
    let staticSlots: { node: HTMLDivElement; end: number; lane: number }[] = [];
    let needsLayout = true;
    let frame = 0;
    let previous = -1;
    let previousCount = -1;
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
          const lane = laneFor[note.kind];
          const timing = flightTiming(index, mobile.matches);
          if (!node.offsetWidth) {
            staticSlots.push({ node: slot, end: timing.end, lane });
            return [];
          }
          const tab = mobileTargets.current.get(note.kind);
          const target = slot.offsetWidth ? slot : tab;
          if (!target?.offsetWidth) return [];
          const point = layoutCenter(target, canvas);
          const row = Math.floor(index / groups.length);
          const compact = mobile.matches;
          const xLane = compact ? .24 + lane * .26 : .22 + lane * .28;
          const spread = (row - 3.5) * (compact ? 5 : 13);
          const drift = (row % 2 ? 1 : -1) * (compact ? 14 + row : 31 + row * 4);
          const placement = mobile.matches && note.mobile ? note.mobile : note.desktop;
          return [{
            node, slot, dx: point.x - node.offsetLeft, dy: point.y - node.offsetTop,
            gatherX: stageBox.width * xLane + spread - node.offsetLeft,
            gatherY: stageBox.height * .39 + (row - 3.5) * (compact ? 15 : 20) + (lane === 1 ? -19 : 10) - node.offsetTop,
            gatherTilt: (row - 3.5) * (compact ? 5 : 8) + (lane - 1) * 8,
            drift,
            sx: Math.min(target.offsetWidth / node.offsetWidth, target === tab ? .57 : 3),
            sy: Math.min(target.offsetHeight / node.offsetHeight, target === tab ? .38 : 3),
            ...timing, tilt: placement[2], tab: target === tab ? tab : null, lane, order: index,
          }];
        });
        needsLayout = false;
      }
      if (progress === previous) return;

      const introGone = step(progress, .09, .275);
      canvas.style.setProperty("--intro-opacity", String(1 - introGone));
      canvas.style.setProperty("--intro-shift", `${-64 * introGone}px`);
      canvas.style.setProperty("--dock-opacity", String(step(progress, .28, .48)));
      canvas.style.setProperty("--motion-heading", String(step(progress, .37, .56)));
      canvas.style.setProperty("--motion-mail", String(step(progress, .32, .54)));
      canvas.style.setProperty("--motion-agenda", String(step(progress, .352, .566)));
      canvas.style.setProperty("--motion-notes", String(step(progress, .385, .595)));
      canvas.style.setProperty("--motion-light", String(step(progress, .20, .71)));
      canvas.style.setProperty("--motion-complete", String(step(progress, .87, .98)));
      canvas.style.setProperty("--paper-progress", String(progress));

      let beats = 0;
      const counts = [0, 0, 0];
      for (const flight of flights) {
        const gather = step(progress, flight.lift, flight.gathered);
        const liftArc = Math.sin(gather * Math.PI);
        const t = step(progress, flight.start, flight.end);
        const arc = Math.sin(t * Math.PI);
        const gatherScale = .81 + (flight.order % 3) * .035;
        const docked = progress >= flight.end;
        const moving = gather > 0 && !docked;
        const wasMoving = flight.node.dataset.moving === "true";
        if (docked) counts[flight.lane]++;
        if ((flight.node.dataset.docked === "true") !== docked) flight.node.dataset.docked = String(docked);
        if ((flight.slot.dataset.docked === "true") !== docked) flight.slot.dataset.docked = String(docked);
        if (moving !== wasMoving) flight.node.dataset.moving = String(moving);
        if (moving || wasMoving) {
          flight.node.style.setProperty("--flight-x", `${flight.gatherX * gather + (flight.dx - flight.gatherX) * t
            + (liftArc + arc * 2.1) * flight.drift}px`);
          flight.node.style.setProperty("--flight-y", `${flight.gatherY * gather + (flight.dy - flight.gatherY) * t
            - liftArc * 33 - arc * (48 + (flight.order % 7) * 12)}px`);
          flight.node.style.setProperty("--flight-tilt", `${flight.tilt * (1 - gather) + flight.gatherTilt * (gather - t)
            + (liftArc * .52 + arc) * flight.drift * .56}deg`);
          flight.node.style.setProperty("--flight-turn", `${(liftArc * .8 - arc * 1.5) * flight.drift}deg`);
          flight.node.style.setProperty("--flight-scale-x", String(1 + (gatherScale - 1) * gather + (flight.sx - gatherScale) * t + arc * .06));
          flight.node.style.setProperty("--flight-scale-y", String(1 + (gatherScale - 1) * gather + (flight.sy - gatherScale) * t + arc * .06));
        }
        if (previous >= 0 && previous < flight.end && docked && progress - previous < 0.3) {
          if (audible.current && sound.current) tick(sound.current, beats++ * 0.032, flight.order);
          flight.tab?.animate([
            { transform: "scale(1)" }, { transform: "scale(1.09)" }, { transform: "scale(1)" },
          ], { duration: 240, easing: "ease-out" });
        }
      }
      for (const slot of staticSlots) {
        const docked = progress >= slot.end;
        if ((slot.node.dataset.docked === "true") !== docked) slot.node.dataset.docked = String(docked);
        if (docked) counts[slot.lane]++;
      }
      const count = counts.reduce((sum, value) => sum + value, 0);
      if (count !== previousCount) {
        if (progressText.current) progressText.current.textContent = `${count} / ${scattered.length} classés`;
        previousCount = count;
      }
      const nowSorted = progress >= .275;
      if (nowSorted !== wasSorted) {
        wasSorted = nowSorted;
        setSorted(nowSorted);
      }
      const nowSettled = progress >= settledAt;
      if (nowSettled !== wasSettled) {
        wasSettled = nowSettled;
        setSettled(nowSettled);
      }
      previous = progress;
    }
    const queue = () => { if (active && !frame && !media.matches) frame = requestAnimationFrame(render); };
    const relayout = () => { needsLayout = true; previous = -1; queue(); };
    const preference = () => {
      if (media.matches) guidedScroll.current?.abort();
      setReduced(media.matches);
      relayout();
    };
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
    <section ref={track} className="paper-story paper-motion-story" aria-labelledby="paper-title">
      <span id="comment" ref={finish} className="paper-story-anchor" aria-hidden="true" />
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
          <p className="paper-dock-caption"><span>Aperçu illustratif</span><span ref={progressText} className="paper-sort-count">0 / {scattered.length} classés</span></p>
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
          <a className="paper-scroll-cue" href={settled || reduced ? "#fonctionnalites" : "#comment"} onClick={followStory}>
            <Arrow down />{settled || reduced ? "Découvrir les fonctions" : sorted ? "Voir le résultat" : "Voir les post-it se ranger"}
          </a>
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
