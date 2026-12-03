from pathlib import Path
import json
web = Path('web')
types = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json'}
files = {p.name:[types[p.suffix],p.read_text()] for p in web.iterdir() if p.is_file() and p.suffix in types}
out = Path('dist/server/index.js')
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text('const FILES='+json.dumps(files,ensure_ascii=False)+';\nconst SOURCES='+ Path('sync/sources.json').read_text()+';\n'+Path('worker.mjs').read_text())
