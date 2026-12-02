import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';

/* ------------------------------------------------------------------ */
/*  Dimensions de la salle (mètres)                                   */
/* ------------------------------------------------------------------ */
const W = 14, HX = W / 2, L = 50, H = 4.2;
const DOOR_W = 7, DOOR_H = 2.9;
const PI = Math.PI;

/* Points de vue (un par section du site) */
export const STOPS = [
  { pos: [-3.4, 1.55, 12.5], look: [-2.2, 2.45, -6], posM: [0, 1.5, 16], lookM: [0, 2.9, -6] },        // 0 façade
  { pos: [1.9, 1.7, -2.4], look: [-7, 1.85, -12.5], lookM: [-7, 1.95, -7.9] },                         // 1 le club
  { pos: [-2.2, 1.75, -8.2], look: [7, 1.35, -11.2], lookM: [6, 1.5, -12.6] },                         // 2 cross training
  { pos: [2.3, 1.7, -14.6], look: [-6, 1.3, -24], lookM: [-6, 1.4, -20.2] },                           // 3 hiit
  { pos: [-2.2, 1.85, -21.6], look: [7, 0.9, -26.5], lookM: [7, 1.5, -24.2] },                         // 4 zen
  { pos: [2.0, 1.75, -29.4], look: [-7, 1.95, -36.5], lookM: [-7, 2.0, -34.2] },                       // 5 coachs
  { pos: [-2.0, 1.75, -35.6], look: [7, 1.95, -42.2], posM: [-1.2, 1.75, -36.4], lookM: [7, 2.0, -40.7] }, // 6 planning
  { pos: [0, 1.75, -39.0], look: [0, 1.45, -50], posM: [0, 1.75, -38.0], lookM: [0, 2.2, -50] },       // 7 formules
  { pos: [0, 2.0, -57.5], look: [0, 1.4, -200] },                                                      // 8 contact / mer
];

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* ------------------------------------------------------------------ */
/*  Instancing : on "tamponne" des objets composés de primitives      */
/* ------------------------------------------------------------------ */
class Batch {
  constructor(geo, mat) { this.geo = geo; this.mat = mat; this.m = []; this.c = []; }
  push(m, color) { this.m.push(m); this.c.push(color); }
  build() {
    if (!this.m.length) return null;
    const im = new THREE.InstancedMesh(this.geo, this.mat, this.m.length);
    this.m.forEach((m, i) => im.setMatrixAt(i, m));
    if (this.c.some((c) => c != null)) {
      const col = new THREE.Color();
      this.c.forEach((c, i) => im.setColorAt(i, col.set(c ?? 0xffffff)));
    }
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = false;
    return im;
  }
}
const _p = new THREE.Object3D(), _o = new THREE.Object3D();
function stamp(parts, pos, rotY = 0, s = 1, color) {
  _p.position.set(pos[0], pos[1], pos[2]); _p.rotation.set(0, rotY, 0); _p.scale.setScalar(s); _p.updateMatrix();
  for (const pt of parts) {
    const p = pt.p || [0, 0, 0], r = pt.r || [0, 0, 0], sc = pt.s || [1, 1, 1];
    _o.position.set(p[0], p[1], p[2]); _o.rotation.set(r[0], r[1], r[2]); _o.scale.set(sc[0], sc[1], sc[2]); _o.updateMatrix();
    pt.b.push(new THREE.Matrix4().multiplyMatrices(_p.matrix, _o.matrix), pt.tint ? color : pt.color);
  }
}

/* ------------------------------------------------------------------ */
/*  Shaders ciel / mer                                                */
/* ------------------------------------------------------------------ */
const SKY_GLSL = /* glsl */`
uniform vec3 uSun;
vec3 skyCol(vec3 d){
  d = normalize(d);
  float y = d.y;
  vec2 hd = normalize(d.xz + 1e-5); vec2 hs = normalize(uSun.xz);
  float toward = pow(max(dot(hd, hs), 0.0), 3.0);
  vec3 hz  = mix(vec3(0.33,0.27,0.43), vec3(1.0,0.55,0.27), toward);
  vec3 mid = mix(vec3(0.24,0.21,0.40), vec3(0.86,0.42,0.36), toward*0.7);
  vec3 zen = vec3(0.05,0.07,0.17);
  vec3 c = mix(hz, mid, smoothstep(0.0, 0.10, y));
  c = mix(c, zen, smoothstep(0.08, 0.6, y));
  float sd = max(dot(d, normalize(uSun)), 0.0);
  c += vec3(1.0,0.55,0.25) * pow(sd, 10.0) * 0.5;
  c += vec3(1.0,0.75,0.45) * pow(sd, 140.0) * 0.7;
  c = mix(c, vec3(0.10,0.07,0.12), smoothstep(0.0, -0.1, y));
  return c;
}
float sunDisc(vec3 d){ return smoothstep(0.99955, 0.9998, max(dot(normalize(d), normalize(uSun)),0.0)); }
`;

function makeSky(sun) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uSun: { value: sun } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDir; ${SKY_GLSL}
      void main(){ vec3 c = pow(skyCol(vDir), vec3(2.2)); c += vec3(1.0,0.82,0.55) * sunDisc(vDir) * 9.0; gl_FragColor = vec4(c, 1.0); }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), mat);
  m.renderOrder = -10;
  return m;
}

function makeWater(sun) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uSun: { value: sun }, uTime: { value: 0 } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform float uTime; varying vec3 vW; ${SKY_GLSL}
      vec2 wave(vec2 p, vec2 dir, float f, float a, float s, float t){ return dir * a * f * cos(dot(dir, p) * f + t * s); }
      void main(){
        vec2 p = vW.xz; float t = uTime;
        float dist = length(vW - cameraPosition);
        vec2 g = vec2(0.0);
        g += wave(p, normalize(vec2(0.2, 1.0)), 0.30, 0.10, 0.9, t);
        g += wave(p, normalize(vec2(-0.6, 1.0)), 0.55, 0.05, 1.3, t);
        g += wave(p, normalize(vec2(0.9, 0.4)), 1.10, 0.025, 1.9, t);
        g += wave(p, normalize(vec2(-0.3, -1.0)), 2.30, 0.012, 2.6, t);
        g *= exp(-dist * 0.006);
        g += vec2(sin(p.x * 3.1 + t * 2.1) * cos(p.y * 2.7 - t * 1.6), cos(p.x * 2.3 - t * 1.4) * sin(p.y * 3.3 + t * 2.2)) * 0.03 * exp(-dist * 0.05);
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 v = normalize(vW - cameraPosition);
        vec3 r = reflect(v, n); r.y = abs(r.y) + 0.002;
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(-v, n), 0.0), 5.0);
        vec3 deep = vec3(0.03, 0.07, 0.11);
        vec3 col = mix(deep, skyCol(r), clamp(fres * 1.15, 0.0, 1.0));
        col = mix(col, skyCol(normalize(vec3(v.x, 0.004, v.z))), smoothstep(250.0, 2600.0, dist));
        vec3 lin = pow(col, vec3(2.2));
        float sd = max(dot(r, normalize(uSun)), 0.0);
        lin += vec3(1.0, 0.72, 0.42) * (pow(sd, 900.0) * 14.0 + pow(sd, 80.0) * 0.35);
        gl_FragColor = vec4(lin, 1.0);
      }`,
    fog: false,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(7000, 7000), mat);
  m.rotation.x = -PI / 2; m.position.set(0, -0.7, -53 - 3500);
  return m;
}

/* ------------------------------------------------------------------ */
/*  Géométries détaillées du matériel                                 */
/* ------------------------------------------------------------------ */
// Kettlebell (rayon de la cloche = 1, posée sur y = 0) : corps tourné + anse
function kettlebellGeo() {
  const prof = [[0, 0], [0.5, 0], [0.62, 0.03], [0.85, 0.2], [0.98, 0.5], [1.0, 0.85], [0.95, 1.2], [0.8, 1.5], [0.62, 1.68], [0.4, 1.78], [0, 1.82]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const body = new THREE.LatheGeometry(prof, 40);
  const c = new THREE.CatmullRomCurve3([[-0.58, 1.5], [-0.66, 1.95], [-0.5, 2.45], [0, 2.58], [0.5, 2.45], [0.66, 1.95], [0.58, 1.5]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const handle = new THREE.TubeGeometry(c, 40, 0.15, 12);
  return mergeGeometries([body.toNonIndexed(), handle.toNonIndexed()]);
}
// Disque bumper (axe Y, diamètre 1, épaisseur 1) : jante, face creusée, moyeu
function bumperGeo() {
  const prof = [[0.1, -0.44], [0.2, -0.44], [0.22, -0.36], [0.4, -0.36], [0.44, -0.46], [0.48, -0.5], [0.5, -0.45],
    [0.5, 0.45], [0.48, 0.5], [0.44, 0.46], [0.4, 0.36], [0.22, 0.36], [0.2, 0.44], [0.1, 0.44]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(prof, 48);
}
// Prisme hexagonal biseauté (axe Y, rayon 0.5, hauteur 1)
function hexGeo() {
  const sh = new THREE.Shape();
  for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; sh[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 0.46, Math.sin(a) * 0.46); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 2 });
  g.translate(0, 0, -0.45); g.rotateX(-PI / 2); g.computeVertexNormals();
  return g;
}
// Montant de rig 75x75 percé tous les 10 cm (UV répétées sur la hauteur)
function uprightGeo(h = 2.8) {
  const g = new THREE.BoxGeometry(0.075, h, 0.075);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) if (i < 8 || (i >= 16 && i < 24)) uv.setY(i, uv.getY(i) * h / 0.1);
  return g;
}
function holesTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#2a2b2f'; x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#050505'; x.beginPath(); x.arc(32, 32, 11, 0, PI * 2); x.fill();
  x.strokeStyle = '#4a4c52'; x.lineWidth = 2; x.beginPath(); x.arc(32, 32, 12, PI * 0.9, PI * 1.6); x.stroke();
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ================================================================== */
export function createWorld(canvas, { onProgress } = {}) {
  const isMobile = matchMedia('(max-width: 820px), (pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  let dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 1.75);
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050507);
  scene.fog = new THREE.FogExp2(0x0a0c14, 0.02);
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 7000);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.28;

  /* ---------- chargement des photos ---------- */
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_u, done, total) => onProgress && onProgress(done / total);
  // aperçu autonome : les fichiers sont fournis en data-URI via window.__ASSETS
  manager.setURLModifier((url) => { const k = url.replace(/^.*?assets\//, ''); return (window.__ASSETS && window.__ASSETS[k]) || url; });
  const loader = new THREE.TextureLoader(manager);
  const photo = (name) => { const t = loader.load(`assets/${name}`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; };
  const pbr = (name, rx, ry, srgb = false) => {
    const t = loader.load(`assets/3d/${name}`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  // Reflets : HDRI d'une vraie salle de cross-training (Poly Haven, CC0) — jamais affiché en fond
  new RGBELoader(manager).load('assets/3d/env.hdr', (hdr) => {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = pmrem.fromEquirectangular(hdr).texture; hdr.dispose();
  });
  const P = {
    salle: photo('salle.jpg'), club: photo('le-club.jpg'), cross: photo('cross-training.jpg'),
    wod: photo('team-wod.jpg'), zen: photo('body-zen.jpg'), quentin: photo('coach-quentin.jpg'),
    marion: photo('coach-marion.jpg'), logo: photo('logo-white.png'),
  };
  const ready = new Promise((res) => { manager.onLoad = res; });

  /* ---------- matériaux ---------- */
  const M = {
    wall: new THREE.MeshStandardMaterial({ color: 0x121214, roughness: 0.9, normalMap: pbr('wall_nrm.jpg', L / 2.5, H / 2.5), normalScale: new THREE.Vector2(0.7, 0.7) }),
    blackMetal: new THREE.MeshStandardMaterial({ color: 0x1b1c1f, metalness: 0.75, roughness: 0.38 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc9ccd2, metalness: 1, roughness: 0.2 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0 }),
    paint: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.1 }),
    hex: new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.55, metalness: 0.0 }),
    bell: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.35 }),
    wood: new THREE.MeshStandardMaterial({ map: pbr('wood_col.jpg', 1, 1, true), roughness: 0.7 }),
    upright: new THREE.MeshStandardMaterial({ map: holesTex(), metalness: 0.6, roughness: 0.42 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0b1218, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.28, depthWrite: false, envMapIntensity: 3 }),
  };
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 28);
  const B = {
    metal: new Batch(box, M.blackMetal),
    color: new Batch(box, M.paint),
    steel: new Batch(cyl, M.steel),
    rubberCyl: new Batch(cyl, M.rubber),
    hex: new Batch(hexGeo(), M.hex),
    bell: new Batch(kettlebellGeo(), M.bell),
    bumper: new Batch(bumperGeo(), M.rubber),
    plyo: new Batch(new RoundedBoxGeometry(0.76, 0.6, 0.51, 3, 0.025), M.wood),
    upright: new Batch(uprightGeo(), M.upright),
    sphere: new Batch(new THREE.SphereGeometry(0.5, 28, 18), M.paint),
    matteSphere: new Batch(new THREE.SphereGeometry(0.5, 32, 20), M.rubber),
    torus: new Batch(new THREE.TorusGeometry(1, 0.17, 10, 28), M.paint),
    shadow: new Batch(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: TX.radial('rgba(0,0,0,.75)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false, color: 0x000000 })),
  };
  const shadow = (x, z, sx, sz = sx, ry = 0) => stamp([{ b: B.shadow, r: [-PI / 2, 0, 0], s: [sx, sz, 1] }], [x, 0.004, z], ry);

  /* ================================================================ */
  /*  STRUCTURE                                                       */
  /* ================================================================ */
  const room = new THREE.Group(); scene.add(room);
  const plantSpots = [];

  // Sol intérieur (dalles caoutchouc)
  // Dalles caoutchouc 1 m (texture EPDM ambientCG + joints), comme dans la vraie salle
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshStandardMaterial({
    map: pbr('floor_col.jpg', W, L, true), normalMap: pbr('floor_nrm.jpg', W, L), roughnessMap: pbr('floor_rgh.jpg', W, L),
    normalScale: new THREE.Vector2(1, 1), roughness: 1, metalness: 0.0, envMapIntensity: 0.7,
  }));
  floor.rotation.x = -PI / 2; floor.position.set(0, 0, -L / 2); room.add(floor);

  // Plafond
  const ceilTex = TX.ceilingTiles(aniso); ceilTex.repeat.set(W / 0.6, L / 0.6);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshStandardMaterial({ map: ceilTex, roughness: 0.95, color: 0x707176 }));
  ceiling.rotation.x = PI / 2; ceiling.position.set(0, H, -L / 2); room.add(ceiling);

  // Murs latéraux
  const wallL = new THREE.Mesh(new THREE.PlaneGeometry(L, H), M.wall); wallL.rotation.y = PI / 2; wallL.position.set(-HX, H / 2, -L / 2); room.add(wallL);
  const wallR = new THREE.Mesh(new THREE.PlaneGeometry(L, H), M.wall); wallR.rotation.y = -PI / 2; wallR.position.set(HX, H / 2, -L / 2); room.add(wallR);

  // Mur du fond avec ouverture
  const sideW = (W - DOOR_W) / 2;
  [[-HX + sideW / 2, H / 2, sideW, H], [HX - sideW / 2, H / 2, sideW, H], [0, DOOR_H + (H - DOOR_H) / 2, DOOR_W, H - DOOR_H]].forEach(([x, y, w, h]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.3), M.wall); m.position.set(x, y, -L - 0.15); room.add(m);
  });
  // Rideau métallique
  const slatTex = TX.slats(); slatTex.repeat.set(1, DOOR_H / 0.5);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_W, DOOR_H), new THREE.MeshStandardMaterial({ map: slatTex, metalness: 0.6, roughness: 0.45 }));
  door.position.set(0, DOOR_H / 2, -L - 0.32); room.add(door);
  // Encadrement porte
  stamp([{ b: B.metal, p: [-DOOR_W / 2, DOOR_H / 2, 0], s: [0.12, DOOR_H, 0.34] }, { b: B.metal, p: [DOOR_W / 2, DOOR_H / 2, 0], s: [0.12, DOOR_H, 0.34] }, { b: B.metal, p: [0, DOOR_H, 0], s: [DOOR_W + 0.12, 0.12, 0.34] }], [0, 0, -L - 0.15]);

  // Logo au-dessus du rideau
  const logoMat = new THREE.MeshBasicMaterial({ map: P.logo, transparent: true, depthWrite: false, color: new THREE.Color(1.6, 1.6, 1.6) });
  const logoBack = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6 * 174 / 767), logoMat);
  logoBack.position.set(0, 3.56, -L + 0.01); room.add(logoBack);
  // Logo au sol (peinture)
  const floorLogo = new THREE.Mesh(new THREE.PlaneGeometry(6, 6 * 174 / 767), new THREE.MeshBasicMaterial({ map: P.logo, transparent: true, opacity: 0.09, depthWrite: false }));
  floorLogo.rotation.x = -PI / 2; floorLogo.position.set(0, 0.006, -45.5); room.add(floorLogo);

  /* ---------- Façade (avant) ---------- */
  const concTex = TX.concrete(aniso); concTex.repeat.set(6, 3);
  const concMat = new THREE.MeshStandardMaterial({ map: concTex, roughness: 0.9, color: 0x9a9a9a });
  const facadeTop = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 2.9, 0.4), concMat); facadeTop.position.set(0, 3.0 + 1.45, 0.2); room.add(facadeTop);
  [-1, 1].forEach((sgn) => {
    const n = new THREE.Mesh(new THREE.BoxGeometry(14, 7.5, 0.4), concMat); n.position.set(sgn * (HX + 7.3), 3.75, 0.2); room.add(n);
    const n2 = new THREE.Mesh(new THREE.BoxGeometry(14, 7.5, 0.4), M.wall); n2.position.set(sgn * (HX + 7.3), 3.75, 0.0); room.add(n2);
  });
  // Bandeau noir + enseigne
  const band = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 1.5, 0.12), new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.4, metalness: 0.5 }));
  band.position.set(0, 4.55, 0.46); room.add(band);
  const logoFront = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6 * 174 / 767), logoMat); logoFront.position.set(0, 4.55, 0.53); room.add(logoFront);
  // Menuiseries vitrine
  for (let i = 0; i <= 6; i++) {
    const x = -HX + (i * W) / 6;
    if (Math.abs(x) < 1.7 && Math.abs(x) > 0.01) continue;
    stamp([{ b: B.metal, s: [0.09, 3.0, 0.14] }], [x, 1.5, 0.12]);
  }
  stamp([{ b: B.metal, s: [W, 0.1, 0.16] }], [0, 3.0, 0.12]);
  stamp([{ b: B.metal, s: [W, 0.06, 0.16] }], [0, 0.03, 0.12]);
  [-1.65, 1.65].forEach((x) => stamp([{ b: B.metal, s: [0.09, 3.0, 0.16] }], [x, 1.5, 0.12]));
  // Vitrages fixes
  [[-HX, -1.65], [1.65, HX]].forEach(([a, b]) => {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(b - a, 2.95), M.glass); g.position.set((a + b) / 2, 1.5, 0.12); room.add(g);
  });
  // Portes coulissantes
  const doorsFront = [-1, 1].map((sgn) => {
    const g = new THREE.Group();
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 2.95), M.glass); g.add(gl);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.2, 0.06), M.steel); handle.position.set(-sgn * 0.68, 0, 0.05); g.add(handle);
    g.position.set(sgn * 0.82, 1.5, 0.1); room.add(g); g.userData.x0 = sgn * 0.82; g.userData.sgn = sgn;
    return g;
  });
  // Trottoir
  const sidewalk = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), new THREE.MeshStandardMaterial({ map: (() => { const t = TX.concrete(aniso); t.repeat.set(30, 20); return t; })(), color: 0x55565a, roughness: 0.55, metalness: 0.1 }));
  sidewalk.rotation.x = -PI / 2; sidewalk.position.set(0, -0.001, 20); room.add(sidewalk);
  // Bacs à plantes devant l'entrée
  [-3.2, 3.2].forEach((x) => {
    stamp([{ b: B.color, p: [0, 0.35, 0], s: [0.7, 0.7, 0.7], color: 0x1a1a1c }], [x, 0, 1.2]);
    plant(x, 0.7, 1.2, 1.1);
  });

  /* ---------- Rideaux (fenêtres) ---------- */
  const curtainMat = new THREE.MeshStandardMaterial({ color: 0x5d5e62, roughness: 1, emissive: 0x161719, side: THREE.DoubleSide });
  function curtain(x, z, w, rotY) {
    const g = new THREE.PlaneGeometry(w, 3.3, Math.round(w * 26), 1);
    const pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) pa.setZ(i, Math.sin(pa.getX(i) * 13) * 0.045 + Math.sin(pa.getX(i) * 5.1) * 0.02);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, curtainMat); m.position.set(x, 1.85, z); m.rotation.y = rotY; room.add(m);
    // rail
    stamp([{ b: B.metal, s: [0.05, 0.05, w + 0.2] }], [x + (rotY > 0 ? 0.05 : -0.05), 3.55, z]);
  }
  curtain(HX - 0.12, -3.6, 2.2, -PI / 2); curtain(HX - 0.12, -6.4, 2.2, -PI / 2);
  curtain(-HX + 0.12, -25.4, 2.3, PI / 2); curtain(-HX + 0.12, -28.4, 2.3, PI / 2);

  /* ================================================================ */
  /*  LUMIÈRES                                                        */
  /* ================================================================ */
  const hemi = new THREE.HemisphereLight(0xf2f4ff, 0x18181c, 0.0); scene.add(hemi);
  const mainLights = [-5, -14, -24, -34, -44].map((z) => { const l = new THREE.PointLight(0xfff4e8, 0, 0, 2); l.position.set(0, 3.85, z); scene.add(l); return l; });
  const accents = [
    { c: 0xff2d3a, p: [-6.2, 2.4, -19.6], i: 7, strip: [-HX + 0.03, -16.4, -22.9] },
    { c: 0xffa24a, p: [5.6, 2.7, -26.8], i: 6, strip: [HX - 0.03, -21.9, -30.2] },
    { c: 0x3b6dff, p: [-6.1, 2.7, -34.2], i: 9, strip: [-HX + 0.03, -31.4, -36.8] },
    { c: 0x9fb6ff, p: [6.0, 2.6, -40.6], i: 4, strip: [HX - 0.03, -38.8, -42.6] },
    { c: 0xffffff, p: [5.8, 2.6, -12.4], i: 4, strip: [HX - 0.03, -8.4, -16.6] },
  ].map((a) => {
    const l = new THREE.PointLight(a.c, 0, 0, 2); l.position.set(...a.p); scene.add(l);
    // bandes LED verticales
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(a.c) });
    [a.strip[1], a.strip[2]].forEach((z) => { const s = new THREE.Mesh(new THREE.BoxGeometry(0.04, H - 0.2, 0.04), mat); s.position.set(a.strip[0], H / 2, z); room.add(s); });
    return { l, mat, i: a.i, base: new THREE.Color(a.c) };
  });
  const sunLight = new THREE.DirectionalLight(0xffa060, 0); sunLight.position.set(0, 6, -120); sunLight.target.position.set(0, 0, -40); scene.add(sunLight, sunLight.target);
  const moon = new THREE.DirectionalLight(0x6f86ff, 0.35); moon.position.set(6, 10, 20); scene.add(moon);

  // Dalles LED du plafond (instanciées) + reflets au sol
  const panelXs = [-4.2, -1.4, 1.4, 4.2];
  const panelRows = []; for (let z = -2.2; z > -L + 1; z -= 3.05) panelRows.push(z);
  const nPanels = panelXs.length * panelRows.length;
  const panels = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.2, 0.6), new THREE.MeshBasicMaterial({ color: 0xffffff }), nPanels);
  const refl = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: TX.softRect(), transparent: true, opacity: 0.018, blending: THREE.AdditiveBlending, depthWrite: false }), nPanels);
  {
    let k = 0; const o = new THREE.Object3D();
    panelRows.forEach((z) => panelXs.forEach((x) => {
      o.position.set(x, H - 0.005, z); o.rotation.set(PI / 2, 0, 0); o.scale.set(1, 1, 1); o.updateMatrix(); panels.setMatrixAt(k, o.matrix);
      o.position.set(x * 0.92, 0.006, z); o.rotation.set(-PI / 2, 0, 0); o.scale.set(1.9, 1.3, 1); o.updateMatrix(); refl.setMatrixAt(k, o.matrix);
      panels.setColorAt(k, new THREE.Color(0, 0, 0)); refl.setColorAt(k, new THREE.Color(0, 0, 0));
      k++;
    }));
    panels.frustumCulled = refl.frustumCulled = false;
    room.add(panels, refl);
  }

  /* ================================================================ */
  /*  ÉQUIPEMENT                                                      */
  /* ================================================================ */

  const KB_COLORS = [0xff5aa5, 0x2f6dff, 0xf5c518, 0x7a4cd9, 0x2bb24c, 0xff7a1a, 0xe02424];

  function kettlebell(x, z, idx, y = 0) {
    const s = 0.75 + idx * 0.06, r = 0.105 * s;
    stamp([{ b: B.bell, s: [r, r * 0.92, r], tint: true }], [x, y, z], (x * 7 + z * 3) % PI, 1, KB_COLORS[idx % KB_COLORS.length]);
    if (y === 0) shadow(x, z, 0.42 * s);
  }
  function plate(color, rP = 0.225, w = 0.06) { return { b: B.bumper, r: [0, 0, PI / 2], s: [2 * rP, w, 2 * rP], color }; }
  function barbell(pos, rotY, plates = [0xd42a2a, 0x2a52d4]) {
    const parts = [
      { b: B.steel, r: [0, 0, PI / 2], s: [0.028, 2.2, 0.028] },
      { b: B.steel, p: [0.9, 0, 0], r: [0, 0, PI / 2], s: [0.05, 0.42, 0.05] },
      { b: B.steel, p: [-0.9, 0, 0], r: [0, 0, PI / 2], s: [0.05, 0.42, 0.05] },
    ];
    let off = 0.74;
    plates.forEach((c) => { [1, -1].forEach((sg) => parts.push({ ...plate(c), p: [sg * off, 0, 0] }, { b: B.steel, p: [sg * off, 0, 0], r: [0, 0, PI / 2], s: [0.052, 0.062, 0.052] })); off += 0.07; });
    [1, -1].forEach((sg) => parts.push({ b: B.steel, p: [sg * (off - 0.01), 0, 0], r: [0, 0, PI / 2], s: [0.075, 0.03, 0.075] })); // colliers
    stamp(parts, pos, rotY);
  }
  function rigFrame(x0, x1, z) {
    stamp([
      { b: B.upright, p: [x0, 1.4, 0] },
      { b: B.upright, p: [x1, 1.4, 0] },
      { b: B.metal, p: [(x0 + x1) / 2, 2.78, 0], s: [Math.abs(x1 - x0), 0.075, 0.075] },
      { b: B.metal, p: [(x0 + x1) / 2, 0.04, 0], s: [Math.abs(x1 - x0) + 0.3, 0.06, 0.1] },
      { b: B.metal, p: [x0, 1.33, 0.07], s: [0.08, 0.06, 0.08] },
    ], [0, 0, z]);
  }
  function plant(x, y, z, s = 1) { plantSpots.push([x, y, z, s]); }

  /* ---- Plantes : modèle scanné Poly Haven « potted_plant_02 » (CC0) ---- */
  new GLTFLoader(manager).setResourcePath('assets/3d/').load('assets/3d/plant.gltf', (gltf) => {
    const src = gltf.scene;
    const bb = new THREE.Box3().setFromObject(src); const h = bb.max.y - bb.min.y;
    src.traverse((o) => { if (o.isMesh) { o.material.envMapIntensity = 0.6; if (o.material.map) o.material.map.anisotropy = aniso; } });
    plantSpots.forEach(([x, y, z, s], i) => {
      const m = src.clone(); m.scale.setScalar((0.95 * s) / h); m.position.set(x, y - bb.min.y * m.scale.y, z); m.rotation.y = i * 2.1; room.add(m);
      if (y < 0.01) { const sh = new THREE.Mesh(B.shadow.geo, B.shadow.mat); sh.rotation.x = -PI / 2; sh.scale.setScalar(0.8 * s); sh.position.set(x, 0.004, z); room.add(sh); }
    });
  });

  /* ---- Zone 1 : entrée / accueil ---- */
  // Comptoir d'accueil
  stamp([
    { b: B.color, p: [0, 0.55, 0], s: [2.6, 1.1, 0.7], color: 0x111113 },
    { b: B.color, p: [0, 1.12, 0], s: [2.7, 0.05, 0.8], color: 0xd9d4ca },
    { b: B.color, p: [0, 0.55, 0.36], s: [2.6, 0.03, 0.01], color: 0x3b6dff },
  ], [4.6, 0, -2.4], -PI / 2);
  shadow(4.6, -2.4, 1.4, 3);
  plant(-6.2, 0, -1.4, 1.3); plant(-6.2, 0, -11.6, 1.2);

  /* ---- Zone 2 : Cross training (rig mural à droite) ---- */
  const rigZ = [-8.9, -10.65, -12.4, -14.15, -15.9];
  rigZ.forEach((z) => rigFrame(6.6, 5.35, z));
  stamp([{ b: B.metal, p: [5.35, 2.78, 0], s: [0.075, 0.075, 7.1] }, { b: B.metal, p: [6.6, 2.78, 0], s: [0.075, 0.075, 7.1] }], [0, 0, -12.4]);
  [-9.78, -13.28].forEach((z) => stamp([{ b: B.steel, r: [PI / 2, 0, 0], s: [0.035, 1.75, 0.035] }], [5.35, 2.62, z]));
  barbell([5.32, 1.4, -9.78], PI / 2, [0xd42a2a]);
  barbell([5.32, 1.4, -14.98], PI / 2, [0x2a52d4, 0xf5c518]);
  // Anneaux de gym
  [-11.2, -11.85].forEach((z) => {
    stamp([{ b: B.color, p: [0, 2.15, 0], s: [0.035, 1.2, 0.01], color: 0x111111 }, { b: B.torus, p: [0, 1.48, 0], r: [0, PI / 2, 0], s: [0.11, 0.11, 0.11], color: 0x6b4a2a }], [5.95, 0, z]);
  });
  // Piles de disques
  [[4.25, -10.2], [4.25, -14.6]].forEach(([x, z]) => {
    [0x111111, 0xd42a2a, 0x2a52d4, 0xf5c518, 0x2bb24c].forEach((c, i) => stamp([{ b: B.bumper, s: [0.45, 0.06, 0.45], color: c }, { b: B.steel, s: [0.052, 0.062, 0.052] }], [x, 0.03 + i * 0.062, z], i * 0.4));
    shadow(x, z, 0.7);
  });
  barbell([1.6, 0.225, -12.6], 0.15, [0xd42a2a, 0x2bb24c]); shadow(1.6, -12.6, 2.4, 0.6, 0.15);
  barbell([-2.8, 0.225, -10.6], -0.25, [0x2a52d4]); shadow(-2.8, -10.6, 2.4, 0.6, -0.25);
  // Étagère kettlebells (mur gauche)
  [-12.0, -13.8, -15.6].forEach((z) => stamp([{ b: B.metal, p: [0, 0.6, 0], s: [0.5, 1.2, 0.05] }], [-6.62, 0, z]));
  [0.5, 1.05].forEach((y) => stamp([{ b: B.metal, s: [0.55, 0.04, 3.7] }], [-6.62, y, -13.8]));
  for (let i = 0; i < 7; i++) { kettlebell(-6.62, -12.3 - i * 0.5, i, 0.52); kettlebell(-6.62, -12.3 - i * 0.5, 6 - i, 1.07); }
  for (let i = 0; i < 6; i++) kettlebell(-4.1 + (i % 2) * 0.1, -12.6 - i * 0.55, i);
  // Box de pliométrie
  [[0, 0], [0.08, 0.61], [-0.04, 1.22]].forEach(([dx, y], i) => stamp([{ b: B.plyo, p: [0, 0.3, 0] }], [-5.4 + dx, y, -16.6], i * 0.12));
  shadow(-5.4, -16.6, 1.1, 0.9);
  // Wall balls
  for (let i = 0; i < 5; i++) stamp([{ b: B.matteSphere, s: [0.35, 0.35, 0.35], color: i % 2 ? 0x1b1b1d : 0x24242a }], [-6.55, 0.18 + (i > 2 ? 0.32 : 0), -17.4 - (i % 3) * 0.38]);
  // Totem photo cross training
  const frames = [];

  /* ---- Zone 3 : HIIT (air bikes / rameurs / cordes) ---- */
  const fanTex = TX.fanGrid();
  const fans = [];
  [-17.6, -19.3, -21.0].forEach((z) => {
    const parts = [
      { b: B.metal, p: [0, 0.05, 0], s: [1.25, 0.07, 0.1] },
      { b: B.metal, p: [0.45, 0.05, 0], s: [0.07, 0.07, 0.55] },
      { b: B.metal, p: [-0.45, 0.05, 0], s: [0.07, 0.07, 0.55] },
      { b: B.metal, p: [-0.05, 0.42, 0], r: [0, 0, -0.55], s: [0.07, 0.95, 0.07] },
      { b: B.metal, p: [-0.32, 0.8, 0], s: [0.05, 0.4, 0.05] },
      { b: B.color, p: [-0.34, 1.02, 0], s: [0.32, 0.07, 0.24], color: 0x121212 },
      { b: B.metal, p: [0.3, 0.72, 0], r: [0, 0, 0.35], s: [0.06, 0.6, 0.06] },
      { b: B.metal, p: [0.22, 1.05, 0.22], r: [0, 0, 0.45], s: [0.04, 0.85, 0.04] },
      { b: B.metal, p: [0.22, 1.05, -0.22], r: [0, 0, -0.25], s: [0.04, 0.85, 0.04] },
      { b: B.color, p: [0.42, 1.2, 0], r: [0, 0, 0.4], s: [0.08, 0.16, 0.12], color: 0x0a0a0a },
    ];
    stamp(parts, [-4.9, 0, z], 0);
    const fan = new THREE.Mesh(new THREE.CircleGeometry(0.34, 40), new THREE.MeshStandardMaterial({ map: fanTex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, metalness: 0.4, roughness: 0.5 }));
    fan.position.set(-4.9 + 0.52, 0.46, z); room.add(fan); fans.push(fan);
    shadow(-4.9, z, 1.6, 0.8);
  });
  [-17.2, -18.6, -20.0].forEach((z) => {
    stamp([
      { b: B.metal, p: [0, 0.3, 0], r: [0, 0, 0.06], s: [2.4, 0.06, 0.14] },
      { b: B.metal, p: [-1.1, 0.12, 0], s: [0.08, 0.22, 0.5] },
      { b: B.metal, p: [1.0, 0.22, 0], s: [0.1, 0.44, 0.45] },
      { b: B.rubberCyl, p: [1.12, 0.42, 0], r: [PI / 2, 0, 0], s: [0.55, 0.16, 0.55], color: 0x1a1a1c },
      { b: B.color, p: [-0.3, 0.38, 0], s: [0.3, 0.06, 0.26], color: 0x101010 },
      { b: B.metal, p: [1.0, 0.8, 0], r: [0, 0, 0.45], s: [0.04, 0.8, 0.04] },
      { b: B.color, p: [0.8, 1.15, 0], r: [0, 0, 0.5], s: [0.03, 0.18, 0.24], color: 0x0a0a0a },
    ], [4.7, 0, z], PI);
    shadow(4.7, z, 2.6, 0.7);
  });
  // Cordes ondulatoires
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x1d1d1f, roughness: 0.9 });
  [0.35, -0.35].forEach((dz, k) => {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      pts.push(new THREE.Vector3(6.85 - t * 5.0, 0.12 + Math.sin(t * PI) * 0.02, -22.4 + dz * t * 2 + Math.sin(t * 9 + k) * 0.18 * t));
    }
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.022, 8), ropeMat); room.add(m);
  });
  stamp([{ b: B.metal, s: [0.15, 0.25, 0.25] }], [6.85, 0.12, -22.4]);

  /* ---- Zone 4 : Pilates / Body Zen ---- */
  const MAT_C = [0x6f8a72, 0x8a7aa8, 0xc2ab8a, 0x4f6472];
  [-0.4, 1.6, 3.6].forEach((x, i) => [-24.6, -26.2, -27.8, -29.4].forEach((z, j) => {
    const ry = (((i * 3 + j) * 0.37) % 0.12) - 0.06;
    stamp([{ b: B.color, p: [0, 0.006, 0], s: [1.83, 0.012, 0.61], color: MAT_C[(i + j) % 4] }], [x, 0, z], ry);
    if ((i + j) % 3 === 0) stamp([{ b: B.rubberCyl, p: [0, 0.075, 0], r: [PI / 2, 0, 0], s: [0.15, 0.6, 0.15], color: 0x2a2f3a }], [x + 1.15, 0, z], ry);
    if ((i + j) % 3 === 1) stamp([{ b: B.color, p: [0, 0.06, 0], s: [0.23, 0.12, 0.15], color: 0xb89eda }, { b: B.color, p: [0.3, 0.06, 0], s: [0.23, 0.12, 0.15], color: 0xb89eda }], [x - 0.6, 0.012, z], ry);
  }));
  plant(-6.1, 0, -24.0, 1.5); plant(-6.1, 0, -30.0, 1.4); plant(6.2, 0, -30.4, 1.2);
  // Miroir (vrai reflet)
  const mirror = new Reflector(new THREE.PlaneGeometry(5.0, 2.3), {
    textureWidth: isMobile ? 512 : 1024 * dpr, textureHeight: isMobile ? 256 : 420 * dpr, color: 0x8a8f94, clipBias: 0.003,
  });
  mirror.position.set(HX - 0.04, 1.3, -27.35); mirror.rotation.y = -PI / 2; room.add(mirror);
  stamp([{ b: B.metal, s: [0.04, 2.38, 5.1] }], [HX - 0.02, 1.3, -27.35]);

  /* ---- Zone 5 : Coachs ---- */
  // Banc
  stamp([{ b: B.color, p: [0, 0.45, 0], s: [1.6, 0.08, 0.4], color: 0x141416 }, { b: B.metal, p: [-0.65, 0.22, 0], s: [0.06, 0.44, 0.34] }, { b: B.metal, p: [0.65, 0.22, 0], s: [0.06, 0.44, 0.34] }], [-6.2, 0, -37.6], PI / 2);
  // Rack haltères (mur droit)
  stamp([
    { b: B.metal, p: [0, 0.45, 0], s: [0.06, 0.9, 5.4] }, { b: B.metal, p: [-0.25, 0.35, 0], s: [0.06, 0.7, 5.4] },
    { b: B.metal, p: [0, 0.45, -2.6], s: [0.6, 0.9, 0.06] }, { b: B.metal, p: [0, 0.45, 2.6], s: [0.6, 0.9, 0.06] },
  ], [6.35, 0, -35.3]);
  for (let tier = 0; tier < 2; tier++) for (let i = 0; i < 11; i++) {
    const w = 0.7 + i * 0.04, x = tier ? 6.42 : 6.12, y = tier ? 0.98 : 0.78, z = -33.0 - i * 0.46;
    stamp([
      { b: B.steel, r: [PI / 2, 0, 0], s: [0.032, 0.17, 0.032] },
      { b: B.hex, p: [0, 0, 0.1 * w], r: [PI / 2, 0, 0], s: [0.13 * w, 0.075 * w, 0.13 * w] },
      { b: B.hex, p: [0, 0, -0.1 * w], r: [PI / 2, 0, 0], s: [0.13 * w, 0.075 * w, 0.13 * w] },
    ], [x, y, z], PI / 2);
  }
  shadow(6.3, -35.3, 1.2, 5.8);

  /* ---- Zone 6 : Planning (écran) ---- */
  const screenTex = TX.scheduleScreen();
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.9125), new THREE.MeshBasicMaterial({ map: screenTex, color: new THREE.Color(0, 0, 0), fog: false }));
  screen.position.set(HX - 0.08, 2.0, -40.7); screen.rotation.y = -PI / 2; room.add(screen);
  stamp([{ b: B.metal, s: [0.08, 2.02, 3.52] }], [HX - 0.04, 2.0, -40.7]);
  const screenGlow = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 3.2), new THREE.MeshBasicMaterial({ map: TX.radial('rgba(90,130,255,.5)', 'rgba(90,130,255,0)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  screenGlow.position.set(HX - 0.1, 2.0, -40.7); screenGlow.rotation.y = -PI / 2; room.add(screenGlow);
  // Bancs + cibles wall ball
  [-41.0, -43.0].forEach((z) => stamp([{ b: B.color, p: [0, 0.45, 0], s: [1.25, 0.09, 0.32], color: 0x141416 }, { b: B.metal, p: [-0.5, 0.22, 0], s: [0.06, 0.44, 0.28] }, { b: B.metal, p: [0.5, 0.22, 0], s: [0.06, 0.44, 0.28] }], [-4.6, 0, z], 0.1));
  [-44.6, -47.0].forEach((z) => stamp([{ b: B.torus, r: [0, PI / 2, 0], s: [0.32, 0.32, 0.4], color: 0xe9e6df }, { b: B.torus, r: [0, PI / 2, 0], s: [0.17, 0.17, 0.4], color: 0xd42a2a }], [-HX + 0.06, 3.05, z]));
  [[5.4, -46.6], [-5.6, -45.6]].forEach(([x, z], k) => {
    [0, 0.61].forEach((y, i) => stamp([{ b: B.plyo, p: [0, 0.3, 0] }], [x, y, z], k + i * 0.2));
    shadow(x, z, 1.1, 0.9);
  });
  rigFrame(-6.6, -5.35, -47.6); rigFrame(-6.6, -5.35, -49.2);
  stamp([{ b: B.metal, p: [-5.35, 2.78, 0], s: [0.075, 0.075, 1.6] }, { b: B.metal, p: [-6.6, 2.78, 0], s: [0.075, 0.075, 1.6] }, { b: B.steel, p: [-5.35, 2.62, 0], r: [PI / 2, 0, 0], s: [0.035, 1.6, 0.035] }], [0, 0, -48.4]);

  /* ---------- Cadres photos ---------- */
  const glowTex = TX.radial('rgba(255,236,210,.55)', 'rgba(255,236,210,0)');
  function frame(tex, w, h, pos, rotY, stop, { totem = false, glow = 0xffecd2 } = {}) {
    const g = new THREE.Group();
    const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, h + 0.1, 0.05), new THREE.MeshStandardMaterial({ color: 0x050505, metalness: 0.6, roughness: 0.35 }));
    back.position.z = -0.03; g.add(back);
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.2, 0.2, 0.2) });
    const img = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); g.add(img);
    if (!totem) {
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.9, h * 2.1), new THREE.MeshBasicMaterial({ map: glowTex, color: glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
      halo.position.z = -0.05; g.add(halo); g.userData.halo = halo;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 0.025, 0.06), new THREE.MeshBasicMaterial({ color: 0xffffff })); bar.position.set(0, h / 2 + 0.16, 0.06); g.add(bar);
    } else {
      [-1, 1].forEach((s) => { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, pos[1] - h / 2, 0.05), M.blackMetal); leg.position.set(s * (w / 2 - 0.1), -(pos[1]) / 2 - h / 4 + 0.0, -0.03); leg.scale.y = 1; leg.position.y = -h / 2 - (pos[1] - h / 2) / 2; g.add(leg); });
      const edge = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.02, 0.07), new THREE.MeshBasicMaterial({ color: 0x3b6dff })); edge.position.set(0, -h / 2 - 0.06, 0); g.add(edge);
      shadow(pos[0], pos[2], w * 0.9, 0.5, rotY);
    }
    g.position.set(...pos); g.rotation.y = rotY; room.add(g);
    frames.push({ g, mat, stop, base: g.position.clone(), rotY });
    return g;
  }
  frame(P.salle, 1.6, 2.13, [-HX + 0.06, 1.95, -6.5], PI / 2, 1);
  frame(P.club, 2.15, 1.93, [-HX + 0.06, 2.0, -9.3], PI / 2, 1);
  frame(P.cross, 1.95, 1.3, [2.9, 1.75, -16.3], -0.62, 2, { totem: true });
  frame(P.wod, 2.1, 1.4, [-HX + 0.06, 2.0, -23.0], PI / 2, 3, { glow: 0xff5a5a });
  frame(P.zen, 2.1, 1.4, [HX - 0.06, 2.0, -23.35], -PI / 2, 4, { glow: 0xffb070 });
  frame(P.quentin, 1.75, 1.75, [-HX + 0.06, 2.05, -33.0], PI / 2, 5, { glow: 0x7c9bff });
  frame(P.marion, 1.75, 1.75, [-HX + 0.06, 2.05, -35.4], PI / 2, 5, { glow: 0x7c9bff });

  /* ---------- Poussière en suspension ---------- */
  const dust = (() => {
    const n = isMobile ? 500 : 1100; const r = TX.rng(42);
    const pos = new Float32Array(n * 3), rnd = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = (r() - 0.5) * W; pos[i * 3 + 1] = r() * H; pos[i * 3 + 2] = -r() * L; rnd[i] = r(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOp: { value: 0 }, uPR: { value: dpr } },
      vertexShader: `attribute float aRnd; uniform float uTime; uniform float uPR; varying float vA;
        void main(){ vec3 p = position; float t = uTime * (0.02 + aRnd * 0.03);
          p.y = mod(p.y + t, ${H.toFixed(1)}); p.x += sin(uTime * 0.2 + aRnd * 30.0) * 0.25; p.z += cos(uTime * 0.17 + aRnd * 20.0) * 0.25;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = (1.2 + aRnd * 1.8) * uPR * (6.0 / -mv.z); vA = smoothstep(0.0, 0.6, p.y) * (0.4 + aRnd * 0.6); }`,
      fragmentShader: `uniform float uOp; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d) * vA * uOp * 0.45; gl_FragColor = vec4(vec3(1.0, 0.95, 0.88) * a, a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const p = new THREE.Points(g, mat); p.frustumCulled = false; room.add(p); return mat;
  })();

  /* ================================================================ */
  /*  EXTÉRIEUR : terrasse + Méditerranée au coucher du soleil        */
  /* ================================================================ */
  const sun = new THREE.Vector3(0.08, 0.03, -1).normalize();
  const sky = makeSky(sun); scene.add(sky);
  const water = makeWater(sun); scene.add(water);
  const outside = new THREE.Group(); scene.add(outside);
  const deckTex = TX.planks(aniso); deckTex.repeat.set(4, 2.5); deckTex.rotation = PI / 2;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(16, 0.3, 8.5), new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.7 }));
  deck.position.set(0, -0.15, -L - 0.3 - 4.25); outside.add(deck);
  // garde-corps vitré
  const rail = new THREE.Mesh(new THREE.PlaneGeometry(16, 1.0), M.glass); rail.position.set(0, 0.5, -L - 8.7); outside.add(rail);
  const railTop = new THREE.Mesh(new THREE.BoxGeometry(16, 0.05, 0.06), M.steel); railTop.position.set(0, 1.02, -L - 8.7); outside.add(railTop);
  // Façade arrière (vue de dehors) + bandeau
  const backOut = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 6, 0.2), concMat); backOut.position.set(0, 3, -L - 0.4);
  backOut.visible = false; // invisible : on ne regarde jamais en arrière
  // Pins parasols (silhouettes)
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x18251c, roughness: 1 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x2b1d15, roughness: 1 });
  function pine(x, z, s, lean) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 6, 8), trunkMat); trunk.position.y = 3; trunk.rotation.z = lean; g.add(trunk);
    const top = new THREE.Vector3(-Math.sin(lean) * 6, 6, 0);
    const r = TX.rng((x * 10) | 1);
    for (let i = 0; i < 9; i++) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), pineMat);
      const a = r() * PI * 2, d = r() * 1.8;
      c.position.set(top.x + Math.cos(a) * d, top.y + r() * 0.6, top.z + Math.sin(a) * d);
      c.scale.set(1.6 + r(), 0.45 + r() * 0.2, 1.6 + r()); g.add(c);
    }
    g.position.set(x, 0, z); g.scale.setScalar(s); outside.add(g);
  }
  pine(-9.5, -57.5, 1.0, 0.25); pine(10.5, -58.5, 1.15, -0.3); pine(-15, -64, 1.3, 0.15);
  // Reliefs : cap Sicié + îles des Embiez
  function ridge(pts, z, color) {
    const sh = new THREE.Shape(); sh.moveTo(pts[0][0], -20);
    pts.forEach(([x, y]) => sh.lineTo(x, y)); sh.lineTo(pts[pts.length - 1][0], -20); sh.lineTo(pts[0][0], -20);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color, fog: false }));
    m.position.z = z; outside.add(m);
  }
  ridge([[200, 0], [420, 55], [560, 120], [700, 160], [820, 150], [980, 190], [1200, 140], [1500, 90], [1900, 60], [2400, 30]], -1700, 0x3d2a40);
  ridge([[-1900, 0], [-1500, 40], [-1300, 70], [-1100, 50], [-900, 25], [-700, 10], [-600, 0]], -1900, 0x4a3450);
  ridge([[-420, 0], [-380, 12], [-300, 18], [-220, 10], [-180, 0]], -1300, 0x2e2033);
  outside.visible = false; sky.visible = true; water.visible = false;

  /* ================================================================ */
  /*  POST-PROCESSING                                                 */
  /* ================================================================ */
  const rt = new THREE.WebGLRenderTarget(innerWidth * dpr, innerHeight * dpr, { type: THREE.HalfFloatType, samples: isMobile ? 0 : 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(dpr);
  composer.addPass(new RenderPass(scene, camera));
  // Occlusion ambiante (ombres de contact sous le matériel, coins de la pièce) — ordinateur uniquement
  let gtao = null;
  if (!isMobile) {
    gtao = new GTAOPass(scene, camera, innerWidth * dpr, innerHeight * dpr);
    gtao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.5, thickness: 1.2, scale: 1.25, samples: 12, distanceFallOff: 1 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    gtao.blendIntensity = 1.0;
    // les plans transparents (halos, verre, reflets) ne doivent pas projeter d'occlusion
    gtao.overrideVisibility = function () {
      const cache = this._visibilityCache;
      this.scene.traverse((o) => { cache.set(o, o.visible); if (o.isPoints || o.isLine || (o.material && o.material.transparent) || o.renderOrder < 0) o.visible = false; });
    };
    composer.addPass(gtao);
  }
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.42, 0.32, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  Object.values(B).forEach((b) => { const m = b.build(); if (m) room.add(m); });

  /* ================================================================ */
  /*  CAMÉRA : chemin spline piloté par le scroll                     */
  /* ================================================================ */
  let posCurve, lookCurve, portrait = null;
  function buildCurves(isPortrait) {
    if (isPortrait === portrait) return;
    portrait = isPortrait;
    posCurve = new THREE.CatmullRomCurve3(STOPS.map((s) => new THREE.Vector3(...((portrait && s.posM) || s.pos))), false, 'centripetal');
    lookCurve = new THREE.CatmullRomCurve3(STOPS.map((s) => new THREE.Vector3(...((portrait && s.lookM) || s.look))), false, 'centripetal');
  }
  const N = STOPS.length;
  const DWELL = 0.16;
  function warp(s) {
    const i = Math.min(N - 2, Math.floor(s)); const t = s - i;
    return i + easeIO(clamp((t - DWELL) / (1 - 2 * DWELL)));
  }

  const state = { lights: 0, intro: 0 };
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmp = new THREE.Vector3();
  const fogInside = new THREE.Color(0x070708), fogFront = new THREE.Color(0x0b0d16), fogOut = new THREE.Color(0x8a5a5a);
  const col = new THREE.Color();
  let time = 0, lastScreen = 0;
  const rowJitter = panelRows.map((_, i) => TX.rng(i + 3)());

  function update(dt, s, mouse) {
    time += dt;
    const w = warp(clamp(s, 0, N - 1));
    const u = w / (N - 1);
    posCurve.getPoint(u, camPos); lookCurve.getPoint(u, camLook);

    // respiration + parallaxe souris
    const breathe = Math.sin(time * 0.6) * 0.025;
    tmp.subVectors(camLook, camPos).normalize();
    const right = new THREE.Vector3(-tmp.z, 0, tmp.x).normalize();
    camPos.addScaledVector(right, mouse.x * 0.18).y += mouse.y * 0.08 + breathe;
    camLook.addScaledVector(right, mouse.x * 0.6).y += mouse.y * 0.3;
    camera.position.copy(camPos); camera.lookAt(camLook);
    sky.position.copy(camPos);

    // Portes d'entrée / rideau du fond
    const front = smooth(0.12, 0.6, s);
    doorsFront.forEach((d) => { d.position.x = d.userData.x0 + d.userData.sgn * front * 1.55; });
    const back = smooth(7.08, 7.55, s);
    door.position.y = DOOR_H / 2 + back * (DOOR_H + 0.2);
    const outVis = back > 0.001;
    outside.visible = water.visible = outVis;

    // Éclairage
    const Lg = state.lights;
    hemi.intensity = 0.3 * Lg;
    mainLights.forEach((l) => (l.intensity = 14 * Lg));
    accents.forEach((a) => { a.l.intensity = a.i * Lg; a.mat.color.copy(a.base).multiplyScalar(0.15 + 2.2 * Lg); });
    sunLight.intensity = back * 2.4;
    for (let r = 0; r < panelRows.length; r++) {
      const th = (r / panelRows.length) * 0.75;
      let v = clamp((Lg - th) / 0.22);
      if (v > 0 && v < 1) v = rowJitter[r] * Math.sin(time * 60 + r) > 0.1 ? v : 0.1 * v;
      col.setScalar(1.55 * v);
      for (let k = 0; k < panelXs.length; k++) { const idx = r * panelXs.length + k; panels.setColorAt(idx, col); refl.setColorAt(idx, col); }
    }
    panels.instanceColor.needsUpdate = refl.instanceColor.needsUpdate = true;
    const flick = Lg < 1 ? (Math.sin(time * 47) > -0.2 ? 1 : 0.25) : 1;
    logoMat.color.setScalar(0.25 + 1.55 * clamp(state.intro * 1.4) * (state.intro < 1 ? flick : 1));
    screen.material.color.setScalar(0.08 + 0.92 * Lg);
    screenGlow.material.opacity = 0.5 * Lg;
    dust.uniforms.uTime.value = time; dust.uniforms.uOp.value = Lg * (1 - back * 0.6);
    fans.forEach((f, i) => (f.rotation.z -= dt * (5 + i * 1.7)));
    water.material.uniforms.uTime.value = time;

    // Cadres : s'illuminent quand on approche de leur section
    frames.forEach((f) => {
      const near = 1 - smooth(0.0, 0.9, Math.abs(s - f.stop));
      const b = (0.25 + 0.75 * Lg) * (0.6 + 0.55 * near);
      f.mat.color.setScalar(b);
      if (f.g.userData.halo) f.g.userData.halo.material.opacity = 0.2 * near * Lg;
      f.g.rotation.y = f.rotY + Math.sin(time * 0.8 + f.stop) * 0.006 * near;
    });

    // Brouillard selon où se trouve la caméra
    const z = camPos.z;
    if (z > 0) { col.copy(fogFront).lerp(fogInside, smooth(4, 0, z)); scene.fog.density = THREE.MathUtils.lerp(0.012, 0.022, smooth(4, 0, z)); }
    else if (z > -L) { col.copy(fogInside); scene.fog.density = 0.022 - back * 0.012; col.lerp(fogOut, back * 0.35); }
    else { col.copy(fogInside).lerp(fogOut, smooth(-L, -L - 6, z)); scene.fog.density = THREE.MathUtils.lerp(0.01, 0.0015, smooth(-L, -L - 6, z)); }
    scene.fog.color.copy(col);
    scene.background.copy(col);

    if (time - lastScreen > 30) { lastScreen = time; screenTex.redraw(); }

    composer.render(dt);
    return { x: camPos.x, z: camPos.z, dir: Math.atan2(camLook.x - camPos.x, -(camLook.z - camPos.z)) };
  }

  function resize() {
    const w = innerWidth, h = innerHeight;
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 68 : w / h < 1.2 ? 58 : 50;
    buildCurves(w / h < 0.8);
    // en portrait les panneaux occupent le bas de l'écran : on remonte le sujet
    if (w / h < 0.8) camera.setViewOffset(w, h, 0, h * 0.2, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false); composer.setSize(w, h); bloom.setSize(w / 2, h / 2);
  }
  function setQuality(lowPower) {
    if (!lowPower) return;
    dpr = Math.min(dpr, 1); renderer.setPixelRatio(dpr); composer.setPixelRatio(dpr); if (gtao) gtao.enabled = false; resize();
  }
  resize();

  // premier rendu (compile les shaders pendant le loader)
  renderer.compile(scene, camera);

  return { update, resize, state, ready, setQuality, redrawScreen: () => screenTex.redraw(), stops: STOPS };
}
