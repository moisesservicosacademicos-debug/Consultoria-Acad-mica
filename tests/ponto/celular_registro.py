"""Celular (4.18.1): depois de cada tipo de registro de ponto, só uma confirmação breve que some sozinha;
nenhum cartão do ponto fica na tela principal, nada reaparece e o layout não muda; o andamento fica no botão
compacto do topo e todos os dados continuam no "Ponto de hoje" e no banco.
Pré-requisitos: banco do ponto recriado e servidor-dev.js no ar (ver tests/ponto/LEIA-ME.md). Dados fictícios.
Rodar: python3 tests/ponto/celular_registro.py"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
import importlib.util, json, urllib.request

URL = 'http://127.0.0.1:8099/'
res = []
def ok(c, nome): res.append((bool(c), nome)); print(('ok   ' if c else 'FALHA ') + nome, flush=True)
def sql(q, params=None):
    req = urllib.request.Request(URL + '__teste/sql', data=json.dumps({'sql': q, 'params': params or []}).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(req).read())['rows']
def rede(modo): urllib.request.urlopen(URL + '__teste/rede?modo=' + modo).read()
def salvo(pg): pg.wait_for_function("!CA.PontoEstado.enviando && !CA.PontoEstado.pend", timeout=10000)
def abertas(): return sql("select id from ponto.jornada where fim is null and excluida_em is null")
def nblocos(): return sql("select count(*)::int n from ponto.bloco b join ponto.jornada j on j.id = b.jornada_id where j.excluida_em is null")[0]['n']

ESTADO = """() => { const d = document.getElementById('ptDock'), p = document.getElementById('ptPill'), t = [...document.querySelectorAll('.toast')];
  return { card: !!(d && !d.hidden && d.querySelector('.pnt-card')), fab: !!(d && !d.hidden && d.querySelector('.pnt-fab')), pill: !!(p && p.offsetParent && p.classList.contains('on')),
    pillTxt: p ? p.innerText.trim() : '', toasts: t.map(x => x.textContent), pntOn: document.body.classList.contains('pnt-on'),
    topo: Math.round((document.querySelector('#view .panel, #view section, #view .grid') || document.body).getBoundingClientRect().top) } }"""

def checar_depois(pg, nome, msg):
    pg.wait_for_selector('.toast', timeout=5000)
    e = pg.evaluate(ESTADO)
    ok(any(msg in t for t in e['toasts']), f'{nome}: confirmação breve ("{msg}…")')
    ok(not e['card'], f'{nome}: nenhum cartão do ponto na tela')
    pg.wait_for_timeout(4300)
    e2 = pg.evaluate(ESTADO)
    ok(not e2['toasts'], f'{nome}: a confirmação some sozinha (em menos de 4,3 s)')
    ok(not e2['card'], f'{nome}: o cartão não reaparece')

with sync_playwright() as p:
    nav = p.chromium.launch(); erros = []
    for tema in ['light', 'dark']:
        sql("delete from ponto.bloco"); sql("delete from ponto.jornada")
        c = nav.new_context(viewport={'width': 412, 'height': 900}, is_mobile=True, has_touch=True, timezone_id='America/Sao_Paulo', locale='pt-BR')
        c.add_init_script(f"try{{localStorage.setItem('ca2_theme','{tema}');localStorage.removeItem('ca2_ponto_dispensa')}}catch(e){{}}")
        pg = c.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.goto(URL); pg.fill('#lgEmail', 'teste@exemplo.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
        pg.wait_for_selector('#app:not([hidden])'); pg.wait_for_function("window.CA && CA.PontoEstado && CA.PontoEstado.dados"); pg.wait_for_timeout(600)
        T = f'[{tema}]'
        e0 = pg.evaluate(ESTADO)
        ok(not e0['card'] and not e0['fab'] and not pg.is_visible('#ptDock'), f'{T} antes: nada do ponto flutuando na tela inicial (sem botão nem pergunta)')
        # 1. bater ponto pela seção "Ponto e horas", aberta pelo menu da conta
        pg.click('#btnMenu'); pg.click('#menu [data-go="ponto/hoje"], #menu a[href="#/ponto/hoje"]'); pg.wait_for_selector('.pnt-tela [data-pt=bater]')
        pg.click('.pnt-tela [data-pt=bater]'); pg.wait_for_selector('#modal:not([hidden]) #ptOl'); pg.click('#ptOk'); salvo(pg)
        pg.evaluate("location.hash = '#/painel'"); pg.wait_for_timeout(300)
        ok(len(abertas()) == 1, f'{T} iniciar: ponto gravado no banco')
        checar_depois(pg, f'{T} iniciar', 'Ponto iniciado às')
        e = pg.evaluate(ESTADO)
        ok(e['pill'] and any(ch.isdigit() for ch in e['pillTxt']), f'{T} iniciar: andamento no botão compacto do topo ({e["pillTxt"]!r})')
        ok(e['topo'] == e0['topo'], f'{T} iniciar: conteúdo da tela não se moveu ({e0["topo"]} → {e["topo"]})')
        # o recarregamento periódico do ponto não traz o cartão de volta
        pg.evaluate("CA.carregarPonto(true)"); pg.wait_for_timeout(800)
        ok(not pg.evaluate(ESTADO)['card'], f'{T} recarregar o ponto: o cartão não reaparece')
        # botão compacto leva ao ponto de hoje
        pg.click('#ptPill'); pg.wait_for_function("location.hash === '#/ponto/hoje'"); pg.wait_for_selector('.pnt-tela [data-pt=pausar]')
        ok(True, f'{T} botão do topo abre o "Ponto de hoje" com os controles')
        n0 = nblocos()
        # 2. pausar, 3. retomar, 4. trocar
        for acao, msg in [('pausar', 'Pausa iniciada às'), ('retomar', 'Trabalho retomado às')]:
            pg.locator(f'.pnt-tela [data-pt={acao}]').first.click(); salvo(pg)
            pg.evaluate("location.hash = '#/painel'"); pg.wait_for_timeout(300)
            checar_depois(pg, f'{T} {acao}', msg)
            pg.evaluate("location.hash = '#/ponto/hoje'"); pg.wait_for_selector('.pnt-tela [data-pt=encerrar]')
        pg.locator('.pnt-tela [data-pt=trocarServ]').first.click(); pg.wait_for_selector('#modal:not([hidden]) #ptCh')
        pg.locator('#ptCh .pnt-chip').first.click(); pg.click('#ptOk'); salvo(pg)
        pg.evaluate("location.hash = '#/painel'"); pg.wait_for_timeout(300)
        checar_depois(pg, f'{T} trocar', 'Troca registrada às')
        ok(nblocos() == n0 + 3, f'{T} pausa, retomada e troca gravadas no banco ({n0} → {nblocos()} blocos)')
        # 5. comando sem resposta do servidor: o aviso com "Tentar de novo" aparece (pede ação) e some ao confirmar
        pg.evaluate("location.hash = '#/ponto/hoje'"); pg.wait_for_selector('.pnt-tela [data-pt=pausar]')
        rede('cair'); pg.locator('.pnt-tela [data-pt=pausar]').first.click(); pg.wait_for_function("CA.PontoEstado.falhou", timeout=10000)
        pg.evaluate("location.hash = '#/painel'"); pg.wait_for_timeout(400)
        ok(pg.is_visible('#ptDock .pnt-pend [data-pt=retry]'), f'{T} sem resposta do servidor: aviso com "Tentar de novo" (pede ação)')
        rede('ok'); pg.click('#ptDock [data-pt=retry]'); salvo(pg); pg.wait_for_timeout(300)
        ok(not pg.evaluate(ESTADO)['card'], f'{T} confirmado: o aviso some e nenhum cartão fica')
        pg.evaluate("location.hash = '#/ponto/hoje'"); pg.wait_for_selector('.pnt-tela [data-pt=retomar]'); pg.locator('.pnt-tela [data-pt=retomar]').first.click(); salvo(pg)
        # 6. encerrar
        pg.locator('.pnt-tela [data-pt=encerrar]').first.click(); pg.click('#cfYes'); salvo(pg)
        pg.evaluate("location.hash = '#/painel'"); pg.wait_for_timeout(300)
        checar_depois(pg, f'{T} encerrar', 'Ponto encerrado às')
        e = pg.evaluate(ESTADO)
        ok(len(abertas()) == 0 and not e['pill'], f'{T} encerrar: gravado; botão do topo some')
        ok(not e['card'] and not e['fab'] and not pg.is_visible('#ptDock'), f'{T} encerrar: nada do ponto flutuando na tela inicial')
        # tudo continua no histórico
        pg.evaluate("location.hash = '#/ponto/hoje'"); pg.wait_for_selector('.pnt-tela'); pg.wait_for_timeout(300)
        txt = pg.inner_text('.pnt-tela')
        ok('Pausa' in txt or 'pausa' in txt, f'{T} "Ponto de hoje" mostra o registro completo do dia')
        sw = pg.evaluate("document.documentElement.scrollWidth"); ok(sw <= 412, f'{T} sem rolagem lateral (largura {sw})')
        pg.screenshot(path=f'/tmp/ponto-cel-{tema}.png')
        c.close()
    ok(not erros, 'sem erros de JavaScript ' + str(erros[:2]))
    nav.close()
print(f'{sum(1 for r in res if r[0])} de {len(res)} verificações passaram.')
