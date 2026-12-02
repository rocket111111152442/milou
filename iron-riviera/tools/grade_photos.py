"""Retouche des photos du club : nettoyage des faux textes IA, recadrage, étalonnage commun.

Usage : python3 tools/grade_photos.py   (lit raw/, écrit site/assets/)
"""
import pathlib
import cv2
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / 'raw', ROOT / 'site' / 'assets'


def load(name):
    img = cv2.imread(str(RAW / name), cv2.IMREAD_COLOR)
    assert img is not None, name
    return img


def inpaint(img, rects):
    """Efface des zones (x0, y0, x1, y1) en reconstruisant à partir des pixels voisins."""
    mask = np.zeros(img.shape[:2], np.uint8)
    for x0, y0, x1, y1 in rects:
        mask[y0:y1, x0:x1] = 255
    mask = cv2.dilate(mask, np.ones((5, 5), np.uint8))
    return cv2.inpaint(img, mask, 9, cv2.INPAINT_TELEA)


def upscale(img, width):
    h, w = img.shape[:2]
    if w >= width:
        return cv2.resize(img, (width, round(h * width / w)), interpolation=cv2.INTER_AREA)
    up = cv2.resize(img, (width, round(h * width / w)), interpolation=cv2.INTER_LANCZOS4)
    blur = cv2.GaussianBlur(up, (0, 0), 1.6)
    return cv2.addWeighted(up, 1.45, blur, -0.45, 0)  # unsharp mask


def grade(img, color_keep=0.14, seed=1):
    """N&B contrasté, ombres bleu nuit / hautes lumières crème, grain, vignettage."""
    f = img.astype(np.float32) / 255.0
    lum = 0.2126 * f[..., 2] + 0.7152 * f[..., 1] + 0.0722 * f[..., 0]
    # courbe en S douce + noirs légèrement relevés (rendu "film")
    lum = np.clip((lum - 0.5) * 1.18 + 0.5, 0, 1)
    lum = lum * lum * (3 - 2 * lum) * 0.55 + lum * 0.45
    lum = 0.035 + lum * 0.95
    t = lum[..., None]
    shadow = np.array([1.30, 1.02, 0.78], np.float32)  # BGR : bleu nuit
    high = np.array([0.93, 1.00, 1.05], np.float32)    # BGR : crème chaud
    w = np.clip(t * 1.6 - 0.15, 0, 1)
    toned = t * (shadow * (1 - w) + high * w)
    out = toned * (1 - color_keep) + f * color_keep
    # vignettage
    h, w = lum.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.sqrt(((xx - w / 2) / (w / 2)) ** 2 + ((yy - h / 2) / (h / 2)) ** 2)
    out *= (1 - 0.32 * np.clip(d - 0.45, 0, 1) ** 1.5)[..., None]
    # grain argentique (plus visible dans les tons moyens)
    rng = np.random.default_rng(seed)
    g = rng.normal(0, 1, (h, w)).astype(np.float32)
    g = cv2.GaussianBlur(g, (0, 0), 0.7)
    out += (g * 0.045 * (0.35 + 0.65 * np.sin(np.pi * lum)))[..., None]
    return (np.clip(out, 0, 1) * 255).astype(np.uint8)


def save(img, name, q=86):
    cv2.imwrite(str(OUT / name), img, [cv2.IMWRITE_JPEG_QUALITY, q, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])
    print('->', name, img.shape[1], 'x', img.shape[0])


# --- Vraies photos -----------------------------------------------------------
save(grade(upscale(load('salle.jpeg'), 1200), seed=2), 'salle.jpg')
# "le-club" est une vraie photo sous une affiche : on garde la partie sans texte
club = load('le-club.png')[110:780, 790:1536]
save(grade(upscale(club, 1300), seed=3), 'le-club.jpg')
# Coachs (vraies photos, recadrées depuis l'affiche)
poster = load('coachs.png')
save(grade(upscale(poster[185:705, 10:530], 720), color_keep=0.18, seed=4), 'coach-quentin.jpg')
marion = inpaint(poster, [(900, 188, 1135, 275)])  # retire le mot « Ensemble » de l'affiche
save(grade(upscale(marion[200:680, 650:1130], 720), color_keep=0.18, seed=5), 'coach-marion.jpg')

# --- Visuels IA : on retire les faux logos / textes générés ------------------
cross = inpaint(load('cross-training.jpeg'), [(80, 55, 312, 110), (92, 108, 300, 129)])
save(grade(upscale(cross, 1280), seed=6), 'cross-training.jpg')
wod = inpaint(load('team-wod.jpeg'), [(158, 36, 372, 110), (556, 48, 636, 162)])
save(grade(upscale(wod, 1280), seed=7), 'team-wod.jpg')
zen = inpaint(load('body-zen.jpeg'), [(30, 12, 170, 104)])
save(grade(upscale(zen, 1280), color_keep=0.2, seed=8), 'body-zen.jpg')
