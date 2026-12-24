"""Tela de acesso (v4.39.0): apresentação, login e entrada no sistema. Registra a tela em TODOS os quadros e confere:
uma marca só, sem saltos; apresentação uma única vez; painel nunca sob a marca; tamanhos, teclado, rotação, sessão, rede e falhas.
Uso: servidor de testes ligado (porta 8099); python3 tests/sistema/abertura.py [pasta de imagens]"""
import sys, os
from playwright.sync_api import sync_playwright
URL = 'http://127.0.0.1:8099/'; SAIDA = sys.argv[1] if len(sys.argv) > 1 else None
ok = falhas = 0
def chk(n, c, x=''):
    global ok, falhas
    if c: ok += 1
    else: falhas += 1; print('FALHOU:', n, str(x)[:400])
TAM = [(320, 568, 1), (360, 800, 1), (375, 667, 1), (375, 812, 1), (390, 844, 1), (393, 852, 1), (412, 915, 1), (430, 932, 1), (437, 914, 1), (600, 960, 1), (768, 1024, 1), (820, 1180, 1), (1024, 1366, 1), (568, 320, 1), (667, 375, 1), (844, 390, 1), (915, 412, 1), (1024, 768, 1), (1180, 820, 1),
       (1097, 614, 0), (1280, 720, 0), (1366, 768, 0), (1440, 900, 0), (1536, 864, 0), (1920, 1080, 0), (2560, 1080, 0), (2560, 1440, 0), (3840, 2160, 0)]
FORTE = "for (const k of ['hardwareConcurrency', 'deviceMemory']) Object.defineProperty(navigator, k, { get: () => 8 });"
GRAVA = r"""(() => { window.__q = []; window.__cls = 0; try { new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) __cls += e.value })).observe({ type: 'layout-shift', buffered: true }) } catch (e) {}
  const ch = new MessageChannel(); ch.port1.onmessage = () => { const l = document.getElementById('login'), a = document.getElementById('app'), m = document.getElementById('lgMarca'), c = document.getElementById('lgCartao');
  if (l && a && m && c) { const r = m.getBoundingClientRect(), o = e => +getComputedStyle(e).opacity;
    __q.push({ t: performance.now(), h: document.documentElement.className, et: l.getAttribute('data-etapa'), login: !l.hidden, app: !a.hidden, lo: l.hidden ? 0 : o(l), mo: l.hidden ? 0 : o(m) * o(l), co: l.hidden ? 0 : o(c) * o(l), x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, vis: getComputedStyle(c).visibility, esq: !!document.querySelector('.esq'), txt: document.getElementById('view').textContent.trim().length }); }
  }; const p = () => { ch.port2.postMessage(0); requestAnimationFrame(p); }; requestAnimationFrame(p); })();""" # lê depois da pintura de cada quadro
ACESSO = "() => { const l = document.getElementById('login'); return l && !l.hidden && l.dataset.etapa === 'acesso' && +getComputedStyle(document.getElementById('lgCartao')).opacity > .99; }"
APP = "() => { const l = document.getElementById('login'), a = document.getElementById('app'); return l && a && l.hidden && !a.hidden && window.CA && CA.S.data; }"
Q = lambda g: g.evaluate('__q')
def zera(g): g.evaluate('__q.length = 0')
def sem_abre(q): return not any('abre' in x['h'].split() for x in q)
def limpo(q): # o painel só é revelado (tela de acesso começando a sumir) depois que marca e cartão sumiram
    return all(x['mo'] < .02 and x['co'] < .02 for x in q if x['login'] and x['lo'] < .98)
with sync_playwright() as p:
    b = p.chromium.launch(); erros = []
    def ctx(w=390, h=844, mob=True, forte=True, **k):
        c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob, **k)
        if forte: c.add_init_script(FORTE)
        c.add_init_script(GRAVA); return c
    def pag(c, fala=True):
        g = c.new_page(); g.on('pageerror', lambda e: erros.append(str(e)))
        if fala: g.on('console', lambda m: erros.append(m.text) if m.type == 'error' and 'fetching the script' not in m.text else None)
        return g
    def entrar(g, senha='senha-teste'): g.fill('#lgEmail', 't@e.dev'); g.fill('#lgPass', senha); g.click('#lgBtn')
    ATRASO = lambda ms, alvo='pull': "{ const f0 = window.fetch; window.fetch = (u, o) => /%s/.test(u) ? new Promise(r => setTimeout(r, %d)).then(() => f0(u, o)) : f0(u, o) }" % (alvo, ms)

    # 1) tamanhos: apresentação centralizada, percurso contínuo, login inteiro
    for w, h, mob in TAM:
        c = ctx(w, h, bool(mob)); g = pag(c); g.goto(URL); n = f'{w}x{h}'; g.wait_for_function(ACESSO, timeout=15000); g.wait_for_timeout(700); q = Q(g)
        ab = [x for x in q if x['et'] == 'abertura']; chk(n + ': marca nasce no centro e fica nele', ab and all(abs(x['x'] - w / 2) < 1.5 and abs(x['y'] - h / 2) < 1.5 for x in ab), ab[:1])
        ax = 'x' if abs(q[-1]['x'] - w / 2) > 20 else 'y'; pos = [x[ax] for x in q]; s = -1 if pos[-1] < pos[0] else 1
        chk(n + ': percurso sem voltar', all((b_ - a_) * s > -.6 for a_, b_ in zip(pos, pos[1:]))); chk(n + ': marca nunca some no percurso', all(x['mo'] > .99 for x in q))
        chk(n + ': layout não se move (CLS)', g.evaluate('__cls') < .005, g.evaluate('__cls'))
        l = g.evaluate("""() => { const R = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }; const D = document.documentElement; return { m: R('#lgMarca'), c: R('#lgCartao'), b: R('#lgBtn'), e: R('#lgEmail'), o: R('#lgShow'), w: innerWidth, h: innerHeight, sw: D.scrollWidth, sh: D.scrollHeight } }""")
        M, C = l['m'], l['c']; chk(n + ': marca e cartão sem sobreposição', M[2] <= C[0] + 1 or M[3] <= C[1] + 1, l); chk(n + ': dentro da largura', min(M[0], C[0]) >= 0 and max(M[2], C[2]) <= l['w'] and l['sw'] <= l['w'], l)
        chk(n + ': campos e botão confortáveis para o toque (48 px; 44 em tela muito baixa), olho ≥ 44 px', l['b'][3] - l['b'][1] >= (48 if h > 380 else 44) and l['e'][3] - l['e'][1] >= (48 if h > 380 else 44) and l['o'][2] - l['o'][0] >= 44, l)
        chk(n + ': tudo cabe na tela' if h >= 560 else n + ': botão alcançável', l['b'][3] <= (l['h'] if h >= 560 else l['sh'] + 1) and (h < 560 or l['sh'] <= l['h'] + 1 or h < 600), l)
        if w > h and w > 1000: chk(n + ': blocos equilibrados', abs((M[0] + M[2]) / 2 - (w - (C[0] + C[2]) / 2)) < 12, l)
        if SAIDA: os.makedirs(SAIDA, exist_ok=True); g.screenshot(path=f'{SAIDA}/login_{n}.png')
        c.close()

    # 2) computador: tempos, senha errada, entrada, navegação, saída, recarga
    c = ctx(1440, 900, False); g = pag(c); g.goto(URL); g.wait_for_function(ACESSO, timeout=15000); q = Q(g); t0 = next(x['t'] for x in q if 'vai' in x['h'].split()); t1 = q[-1]['t']
    chk('formulário pronto até 1,7 s depois do início', t1 - t0 < 1700, t1 - t0); print('     início → formulário inteiro: %.0f ms' % (t1 - t0)); g.wait_for_timeout(500)
    chk('foco no e-mail', g.evaluate('document.activeElement.id') == 'lgEmail'); fixo = Q(g)[-1]
    zera(g); g.click('#lgShow'); chk('mostrar senha', g.get_attribute('#lgPass', 'type') == 'text' and g.get_attribute('#lgShow', 'aria-label') == 'Ocultar senha'); g.click('#lgShow'); chk('ocultar senha', g.get_attribute('#lgPass', 'type') == 'password')
    chk('gerenciador de senhas: atributos preservados', g.get_attribute('#lgEmail', 'autocomplete') == 'username' and g.get_attribute('#lgPass', 'autocomplete') == 'current-password' and g.get_attribute('#loginForm', 'autocomplete') == 'on')
    entrar(g, 'errada-errada'); g.wait_for_selector('#lgErr:visible'); chk('senha errada: mensagem clara', g.inner_text('#lgErr') == 'E-mail ou senha incorretos.', g.inner_text('#lgErr')); chk('senha errada: marca e fundo imóveis, sem apresentação', sem_abre(Q(g)) and all(abs(x['x'] - fixo['x']) < .6 and abs(x['y'] - fixo['y']) < .6 and x['mo'] > .99 for x in Q(g)))
    zera(g); entrar(g); g.wait_for_function(APP, timeout=20000); q = Q(g)
    chk('entrar: sem apresentação e marca parada até sumir', sem_abre(q) and all(abs(x['x'] - fixo['x']) < .6 and abs(x['w'] - fixo['w']) < .6 for x in q if x['login'])); chk('painel nunca aparece sob a marca ou o cartão', limpo(q), [x for x in q if x['login'] and x['lo'] < .98][:2])
    ap = [x for x in q if x['app']]; chk('painel já montado quando começa a aparecer', all(x['txt'] > 200 for x in ap if x['lo'] < .98), ap[:1]); chk('sem quadro vazio entre login e painel', all(x['login'] or x['app'] for x in q))
    zera(g); rotas = g.evaluate("CA.AREAS.flatMap(a => a.subs.map(s => a.id + '/' + s[0]))")
    for r in rotas: g.evaluate(f"location.hash = '#/{r}'"); g.wait_for_timeout(90)
    g.evaluate("document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('online')); CA.pull(true)"); g.wait_for_timeout(400); chk(f'navegar por {len(rotas)} telas, atualizar e voltar do segundo plano: tela de acesso não aparece', not any(x['login'] or 'abre' in x['h'].split() for x in Q(g)))
    g.evaluate('__q.length = 0; CA.sairDaConta()'); g.wait_for_function(ACESSO); g.wait_for_timeout(200); q = Q(g); chk('Sair: login direto, sem apresentação, dados fora da tela', sem_abre(q) and q[-1]['txt'] == 0 and all(not x['app'] for x in q) and abs(q[-1]['x'] - fixo['x']) < .6, q[-1])
    entrar(g); g.wait_for_function(APP, timeout=20000); g.reload(); g.wait_for_function(APP, timeout=20000); q = Q(g); chk('atualizar a página com sessão: direto ao painel, sem repetir a apresentação', sem_abre(q) and not any(x['co'] > .02 for x in q) and limpo(q))
    # abertura nova (outra aba) com sessão guardada
    g2 = pag(c); g2.goto(URL); g2.wait_for_function(APP, timeout=20000); q = Q(g2); chk('sessão válida: apresentação e painel, sem mostrar o formulário', not sem_abre(q) and not any(x['co'] > .02 for x in q) and limpo(q)); d = next(x['t'] for x in q if x['app']) - next(x['t'] for x in q if 'vai' in x['h'].split()); chk('sessão válida: painel entregue em até 1,6 s', d < 1600, d); print('     sessão válida, início → painel: %.0f ms' % d)
    chk('sessão válida: formulário nunca alcançável', all(x['vis'] == 'hidden' for x in q if x['login']))
    chk('sessão válida: marca não sai do centro', all(abs(x['x'] - 720) < 1.5 for x in q if x['login'] and x['mo'] > .02))
    g2.close(); g.evaluate("localStorage.setItem('ca2_visto_x', '1')"); c.close()

    # 3) base lenta: esqueleto sem dados; queda de rede durante a carga
    for w, h, mob in ((1440, 900, False), (390, 844, True)):
        c = ctx(w, h, mob); g = pag(c); g.add_init_script(ATRASO(2600)); g.goto(URL); g.wait_for_function(ACESSO, timeout=15000); zera(g); entrar(g); g.wait_for_selector('.esq', timeout=5000, state='attached'); g.wait_for_timeout(700)
        chk(f'{w}: base lenta mostra o esqueleto, sem dados', g.evaluate("document.getElementById('app').hidden && document.getElementById('login').hidden && !document.querySelector('.esq').textContent.trim()"))
        if SAIDA: g.screenshot(path=f'{SAIDA}/esqueleto_{w}.png')
        g.wait_for_function(APP, timeout=15000); g.wait_for_timeout(500); chk(f'{w}: esqueleto sai e o painel fica', not g.evaluate("!!document.querySelector('.esq')")); chk(f'{w}: base lenta sem marca sobre o esqueleto', limpo(Q(g)) and sem_abre(Q(g))); c.close()
    c = ctx(); g = pag(c); g.add_init_script("if (sessionStorage.cai) { const f0 = window.fetch; window.fetch = (u, o) => /pull/.test(u) ? new Promise((_, x) => setTimeout(() => x(new TypeError('Failed to fetch')), 1800)) : f0(u, o) }"); g.goto(URL); g.wait_for_function(ACESSO, timeout=15000); entrar(g); g.wait_for_function(APP, timeout=15000); g.evaluate("sessionStorage.cai = 1"); g.reload(); g.wait_for_selector('#lgErr:visible', timeout=20000); g.wait_for_function(ACESSO)
    chk('queda de rede na carga: volta ao login com aviso, sem esqueleto preso', 'conexão' in g.inner_text('#lgErr') and not g.evaluate("!!document.querySelector('.esq')")); g.evaluate("delete sessionStorage.cai"); c.close()
    c = ctx(); g = pag(c); g.goto(URL); g.wait_for_function(ACESSO, timeout=15000); entrar(g); g.wait_for_function(APP); g.evaluate("CA.sessaoExpirada()"); g.wait_for_function(ACESSO); chk('sessão expirada: aviso no login, sem apresentação', 'expirou' in g.inner_text('#lgErr') and 'abre' not in g.evaluate('document.documentElement.className').split()); c.close()

    # 4) toque dispensa; movimento reduzido; aparelho modesto; falhas; tema escuro
    c = ctx(); g = pag(c); g.goto(URL); g.wait_for_function("document.documentElement.classList.contains('vai')"); g.touchscreen.tap(195, 700); chk('toque encerra a apresentação na hora', not g.evaluate('Abertura.ativa()')); g.wait_for_function(ACESSO); c.close()
    c = ctx(reduced_motion='reduce'); g = pag(c); g.goto(URL); g.wait_for_function(ACESSO, timeout=5000); q = Q(g); chk('movimento reduzido: tela pronta, sem percurso', sem_abre(q) and len({round(x['y']) for x in q if x['mo'] > .5}) == 1); c.close()
    c = ctx(forte=False); c.add_init_script("Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 })"); g = pag(c); g.goto(URL); g.wait_for_function(ACESSO, timeout=8000); chk('aparelho modesto: versão leve', g.evaluate("document.documentElement.classList.contains('leve')")); c.close()
    c = ctx(); g = pag(c, False); c.route('**/assets/**', lambda r: r.abort()); g.goto(URL); g.wait_for_function(ACESSO, timeout=15000); chk('todas as imagens e fontes falham: nome visível e login utilizável', g.evaluate("document.querySelector('#lgMarca use').getBoundingClientRect().width > 4 && !document.getElementById('lgBtn').disabled")); c.close()
    c = ctx(); g = pag(c, False); c.route('**/monograma-3d.webp', lambda r: r.abort()); g.goto(URL); g.wait_for_function(ACESSO, timeout=15000); g.wait_for_timeout(300); chk('relevo falha: entra o vetor original', g.evaluate("(i => !!i && /monograma-ms/.test(i.src) && i.naturalWidth > 0)(document.querySelector('#lgMarca .mk-ms'))")); c.close()
    c = ctx(); g = pag(c, False); c.route('**/boot.js*', lambda r: r.abort()); g.goto(URL); g.wait_for_function(ACESSO, timeout=8000); chk('sem o boot.js: acesso normal', True); c.close()
    c = ctx(1440, 900, False); c.add_init_script("localStorage.setItem('ca2_theme', 'dark')"); g = pag(c); g.goto(URL); g.wait_for_function(ACESSO, timeout=8000); chk('tema escuro: tela de acesso com a mesma identidade', g.evaluate("getComputedStyle(document.getElementById('lgCartao')).backgroundColor + getComputedStyle(document.getElementById('lgEmail')).backgroundColor") == 'rgb(248, 250, 252)rgb(255, 255, 255)')
    if SAIDA: g.screenshot(path=f'{SAIDA}/login_escuro.png')
    c.close()
    # 5) teclado, rotação, redimensionamento: a marca não encolhe nem salta com o teclado
    c = ctx(); g = pag(c); g.goto(URL); g.wait_for_function(ACESSO, timeout=15000); g.wait_for_timeout(600); m0 = Q(g)[-1]; g.tap('#lgPass'); g.set_viewport_size({'width': 390, 'height': 470}); g.wait_for_timeout(350); g.evaluate("document.activeElement.scrollIntoView({ block: 'center' })"); g.wait_for_timeout(100)
    s = g.evaluate("(() => { const r = document.getElementById('lgPass').getBoundingClientRect(), m = document.getElementById('lgMarca').getBoundingClientRect(), d = document.documentElement; return { t: r.top, b: r.bottom, h: innerHeight, sw: d.scrollWidth, mw: m.width, my: m.top + scrollY + m.height / 2, sh: d.scrollHeight } })()")
    chk('teclado aberto: campo visível, marca do mesmo tamanho e no mesmo lugar, com rolagem', s['t'] >= 0 and s['b'] <= s['h'] and s['sw'] <= 390 and abs(s['mw'] - m0['w']) < .6 and abs(s['my'] - m0['y']) < 1 and s['sh'] > s['h'], (s, m0)); g.evaluate("document.activeElement.blur()")
    for w, h in ((844, 390), (390, 844), (1024, 700), (390, 844)):
        g.set_viewport_size({'width': w, 'height': h}); g.wait_for_timeout(950); r = g.evaluate("(() => { const a = document.getElementById('lgMarca').getBoundingClientRect(), b = document.getElementById('lgCartao').getBoundingClientRect(), d = document.documentElement; return [a.right <= b.left + 1 || a.bottom <= b.top + 1, d.scrollWidth <= innerWidth, a.left >= 0] })()"); chk(f'rotação/janela {w}x{h}: composição refeita', all(r), r)
    chk('volta ao retrato igual à primeira vez', abs(Q(g)[-1]['y'] - m0['y']) < 1 and abs(Q(g)[-1]['w'] - m0['w']) < 1); c.close()
    # 6) app instalado no Android: monograma aceso desde o primeiro quadro, no centro e com 150 px, como na tela do aparelho
    c = ctx(437, 914, user_agent='Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36'); c.add_init_script("new MutationObserver((m, o) => { if (document.documentElement) { document.documentElement.classList.add('app', 'cheia'); o.disconnect() } }).observe(document, { childList: true }); window.__mono = []; (function p() { const i = document.querySelector('#lgMarca .mk-ms'); if (i && window.Abertura && !document.querySelector('#login.medindo')) { const r = i.getBoundingClientRect(); __mono.push([r.left + r.width / 2, r.top + r.height / 2, r.width / 1.09709, +getComputedStyle(i).opacity]) } requestAnimationFrame(p) })()")
    g = pag(c); g.goto(URL); g.wait_for_function(ACESSO, timeout=15000); m = g.evaluate('__mono'); i = next((x for x in m if x[2] > 20), [0] * 4); chk('Android instalado: primeiro quadro igual à tela do aparelho', abs(i[0] - 218.5) < 2.5 and abs(i[1] - 457) < 3 and abs(i[2] - 150) < 1.5 and all(x[3] == 1 for x in m), i); c.close()
    chk('sem erros no console', not erros, erros[:4]); b.close()
print(f'abertura: {ok}/{ok + falhas}'); sys.exit(1 if falhas else 0)
