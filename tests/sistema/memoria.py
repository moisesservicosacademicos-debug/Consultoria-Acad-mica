"""Vazamento de memória: percorre todas as telas várias vezes, abre e fecha fichas e formulários, e mede
a memória do JavaScript (depois de forçar a coleta de lixo), os nós da página e os ouvintes de eventos
em window/document. Crescimento contínuo entre as rodadas indica vazamento.
Uso: servidor de testes ligado (porta 8099); python3 tests/sistema/memoria.py"""
import sys
from playwright.sync_api import sync_playwright
ok = falhas = 0
def chk(nome, cond, extra=''):
    global ok, falhas
    if cond: ok += 1
    else: falhas += 1
    print(('ok   ' if cond else 'FALHA ') + nome, extra)
with sync_playwright() as p:
    b = p.chromium.launch(args=['--js-flags=--expose-gc'])
    c = b.new_context(viewport={'width': 1440, 'height': 900}); pg = c.new_page()
    pg.goto('http://127.0.0.1:8099/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
    pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden"); pg.wait_for_timeout(1500)
    cdp = c.new_cdp_session(pg)
    rotas = pg.evaluate("CA.AREAS.flatMap(a=>a.subs.map(s=>a.id+'/'+s[0]))")
    def medir():
        cdp.send('HeapProfiler.collectGarbage'); pg.wait_for_timeout(300); cdp.send('HeapProfiler.collectGarbage')
        h = cdp.send('Runtime.getHeapUsage')['usedSize'] / 1e6
        nos = pg.evaluate("document.getElementsByTagName('*').length")
        ouv = 0
        for alvo in ('window', 'document'):
            o = cdp.send('Runtime.evaluate', {'expression': alvo})['result']['objectId']
            ouv += len(cdp.send('DOMDebugger.getEventListeners', {'objectId': o})['listeners'])
        return h, nos, ouv
    def rodada():
        for r in rotas:
            pg.evaluate(f"location.hash='#/{r}'"); pg.wait_for_timeout(120)
            for sel in ('[data-act="cli"]', '[data-act="sv"]'):
                el = pg.locator(f'#view {sel}').first
                if el.count():
                    try:
                        el.click(timeout=800); pg.wait_for_timeout(80); pg.keyboard.press('Escape'); pg.wait_for_timeout(60)
                    except Exception: pass
        pg.evaluate("location.hash='#/painel/visao'"); pg.wait_for_timeout(300)
    rodada(); m0 = medir(); print('após 1 rodada  heap %.1f MB, nós %d, ouvintes %d' % m0)
    for i in range(3): rodada()
    m1 = medir(); print('após 4 rodadas heap %.1f MB, nós %d, ouvintes %d' % m1)
    for i in range(4): rodada()
    m2 = medir(); print('após 8 rodadas heap %.1f MB, nós %d, ouvintes %d' % m2)
    cresc = (m2[0] - m1[0])
    chk('memória estável entre a 4ª e a 8ª rodada (< 3 MB)', cresc < 3, '%.2f MB' % cresc)
    chk('nós da página não acumulam', m2[1] <= m0[1] * 1.1 + 50, f'{m0[1]} -> {m2[1]}')
    chk('ouvintes de window/document não acumulam', m2[2] <= m0[2] + 2, f'{m0[2]} -> {m2[2]}')
    b.close()
print(f'memoria: {ok}/{ok + falhas}')
sys.exit(1 if falhas else 0)
