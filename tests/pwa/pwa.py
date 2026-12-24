"""Testes do aplicativo instalável (PWA). Dados 100% fictícios; nada é publicado.

Parte A (servidor estático com os cabeçalhos do vercel.json, porta 8202):
  manifesto, ícones, instalabilidade no Chrome, service worker, cache só de arquivos públicos,
  tela "Sem conexão", botão de instalar, modo instalado e aviso de versão nova.
Parte B (ambiente de desenvolvimento com banco local, porta 8099):
  abertura, botão Voltar fechando fichas, rolagem lateral no celular, sem erros de JavaScript.

Uso: python3 tests/pwa/servir.py . 8202 &   e   ambiente de dev no ar (tests/ponto/LEIA-ME.md)
     python3 tests/pwa/pwa.py
"""
import json, os, re, sys
from PIL import Image
from playwright.sync_api import sync_playwright

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
EST, DEV = 'http://127.0.0.1:8202', 'http://127.0.0.1:8099'
res = []
def ok(c, nome): res.append((bool(c), nome)); print(('ok  ' if c else 'FALHA ') + nome)

# ---------- arquivos ----------
man = json.load(open(os.path.join(RAIZ, 'manifest.webmanifest'), encoding='utf-8'))
ok(man.get('id') == '/' and man.get('scope') == '/' and man.get('start_url', '').startswith('/'), 'manifesto: id, escopo e início estáveis')
ok(man.get('display') == 'standalone', 'manifesto: abre em janela própria, com a barra de status do aparelho visível (standalone)')
# Orientação: sem "orientation" no manifesto o Android segue o bloqueio de rotação do aparelho.
# "any" vira girar pelo sensor ignorando o bloqueio (erro corrigido na 4.16.4); nada pode voltar a pedir isso.
ok('orientation' not in man, 'manifesto: sem orientação fixa (o app segue o bloqueio de rotação do aparelho)')
import glob as _g
_trava = [p for p in _g.glob('js/*.js') + ['boot.js', 'sw.js'] if 'orientation.lock' in open(p, encoding='utf-8').read()]
ok(not _trava, 'nenhum código trava ou força a orientação da tela' + (': ' + ', '.join(_trava) if _trava else ''))
ok(man.get('background_color', '').upper() == '#1F4E9E', 'manifesto: fundo da abertura no azul do sistema')
for ic in man['icons']:
    arq = os.path.join(RAIZ, ic['src'].lstrip('/')); w, h = map(int, ic['sizes'].split('x'))
    im = Image.open(arq)
    ok(im.size == (w, h), 'ícone %s com o tamanho declarado %s' % (ic['src'], ic['sizes']))
    if ic['purpose'] == 'maskable':
        px = im.convert('RGBA').getpixel((2, 2))
        ok(px[3] == 255 and px[:3] == (31, 78, 158), 'ícone adaptável %s sem cantos transparentes nem fundo branco' % ic['src'])
ok(any(i['purpose'] == 'maskable' and i['sizes'] == '512x512' for i in man['icons']), 'ícone adaptável 512 px presente')
# Android (4.17.2): manifesto próprio, igual ao geral exceto pelos ícones "any" (abertura nativa só azul, sem monograma
# crescendo junto com a janela); o ícone adaptável (maskable) é o monograma em relevo: o Android 12+ o desenha na abertura. O boot.js troca o manifesto só no Android.
mand = json.load(open(os.path.join(RAIZ, 'manifest-android.webmanifest'), encoding='utf-8'))
ok({k: v for k, v in mand.items() if k != 'icons'} == {k: v for k, v in man.items() if k != 'icons'}, 'manifesto do Android igual ao geral (id, início, modo, cores)')
_ada = [i for i in mand['icons'] if i['purpose'] == 'maskable']
ok(len(_ada) == 2 and all((lambda im: im.size == tuple(map(int, i['sizes'].split('x'))) and im.convert('RGBA').getpixel((2, 2)) == (31, 78, 158, 255))(Image.open(os.path.join(RAIZ, i['src'].lstrip('/')))) for i in _ada), 'manifesto do Android: ícone adaptável em relevo, no tamanho declarado e com o azul da marca')
_vaz = [i for i in mand['icons'] if i['purpose'] == 'any']
ok(len(_vaz) == 2 and all(Image.open(os.path.join(RAIZ, i['src'].lstrip('/'))).convert('RGBA').getextrema()[3] == (0, 0) and Image.open(os.path.join(RAIZ, i['src'].lstrip('/'))).size == tuple(map(int, i['sizes'].split('x'))) for i in _vaz), 'manifesto do Android: abertura nativa sem monograma (ícones da abertura transparentes)')
_boot = open(os.path.join(RAIZ, 'boot.js'), encoding='utf-8').read()
ok("/manifest-android.webmanifest" in _boot and '/Android/i' in _boot, 'boot.js usa o manifesto do Android só no Android')
sw = open(os.path.join(RAIZ, 'sw.js'), encoding='utf-8').read()
core = open(os.path.join(RAIZ, 'js', 'core.js'), encoding='utf-8').read()
idx = open(os.path.join(RAIZ, 'index.html'), encoding='utf-8').read()
v_sw = re.search(r"VERSAO = '([\d.]+)'", sw).group(1); v_core = re.search(r"version: '([\d.]+)'", core).group(1)
v_idx = set(re.findall(r'\?v=([\d.]+)"', idx)) - {'2.119.1'}
ok(v_sw == v_core and v_idx == {v_core}, 'mesma versão no service worker, no código e nos arquivos da página (%s)' % v_core)
ok('supabase' not in re.sub(r'/\*.*?\*/', '', sw, flags=re.S).lower(), 'service worker não menciona o banco (não guarda dados)')

with sync_playwright() as p:
    b = p.chromium.launch()
    # ---------- Parte A ----------
    c = b.new_context(viewport={'width': 412, 'height': 860}, is_mobile=True, has_touch=True,
                      user_agent='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36')
    erros = []
    pg = c.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)))
    pg.on('console', lambda m: erros.append(m.text) if m.type == 'error' else None)
    pg.goto(EST + '/'); pg.wait_for_function("navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(()=>true)")
    pg.reload(); pg.wait_for_function("!!navigator.serviceWorker.controller", timeout=10000)
    cdp = c.new_cdp_session(pg)
    ok(cdp.send('Page.getInstallabilityErrors')['installabilityErrors'] == [], 'Chrome considera o app instalável (sem erros de instalabilidade)')
    ok(cdp.send('Page.getAppManifest').get('errors') == [], 'manifesto lido pelo Chrome sem erros')
    ok(pg.evaluate("getComputedStyle(document.documentElement).backgroundColor") == 'rgb(31, 78, 158)', 'primeira pintura já no azul da abertura (sem tela branca)')
    for ic in man['icons']:
        r = pg.request.get(EST + ic['src']); ok(r.status == 200 and r.headers['content-type'].startswith('image/png'), 'ícone publicado: ' + ic['src'])
    pg.wait_for_timeout(800)
    chaves = pg.evaluate("caches.keys().then(ks=>Promise.all(ks.map(k=>caches.open(k).then(c=>c.keys()).then(rs=>rs.map(r=>r.url)))).then(a=>[ks,[].concat(...a)]))")
    nomes, urls = chaves
    ok(len(nomes) == 1 and nomes[0] == 'ca-estatico-' + v_sw, 'um único cache, da versão atual')
    perm = re.compile(r'^' + re.escape(EST) + r'/(assets/|js/|vendor/|styles\.css|boot\.js|offline\.(?:html|js))')
    ok(urls and all(perm.match(u) for u in urls), 'cache só com arquivos públicos do sistema (%d arquivos)' % len(urls))
    ok(not any('index.html' in u or u.rstrip('/') == EST for u in urls), 'página principal nunca fica no cache')
    # instalação: pedido nativo guardado e usado pelo botão
    ok(pg.is_hidden('#lgInstalar') or pg.is_visible('#lgInstalar'), 'botão de instalar presente na tela de entrada')
    pg.evaluate("""() => { window.__pediu = 0; var e = new Event('beforeinstallprompt'); e.prompt = function(){ window.__pediu++; };
        e.userChoice = Promise.resolve({outcome:'accepted'}); window.dispatchEvent(e); }""")
    ok(pg.is_visible('#lgInstalar'), 'com a instalação disponível, aparece "Instalar aplicativo" na entrada')
    pg.click('#lgInstalar'); pg.wait_for_timeout(100)
    ok(pg.evaluate('window.__pediu') == 1, 'o botão abre a instalação nativa do navegador')
    ok(pg.query_selector('.nova-versao') is None, 'sem avisos automáticos repetidos')
    # aviso de versão nova
    pg.evaluate("CA.CFG.version = '0.0.1'; CA._conferirVersao()"); pg.wait_for_selector('.nova-versao', timeout=5000)
    ok(pg.is_visible('.nova-versao'), 'versão nova publicada: aparece "Atualizar agora"')
    # sem internet: abertura mostra a tela própria
    c.set_offline(True); pg.goto(EST + '/index.html')
    ok('Sem conexão com a internet' in pg.content(), 'sem internet: tela própria de "Sem conexão" em vez do erro do navegador')
    ok(pg.evaluate("getComputedStyle(document.body).backgroundColor") == 'rgb(31, 78, 158)', 'tela sem conexão no azul do sistema')
    c.set_offline(False); pg.goto(EST + '/'); pg.wait_for_selector('#loginForm')
    ok(pg.is_visible('#loginForm'), 'com a internet de volta, o sistema abre normalmente')
    # rolagem lateral na entrada
    ok(pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), 'entrada sem rolagem lateral no celular')
    c.close()

    # modo instalado (iPhone, display standalone): sem convite de instalação
    c2 = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True,
                       user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')
    c2.add_init_script("Object.defineProperty(navigator,'standalone',{get:()=>true})")
    pg2 = c2.new_page(); pg2.goto(EST + '/'); pg2.wait_for_selector('#loginForm')
    ok(pg2.is_hidden('#lgInstalar'), 'app já instalado: não oferece instalar de novo')
    ok(pg2.evaluate("document.documentElement.classList.contains('app-instalado')"), 'app instalado reconhecido')
    c2.close()
    c3 = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True,
                       user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')
    pg3 = c3.new_page(); pg3.goto(EST + '/'); pg3.wait_for_selector('#loginForm')
    ok(pg3.is_visible('#lgInstalar'), 'iPhone no Safari: convite de instalação visível')
    pg3.click('#lgInstalar'); pg3.wait_for_selector('#modal:not([hidden])')
    ok('Adicionar à Tela de Início' in pg3.inner_text('#modal'), 'iPhone: explica o caminho Compartilhar › Adicionar à Tela de Início')
    pg3.go_back(); pg3.wait_for_timeout(300)
    ok(pg3.is_hidden('#modal'), 'botão Voltar fecha a janela de instruções')
    c3.close()

    # ---------- Parte B (com banco local fictício) ----------
    c4 = b.new_context(viewport={'width': 412, 'height': 860}, is_mobile=True, has_touch=True, timezone_id='America/Sao_Paulo')
    pg4 = c4.new_page(); err4 = []
    pg4.on('pageerror', lambda e: err4.append(str(e)))
    pg4.goto(DEV + '/')
    ok(pg4.evaluate("getComputedStyle(document.getElementById('splash')).backgroundColor") == 'rgb(2, 22, 48)', 'abertura do sistema no azul-marinho da marca (no app instalado, uma camada no azul do aparelho faz a passagem)')
    pg4.fill('#lgEmail', 'teste@exemplo.dev'); pg4.fill('#lgPass', 'senha-teste'); pg4.click('#lgBtn')
    pg4.wait_for_function("CA.S.data && !document.getElementById('app').hidden")
    # desde a v4.25.1 a animação da abertura no celular termina a passada inteira antes de sair (até ~3,5 s);
    # o tempo fixo de 0,9 s só passava quando a base carregava antes de a animação começar
    try: pg4.wait_for_function("document.getElementById('splash').hidden", timeout=6000)
    except Exception: pass
    ok(pg4.is_hidden('#splash'), 'abertura some depois que a base carrega')
    pg4.goto(DEV + '/#/clientes'); pg4.wait_for_timeout(500)
    hash0 = pg4.evaluate('location.hash')
    pg4.evaluate("CA.drawer({title:'Ficha de teste', body:'<p>conteúdo</p>'})")
    ok(pg4.is_visible('#drawer'), 'ficha aberta')
    pg4.go_back(); pg4.wait_for_timeout(300)
    ok(pg4.is_hidden('#drawer') and pg4.evaluate('location.hash') == hash0, 'Voltar do celular fecha a ficha e continua na mesma tela')
    pg4.evaluate("CA.drawer({title:'Ficha 2', body:'<p>x</p>'})"); pg4.click('#drawer [data-close]'); pg4.wait_for_timeout(300)
    ok(pg4.is_hidden('#drawer') and pg4.evaluate('location.hash') == hash0, 'fechar no X também mantém a tela')
    pg4.evaluate("CA.go('painel')"); pg4.wait_for_timeout(300); pg4.go_back(); pg4.wait_for_timeout(400)
    ok(pg4.evaluate('location.hash') == hash0, 'depois de fechar, Voltar navega normalmente para a tela anterior')
    pg4.click('#btnMenu'); ok('Instalar aplicativo' in pg4.inner_text('#menu'), 'menu da conta oferece "Instalar aplicativo"')
    pg4.keyboard.press('Escape')
    for rota in ['painel', 'clientes', 'financeiro', 'agenda', 'ponto/hoje']:
        pg4.goto(DEV + '/#/' + rota); pg4.wait_for_timeout(500)
        ok(pg4.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), 'celular sem rolagem lateral em #/' + rota)
    ok(not err4, 'nenhum erro de JavaScript (%s)' % (err4[:2],))
    c4.close()
    b.close()

ok(not [e for e in erros if 'Failed to load resource' not in e], 'nenhum erro no console da parte A (%s)' % [e for e in erros if 'Failed to load resource' not in e][:2])
n = sum(1 for r in res if r[0])
print('\n%d de %d verificações passaram.' % (n, len(res)))
sys.exit(0 if n == len(res) else 1)
