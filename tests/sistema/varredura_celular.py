"""Varredura de layout no celular: procura informação desorganizada em todas as telas, fichas e janelas.
Dados 100% fictícios (banco local). Uso: ambiente de dev no ar + base fictícia carregada:
    python3 tests/sistema/varredura_celular.py [pasta_prints]

Procura:
  - texto espremido (uma letra por linha, coluna esmagada)
  - página com rolagem para o lado
  - elementos saindo da tela pela direita ou pela esquerda
  - texto cortado sem reticências (conteúdo maior que a caixa, sem "...")
  - botões e campos pequenos demais para o dedo (menos de 32 px)
"""
import json, sys, urllib.request
from playwright.sync_api import sync_playwright

URL = 'http://127.0.0.1:8099/'
PRINTS = sys.argv[1] if len(sys.argv) > 1 else None
UID = '11111111-1111-1111-1111-111111111111'
LARGURAS = [360, 390, 412]


def sql(q, params=None):
    req = urllib.request.Request(URL + '__teste/sql', data=json.dumps({'sql': q, 'params': params or []}).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(req).read())['rows']


def semear_ponto():
    """Jornadas fictícias que cobrem os casos de tela: em andamento, sem classificação, manual, pausa, virada de noite."""
    sql('delete from ponto.bloco'); sql('delete from ponto.jornada')
    dia = "date_trunc('day', now() at time zone 'America/Sao_Paulo')"
    def j(n, ini_h, fim_h, origem='ponto', blocos=()):
        jid = 'bbbbbbbb-0000-0000-0000-%012d' % n
        ini = "(%s - interval '%s hours') at time zone 'America/Sao_Paulo'" % (dia, ini_h)
        fim = 'null' if fim_h is None else "(%s - interval '%s hours') at time zone 'America/Sao_Paulo'" % (dia, fim_h)
        sql("insert into ponto.jornada (id, user_id, inicio, fim, origem) values ($1, $2, %s, %s, $3)" % (ini, fim), [jid, UID, origem])
        for (tipo, a, bfim, vinc, ativ) in blocos:
            bi = "(%s - interval '%s hours') at time zone 'America/Sao_Paulo'" % (dia, a)
            bf = 'null' if bfim is None else "(%s - interval '%s hours') at time zone 'America/Sao_Paulo'" % (dia, bfim)
            sql("insert into ponto.bloco (jornada_id, tipo, inicio, fim, vinculo, atividade) values ($1, $2, %s, %s, $3, $4)" % (bi, bf), [jid, tipo, vinc, ativ])
    # ontem: sem classificação + pausa
    j(1, 30, 26, 'ponto', [('trabalho', 30, 28.5, 'sem', None), ('pausa', 28.5, 28, None, None), ('trabalho', 28, 26, 'sem', None)])
    # anteontem: lançado manualmente, classificado
    j(2, 54, 50, 'manual', [('trabalho', 54, 50, 'sem', 'gestao')])
    # hoje: em andamento, sem classificação
    j(3, 2, None, 'ponto', [('trabalho', 2, None, 'sem', None)])


def entrar(pg):
    pg.goto(URL)
    pg.fill('#lgEmail', 'teste@exemplo.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
    pg.wait_for_selector('#app:not([hidden])')
    pg.wait_for_function("window.CA && CA.S.data && CA.PontoEstado && CA.PontoEstado.dados")
    pg.evaluate("document.getElementById('notifAlert').hidden = true")


DETECTOR = r"""(raiz) => {
  const W = document.documentElement.clientWidth, out = [];
  const visivel = e => { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; }; // 1x1 com clip = texto só para leitor de tela (.sr)
  const nome = e => (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 3).join('.') : '') || e.tagName.toLowerCase();
  const caminho = e => { const p = []; let x = e; for (let i = 0; i < 3 && x && x !== document.body; i++, x = x.parentElement) p.unshift(nome(x)); return p.join(' > '); };
  const dentroDeRolagem = e => { for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) { const s = getComputedStyle(x); if (/(auto|scroll)/.test(s.overflowX) && x.scrollWidth > x.clientWidth) return true; } return false; };
  if (document.documentElement.scrollWidth > W + 1) out.push(['rolagem lateral da página', 'scrollWidth ' + document.documentElement.scrollWidth + ' > ' + W]);
  const els = [...document.querySelectorAll(raiz)].flatMap(r => [r, ...r.querySelectorAll('*')]);
  for (const e of els) {
    if (!visivel(e)) continue;
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (s.position === 'fixed' && e.id === 'ftip') continue;
    const txt = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
    const lh = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.3;
    // 1) texto espremido: poucas letras por linha
    if (txt.length >= 6 && r.height > lh * 2.6 && (r.width / parseFloat(s.fontSize)) < 3.2)
      out.push(['texto espremido', caminho(e) + ' "' + txt.slice(0, 30) + '" ' + Math.round(r.width) + 'x' + Math.round(r.height)]);
    // 2) saindo da tela
    if (!dentroDeRolagem(e) && s.position !== 'fixed' && (r.right > W + 1 || r.left < -1) && r.width < W * 3)
      out.push(['sai da tela', caminho(e) + ' x=' + Math.round(r.left) + '..' + Math.round(r.right)]);
    // 3) texto cortado sem reticências
    if (txt.length >= 3 && e.scrollWidth > e.clientWidth + 2 && s.overflowX !== 'visible' && s.textOverflow !== 'ellipsis' && !/(auto|scroll)/.test(s.overflowX))
      out.push(['texto cortado', caminho(e) + ' "' + txt.slice(0, 30) + '"']);
    // 4) toque pequeno
    if ((e.matches('button, a[href], select, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), [role=button]')) && r.height < 32 && r.width < 32 && !e.closest('.chart-box, svg') && getComputedStyle(e, '::after').position !== 'absolute')
      out.push(['alvo de toque pequeno', caminho(e) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)]);
    // 5) filho maior que o pai sem rolagem (conteúdo vazando da caixa)
    const pai = e.parentElement;
    if (pai && pai !== document.body && !dentroDeRolagem(e) && s.position !== 'absolute' && s.position !== 'fixed') {
      const rp = pai.getBoundingClientRect(), sp = getComputedStyle(pai);
      if (sp.overflowX === 'visible' && r.right > rp.right + 4 && rp.width > 40 && !pai.matches('svg, svg *'))
        out.push(['vaza da caixa', caminho(e) + ' passa ' + Math.round(r.right - rp.right) + 'px de ' + nome(pai)]);
    }
  }
  const vistos = new Set();
  return out.filter(x => { const k = x.join('|'); if (vistos.has(k)) return false; vistos.add(k); return true; });
}"""

ROTAS = ['painel/visao', 'clientes/base', 'clientes/evolucao', 'clientes/acessos', 'mensalidades/situacao', 'mensalidades/competencia',
         'mensalidades/pagamentos', 'servicos/andamento', 'servicos/receber', 'servicos/concluidos', 'servicos/catalogo', 'financeiro/resumo',
         'financeiro/evolucao', 'financeiro/extrato', 'financeiro/despesas', 'financeiro/anual', 'agenda/prazos', 'agenda/agendamentos',
         'crm/funil', 'crm/contatos', 'agenda/portais', 'produtividade/painel', 'produtividade/obrigacoes', 'produtividade/portais',
         'produtividade/criterios', 'ponto/hoje', 'ponto/registros', 'ponto/fechamento']

if __name__ == '__main__':
    semear_ponto()
    achados = {}
    with sync_playwright() as p:
        b = p.chromium.launch()
        for w in LARGURAS:
            for tema in ('light', 'dark'):
                c = b.new_context(viewport={'width': w, 'height': 820}, is_mobile=True, has_touch=True, device_scale_factor=2, timezone_id='America/Sao_Paulo')
                pg = c.new_page(); erros = []
                pg.on('pageerror', lambda e: erros.append(str(e)))
                entrar(pg)
                pg.evaluate("t => { document.documentElement.dataset.theme = t }", tema)
                def registrar(onde, lista):
                    for tipo, det in lista:
                        achados.setdefault((tipo, onde, det), set()).add('%d%s' % (w, tema[0]))
                for rota in ROTAS:
                    pg.goto(URL + '#/' + rota); pg.wait_for_timeout(450)
                    registrar('#/' + rota, pg.evaluate(DETECTOR, '#app'))
                    if PRINTS and tema == 'light' and w == 360:
                        pg.screenshot(path='%s/%s.png' % (PRINTS, rota.replace('/', '-')), full_page=True)
                    # abre a primeira ficha/janela da tela, se houver
                    alvo = pg.query_selector('#view [data-act="cli"], #view [data-act="sv"], #view button.row, #view .row[data-ptopen], #view [data-pt="editar"]')
                    if alvo:
                        try:
                            alvo.evaluate("e => { e.scrollIntoView({block:'center'}); e.click(); }"); pg.wait_for_timeout(500)
                            for sel in ('#drawer', '#modal'):
                                if pg.is_visible(sel):
                                    registrar('#/' + rota + ' ' + sel, pg.evaluate(DETECTOR, sel))
                                    if PRINTS and tema == 'light' and w == 360:
                                        pg.screenshot(path='%s/%s-%s.png' % (PRINTS, rota.replace('/', '-'), sel[1:]))
                            pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
                            if pg.is_visible('#drawer') or pg.is_visible('#modal'): pg.evaluate("CA.closeLayers()")
                        except Exception as ex:
                            registrar('#/' + rota, [('falha ao abrir', str(ex)[:80])])
                # menus e janelas globais
                for nome, js in [('menu Lançar', "document.getElementById('btnLaunch').click()"), ('menu da conta', "document.getElementById('btnMenu').click()"),
                                 ('central de avisos', "document.getElementById('btnNotif').click()")]:
                    pg.goto(URL + '#/painel/visao'); pg.wait_for_timeout(300); pg.evaluate(js); pg.wait_for_timeout(350)
                    registrar(nome, pg.evaluate(DETECTOR, '#menu, #notifPanel, #modal, #drawer'))
                    pg.keyboard.press('Escape'); pg.evaluate("try{CA.closeLayers()}catch(e){}")
                # cada opção do botão + (Lançar) abre um formulário: confere todos
                pg.goto(URL + '#/painel/visao'); pg.wait_for_timeout(300)
                pg.evaluate("document.getElementById('btnLaunch').click()"); pg.wait_for_timeout(300)
                n_opc = pg.evaluate("document.querySelectorAll('#menu button').length")
                pg.keyboard.press('Escape')
                for i in range(n_opc):
                    pg.evaluate("try{CA.closeLayers()}catch(e){}")
                    pg.evaluate("document.getElementById('btnLaunch').click()"); pg.wait_for_timeout(250)
                    rot = pg.evaluate("i => { const b = document.querySelectorAll('#menu button')[i]; const t = b ? b.innerText.trim() : ''; if (b) b.click(); return t; }", i)
                    pg.wait_for_timeout(450)
                    for sel in ('#modal', '#drawer'):
                        if pg.is_visible(sel):
                            registrar('Lançar › ' + rot + ' ' + sel, pg.evaluate(DETECTOR, sel))
                            if PRINTS and tema == 'light' and w == 360:
                                pg.screenshot(path='%s/lancar-%d.png' % (PRINTS, i))
                    pg.keyboard.press('Escape'); pg.evaluate("try{CA.closeLayers()}catch(e){}")
                if erros: registrar('JavaScript', [('erro', e[:120]) for e in erros])
                c.close()
        b.close()
    tipos = {}
    for (tipo, onde, det), quando in sorted(achados.items()):
        tipos[tipo] = tipos.get(tipo, 0) + 1
        print('%-22s %-38s %s   [%s]' % (tipo, onde, det, ','.join(sorted(quando))))
    print('\nResumo:', tipos or 'nenhum problema encontrado')
    sys.exit(1 if achados else 0)
