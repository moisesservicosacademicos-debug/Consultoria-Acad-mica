# servidor estático que aplica os cabeçalhos do vercel.json (para testar o PWA como em produção)
import json, re, sys, http.server, os
RAIZ = sys.argv[1]; PORTA = int(sys.argv[2])
cfg = json.load(open(os.path.join(RAIZ, 'vercel.json')))
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=RAIZ, **k)
    def end_headers(s):
        p = s.path.split('?')[0]
        for r in cfg.get('headers', []):
            pat = '^' + r['source'].replace('(.*)', '.*').replace(')?', ')') + '$'
            if re.match(pat, p):
                for h in r['headers']:
                    if h['key'] == 'Strict-Transport-Security': continue
                    s.send_header(h['key'], h['value'])
        super().end_headers()
    def guess_type(s, path):
        if path.endswith('.webmanifest'): return 'application/manifest+json'
        return super().guess_type(path)
    def log_message(s, *a): pass
http.server.ThreadingHTTPServer(('127.0.0.1', PORTA), H).serve_forever()
