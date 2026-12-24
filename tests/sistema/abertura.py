"""Abertura institucional (v4.38.0). Confere, em todos os tamanhos pedidos: marca inteira na tela, centralizada, sem rolagem
lateral, login sem cortes nem sobreposição; e o comportamento: toca uma vez, dispensa com toque/tecla, não reinicia ao entrar,
navegar ou sair, movimento reduzido, aparelho modesto, imagens com falha, rede lenta, segundo plano, sem conteúdo antes do login.
Uso: servidor de testes ligado (porta 8099); python3 tests/sistema/abertura.py [pasta de imagens]"""
import sys, os
from playwright.sync_api import sync_playwright
URL = 'http://127.0.0.1:8099/'; SAIDA = sys.argv[1] if len(sys.argv) > 1 else None
ok = falhas = 0
def chk(n, c, x=''):
    global ok, falhas
    if c: ok += 1
    else: falhas += 1; print('FALHOU:', n, x)
PC = [(1280, 720), (1366, 768), (1440, 900), (1920, 1080), (2560, 1440), (3840, 2160), (2560, 1080), (3440, 1440), (1097, 614), (1024, 768), (960, 540)]
CEL = [(320, 568), (360, 800), (375, 667), (390, 844), (393, 852), (412, 915), (430, 932), (437, 914), (600, 960), (768, 1024), (820, 1180), (1024, 1366), (568, 320), (667, 375), (844, 390), (915, 412), (1180, 820)]
FORTE = "for (const k of ['hardwareConcurrency', 'deviceMemory']) Object.defineProperty(navigator, k, { get: () => 8 });"
GRAVA = """(() => { window.__q = []; const p = () => { const s = document.getElementById('splash'), l = document.getElementById('login'), a = document.getElementById('app');
  if (s && l && a) __q.push({ t: performance.now(), on: !s.hidden, sai: s.classList.contains('sai'), h: document.documentElement.className, login: !l.hidden, app: !a.hidden, op: +getComputedStyle(s).opacity, v: document.getElementById('view') ? document.getElementById('view').textContent.length : 0, z: document.elementFromPoint(5, innerHeight / 2) ? !!document.elementFromPoint(5, innerHeight / 2).closest('#splash') : false }); requestAnimationFrame(p); }; requestAnimationFrame(p); })();"""
LIVRE = "() => { const s = document.getElementById('splash'), l = document.getElementById('login'); return s && l && s.hidden && !l.hidden; }"
APP = "() => { const s = document.getElementById('splash'), a = document.getElementById('app'); return s && a && s.hidden && !a.hidden && window.CA && CA.S.data; }"
with sync_playwright() as p:
    b = p.chromium.launch(); erros = []
    def ctx(w=390, h=844, mob=True, forte=True, **k):
        c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob, **k)
        if forte: c.add_init_script(FORTE)
        c.add_init_script(GRAVA); return c
    def pag(c, fala=True):
        g = c.new_page(); g.on('pageerror', lambda e: erros.append(str(e)))
        if fala: g.on('console', lambda m: erros.append(m.text) if m.type == 'error' and 'fetching the script' not in m.text else None) # o ambiente de teste não serve o sw.js
        return g
    def entrar(g):
        g.fill('#lgEmail', 't@e.dev'); g.fill('#lgPass', 'senha-teste'); g.click('#lgBtn'); g.wait_for_function(APP, timeout=20000)

    # 1) tamanhos: marca na abertura e tela de login
    for (w, h), mob in [(x, False) for x in PC] + [(x, True) for x in CEL]:
        c = ctx(w, h, mob); g = pag(c); g.goto(URL); n = f'{w}x{h}'
        g.wait_for_function("document.documentElement.classList.contains('vai') || !document.documentElement.classList.contains('abre')"); g.evaluate("CA.splash = function () {}"); g.wait_for_timeout(120)
        r = g.evaluate("""() => { const q = [...document.querySelectorAll('#spMarca .mk-ms, #spMarca .mk-f use')].map(e => e.getBoundingClientRect()).filter(r => r.width);
          const m = document.getElementById('spMarca').getBoundingClientRect(); return { e: Math.min(...q.map(r => r.left)), d: Math.max(...q.map(r => r.right)), a: Math.min(...q.map(r => r.top)), f: Math.max(...q.map(r => r.bottom)), cx: m.left + m.width / 2, cy: m.top + m.height / 2, w: innerWidth, h: innerHeight, sw: document.documentElement.scrollWidth } }""")
        chk(n + ': marca inteira com margem', r['e'] >= 12 and r['d'] <= r['w'] - 12 and r['a'] >= 8 and r['f'] <= r['h'] - 8, r)
        chk(n + ': marca centralizada', abs(r['cx'] - r['w'] / 2) < 1 and abs(r['cy'] - r['h'] / 2) < 1, r); chk(n + ': sem rolagem lateral', r['sw'] <= r['w'], r['sw'])
        g.wait_for_function(LIVRE, timeout=15000); g.wait_for_timeout(800)
        l = g.evaluate("""() => { const R = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }; return { m: R('#lgMarca'), c: R('#loginForm'), b: R('#lgBtn'), w: innerWidth, h: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight } }""")
        M, C = l['m'], l['c']; chk(n + ': login sem sobreposição', M[2] <= C[0] + 1 or M[3] <= C[1] + 1, l); chk(n + ': login dentro da largura', M[0] >= 0 and C[0] >= 0 and C[2] <= l['w'] and M[2] <= l['w'] and l['sw'] <= l['w'], l)
        if h >= 560: chk(n + ': botão Entrar à vista', l['b'][3] <= l['h'], l)
        else: chk(n + ': botão Entrar alcançável', l['b'][3] <= l['sh'] + 1, l)
        if SAIDA: os.makedirs(SAIDA, exist_ok=True); g.screenshot(path=f'{SAIDA}/login_{n}.png')
        c.close()

    # 2) toca uma vez, some por completo, e não volta ao entrar, navegar, sair ou entrar de novo
    c = ctx(1440, 900, False); g = pag(c); g.goto(URL); g.wait_for_function(LIVRE, timeout=15000); q = g.evaluate('__q')
    vai = [x['t'] for x in q if 'vai' in x['h']]; dur = vai[-1] - vai[0]
    chk('apresentação dura de 3 a 5 s', 3000 <= dur <= 5000, dur); chk('nenhuma animação sobra no login', g.evaluate("(async()=>{await new Promise(r=>setTimeout(r,900));return document.getAnimations().filter(a=>a.playState==='running').length})()") == 0)
    chk('sem conteúdo do sistema antes do login', all(not x['app'] and x['v'] == 0 for x in q)); chk('abertura cobre a tela do primeiro quadro até a saída', all(x['z'] for x in q if x['on'] and not x['sai']))
    g.evaluate('__q.length = 0'); entrar(g); g.wait_for_timeout(300)
    chk('login errado/certo não reinicia a apresentação', not any('abre' in x['h'] for x in g.evaluate('__q')))
    g.evaluate('__q.length = 0'); rotas = g.evaluate("CA.AREAS.flatMap(a => a.subs.map(s => a.id + '/' + s[0]))")
    for r in rotas: g.evaluate(f"location.hash = '#/{r}'"); g.wait_for_timeout(120)
    q = g.evaluate('__q'); chk(f'navegar por {len(rotas)} telas não mostra a abertura', not any(x['on'] or 'abre' in x['h'] for x in q))
    g.evaluate('__q.length = 0; CA.sairDaConta()'); g.wait_for_function(LIVRE); g.wait_for_timeout(500); q = g.evaluate('__q')
    chk('sair volta ao login com a marca à vista, sem apresentação', not any('abre' in x['h'] for x in q) and g.evaluate("getComputedStyle(document.querySelector('#lgMarca')).visibility") == 'visible')
    chk('dados saem da tela ao encerrar a sessão', g.evaluate("document.getElementById('view').textContent.trim().length") == 0)
    g.fill('#lgEmail', 't@e.dev'); g.fill('#lgPass', 'errada-errada'); g.click('#lgBtn'); g.wait_for_function("!document.getElementById('lgErr').hidden"); chk('senha errada: aviso e login no lugar', g.evaluate(LIVRE)); entrar(g)
    # 3) sessão já autenticada: apresentação e entrada direta no sistema; toque ou tecla dispensa
    g.reload(); g.wait_for_function(APP, timeout=15000); q = g.evaluate('__q')
    chk('sessão salva: apresentação inteira e login nunca aparece', not any(x['login'] for x in q) and any('vai' in x['h'] for x in q))
    ops = [x['op'] for x in q if x['on']]; chk('saída contínua (opacidade só diminui)', all(b_ <= a_ + .001 for a_, b_ in zip(ops, ops[1:]))); chk('sem intervalo entre abertura e sistema', all(x['app'] for x in q if not x['on']))
    for gesto in ('toque', 'tecla'):
        g.reload(); g.wait_for_function("document.documentElement.classList.contains('vai') && window.CA && CA.S.data"); t = g.evaluate('performance.now()')
        g.mouse.click(700, 450) if gesto == 'toque' else g.keyboard.press('Enter')
        g.wait_for_function(APP); d = g.evaluate('performance.now()') - t; chk(f'{gesto} dispensa a abertura em menos de 1 s', d < 1000, d)
    # recarga automática de versão nova não repete a apresentação
    g.evaluate("sessionStorage.setItem('ca2_sem_abertura', '1')"); g.reload(); g.wait_for_function(APP); chk('recarga automática: sem apresentação', not any('abre' in x['h'] for x in g.evaluate('__q')))
    g.reload(); g.wait_for_function(APP); chk('recarga comum: apresentação normal', any('vai' in x['h'] for x in g.evaluate('__q')))
    # segundo plano no meio da abertura
    g.reload(); g.wait_for_function("document.documentElement.classList.contains('vai')"); g.evaluate("Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))"); chk('segundo plano encerra a apresentação', not g.evaluate('Abertura.ativa()'))
    g.evaluate("Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))"); g.wait_for_function(APP); chk('volta do segundo plano sem repetir', not g.evaluate("document.documentElement.classList.contains('abre')"))
    # base lenta: marca parada, fio discreto e nada de conteúdo
    g.add_init_script("const f0 = window.fetch; window.fetch = (u, o) => /pull/.test(u) ? new Promise(r => setTimeout(r, 6500)).then(() => f0(u, o)) : f0(u, o)"); g.reload(); g.wait_for_function("document.getElementById('splash').classList.contains('espera')", timeout=15000)
    chk('base lenta: aviso discreto depois da apresentação', g.evaluate("!document.documentElement.classList.contains('abre') && document.getElementById('app').hidden")); g.wait_for_function(APP, timeout=20000); c.close()

    # 4) movimento reduzido, aparelho modesto, falhas
    c = ctx(reduced_motion='reduce'); g = pag(c); g.goto(URL); g.wait_for_function(LIVRE, timeout=5000); q = g.evaluate('__q'); chk('movimento reduzido: sem apresentação', not any('abre' in x['h'] for x in q)); c.close()
    c = ctx(forte=False); c.add_init_script("Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 })"); g = pag(c); g.goto(URL); g.wait_for_function("document.documentElement.classList.contains('vai')"); n = g.evaluate("document.getAnimations().filter(a => a.effect.target.closest('#splash')).length"); chk('aparelho modesto: versão leve (até 18 animações)', g.evaluate("document.documentElement.classList.contains('leve')") and n <= 18, n); g.wait_for_function(LIVRE); c.close()
    c = ctx(); g = pag(c, False); c.route('**/assets/**', lambda r: r.abort()); g.goto(URL); g.wait_for_function(LIVRE, timeout=15000); g.wait_for_timeout(300)
    chk('todas as imagens falham: nome da marca visível, login utilizável', g.evaluate("document.querySelector('#lgMarca use').getBoundingClientRect().width > 5 && !document.getElementById('lgBtn').disabled")); c.close()
    c = ctx(); g = pag(c, False); c.route('**/monograma-3d.webp', lambda r: r.abort()); g.goto(URL); g.wait_for_function(LIVRE, timeout=15000); g.wait_for_timeout(300)
    chk('relevo falha: entra o vetor original', g.evaluate("(i => !!i && /monograma-ms/.test(i.src) && i.naturalWidth > 0)(document.querySelector('#spMarca .mk-ms'))")); c.close()
    c = ctx(); g = pag(c, False); c.route('**/boot.js*', lambda r: r.abort()); g.goto(URL); g.wait_for_function(LIVRE, timeout=8000); chk('sem o boot.js: marca estática e acesso normal', True); c.close()
    # 5) rotação e teclado virtual
    c = ctx(); g = pag(c); g.goto(URL); g.wait_for_function(LIVRE, timeout=15000)
    for w, h, n in ((844, 390, 'deitado'), (390, 844, 'em pé'), (390, 480, 'teclado aberto')):
        g.set_viewport_size({'width': w, 'height': h}); g.wait_for_timeout(250); g.focus('#lgPass'); s = g.evaluate("(() => { const r = document.getElementById('lgPass').getBoundingClientRect(); return [r.top, r.bottom, innerHeight, document.documentElement.scrollWidth, innerWidth] })()"); chk(f'{n}: campo alcançável e sem rolagem lateral', s[0] >= 0 and s[1] <= s[2] and s[3] <= s[4], s)
    c.close(); chk('sem erros no console', not erros, erros[:4]); b.close()
print(f'abertura: {ok}/{ok + falhas}'); sys.exit(1 if falhas else 0)
