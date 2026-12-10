"""Run build_worksheet.js in a browser when Node is not installed.

    venv/Scripts/python vent_pipeline/check_server.py

Then open http://127.0.0.1:8765/ (add ?show for every drift's air, ?coal for
the coal worksheet). The page runs the checks against the real engine and
prints them. When every problem passes it posts the result back here, and
this writes pages/ventilation_data.json (or ventilation_coal_data.json).
Only these files are served.
"""
import http.server
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = [
    ROOT / 'pages' / 'static' / 'pages' / 'ventilation' / 'engine.js',
    ROOT / 'vent_pipeline' / 'calc_problems.js',
    ROOT / 'vent_pipeline' / 'coal_calc_problems.js',
    ROOT / 'vent_pipeline' / 'coal_maps.js',
    ROOT / 'vent_pipeline' / 'build_worksheet.js',
]
PAGE = """<!DOCTYPE html><meta charset="utf-8"><title>Ventilation worksheet check</title>
<pre id="out">running...</pre><script>window.VENT_MODE = location.search.slice(1);</script>
%s
<script>
var out = document.getElementById('out');
try {
  out.textContent = log.join('\\n');
  if (window.VENT_WORKSHEET) fetch('/save' + (/coal/.test(location.search) ? '?coal' : ''), {method: 'POST', body: window.VENT_WORKSHEET})
    .then(function (r) { return r.text(); }).then(function (t) { out.textContent += '\\n' + t; });
} catch (e) { out.textContent = 'ERROR ' + e.stack; }
</script>"""


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.split('?')[0] != '/':
            return self.send_error(404)
        scripts = ''.join('<script>%s</script>\n' % f.read_text(encoding='utf-8') for f in FILES)
        body = (PAGE % scripts).encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path not in ('/save', '/save?coal'):
            return self.send_error(404)
        name = 'ventilation_coal_data.json' if self.path.endswith('coal') else 'ventilation_data.json'
        text = self.rfile.read(int(self.headers['Content-Length'])).decode('utf-8')
        (ROOT / 'pages' / name).write_text(text, encoding='utf-8', newline='\n')
        self.send_response(200)
        self.end_headers()
        self.wfile.write(('wrote pages/' + name).encode())


http.server.HTTPServer(('127.0.0.1', 8765), Handler).serve_forever()
