"""Nova abertura (v4.25.0): cena do notebook com lápis no celular, monograma parado no computador,
movimento reduzido, só transformação/opacidade, e a abertura nunca prende o acesso.
Uso: servidor de testes ligado (porta 8099); python3 tests/sistema/abertura.py"""
import re, sys
from playwright.sync_api import sync_playwright
URL = 'http://127.0.0.1:8099/'
ok = falhas = 0
def chk(nome, cond, extra=''):
    global ok, falhas
    if cond: ok += 1
    else: falhas += 1; print('FALHOU:', nome, extra)
ESTAT = re.compile(r'(\.(js|css|html|webp|png|svg|woff2?|webmanifest|ico)(\?.*)?$)|/$')
def entrar(pg):
    pg.goto(URL); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
    pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden")
ESTADO = """() => { const s = document.getElementById('splash'), c = s.querySelector('.sp-cena'), m = s.querySelector('.sp-m');
  const an = document.getAnimations().filter(a => a.effect && a.effect.target && s.contains(a.effect.target));
  const props = new Set(); an.forEach(a => a.effect.getKeyframes().forEach(k => Object.keys(k).forEach(p => { if (!['offset', 'easing', 'composite', 'computedOffset'].includes(p)) props.add(p); })));
  const r = m.getBoundingClientRect(), pg = c ? c.querySelector('.sp-cn').getBoundingClientRect() : null;
  return { cena: c ? getComputedStyle(c).display : null, anims: an.length, rodando: an.filter(a => a.playState === 'running').length, props: [...props],
    mono: [r.left, r.top, r.width, r.height], cn: pg && [pg.left, pg.top, pg.width, pg.height], oculto: s.hidden, classe: s.className,
    lapis: getComputedStyle(s.querySelector('.sp-lp')).transform, capa: getComputedStyle(m, '::after').display }; }"""
with sync_playwright() as p:
    b = p.chromium.launch()
    erros = []
    def novo(w, h, mob, red=False):
        c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob, reduced_motion='reduce' if red else 'no-preference')
        pg = c.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); return c, pg
    # 1) celular com a base demorando: a cena aparece e anima só com transformação e opacidade
    for w, h in ((390, 844), (768, 1024), (844, 390)):
        c, pg = novo(w, h, True); entrar(pg)
        pg.route('**/*', lambda r: r.continue_() if ESTAT.search(r.request.url.split('#')[0]) else r.abort())  # sem rede para a base
        pg.reload(wait_until='domcontentloaded'); pg.wait_for_timeout(700)
        e = pg.evaluate(ESTADO)
        if e['oculto']:  # a base falhou rápido demais: o teste de "não prende" fica abaixo; aqui segura a requisição
            pass
        c.close()
        c, pg = novo(w, h, True); entrar(pg)
        pg.route('**/*', lambda r: r.continue_() if ESTAT.search(r.request.url.split('#')[0]) else None)  # base pendurada
        pg.reload(wait_until='domcontentloaded'); pg.wait_for_timeout(900)
        e = pg.evaluate(ESTADO)
        chk(f'{w}x{h} cena visível', e['cena'] == 'block' and not e['oculto'], str(e))
        chk(f'{w}x{h} animações rodando', e['rodando'] >= 6, str(e['rodando']))
        chk(f'{w}x{h} só transformação/opacidade', set(e['props']) <= {'transform', 'opacity'}, str(e['props']))
        cn = e['cn']; m = e['mono']
        chk(f'{w}x{h} monograma dentro da página esquerda', cn[0] + 52 <= m[0] and m[0] + m[2] <= cn[0] + 120 and cn[1] + 33 <= m[1] and m[1] + m[3] <= cn[1] + 138, str((cn, m)))
        chk(f'{w}x{h} cena dentro da tela', cn[0] >= 0 and cn[1] >= 0 and cn[0] + cn[2] <= w and cn[1] + cn[3] <= h, str(cn))
        c.close()
    # 2) computador: abertura de sempre (monograma parado, sem cena)
    c, pg = novo(1440, 900, False); entrar(pg)
    pg.route('**/*', lambda r: r.continue_() if ESTAT.search(r.request.url.split('#')[0]) else None)
    pg.reload(wait_until='domcontentloaded'); pg.wait_for_timeout(700)
    e = pg.evaluate(ESTADO)
    chk('computador sem cena', e['cena'] == 'none', str(e))
    chk('computador monograma no centro', abs(e['mono'][0] + e['mono'][2] / 2 - 720) < 2 and e['mono'][2] == 96, str(e['mono']))
    chk('computador sem animação rodando', e['rodando'] == 0, str(e['rodando']))
    c.close()
    # 3) movimento reduzido: cena pronta e parada
    c, pg = novo(390, 844, True, True); entrar(pg)
    pg.route('**/*', lambda r: r.continue_() if ESTAT.search(r.request.url.split('#')[0]) else None)
    pg.reload(wait_until='domcontentloaded'); pg.wait_for_timeout(700)
    e = pg.evaluate(ESTADO)
    chk('reduzido sem animação rodando', e['rodando'] == 0, str(e))
    chk('reduzido monograma descoberto', e['capa'] == 'none', e['capa'])
    chk('reduzido lápis pousado', e['lapis'] != 'none', e['lapis'])
    c.close()
    # 4) nunca prende: base normal some sozinha; sem rede vai para o aviso de conexão; sem sessão vai para o login
    c, pg = novo(390, 844, True); entrar(pg)
    pg.reload(); pg.wait_for_function("document.getElementById('splash').hidden && !document.getElementById('app').hidden", timeout=15000)
    chk('base normal: entra no sistema', True)
    pg.route('**/*', lambda r: r.continue_() if ESTAT.search(r.request.url.split('#')[0]) else r.abort('internetdisconnected'))
    pg.reload(); pg.wait_for_function("document.getElementById('splash').hidden", timeout=30000)
    msg = pg.evaluate("(document.querySelector('#login:not([hidden])')||{}).textContent||''")
    chk('sem rede: sai da abertura e avisa', 'conexão' in msg.lower() or 'internet' in msg.lower(), msg[:160])
    c.close()
    c, pg = novo(390, 844, True); pg.goto(URL)
    pg.wait_for_function("document.getElementById('splash').hidden && !document.getElementById('login').hidden", timeout=15000)
    chk('sem sessão: vai para o login', True)
    c.close()
    chk('sem erros de JavaScript', not erros, str(erros[:3]))
    b.close()
print(f'abertura: {ok}/{ok + falhas}')
sys.exit(1 if falhas else 0)
