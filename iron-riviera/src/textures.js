import * as THREE from 'three';
import { SCHEDULE, DAYS, dayIndex, fmt, nextClass, family } from './schedule.js';

function cnv(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function tex(c, { repeat = false, srgb = true, aniso = 1 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

/** Dalle caoutchouc 1 m x 1 m (sol de salle) */
export function rubberFloor(aniso) {
  const S = 512; const [c, g] = cnv(S, S); const r = rng(7);
  g.fillStyle = '#131314'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 14000; i++) {
    const v = (18 + r() * 34) | 0;
    g.fillStyle = `rgba(${v},${v},${v + 3},${0.55 * r()})`;
    g.fillRect(r() * S, r() * S, 1 + r() * 1.5, 1 + r() * 1.5);
  }
  for (let i = 0; i < 700; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(80,82,88,.45)' : 'rgba(45,50,66,.55)';
    g.fillRect(r() * S, r() * S, 1.5, 1.5);
  }
  g.fillStyle = 'rgba(0,0,0,.9)'; g.fillRect(0, 0, S, 2); g.fillRect(0, 0, 2, S);
  g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(0, 2, S, 1); g.fillRect(2, 0, 1, S);
  return tex(c, { repeat: true, aniso });
}

/** Faux-plafond blanc en dalles 60 cm */
export function ceilingTiles(aniso) {
  const S = 256; const [c, g] = cnv(S, S);
  g.fillStyle = '#cfd0d2'; g.fillRect(0, 0, S, S);
  const r = rng(3);
  for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.05})`; g.fillRect(r() * S, r() * S, 1, 1); }
  g.fillStyle = '#9b9ca0'; g.fillRect(0, 0, S, 4); g.fillRect(0, 0, 4, S);
  return tex(c, { repeat: true, aniso });
}

export function radial(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', size = 128) {
  const [c, g] = cnv(size, size);
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return tex(c, { srgb: false });
}

/** Halo rectangulaire doux (reflets des dalles LED sur le sol) */
export function softRect() {
  const S = 128; const [c, g] = cnv(S, S);
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = Math.max(0, Math.abs(x - S / 2) / (S / 2) - 0.35) / 0.65;
    const dy = Math.max(0, Math.abs(y - S / 2) / (S / 2) - 0.2) / 0.8;
    const d = Math.min(1, Math.hypot(dx, dy));
    const a = Math.pow(1 - d, 2.2);
    const i = (y * S + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = a * 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c, { srgb: false });
}

/** Rideau métallique (porte du fond) */
export function slats() {
  const W = 512, H = 512; const [c, g] = cnv(W, H);
  for (let y = 0; y < H; y += 32) {
    const gr = g.createLinearGradient(0, y, 0, y + 32);
    gr.addColorStop(0, '#3a3b3f'); gr.addColorStop(0.45, '#26272a'); gr.addColorStop(0.9, '#151518'); gr.addColorStop(1, '#0b0b0d');
    g.fillStyle = gr; g.fillRect(0, y, W, 32);
    g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, y + 2, W, 1);
  }
  return tex(c, { repeat: true });
}

/** Lames de terrasse bois */
export function planks(aniso) {
  const W = 512, H = 512; const [c, g] = cnv(W, H); const r = rng(11);
  const n = 8, ph = H / n;
  for (let i = 0; i < n; i++) {
    const hue = 22 + r() * 8, l = 30 + r() * 10;
    g.fillStyle = `hsl(${hue} 38% ${l}%)`; g.fillRect(0, i * ph, W, ph);
    for (let k = 0; k < 40; k++) {
      g.strokeStyle = `hsla(${hue} 40% ${l - 10 + r() * 20}% / .35)`; g.lineWidth = 1;
      const yy = i * ph + r() * ph; g.beginPath(); g.moveTo(0, yy);
      for (let x = 0; x <= W; x += 32) g.lineTo(x, yy + Math.sin(x * 0.02 + k) * 2);
      g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, i * ph, W, 3);
    const cut = r() * W; g.fillRect(cut, i * ph, 3, ph);
  }
  return tex(c, { repeat: true, aniso });
}

/** Grille de ventilateur d'air bike */
export function fanGrid() {
  const S = 256; const [c, g] = cnv(S, S); const m = S / 2;
  g.clearRect(0, 0, S, S);
  g.strokeStyle = '#2a2b2e'; g.lineWidth = 10; g.beginPath(); g.arc(m, m, m - 8, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = '#4a4c52'; g.lineWidth = 2;
  for (let r = 20; r < m - 8; r += 13) { g.beginPath(); g.arc(m, m, r, 0, Math.PI * 2); g.stroke(); }
  g.fillStyle = '#1a1b1d';
  for (let i = 0; i < 8; i++) {
    g.save(); g.translate(m, m); g.rotate((i / 8) * Math.PI * 2);
    g.beginPath(); g.moveTo(0, -6); g.quadraticCurveTo(m * 0.6, -26, m - 14, -6); g.lineTo(m - 14, 10); g.quadraticCurveTo(m * 0.5, 4, 0, 6); g.fill();
    g.restore();
  }
  g.fillStyle = '#c4161c'; g.beginPath(); g.arc(m, m, 16, 0, Math.PI * 2); g.fill();
  return tex(c);
}

/** Béton sombre pour la façade */
export function concrete(aniso) {
  const S = 512; const [c, g] = cnv(S, S); const r = rng(5);
  g.fillStyle = '#2a2b2e'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) { const v = (30 + r() * 30) | 0; g.fillStyle = `rgba(${v},${v},${v},${r() * 0.35})`; g.fillRect(r() * S, r() * S, 2, 2); }
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 0, S, 2); g.fillRect(0, 0, 2, S);
  return tex(c, { repeat: true, aniso });
}

/** Écran "planning du jour" dans la salle – redessiné en direct */
export function scheduleScreen() {
  const W = 1024, H = 576; const [c, g] = cnv(W, H);
  const t = tex(c);
  const COLORS = { force: '#f1efe9', cardio: '#ff4a3d', zen: '#f0b35a' };
  t.redraw = (now = new Date()) => {
    let di = dayIndex(now); if (di > 5) di = 0;
    let day = DAYS[di];
    const nx = nextClass(now);
    if (nx && !nx.isToday) day = nx.day;
    const list = SCHEDULE[day];
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0b0c10'); bg.addColorStop(1, '#10131c');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = '#3b6dff'; g.fillRect(0, 0, 10, H);
    g.fillStyle = 'rgba(241,239,233,.55)'; g.font = '600 22px Inter, sans-serif';
    g.fillText('IRON RIVIERA CLUB  ·  PLANNING', 56, 62);
    g.fillStyle = '#f1efe9'; g.font = '86px Anton, Impact, sans-serif';
    g.fillText(day.toUpperCase(), 56, 160);
    const rowH = (H - 210) / 6;
    list.forEach(([time, name], i) => {
      const y = 200 + i * rowH;
      const isNext = nx && nx.day === day && nx.time === time;
      if (isNext) { g.fillStyle = 'rgba(59,109,255,.22)'; g.fillRect(40, y - 4, W - 80, rowH - 8); }
      g.fillStyle = COLORS[family(name)]; g.fillRect(56, y + rowH / 2 - 16, 6, 24);
      g.fillStyle = '#f1efe9'; g.font = '600 34px Inter, sans-serif'; g.fillText(fmt(time), 84, y + rowH / 2 + 6);
      g.font = '500 34px Inter, sans-serif'; g.fillStyle = 'rgba(241,239,233,.85)'; g.fillText(name, 250, y + rowH / 2 + 6);
      if (isNext) { g.fillStyle = '#7fa0ff'; g.font = '700 20px Inter, sans-serif'; g.fillText('PROCHAIN COURS', W - 260, y + rowH / 2 + 4); }
    });
    t.needsUpdate = true;
  };
  t.redraw();
  return t;
}

/** Logo blanc → texture alpha */
export function logoTexture(img) {
  const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
