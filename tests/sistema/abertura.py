"""Abertura (v4.35.0), conferida contra as medidas do vídeo de referência, em celular, tablet e computador:
tela lisa, marca acende parada no centro exato, fica imóvel e um corte único mostra a interface pronta.
Uso: servidor de testes ligado (porta 8099); python3 tests/sistema/abertura.py"""
import sys
from playwright.sync_api import sync_playwright
URL = 'http://127.0.0.1:8099/'; ok = falhas = 0
def chk(n, c, x=''):
    global ok, falhas
    if c: ok += 1
    else: falhas += 1
    print('ok   ' if c else 'FALHA', n, '' if c else x)
INIT = r'''(() => { const f0 = window.fetch;
  window.fetch = function (u, o) { const at = +(sessionStorage.getItem('teste_atraso') || 0), url = String(u && u.url || u);
    if (url.indexOf('/__teste/') < 0) return f0.apply(this, arguments);
    if (sessionStorage.getItem('teste_semrede') === '1') return new Promise((_, r) => setTimeout(() => r(new TypeError('Failed to fetch')), 30));
    return new Promise(r => setTimeout(r, at)).then(() => f0(u, o)); };
  window.__q = []; const passo = () => { const s = document.getElementById('splash'), l = s && s.querySelector('.sp-logo'), a = document.getElementById('app'), g = document.getElementById('login');
    if (l && a && g) { const b = l.getBoundingClientRect(), cs = getComputedStyle(l), c = document.querySelector('.login-card'), v = document.getElementById('view');
      __q.push({ t: performance.now(), on: !s.hidden, so: +getComputedStyle(s).opacity, o: +cs.opacity, x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, app: !a.hidden && !!v.children.length, login: !g.hidden && +getComputedStyle(c).opacity, lt: getComputedStyle(c).transform }); }
    requestAnimationFrame(passo); }; requestAnimationFrame(passo); })();'''
DROID = "Object.defineProperty(navigator,'userAgent',{get:()=>'Mozilla/5.0 (Linux; Android 16; 24095PCADG) Chrome/140 Mobile'});const mm=window.matchMedia.bind(window);window.matchMedia=q=>/display-mode: standalone/.test(q)?{matches:true,addEventListener(){},removeEventListener(){}}:mm(q);"
with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, w, h, mob, droid in (('celular', 437, 946, 1, 0), ('app Android', 437, 914, 1, 1), ('celular pequeno', 360, 640, 1, 0), ('deitado', 844, 390, 1, 0), ('tablet', 768, 1024, 1, 0), ('notebook', 1366, 768, 0, 0), ('computador', 1920, 1080, 0, 0)):
        c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=bool(mob), has_touch=bool(mob)); c.add_init_script(INIT); droid and c.add_init_script(DROID); pg = c.new_page(); er = []; pg.on('pageerror', lambda e: er.append(str(e)))
        def analisa(cen, alvo, minimo=True):
            pg.wait_for_function(f"document.getElementById('splash').hidden && !document.getElementById('{alvo}').hidden", timeout=20000); pg.wait_for_timeout(250)
            q = pg.evaluate('__q'); on = [x for x in q if x['on']]; fora = [x for x in q if not x['on']]; n = f'[{nome}] {cen}: '
            chk(n + 'marca parada no centro exato, sem mudar de tamanho', max(x['x'] for x in on) - min(x['x'] for x in on) < .01 and max(x['y'] for x in on) - min(x['y'] for x in on) < .01 and abs(on[0]['x'] - w / 2) < .6 and abs(on[0]['y'] - h / 2 + (9 if droid else 0)) < .6 and len({round(x['w'], 2) for x in on}) == 1, (on[0], on[-1]))
            chk(n + 'corte único: nenhum quadro esmaecido, nem a abertura volta', all(x['so'] == 1 for x in on) and fora and fora[0]['t'] > on[-1]['t'])
            z = fora[0]; chk(n + 'interface inteira já no quadro do corte', z['app'] if alvo == 'app' else z['login'] == 1 and z['lt'] == 'none', z)
            if minimo: chk(n + 'dura 2,0 s, como no vídeo', 1980 <= z['t'] <= 2130, round(z['t']))
            return on, z
        pg.goto(URL); on, _ = analisa('sem sessão', 'login')
        if droid: chk(f'[{nome}] continua a marca que o Android já mostra (acesa, 150 px)', on[0]['o'] == 1 and on[0]['w'] == 150)
        else:
            chk(f'[{nome}] proporção do vídeo (18,4% da largura ou 8,5% da altura)', abs(on[0]['w'] - max(72, min(.184 * w, .085 * h))) < .1, on[0]['w'])
            sob = [x for x in on if 0 < x['o'] < 1]; pl = [x for x in on if x['o'] == 1]
            chk(f'[{nome}] começa lisa e acende em 0,15 s', on[0]['o'] == 0 and pl and (not sob or sob[-1]['t'] - sob[0]['t'] <= 150) and pl[0]['t'] < 750, (on[0], pl[:1]))
        pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.evaluate('__q.length = 0'); pg.click('#lgBtn'); pg.wait_for_selector('#app:visible'); pg.wait_for_function("() => document.getElementById('splash').hidden")
        q = [x for x in pg.evaluate('__q') if x['on']]; chk(f'[{nome}] login digitado não espera tempo mínimo', not q or q[-1]['t'] - q[0]['t'] < 1200, q and q[-1]['t'] - q[0]['t'])
        for at in (0, 600, 3000):
            pg.evaluate(f"sessionStorage.setItem('teste_atraso','{at}')"); pg.reload(); _, z = analisa(f'com sessão, base em {at} ms', 'app', at < 1500)
            if at == 3000: chk(f'[{nome}] base lenta: espera a base e não mais que isso', 3000 <= z['t'] < 4600, z['t'])
        pg.evaluate("sessionStorage.setItem('teste_semrede','1')"); pg.reload(); analisa('sem rede', 'login'); chk(f'[{nome}] avisa a falta de conexão', 'conexão' in pg.inner_text('#login').lower())
        chk(f'[{nome}] sem erro de JavaScript', not er, er); c.close()
    b.close()
print(f'abertura: {ok}/{ok + falhas}'); sys.exit(falhas > 0)
