"""Prépare les assets 3D CC0 (ambientCG + Poly Haven) pour le web.

Sources (CC0, téléchargées dans raw/) :
  raw/acg/Rubber001, PaintedPlaster017, Wood089  -> https://ambientcg.com
  raw/ph/crossfit_gym_1k.hdr, raw/ph/potted_plant_02 -> https://polyhaven.com
Usage : python3 tools/prep_3d.py   (écrit site/assets/3d/)
"""
import json
import pathlib
import shutil
import cv2
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / 'raw', ROOT / 'site' / 'assets' / '3d'
OUT.mkdir(parents=True, exist_ok=True)


def acg(name, kind):
    return cv2.imread(str(RAW / 'acg' / name / f'{name}_1K-JPG_{kind}.jpg'), cv2.IMREAD_COLOR)


def save(img, name, q=84):
    cv2.imwrite(str(OUT / name), img, [cv2.IMWRITE_JPEG_QUALITY, q, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])
    print('->', name, img.shape[1], 'x', img.shape[0], (OUT / name).stat().st_size // 1024, 'Ko')


# --- Sol : dalle caoutchouc 1 m x 1 m avec joints -------------------------------
S = 1024
col = acg('Rubber001', 'Color').astype(np.float32)
nrm = acg('Rubber001', 'NormalGL').astype(np.float32)
rgh = acg('Rubber001', 'Roughness').astype(np.float32)
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
# distance au bord de la dalle (en px), joint de ~3 mm
d = np.minimum(np.minimum(xx, S - 1 - xx), np.minimum(yy, S - 1 - yy))
seam = np.clip(1 - d / 4.0, 0, 1)
bevel = np.clip(1 - d / 9.0, 0, 1)
col *= (1 - 0.55 * seam)[..., None]
col = col * 0.6 + 3  # caoutchouc noir mais pas totalement
# normales : chanfrein vers l'extérieur de la dalle (canal BGR -> R=x, G=y)
nx = np.where(xx < S / 2, -1, 1) * (np.minimum(xx, S - 1 - xx) == d)
ny = np.where(yy < S / 2, 1, -1) * (np.minimum(yy, S - 1 - yy) == d)
k = bevel * 0.55
n = nrm / 127.5 - 1
n[..., 2] = n[..., 2] * (1 - k) + nx * k   # R
n[..., 1] = n[..., 1] * (1 - k) + ny * k   # G
n /= np.linalg.norm(n, axis=2, keepdims=True) + 1e-6
nrm = (n + 1) * 127.5
rgh = rgh * 0.9 + 25 + seam[..., None] * 40
save(np.clip(col, 0, 255).astype(np.uint8), 'floor_col.jpg', 82)
save(np.clip(nrm, 0, 255).astype(np.uint8), 'floor_nrm.jpg', 86)
save(cv2.resize(np.clip(rgh, 0, 255).astype(np.uint8), (512, 512), interpolation=cv2.INTER_AREA), 'floor_rgh.jpg', 80)

# --- Murs : relief de plâtre peint ------------------------------------------------
save(cv2.resize(acg('PaintedPlaster017', 'NormalGL'), (512, 512), interpolation=cv2.INTER_AREA), 'wall_nrm.jpg', 84)

# --- Bois (box de pliométrie) -----------------------------------------------------
wood = acg('Wood089', 'Color').astype(np.float32)
wood = np.clip((wood - wood.mean()) * 1.1 + np.array([118, 160, 200]), 0, 255)  # contreplaqué de bouleau (BGR)
save(cv2.resize(wood.astype(np.uint8), (512, 512), interpolation=cv2.INTER_AREA), 'wood_col.jpg', 82)

# --- HDRI (reflets uniquement) : 1k -> 512 ------------------------------------------
hdr = cv2.imread(str(RAW / 'ph' / 'crossfit_gym_1k.hdr'), cv2.IMREAD_UNCHANGED)
hdr = cv2.resize(hdr, (512, 256), interpolation=cv2.INTER_AREA)
cv2.imwrite(str(OUT / 'env.hdr'), hdr)
print('-> env.hdr', (OUT / 'env.hdr').stat().st_size // 1024, 'Ko')

# --- Plante (Poly Haven potted_plant_02), textures réduites en 512 ------------------
src = RAW / 'ph' / 'potted_plant_02'
g = json.loads((src / 'potted_plant_02_1k.gltf').read_text())
shutil.copy(src / 'potted_plant_02.bin', OUT / 'plant.bin')
for b in g['buffers']:
    b['uri'] = 'plant.bin'
for im in g['images']:
    name = pathlib.Path(im['uri']).name.replace('potted_plant_02_', 'plant_').replace('_1k', '')
    img = cv2.imread(str(src / im['uri']), cv2.IMREAD_COLOR)
    save(cv2.resize(img, (512, 512), interpolation=cv2.INTER_AREA), name, 82)
    im['uri'] = name
(OUT / 'plant.gltf').write_text(json.dumps(g))
print('-> plant.gltf')
