"""Perda e retorno da internet. Dados 100% fictícios; nada é publicado.

Parte A (servidor estático com os cabeçalhos do vercel.json e o service worker, porta 8202):
  tela "Sem conexão", botão "Tentar de novo" (sem rede, rede lenta, rede de volta), retorno automático,
  Wi-Fi sem internet, trava contra laço de recarga; celular e computador.
Parte B (ambiente de desenvolvimento com banco local, porta 8099):
  abertura sem rede com sessão salva: o sistema entra sozinho quando a conexão volta, sem pedir login,
  e nada é gravado em dobro.

Uso: python3 tests/pwa/servir.py . 8202 &   e   ambiente de dev no ar (tests/ponto/LEIA-ME.md)
     python3 tests/pwa/reconexao.py
"""
import sys, time
from playwright.sync_api import sync_playwright

EST, DEV = 'http://127.0.0.1:8202', 'http://127.0.0.1:8099'
res = []
def ok(c, nome): res.append((bool(c), nome)); print(('ok  ' if c else 'FALHA ') + nome)

def na_tela_offline(pg):
    return pg.query_selector('#tentar') is not None

def preparar(n, mobile):
    c = n.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}, is_mobile=mobile, has_touch=mobile)
    pg = c.new_page(); erros = []
    pg.on('pageerror', lambda e: erros.append(str(e)))
    pg.on('console', lambda m: erros.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text and 'ERR_INTERNET_DISCONNECTED' not in m.text else None)
    pg.goto(EST + '/'); pg.wait_for_selector('#loginForm')
    # espera com pg.evaluate em laço: wait_for_function usa eval, que a política de segurança (CSP) do sistema bloqueia
    for _ in range(60):
        if pg.evaluate("navigator.serviceWorker && navigator.serviceWorker.controller ? caches.open('ca-estatico-' + CA.CFG.version).then(c => c.match('/offline.js')).then(r => !!r) : false"): break
        pg.wait_for_timeout(250)
    else: raise SystemExit('service worker não ativou')
    return c, pg, erros

def cair(c, pg):
    c.set_offline(True)
    pg.goto('about:blank')  # sem isso, ir de "/" para "/#/painel" é só troca de âncora e não abre nada
    pg.goto(EST + '/#/painel')
    pg.wait_for_selector('#tentar')

with sync_playwright() as p:
    n = p.chromium.launch()
    for mobile in (True, False):
        tag = '[celular] ' if mobile else '[computador] '
        c, pg, erros = preparar(n, mobile)
        ok(True, tag + 'sistema aberto com o service worker ativo e a tela offline guardada no aparelho')

        # 1) sem rede: o botão confere e a mensagem continua
        cair(c, pg)
        ok(pg.is_visible('text=Sem conexão com a internet'), tag + 'sem internet: aparece a tela "Sem conexão"')
        ok(pg.evaluate("location.hash") == '#/painel', tag + 'a tela offline mantém o endereço que a pessoa abriu')
        pg.click('#tentar'); pg.wait_for_selector('#tentar[aria-busy="false"]:not([disabled])', timeout=12000)
        ok(na_tela_offline(pg) and 'Ainda sem conexão' in pg.inner_text('#st'), tag + 'ainda sem rede: o clique confere e a mensagem de erro continua')
        ok(not pg.is_disabled('#tentar'), tag + 'o botão volta a ficar disponível depois da tentativa')

        # 2) rede lenta: indicador de carregamento durante a verificação
        c.set_offline(False)
        def lento(route):
            time.sleep(2.5); route.continue_()  # tempo folgado: com a máquina ocupada, 1,2 s às vezes acabava antes da conferência dos cliques
        c.route('**/manifest.webmanifest?conexao=*', lento)
        # a volta da rede dispara a conferência automática; espera ela terminar para testar o clique isolado
        pg.wait_for_selector('#loginForm', timeout=15000)
        ok(pg.evaluate("location.hash") == '#/painel', tag + 'rede de volta: o sistema reabre sozinho, no mesmo endereço')
        c.unroute('**/manifest.webmanifest?conexao=*')

        # 3) clique com a rede de volta (evento "online" não chega, como em alguns aparelhos): indicador e recarga
        cair(c, pg)
        pg.evaluate("window.__semOnline = true; window.addEventListener('online', e => e.stopImmediatePropagation(), true)")
        c.route('**/manifest.webmanifest?conexao=*', lento)
        c.set_offline(False)
        pg.evaluate("document.getElementById('tentar').click()")  # se a tentativa automática já começou, o clique é ignorado
        ocupado = pg.evaluate("[document.getElementById('tentar').getAttribute('aria-busy'), !document.querySelector('.gira').hidden, document.getElementById('rot').textContent]")
        ok(ocupado[0] == 'true' and ocupado[1] and 'Verificando' in ocupado[2], tag + 'durante a verificação: indicador girando e "Verificando conexão…" no botão')
        dup = pg.evaluate("(() => { let n = 0; const f = window.fetch; window.fetch = function () { n++; return f.apply(this, arguments); }; document.getElementById('tentar').click(); document.getElementById('tentar').click(); return n; })()")
        ok(dup == 0, tag + 'cliques repetidos durante a verificação não disparam nova conferência')
        pg.wait_for_selector('#loginForm', timeout=15000)
        ok(True, tag + 'rede de volta + clique: o sistema recarrega e abre normalmente')
        c.unroute('**/manifest.webmanifest?conexao=*')

        # 4) Wi-Fi sem internet (aparelho "online", servidor fora): sem laço de recarga; volta sozinho depois
        cont = {'n': 0}
        def fora(route): cont['n'] += 1; route.abort()
        cair(c, pg); c.route('**/manifest.webmanifest?conexao=*', fora); c.set_offline(False)
        navs = []
        pg.on('framenavigated', lambda f: navs.append(f.url) if f == pg.main_frame else None)
        pg.wait_for_timeout(13000)
        ok(na_tela_offline(pg) and not navs, tag + 'servidor fora do ar: a tela continua, sem recarregar à toa (%d conferências em 13 s)' % cont['n'])
        ok(1 <= cont['n'] <= 3, tag + 'novas tentativas automáticas espaçadas (4 s, 8 s, 16 s…)')
        c.unroute('**/manifest.webmanifest?conexao=*')
        pg.wait_for_selector('#loginForm', timeout=20000)
        ok(True, tag + 'servidor de volta: o sistema abre sozinho na próxima tentativa, sem clique')

        # 5) trava contra laço: 3 recargas no último minuto -> tentativas automáticas a cada 30 s
        cair(c, pg)
        pg.evaluate("sessionStorage.setItem('ca_offline_recargas', JSON.stringify([Date.now(), Date.now(), Date.now()]))")
        pg.reload(); pg.wait_for_selector('#tentar')
        pg.evaluate("window.__n = 0; (f => { window.fetch = function () { window.__n++; return f.apply(this, arguments); }; })(window.fetch)")
        pg.wait_for_timeout(9000)
        ok(pg.evaluate("window.__n") == 0, tag + 'depois de 3 recargas seguidas, as tentativas automáticas desaceleram (sem laço)')
        pg.click('#tentar'); pg.wait_for_selector('#tentar[aria-busy="false"]:not([disabled])', timeout=12000)
        ok(pg.evaluate("window.__n") == 1, tag + 'mesmo com a trava, o clique confere na hora')
        pg.evaluate("sessionStorage.removeItem('ca_offline_recargas')")
        c.set_offline(False)

        ok(not erros, tag + 'sem erros de JavaScript nem bloqueio de segurança (CSP)' + (': ' + '; '.join(erros[:3]) if erros else ''))
        c.close()

    # ---------- Parte B: sistema com sessão salva abrindo sem rede ----------
    for mobile in (True, False):
        tag = '[celular] ' if mobile else '[computador] '
        c = n.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}, is_mobile=mobile, has_touch=mobile)
        pg = c.new_page(); erros = []
        pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.goto(DEV + '/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
        pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden")
        rev0 = pg.evaluate("CA.S.revision")
        muts = {'n': 0}
        c.route('**/__teste/mutate', lambda r: (muts.__setitem__('n', muts['n'] + 1), r.continue_()))
        c.route('**/__teste/pull', lambda r: r.abort('internetdisconnected'))
        pg.reload()
        pg.wait_for_function("!document.getElementById('lgErr').hidden", timeout=15000)
        ok('entra sozinho' in pg.inner_text('#lgErr'), tag + 'abertura sem rede: aviso claro, sem "Não consegui carregar a base"')
        ok(pg.evaluate("!!localStorage.getItem('ca2_auth') || Object.keys(localStorage).some(k => /auth|sess/i.test(k))"), tag + 'a sessão continua salva no aparelho')
        c.unroute('**/__teste/pull')
        pg.evaluate("window.dispatchEvent(new Event('online'))")
        pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden", timeout=15000)
        ok(True, tag + 'internet de volta: o sistema entra sozinho, sem pedir login de novo')
        ok(pg.evaluate("CA.S.revision") == rev0 and muts['n'] == 0, tag + 'reconexão não grava nada nem duplica operações (mesma revisão da base)')
        # sem rede e sem evento "online": novas tentativas espaçadas resolvem sozinhas
        c.route('**/__teste/pull', lambda r: r.abort('internetdisconnected'))
        pg.reload(); pg.wait_for_function("!document.getElementById('lgErr').hidden", timeout=15000)
        pg.wait_for_timeout(1000); c.unroute('**/__teste/pull')
        pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden", timeout=20000)
        ok(True, tag + 'mesmo sem o aviso de rede do aparelho, a tentativa automática seguinte abre o sistema')
        ok(not erros, tag + 'sem erros de JavaScript' + (': ' + '; '.join(erros[:3]) if erros else ''))
        c.close()
    n.close()

f = [r for r in res if not r[0]]
print('\n%d de %d verificações passaram.' % (len(res) - len(f), len(res)))
sys.exit(1 if f else 0)
