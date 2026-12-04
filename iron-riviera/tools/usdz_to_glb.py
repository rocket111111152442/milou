"""Convertit un .usdz exporté par Sketchfab (UsdPreviewSurface) en .glb pour three.js.

- fusionne les maillages par matériau (moins d'appels de dessin) et applique les transformations
- mètres, axe Y vers le haut, UV retournées (convention glTF)
- textures réduites (max 1024 px) ; metal + rough combinés en une texture glTF (G = rough, B = metal)

Usage : python3 -I tools/usdz_to_glb.py <dossier usdz décompressé> <sortie.glb> [taille_max] [objets,à,exclure]
Nécessite : pip install usd-core opencv-python numpy
"""
import json
import pathlib
import struct
import sys

import cv2
import numpy as np
from pxr import Gf, Usd, UsdGeom, UsdShade

src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
MAXPX = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
EXCLUDE = set(sys.argv[4].split(',')) if len(sys.argv) > 4 else set()
stage = Usd.Stage.Open(str(next(src.glob('*.usd*'))))
mpu = UsdGeom.GetStageMetersPerUnit(stage)
xcache = UsdGeom.XformCache()


def tex_inputs(mat):
    """{'base': chemin, 'metal': ..., 'rough': ..., 'normal': ...} + couleurs constantes."""
    res = {}
    surf = mat.ComputeSurfaceSource()[0]
    if not surf:
        return res
    for inp in surf.GetInputs():
        name = inp.GetBaseName()
        if inp.HasConnectedSource():
            s = inp.GetConnectedSources()[0][0].source
            f = UsdShade.Shader(s.GetPrim()).GetInput('file')
            if f and f.Get():
                res[name] = src / f.Get().path
        else:
            res[name + '_value'] = inp.Get()
    return res


def img(path, gray=False):
    im = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE if gray else cv2.IMREAD_COLOR)
    h, w = im.shape[:2]
    if max(h, w) > MAXPX:
        s = MAXPX / max(h, w)
        im = cv2.resize(im, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA)
    return im


# --- collecte des maillages, groupés par matériau ----------------------------------
groups = {}
for prim in stage.Traverse():
    if not prim.IsA(UsdGeom.Mesh) or not UsdGeom.Imageable(prim).ComputeVisibility() == 'inherited':
        continue
    mesh = UsdGeom.Mesh(prim)
    counts = np.array(mesh.GetFaceVertexCountsAttr().Get())
    idx = np.array(mesh.GetFaceVertexIndicesAttr().Get(), dtype=np.int64)
    pts = np.array(mesh.GetPointsAttr().Get(), dtype=np.float64)
    nrm = mesh.GetNormalsAttr().Get()
    st = UsdGeom.PrimvarsAPI(prim).GetPrimvar('st0') or UsdGeom.PrimvarsAPI(prim).GetPrimvar('st')
    uv = np.array(st.Get(), dtype=np.float32) if st else np.zeros((len(pts), 2), np.float32)
    assert (counts == 3).all(), prim.GetPath()
    assert mesh.GetNormalsInterpolation() == 'vertex' and st.GetInterpolation() == 'vertex', prim.GetPath()
    M = np.array(xcache.GetLocalToWorldTransform(prim), dtype=np.float64)  # convention ligne (v * M)
    p = np.c_[pts, np.ones(len(pts))] @ M
    p = p[:, :3] * mpu
    n = np.array(nrm, dtype=np.float64) @ np.linalg.inv(M[:3, :3]).T
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    mat = UsdShade.MaterialBindingAPI(prim).ComputeBoundMaterial()[0]
    # un nœud par objet d'origine (et par matériau) pour pouvoir masquer / déplacer un objet côté site
    parts = str(prim.GetPath()).split('/RootNode/')
    top = parts[1].split('/')[0] if len(parts) > 1 else prim.GetName()
    top = 'FloorTile' if top.startswith('FloorTile') else top
    if top in EXCLUDE:
        continue
    key = top + '__' + (mat.GetPath().name if mat else 'none')
    g = groups.setdefault(key, {'mat': mat, 'p': [], 'n': [], 'uv': [], 'i': [], 'off': 0})
    g['p'].append(p.astype(np.float32)); g['n'].append(n.astype(np.float32))
    g['uv'].append(np.c_[uv[:, 0], 1 - uv[:, 1]].astype(np.float32))
    g['i'].append(idx + g['off']); g['off'] += len(p)

# --- écriture glTF binaire -----------------------------------------------------------
gl = {'asset': {'version': '2.0', 'generator': 'iron-riviera usdz_to_glb'}, 'scene': 0, 'scenes': [{'nodes': []}],
      'nodes': [], 'meshes': [], 'materials': [], 'textures': [], 'images': [], 'samplers': [{'wrapS': 10497, 'wrapT': 10497}],
      'accessors': [], 'bufferViews': []}
blob = bytearray()


def view(data, target=None):
    while len(blob) % 4:
        blob.append(0)
    bv = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)}
    if target:
        bv['target'] = target
    blob.extend(data)
    gl['bufferViews'].append(bv)
    return len(gl['bufferViews']) - 1


def accessor(arr, ctype, typ, target, minmax=False):
    a = {'bufferView': view(arr.tobytes(), target), 'componentType': ctype, 'count': len(arr), 'type': typ}
    if minmax:
        a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
    gl['accessors'].append(a)
    return len(gl['accessors']) - 1


def texture(im, name):
    ok, enc = cv2.imencode('.jpg', im, [cv2.IMWRITE_JPEG_QUALITY, 82])
    gl['images'].append({'bufferView': view(enc.tobytes()), 'mimeType': 'image/jpeg', 'name': name})
    gl['textures'].append({'sampler': 0, 'source': len(gl['images']) - 1})
    return len(gl['textures']) - 1


mat_index = {}


def material_for(mat):
    """Matériau glTF (créé une seule fois par matériau USD)."""
    mkey = str(mat.GetPath()) if mat else 'none'
    if mkey in mat_index:
        return mat_index[mkey]
    t = tex_inputs(mat) if mat else {}
    name = mkey.split('/')[-1]
    pbr = {'metallicFactor': 1.0, 'roughnessFactor': 1.0}
    if 'diffuseColor' in t:
        pbr['baseColorTexture'] = {'index': texture(img(t['diffuseColor']), name + '_base')}
    elif t.get('diffuseColor_value') is not None:
        pbr['baseColorFactor'] = list(t['diffuseColor_value']) + [1]
    if 'metallic' in t or 'roughness' in t:
        r = img(t['roughness'], True) if 'roughness' in t else None
        m = img(t['metallic'], True) if 'metallic' in t else None
        base = r if r is not None else m
        if r is None:
            r = np.full_like(base, 255)
        if m is None:
            m = np.zeros_like(base)
        if m.shape != r.shape:
            m = cv2.resize(m, r.shape[::-1])
        pbr['metallicRoughnessTexture'] = {'index': texture(np.dstack([m, r, np.zeros_like(r)]), name + '_mr')}  # BGR
    else:
        pbr['metallicFactor'] = float(t.get('metallic_value') or 0)
        pbr['roughnessFactor'] = float(t.get('roughness_value') or 0.6)
    material = {'name': name, 'pbrMetallicRoughness': pbr}
    if 'normal' in t:
        material['normalTexture'] = {'index': texture(img(t['normal']), name + '_normal')}
    gl['materials'].append(material)
    mat_index[mkey] = len(gl['materials']) - 1
    return mat_index[mkey]


tri_total = 0
for key, g in groups.items():
    P = np.concatenate(g['p']); N = np.concatenate(g['n']); UV = np.concatenate(g['uv']); I = np.concatenate(g['i'])
    tri_total += len(I) // 3
    I = I.astype(np.uint32 if len(P) > 65535 else np.uint16)
    prim = {'attributes': {'POSITION': accessor(P, 5126, 'VEC3', 34962, True), 'NORMAL': accessor(N, 5126, 'VEC3', 34962),
                           'TEXCOORD_0': accessor(UV, 5126, 'VEC2', 34962)},
            'indices': accessor(I, 5125 if I.dtype == np.uint32 else 5123, 'SCALAR', 34963), 'material': material_for(g['mat'])}
    gl['meshes'].append({'name': key, 'primitives': [prim]})
    gl['nodes'].append({'name': key, 'mesh': len(gl['meshes']) - 1})
    gl['scenes'][0]['nodes'].append(len(gl['nodes']) - 1)

while len(blob) % 4:
    blob.append(0)
gl['buffers'] = [{'byteLength': len(blob)}]
js = json.dumps(gl, separators=(',', ':')).encode()
js += b' ' * (-len(js) % 4)
with open(out, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
    f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
    f.write(struct.pack('<II', len(blob), 0x004E4942)); f.write(blob)
print(out, len(groups), 'objets', len(gl['materials']), 'matériaux', tri_total, 'triangles', round(out.stat().st_size / 1e6, 2), 'Mo')
