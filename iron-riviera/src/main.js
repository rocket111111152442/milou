import Lenis from 'lenis';
import { gsap } from 'gsap';

// L'intro suit le temps réel même si les fps s'effondrent (appareils lents)
gsap.ticker.lagSmoothing(0);
import { createWorld, STOPS } from './world.js';
import { DAYS, SCHEDULE, dayIndex, fmt, nextClass, humanDelta, family } from './schedule.js';
import { BOOKING_URL, CREDIT } from './config.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const N = STOPS.length;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const params = new URLSearchParams(location.search);

/* ------------------------------------------------------------------ */
/*  Préparation du DOM                                                */
/* ------------------------------------------------------------------ */
$('#year').textContent = new Date().getFullYear();
// Réservation : un seul lien à renseigner dans src/config.js
if (BOOKING_URL) {
  document.querySelectorAll('[data-book], [data-book-only]').forEach((el) => {
    el.href = BOOKING_URL; el.target = '_blank'; el.rel = 'noopener'; el.hidden = false; el.dataset.cursor = 'Réserver';
  });
  const call = document.querySelector('[data-call]');
  if (call) call.classList.replace('btn--primary', 'btn--ghost');
}
const credit = document.getElementById('credit');
if (credit) { credit.href = CREDIT.url; credit.querySelector('b').textContent = CREDIT.label; }
$('#scrollSpace').style.height = `${(N - 1) * 135 + 100}vh`;

// Découpage des titres en mots animés
$$('[data-split]').forEach((el) => {
  let wi = 0;
  const walk = (node) => {
    [...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.append(' '); return; }
          const w = document.createElement('span'); w.className = 'w';
          const i = document.createElement('span'); i.textContent = part; i.style.setProperty('--wi', wi++);
          w.append(i); frag.append(w);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1) walk(n);
    });
  };
  walk(el);
});
// Délai en cascade par panneau
$$('.panel').forEach((p) => $$('[data-a]', p).forEach((el, i) => el.style.setProperty('--i', i)));

// Rail de navigation
const panels = $$('.panel');
const rail = $('#rail');
panels.forEach((p, i) => {
  const b = document.createElement('button');
  b.setAttribute('aria-label', p.dataset.name);
  b.innerHTML = `<span>${p.dataset.name}</span>`;
  b.addEventListener('click', () => goTo(i));
  rail.append(b);
});
const railBtns = $$('button', rail);

// Marquee
const words = ['Cross Training', 'HIIT', 'Pilates', 'Body Zen', 'Team WOD', 'Body Sculpt', 'Hybrid Training', 'Stretching', 'Yoga', 'CAF'];
$('#marquee').innerHTML = [...words, ...words].map((w) => `<span>${w} ✦</span>`).join('');

/* ------------------------------------------------------------------ */
/*  Planning interactif                                               */
/* ------------------------------------------------------------------ */
const tabs = $('#dayTabs'), slots = $('#slots');
let selectedDay = Math.min(dayIndex(), 5);
DAYS.forEach((d, i) => {
  const b = document.createElement('button');
  b.role = 'tab'; b.textContent = d.slice(0, 3);
  b.setAttribute('aria-label', d);
  if (i === dayIndex()) b.classList.add('is-today');
  b.addEventListener('click', () => { selectedDay = i; renderDay(); });
  tabs.append(b);
});
function renderDay() {
  const day = DAYS[selectedDay];
  const nx = nextClass();
  $$('button', tabs).forEach((b, i) => b.setAttribute('aria-selected', String(i === selectedDay)));
  slots.innerHTML = SCHEDULE[day].map(([t, n], k) => {
    const isNext = nx && nx.day === day && nx.time === t;
    return `<li class="slot slot--${family(n)}${isNext ? ' is-next' : ''}" style="--k:${k}"><time>${fmt(t)}</time><span>${n}</span><i></i></li>`;
  }).join('');
}
function renderNext() {
  const nx = nextClass();
  if (!nx) { $('#nextClass').hidden = true; return; }
  const when = nx.isToday ? "aujourd'hui" : nx.isTomorrow ? 'demain' : nx.day.toLowerCase();
  $('#nextClass').innerHTML = `<span class="next__live"></span><div><small>Prochain cours · ${when} ${fmt(nx.time)}</small><strong>${nx.name}</strong></div><b>${humanDelta(nx.delta)}</b>`;
}
renderDay(); renderNext();
setInterval(() => { renderNext(); }, 30000);

/* ------------------------------------------------------------------ */
/*  Scène 3D                                                          */
/* ------------------------------------------------------------------ */
const countEl = $('#loadCount'), barEl = $('#loadBar');
const load = { v: 0 };
const setLoad = (p) => gsap.to(load, { v: p * 100, duration: 0.6, ease: 'power2.out', overwrite: true, onUpdate: () => {
  countEl.textContent = String(Math.round(load.v)).padStart(3, '0');
  barEl.style.transform = `scaleX(${load.v / 100})`;
} });

let world = null;
try {
  world = createWorld($('#gl'), { onProgress: setLoad });
} catch (e) {
  console.error(e);
  document.body.classList.add('no-webgl');
}

/* ------------------------------------------------------------------ */
/*  Scroll (Lenis)                                                    */
/* ------------------------------------------------------------------ */
const lenis = new Lenis({ lerp: reduce ? 1 : 0.075, wheelMultiplier: 0.85, touchMultiplier: 1.3, smoothWheel: !reduce });
lenis.stop();
let target = 0, s = 0;
const readScroll = () => { const lim = lenis.limit || 1; target = Math.min(N - 1, Math.max(0, (lenis.scroll / lim) * (N - 1))); };
lenis.on('scroll', readScroll);

function goTo(i) {
  document.body.classList.remove('menu-open');
  const dist = Math.abs(i - s);
  lenis.scrollTo((i / (N - 1)) * lenis.limit, { duration: reduce ? 0 : Math.min(4.5, 1.2 + dist * 0.45), easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2) });
}
$$('[data-go]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); goTo(+a.dataset.go); }));
$('#burger').addEventListener('click', () => {
  const open = document.body.classList.toggle('menu-open');
  $('#burger').setAttribute('aria-expanded', String(open));
});

/* ------------------------------------------------------------------ */
/*  Panneaux actifs / HUD                                             */
/* ------------------------------------------------------------------ */
let active = -1;
const counted = new Set();
const navLinks = $$('#navLinks a');
const hudNum = $('#hudNum'), hudName = $('#hudName'), hudBar = $('#hudBar');
const mmCam = $('#mmCam');

function setActive(i) {
  if (i === active) return;
  const prev = panels[active];
  if (prev) {
    prev.classList.remove('is-active'); prev.classList.add('is-leaving');
    setTimeout(() => prev.classList.remove('is-leaving'), 600);
  }
  active = i;
  const p = panels[i];
  if (p) {
    p.classList.remove('is-leaving'); p.classList.add('is-active');
    // compteurs
    if (!counted.has(i)) {
      counted.add(i);
      $$('[data-count]', p).forEach((el) => {
        const o = { v: 0 };
        gsap.to(o, { v: +el.dataset.count, duration: 1.6, delay: 0.35, ease: 'power3.out', onUpdate: () => (el.textContent = Math.round(o.v)) });
      });
    }
    if (i === 6) renderDay();
  }
  railBtns.forEach((b, k) => b.classList.toggle('is-current', k === i));
  const map = { 1: 0, 2: 1, 3: 1, 4: 1, 5: 2, 6: 3, 7: 4, 8: 5 };
  navLinks.forEach((a, k) => a.classList.toggle('is-current', map[i] === k));
  if (i >= 0) { hudNum.textContent = String(i).padStart(2, '0'); hudName.textContent = panels[i].dataset.name; }
}

function updateUI(cam) {
  const nearest = Math.round(s);
  const d = Math.abs(s - nearest);
  setActive(d < 0.3 ? nearest : -1);
  hudBar.style.transform = `scaleX(${s / (N - 1)})`;
  document.body.classList.toggle('is-scrolled', s > 0.05);
  document.body.classList.toggle('is-inside', s > 0.5 && s < 6.6);
  document.body.classList.toggle('show-marquee', Math.abs(s - 3) < 0.3);
  if (cam && mmCam) {
    const { L, HX } = world.room;
    const x = 20 + (-cam.z / L) * 500, y = 80 + (cam.x / HX) * 70;
    mmCam.setAttribute('transform', `translate(${Math.min(530, Math.max(10, x)).toFixed(1)} ${y.toFixed(1)}) rotate(${(cam.dir * 180 / Math.PI - 90).toFixed(1)})`);
  }
}

/* ------------------------------------------------------------------ */
/*  Souris : parallaxe, curseur, boutons magnétiques, tilt            */
/* ------------------------------------------------------------------ */
const mouse = { x: 0, y: 0 }, mouseT = { x: 0, y: 0 };
const cursor = $('.cursor'), dot = $('.cursor__dot'), ring = $('.cursor__ring'), label = $('.cursor__label');
const cpos = { x: innerWidth / 2, y: innerHeight / 2 }, rpos = { ...cpos };
addEventListener('pointermove', (e) => {
  mouseT.x = (e.clientX / innerWidth) * 2 - 1; mouseT.y = -((e.clientY / innerHeight) * 2 - 1);
  cpos.x = e.clientX; cpos.y = e.clientY;
  if (finePointer) cursor.classList.add('is-visible');
}, { passive: true });
// la souris quitte la fenêtre (ou l'onglet perd le focus) : on cache le curseur au lieu de le laisser figé au bord
const hideCursor = () => cursor.classList.remove('is-visible');
document.documentElement.addEventListener('mouseleave', hideCursor);
addEventListener('blur', hideCursor);

if (finePointer) {
  $$('a, button, .tilt, .disc__item').forEach((el) => {
    el.addEventListener('pointerenter', () => { cursor.classList.add('is-hover'); label.textContent = el.dataset.cursor || ''; });
    el.addEventListener('pointerleave', () => { cursor.classList.remove('is-hover'); label.textContent = ''; });
  });
  $$('.magnetic').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      gsap.to(el, { x: (e.clientX - r.left - r.width / 2) * 0.28, y: (e.clientY - r.top - r.height / 2) * 0.35, duration: 0.5, ease: 'power3.out' });
    });
    el.addEventListener('pointerleave', () => gsap.to(el, { x: 0, y: 0, duration: 0.9, ease: 'elastic.out(1, .4)' }));
  });
  $$('.tilt').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      el.style.setProperty('--mx', `${px * 100}%`); el.style.setProperty('--my', `${py * 100}%`);
      gsap.to(el, { rotateY: (px - 0.5) * 14, rotateX: -(py - 0.5) * 12, y: -6, duration: 0.5, ease: 'power3.out', transformPerspective: 900 });
    });
    el.addEventListener('pointerleave', () => gsap.to(el, { rotateY: 0, rotateX: 0, y: 0, duration: 1, ease: 'elastic.out(1, .5)' }));
  });
}

/* ------------------------------------------------------------------ */
/*  Boucle                                                            */
/* ------------------------------------------------------------------ */
let last = performance.now();
let frames = 0, fpsT = 0, qualityChecked = false;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  lenis.raf(now);
  s += (target - s) * (1 - Math.exp(-dt * (reduce ? 30 : 5)));
  if (Math.abs(target - s) < 1e-4) s = target;
  const k = 1 - Math.exp(-dt * 3);
  mouse.x += (mouseT.x - mouse.x) * k; mouse.y += (mouseT.y - mouse.y) * k;
  if (finePointer) {
    dot.style.transform = `translate(${cpos.x}px, ${cpos.y}px)`;
    rpos.x += (cpos.x - rpos.x) * 0.18; rpos.y += (cpos.y - rpos.y) * 0.18;
    ring.style.transform = `translate(${rpos.x}px, ${rpos.y}px)`;
  }
  const cam = world ? world.update(dt, s, reduce ? { x: 0, y: 0 } : mouse) : null;
  updateUI(cam);

  // auto-qualité : si < 40 fps sur les premières secondes, on baisse la résolution
  if (world && !qualityChecked && document.body.classList.contains('is-ready')) {
    frames++; fpsT += dt;
    if (fpsT > 2.5) { qualityChecked = true; if (frames / fpsT < 40) world.setQuality(true); }
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

addEventListener('resize', () => { world && world.resize(); });

/* ------------------------------------------------------------------ */
/*  Intro                                                             */
/* ------------------------------------------------------------------ */
async function intro() {
  await Promise.all([
    world ? world.ready : Promise.resolve(),
    document.fonts ? document.fonts.ready : Promise.resolve(),
    new Promise((r) => setTimeout(r, reduce ? 0 : 900)),
  ]);
  world && world.redrawScreen();
  setLoad(1);
  const tl = gsap.timeline({ delay: 0.45 });
  tl.to('.loader__inner', { opacity: 0, y: -20, duration: 0.6, ease: 'power2.in' })
    .to('.loader__shutter--top', { yPercent: -100, duration: 1.3, ease: 'expo.inOut' }, '<0.3')
    .to('.loader__shutter--bottom', { yPercent: 100, duration: 1.3, ease: 'expo.inOut' }, '<')
    .add(() => {
      document.body.classList.remove('is-loading');
      document.body.classList.add('is-ready');
      $('#loader').style.pointerEvents = 'none';
      lenis.start();
      const start = params.has('s') ? +params.get('s') : 0;
      if (start) { lenis.scrollTo((start / (N - 1)) * lenis.limit, { immediate: true }); readScroll(); s = target; }
      setActive(Math.round(s));
    }, '<0.4')
    .to(world ? world.state : {}, { intro: 1, duration: 1.6, ease: 'none' }, '<')
    .to(world ? world.state : {}, { lights: 1, duration: reduce ? 0.1 : 3.2, ease: 'power1.inOut' }, '<0.5')
    .add(() => { $('#loader').remove(); });
}
intro();

// accès debug : ?s=3 → démarre sur la section 3, ?lights=1
if (params.has('lights') && world) world.state.lights = 1;
