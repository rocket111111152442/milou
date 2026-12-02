"""Génère un fichier HTML unique et autonome (images + JS + CSS inclus) pour un aperçu sans serveur."""
import base64, pathlib, re, json, sys
root = pathlib.Path(__file__).parent / 'site'
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'iron-riviera-preview.html')
def uri(p):
    mime = 'image/png' if p.suffix == '.png' else 'image/jpeg'
    return f'data:{mime};base64,' + base64.b64encode(p.read_bytes()).decode()
assets = {p.name: uri(p) for p in (root / 'assets').iterdir()}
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
