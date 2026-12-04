# Iron Riviera Club — site 3D (concept)

Refonte du site [ironrivieraclub.com](https://ironrivieraclub.com) : une visite de la salle en 3D pilotée par le scroll,
de la façade jusqu'à la terrasse face à la mer au coucher du soleil.

- Scène Three.js 100 % procédurale (rig, kettlebells, air bikes, rameurs, tapis, miroir réel, dalles LED…)
- Les photos du club sont exposées dans la salle (cadres qui s'illuminent à l'approche)
- Planning interactif avec « prochain cours » calculé en direct + écran planning dans la 3D
- Scroll fluide (Lenis), animations GSAP, curseur custom, boutons magnétiques, cartes tilt, mini-plan de la salle
- Responsive (cadrages caméra dédiés en portrait), `prefers-reduced-motion`, fallback sans WebGL, auto-baisse de qualité si < 40 fps

## Lancer en local

```bash
cd iron-riviera
npm install
npm run build          # génère site/app.js
cd site && python3 -m http.server 8080
```

Puis ouvrir http://localhost:8080. `?s=4` démarre directement sur la section 4 (pratique pour tester).

`python3 build-preview.py` génère `iron-riviera-preview.html`, un fichier unique (images + JS inclus) qui s'ouvre sans serveur.

## Déployer

Le dossier `site/` est 100 % statique : il se met tel quel sur Netlify, Vercel, OVH, etc.

## Structure

- `src/world.js` — la scène 3D, le chemin caméra, l'éclairage, la mer
- `src/main.js` — scroll, panneaux, planning, curseur, intro
- `src/schedule.js` — planning et tarifs repris du site actuel
- `src/textures.js` — textures générées (sol caoutchouc, plafond, écran planning…)
- `site/` — HTML, CSS, assets optimisés et bundle

## Assets 3D (CC0)

- Textures PBR (sol caoutchouc `Rubber001`, plâtre `PaintedPlaster017`, bois `Wood089`) : [ambientCG](https://ambientcg.com), CC0.
- HDRI `crossfit_gym` (reflets uniquement, jamais affiché) et plante `potted_plant_02` : [Poly Haven](https://polyhaven.com), CC0.
- Préparation web : `python3 tools/prep_3d.py` (lit `raw/acg` et `raw/ph`, écrit `site/assets/3d/`).
- Salle 3D : « [Modular Gym](https://sketchfab.com/3d-models/86e8cc43d76c44e3925e625fdab155f3) » par Kristen Brown, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (crédit affiché en pied de page, obligatoire). Modifications : murs foncés, extrémités retirées, plafond LED, matériel et photos ajoutés.
  Conversion : `python3 -I tools/usdz_to_glb.py raw/modular_gym/x site/assets/3d/gym.glb 1024 <objets à exclure>` (voir l'en-tête du script ; `pip install usd-core`).
