"""Génère un fichier HTML unique et autonome (images + JS + CSS inclus) pour un aperçu sans serveur."""
import base64, pathlib, re, json, sys
root = pathlib.Path(__file__).parent / 'site'
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'iron-riviera-preview.html')
MIME = {'.png': 'image/png', '.jpg': 'image/jpeg', '.hdr': 'application/octet-stream',
        '.bin': 'application/octet-stream', '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary'}
def uri(p):
    return f'data:{MIME[p.suffix]};base64,' + base64.b64encode(p.read_bytes()).decode()
adir = root / 'assets'
assets = {p.relative_to(adir).as_posix(): uri(p) for p in sorted(adir.rglob('*')) if p.is_file()}
html = (root / 'index.html').read_text()
css = (root / 'style.css').read_text()
js = (root / 'app.js').read_text()
for name, d in assets.items():
    html = html.replace(f'assets/{name}', d); css = css.replace(f'assets/{name}', d)
html = html.replace('<link rel="stylesheet" href="style.css" />', f'<style>{css}</style>')
html = html.replace('<script type="module" src="app.js"></script>',
    f'<script>window.__ASSETS={json.dumps(assets)};</script>\n<script type="module">{js.replace("</script", "<\\/script")}</script>')
out.write_text(html)
print(out, round(out.stat().st_size / 1e6, 2), 'MB')
