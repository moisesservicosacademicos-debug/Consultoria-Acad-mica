# Garante que uma versão anterior nunca volta para a tela depois de uma publicação.
# Monta duas publicações (a atual e uma "seguinte", só com o número trocado), serve com os cabeçalhos do vercel.json e troca uma pela outra
# com o app aberto, restaurado pelo histórico, com formulário aberto e sem rede. Uso: python3 tests/pwa/versao.py
import http.server, json, os, re, shutil, tempfile, threading
from playwright.sync_api import sync_playwright
RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ATUAL = re.search(r"VERSAO = '([\d.]+)'", open(RAIZ + '/sw.js').read()).group(1); NOVA = '99.0.0'
TMP = tempfile.mkdtemp(); PUB = {'A': TMP + '/a', 'B': TMP + '/b'}; cur = {'v': 'A', 'idx': 0}
for d in PUB.values(): shutil.copytree(RAIZ, d, ignore=shutil.ignore_patterns('.git', 'tests', 'supabase'))
for f in ('sw.js', 'index.html', 'js/core.js'):
    t = open(PUB['B'] + '/' + f).read(); assert ATUAL in t, f; open(PUB['B'] + '/' + f, 'w').write(t.replace(ATUAL, NOVA))
CFG = json.load(open(RAIZ + '/vercel.json'))
class H(http.server.SimpleHTTPRequestHandler):
    def do_GET(s):
        if s.path.startswith('/outra'):
            b = b'<title>outra</title>'; s.send_response(200); s.send_header('Content-Type', 'text/html'); s.send_header('Content-Length', str(len(b))); s.end_headers(); s.wfile.write(b); return
        if s.path.split('?')[0] in ('/', '/index.html'): cur['idx'] += 1
        s.directory = PUB[cur['v']]; super().do_GET()
    def end_headers(s):
        p = s.path.split('?')[0]; cc = 'public, max-age=0, must-revalidate'
        for r in CFG['headers']:
            if re.match('^' + r['source'].replace('(.*)', '.*').replace(')?', ')') + '$', p):
                for h in r['headers']:
                    if h['key'] == 'Cache-Control': cc = h['value']
                    elif h['key'] not in ('Strict-Transport-Security', 'Content-Type'): s.send_header(h['key'], h['value'])
        s.send_header('Cache-Control', cc); super().end_headers()
    def log_message(s, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
U = 'http://127.0.0.1:%d/' % srv.server_port
n = [0, 0]
def ok(c, t): n[0 if c else 1] += 1; print(('  ok   ' if c else '  FALHOU ') + t)
V = "()=>[(document.querySelector('link[rel=stylesheet]').href.match(/v=([\\d.]+)/)||[])[1], window.CA&&CA.CFG.version]"
VIS = "document.dispatchEvent(new Event('visibilitychange'))"
def abrir(b, **k):
    cur['v'] = 'A'; c = b.new_context(bypass_csp=True, **k); pg = c.new_page(); pg.goto(U)
    pg.evaluate("navigator.serviceWorker.ready.then(()=>1)"); pg.wait_for_timeout(2500); pg.reload(); pg.wait_for_timeout(2500); return c, pg
def versao(pg, alvo, t=8000):
    for _ in range(t // 250):
        try:
            if pg.evaluate(V) == [alvo, alvo]: return True
        except Exception: pass
        pg.wait_for_timeout(250)
    return False
with sync_playwright() as p:
    # o banco fica inacessível por aqui: interceptar pedidos desligaria o cache do navegador, que é o que se quer testar
    b = p.chromium.launch(args=['--host-resolver-rules=MAP *.supabase.co ~NOTFOUND'])
    c, pg = abrir(b); ok(pg.evaluate(V) == [ATUAL, ATUAL], 'começa na versão atual')
    pg.goto(U + 'outra'); cur['v'] = 'B'; pg.go_back(wait_until='commit'); pg.wait_for_load_state('load')
    ok(pg.evaluate(V) == [NOVA, NOVA], 'restaurado pelo histórico depois de publicar: já abre na versão nova'); c.close()

    c, pg = abrir(b); cur['v'] = 'B'; pg.evaluate("CA._conferirVersao(true)")
    ok(versao(pg, NOVA), 'janela antiga, nada aberto: ao voltar, atualiza sozinha'); pg.wait_for_timeout(2500)
    i = cur['idx']; [pg.evaluate(VIS) for _ in range(20)]; pg.wait_for_timeout(1500)
    ok(cur['idx'] - i <= 1, 'depois de atualizada: 20 idas e voltas não repetem conferência nem recarga'); ok(pg.query_selector('.nova-versao') is None, 'e sem aviso'); c.close()

    c, pg = abrir(b); pg.fill('#lgEmail', 'digitando@'); cur['v'] = 'B'; pg.evaluate("window._marca=1; CA._conferirVersao(true)"); pg.wait_for_timeout(1500)
    ok(pg.evaluate("window._marca===1") and pg.input_value('#lgEmail') == 'digitando@', 'com campo preenchido: não recarrega, nada se perde')
    ok(pg.is_visible('.nova-versao'), 'e mostra o aviso'); pg.click('.nv-x'); pg.evaluate("CA._conferirVersao(true)"); pg.wait_for_timeout(700)
    ok(pg.query_selector('.nova-versao') is None, 'depois de "Depois", não insiste na hora')
    pg.evaluate("window._agora=Date.now; Date.now=()=>window._agora()+11*60000; CA._conferirVersao(true)"); pg.wait_for_timeout(700)
    ok(pg.is_visible('.nova-versao'), 'passados 10 minutos, o aviso volta'); pg.click('.nova-versao .btn'); ok(versao(pg, NOVA), 'Atualizar agora funciona'); c.close()

    c, pg = abrir(b); cur['v'] = 'B'; pg.evaluate("window._marca=1; CA.modal({title:'Teste',body:'<input id=x>',foot:[]}); CA._conferirVersao(true)"); pg.wait_for_timeout(1500)
    ok(pg.evaluate("window._marca===1") and pg.is_visible('#x'), 'com formulário aberto: não recarrega'); c.close()

    c, pg = abrir(b); cur['v'] = 'B'; pg.evaluate("window._marca=1; CA._conferirVersao(false)"); pg.wait_for_timeout(1500)
    ok(pg.evaluate("window._marca===1") and pg.is_visible('.nova-versao'), 'no meio do uso: só avisa, não recarrega'); c.close()

    # servidor entregando código que nunca chega à versão anunciada: recarrega uma vez e para no aviso
    c, pg = abrir(b); core = open(PUB['B'] + '/js/core.js').read(); open(PUB['B'] + '/js/core.js', 'w').write(core.replace(NOVA, '98.0.0')); cur['v'] = 'B'; i = cur['idx']
    pg.evaluate("CA._conferirVersao(true)"); pg.wait_for_timeout(9000)
    ok(cur['idx'] - i <= 4 and pg.is_visible('.nova-versao'), 'publicação inconsistente: uma recarga e aviso, sem ciclo (%d leituras)' % (cur['idx'] - i)); open(PUB['B'] + '/js/core.js', 'w').write(core); c.close()

    c, pg = abrir(b); c.set_offline(True); pg.reload(); pg.wait_for_timeout(800)
    ok('conex' in pg.inner_text('body').lower(), 'sem rede: tela própria de "Sem conexão"'); c.set_offline(False); c.close()
    b.close()
srv.shutdown(); shutil.rmtree(TMP)
print('%d verificações aprovadas, %d com falha.' % (n[0], n[1])); raise SystemExit(1 if n[1] else 0)
