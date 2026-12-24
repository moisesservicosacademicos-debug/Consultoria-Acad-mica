"""A tela não se refaz entre senha, segundo fator e painel (v4.39.0): a marca é vigiada em todos os quadros, com a biblioteca real do Supabase.
Inclui código errado, ida ao aplicativo autenticador (segundo plano) e tela descartada pelo Android (recarga). Uso: python3 tests/acesso/marca.py [pasta]"""
import json, subprocess, sys, urllib.request
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8098'; ok = bad = 0; OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/prints'; subprocess.run(['mkdir', '-p', OUT])
def g(p, b=None): return json.loads(urllib.request.urlopen(urllib.request.Request(B + p, data=None if b is None else json.dumps(b).encode(), headers={'content-type': 'application/json'})).read())
VIG = r"""(() => { window.__q = []; const ch = new MessageChannel(); ch.port1.onmessage = () => { const l = document.getElementById('login'), m = document.getElementById('lgMarca'), c = document.getElementById('lgCartao'), a = document.getElementById('app'); if (!l || !m || !c || !a) return; const r = m.getBoundingClientRect(), k = c.getBoundingClientRect(), o = e => +getComputedStyle(e).opacity;
 __q.push({ h: document.documentElement.className, et: l.dataset.etapa, login: !l.hidden, app: !a.hidden, lo: o(l), mo: o(m), co: o(c), x: r.left, y: r.top, w: r.width, ch: k.height, dados: !!(window.CA && CA.S && CA.S.data) }) }; const p = () => { ch.port2.postMessage(0); requestAnimationFrame(p) }; requestAnimationFrame(p) })()"""
def chk(n, c, d=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1
    print('ok   ' if c else 'FALHA', n, '' if c else str(d)[:300])
with sync_playwright() as pw:
    nav = pw.chromium.launch()
    for larg, alt in ((1440, 900), (390, 844)):
        subprocess.run(['bash', 'tests/acesso/preparar.sh'], check=True, capture_output=True); T = f'[{larg}] '
        c = nav.new_context(viewport={'width': larg, 'height': alt}, has_touch=larg < 500, is_mobile=larg < 500); c.add_init_script(VIG); pg = c.new_page(); er = []; pg.on('pageerror', lambda e: er.append(str(e)))
        titulo = lambda t: pg.wait_for_function('t => { const h = document.getElementById("mfaT"); return h && h.textContent === t }', arg=t, timeout=9000)
        pronta = lambda: pg.wait_for_function("() => document.getElementById('login').dataset.etapa === 'acesso' && +getComputedStyle(document.getElementById('lgCartao')).opacity > .99")
        def senha(s='senha-teste'): pg.fill('#lgEmail', 'oficial@exemplo.dev'); pg.fill('#lgPass', s); pg.click('#lgBtn')
        def parada(n):
            q = pg.evaluate('__q'); v = [x for x in q if x['login'] and x['et'] == 'acesso']; f = v[0]
            chk(T + n + ': marca imóvel e inteira em todos os quadros', all(abs(x['x'] - f['x']) < .6 and abs(x['y'] - f['y']) < .6 and abs(x['w'] - f['w']) < .6 and x['mo'] > .99 and x['co'] > .99 for x in v), len(v)); chk(T + n + ': apresentação não se repete', not any('abre' in x['h'].split() for x in q)); return q
        pg.goto(B); pronta(); pg.wait_for_timeout(500)
        # cadastra o autenticador (código do e-mail → QR Code → código)
        pg.evaluate('__q.length = 0'); senha(); titulo('Ativar a verificação em duas etapas'); pg.wait_for_timeout(350); q = parada('senha → verificação'); chk(T + 'base não é pedida antes do segundo fator', not any(x['dados'] for x in q)); pg.screenshot(path=f'{OUT}/etapa_convite_{larg}.png')
        pg.evaluate('__q.length = 0'); pg.click('#mfaBtn'); titulo('Código do e-mail'); pg.fill('#mfaCod', str(g('/__caixa')[-1]['codigo'])); pg.click('#mfaBtn'); titulo('Leia o QR Code'); pg.wait_for_timeout(500); parada('e-mail → QR Code'); pg.screenshot(path=f'{OUT}/etapa_qr_{larg}.png')
        h = [x['ch'] for x in pg.evaluate('__q')]; chk(T + 'cartão cresce em passos, sem salto', max(abs(b - a) for a, b in zip(h, h[1:])) < .6 * (max(h) - min(h)), max(abs(b - a) for a, b in zip(h, h[1:])))
        chave = pg.evaluate("document.getElementById('mfaChave').textContent.replace(/ /g, '')")
        import hmac, hashlib, base64, struct, time
        def cod(d=0): m = hmac.new(base64.b32decode(chave + '=' * (-len(chave) % 8)), struct.pack('>Q', int(time.time() // 30) + d), hashlib.sha1).digest(); o = m[19] & 15; return '%06d' % ((struct.unpack('>I', m[o:o + 4])[0] & 0x7fffffff) % 10 ** 6)
        pg.evaluate('__q.length = 0'); pg.fill('#mfaCod', cod()); pg.wait_for_function("() => document.getElementById('login').hidden && !document.getElementById('app').hidden", timeout=12000); q = pg.evaluate('__q')
        chk(T + 'código → painel: apresentação não se repete', not any('abre' in x['h'].split() for x in q)); chk(T + 'código → painel: painel nunca sob a marca', all(x['mo'] < .02 and x['co'] < .02 for x in q if x['login'] and x['lo'] < .98))
        chk(T + 'QR Code e chave não ficam na página', pg.evaluate("!document.getElementById('mfaChave') && !document.getElementById('mfaForm').innerHTML"))
        # novo login: vai ao autenticador, erra, volta, tela descartada pelo Android, acerta
        pg.evaluate('CA.sairDaConta()'); pronta(); time.sleep(31 - time.time() % 30); pg.evaluate('__q.length = 0'); senha(); titulo('Código de verificação'); pg.wait_for_timeout(350); parada('senha → código')
        pg.screenshot(path=f'{OUT}/etapa_codigo_{larg}.png'); pg.evaluate("__q.length = 0; for (const e of ['hidden', 'visible']) { Object.defineProperty(document, 'visibilityState', { get: () => e, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) } window.dispatchEvent(new Event('focus'))"); pg.wait_for_timeout(500)
        chk(T + 'volta do autenticador: tela do código pronta', pg.is_visible('#mfaCod') and pg.inner_text('#mfaT') == 'Código de verificação'); parada('volta do autenticador')
        pg.evaluate('__q.length = 0'); pg.fill('#mfaCod', '000000'); pg.wait_for_selector('#mfaErr:visible'); chk(T + 'código incorreto: aviso e nova tentativa', 'incorreto' in pg.inner_text('#mfaErr') and pg.input_value('#mfaCod') == ''); parada('código incorreto')
        pg.fill('#mfaCod', cod(-20)); pg.wait_for_function("() => document.getElementById('mfaErr') && !document.getElementById('mfaErr').hidden && document.getElementById('mfaErr').textContent && !document.getElementById('mfaBtn').disabled"); chk(T + 'código vencido (10 minutos antes) é recusado', pg.is_visible('#mfaCod') and pg.is_hidden('#app'))
        pg.reload(); titulo('Código de verificação'); pronta(); q = pg.evaluate('__q'); chk(T + 'tela descartada pelo Android: volta direto no código, sem apresentação', not any('abre' in x['h'].split() for x in q) and not any(x['app'] for x in q))
        pg.fill('#mfaCod', cod()); pg.wait_for_function("() => document.getElementById('login').hidden && !document.getElementById('app').hidden && CA.S.data", timeout=12000); chk(T + 'código certo entra', True); chk(T + 'sem erros de JavaScript', not er, er); c.close()
    nav.close()
print(f'marca: {ok}/{ok + bad}'); sys.exit(bad > 0)
