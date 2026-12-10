import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { FilmButton } from "./Film";
import { Icon } from "./Icons";

const groups = [
  { title: "Messages", icon: Icon.Inbox, color: "lilac", notes: [
    { id: "sophie", from: "Sophie Martin", detail: "Un créneau pour jeudi ?", tone: "pink", x: 14, y: 23, mx: 23, my: 13, tilt: -9 },
    { id: "atelier", from: "Atelier Lumen", detail: "Retour sur la proposition", tone: "lilac", x: 87, y: 74, mx: 76, my: 83, tilt: 9 },
    { id: "karim", from: "Karim B.", detail: "Compte rendu de réunion", tone: "mint", x: 34, y: 86, tilt: 5 },
  ] },
  { title: "Agenda", icon: Icon.Calendar, color: "blue", notes: [
    { id: "chef", from: "Le chef", detail: "Point d’équipe à 9 h 30", tone: "blue", x: 83, y: 26, mx: 77, my: 13, tilt: 9 },
    { id: "client", from: "Client Dumas", detail: "Rendez-vous à 14 h", tone: "lilac", x: 13, y: 70, mx: 23, my: 83, tilt: -8 },
    { id: "equipe", from: "L’équipe", detail: "Vendredi · présentation", tone: "pink", x: 56, y: 13, tilt: -6 },
  ] },
  { title: "À faire", icon: Icon.Tasks, color: "yellow", notes: [
    { id: "maman", from: "Maman", detail: "Tu m’appelles ce soir ?", tone: "yellow", x: 15, y: 47, mx: 25, my: 25, tilt: 6 },
    { id: "banque", from: "La banque", detail: "Facture à régler", tone: "mint", x: 86, y: 52, mx: 75, my: 25, tilt: -9 },
    { id: "lea", from: "Léa", detail: "Penser au dossier client", tone: "yellow", x: 66, y: 88, tilt: -7 },
  ] },
] as const;

const scattered = groups.flatMap((group) => [...group.notes]);
const arrivalOrder = ["maman", "sophie", "chef", "karim", "client", "banque", "atelier", "equipe", "lea"];
const confetti = [
  [7, 13, 48, "pink"], [24, 14, -26, "blue"], [41, 15, 20, "yellow"], [68, 11, 62, "pink"],
  [94, 14, 40, "blue"], [5, 55, -32, "lilac"], [23, 61, 30, "pink"], [77, 63, -40, "yellow"],
  [91, 66, 52, "mint"], [7, 90, -42, "blue"], [45, 84, -22, "lilac"], [80, 93, 38, "pink"],
] as const;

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
  const sound = useRef<PaperSound | null>(null);
  const audible = useRef(false);
  const soundIntent = useRef(false);
  const [soundOn, setSoundOn] = useState(false);
  const [soundError, setSoundError] = useState(false);
  const [sorted, setSorted] = useState(false);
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
    type Flight = { node: HTMLDivElement; slot: HTMLDivElement; dx: number; dy: number; sx: number; sy: number; start: number; end: number; tilt: number };
    let flights: Flight[] = [];
    let needsLayout = true;
    let frame = 0;
    let previous = -1;
    let wasSorted = false;
    let active = true;

    function render() {
      frame = 0;
      if (!story || !canvas || media.matches) return;
      const trackBox = story.getBoundingClientRect();
      const stageBox = canvas.getBoundingClientRect();
      const progress = clamp((stageBox.top - trackBox.top) / Math.max(1, trackBox.height - stageBox.height));
      if (needsLayout) {
        flights = scattered.flatMap((note) => {
          const node = flying.current.get(note.id);
          const target = slots.current.get(note.id);
          if (!node || !target || !target.offsetWidth) return [];
          const box = target.getBoundingClientRect();
          const order = arrivalOrder.indexOf(note.id);
          const start = 0.16 + order * 0.051;
          return [{
            node, slot: target, dx: box.left + box.width / 2 - stageBox.left - node.offsetLeft,
            dy: box.top + box.height / 2 - stageBox.top - node.offsetTop,
            sx: box.width / node.offsetWidth, sy: box.height / node.offsetHeight,
            start, end: start + 0.27, tilt: note.tilt,
          }];
        });
        needsLayout = false;
      }
      if (progress === previous) return;

      const introGone = step(progress, 0.05, 0.27);
      canvas.style.setProperty("--intro-opacity", String(1 - introGone));
      canvas.style.setProperty("--intro-shift", `${-58 * introGone}px`);
      canvas.style.setProperty("--dock-opacity", String(step(progress, 0.29, 0.64)));
      canvas.style.setProperty("--paper-progress", String(progress));
      canvas.style.setProperty("--confetti-shift", `${70 * progress}px`);

      let beats = 0;
      for (const [index, flight] of flights.entries()) {
        const t = step(progress, flight.start, flight.end);
        const arc = Math.sin(t * Math.PI);
        const docked = progress >= flight.end;
        flight.node.dataset.docked = String(docked);
        flight.slot.dataset.docked = String(docked);
        flight.node.style.setProperty("--flight-x", `${flight.dx * t}px`);
        flight.node.style.setProperty("--flight-y", `${flight.dy * t - arc * (68 + index * 3)}px`);
        flight.node.style.setProperty("--flight-tilt", `${flight.tilt * (1 - t) + arc * (index % 2 ? 8 : -8)}deg`);
        flight.node.style.setProperty("--flight-turn", `${arc * (index % 2 ? 42 : -42)}deg`);
        flight.node.style.setProperty("--flight-scale-x", String(1 + arc * 0.035 + (flight.sx - 1) * t));
        flight.node.style.setProperty("--flight-scale-y", String(1 + arc * 0.035 + (flight.sy - 1) * t));
        if (previous >= 0 && previous < flight.end && docked && progress - previous < 0.3
          && audible.current && sound.current) tick(sound.current, beats++ * 0.033, index);
      }
      const nowSorted = progress >= 0.27;
      if (nowSorted !== wasSorted) {
        wasSorted = nowSorted;
        setSorted(nowSorted);
      }
      previous = progress;
    }
    const queue = () => { if (active && !frame && !media.matches) frame = requestAnimationFrame(render); };
    const relayout = () => { needsLayout = true; previous = -1; queue(); };
    const preference = () => { setReduced(media.matches); relayout(); };
    const observer = new ResizeObserver(relayout);
    observer.observe(canvas);
    if (arrival.current) observer.observe(arrival.current);
    media.addEventListener("change", preference);
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", relayout);
    void document.fonts.ready.then(relayout);
    preference();
    return () => {
      active = false;
      observer.disconnect();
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
        <div className="paper-speckles" aria-hidden="true">
          {confetti.map(([x, y, angle, color]) => <i key={x} className={`paper-speck paper-tone-${color}`}
            style={{ "--speck-x": `${x}%`, "--speck-y": `${y}%`, "--speck-angle": `${angle}deg` } as CSSProperties} />)}
        </div>
        <div className="paper-hero-copy" inert={sorted && !reduced} aria-hidden={sorted && !reduced}>
          <h1 id="paper-title">Votre journée,<br /><em>en clair.</em></h1>
          <p>Vos messages, vos rendez-vous et vos tâches.<br className="paper-desktop-break" /> Waverti organise la suite, vous gardez la main.</p>
          <div className="paper-hero-actions">
            <Link to={destination} className="paper-btn paper-btn-primary">{signedIn ? "Ouvrir Waverti" : "Créer mon compte"}<Arrow /></Link>
            <FilmButton className="paper-btn paper-btn-video"><span className="paper-play" aria-hidden="true">▶</span>Voir le film</FilmButton>
          </div>
          {!signedIn && <p className="paper-account-note">Gratuit pour commencer · Sans carte bancaire</p>}
        </div>
        <div ref={arrival} className="paper-arrival" aria-hidden={!sorted && !reduced}>
          <div className="paper-arrival-heading">
            <h2>Tout à sa place.</h2>
            <p>Les messages à lire, les rendez-vous et les prochaines actions.</p>
          </div>
          <div className="paper-dock">
            {groups.map(({ title, icon: Glyph, color, notes }) => <section className={`paper-tray paper-tone-${color}`} key={title} aria-label={title}>
              <h3><span className="paper-tray-icon"><Glyph /></span>{title}</h3>
              <div className="paper-tray-notes">
                {notes.map((note) => <div key={note.id} ref={(node) => {
                  if (node) slots.current.set(note.id, node); else slots.current.delete(note.id);
                }} className={`paper-slot paper-tone-${note.tone}${"mx" in note ? "" : " paper-desktop-note"}`}>
                  <div className="paper-card-surface"><strong>{note.from}</strong><span>{note.detail}</span></div>
                </div>)}
              </div>
            </section>)}
          </div>
          <p className="paper-dock-caption">Aperçu illustratif</p>
        </div>
        <div className="paper-scatter" aria-hidden="true">
          {scattered.map((note, index) => <div key={note.id} ref={(node) => {
            if (node) flying.current.set(note.id, node); else flying.current.delete(note.id);
          }} className={`paper-flight paper-tone-${note.tone}${"mx" in note ? "" : " paper-desktop-note"}`}
            style={{
              "--start-x": `${note.x}%`, "--start-y": `${note.y}%`,
              "--mobile-x": `${"mx" in note ? note.mx : note.x}%`, "--mobile-y": `${"my" in note ? note.my : note.y}%`,
              "--start-tilt": `${note.tilt}deg`, "--entry-delay": `${index * 32}ms`,
            } as CSSProperties}>
            <div className="paper-card-surface"><strong>{note.from}</strong><span>{note.detail}</span></div>
          </div>)}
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
