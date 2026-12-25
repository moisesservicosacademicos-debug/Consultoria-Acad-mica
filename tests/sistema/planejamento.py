"""Despesas recorrentes e Planejamento Estratégico pela tela, no celular e no computador, com a rotina do banco de verdade (a mesma
migração, no Postgres local). Dados fictícios. Uso: servidor de testes ligado (porta 8099); python3 tests/sistema/planejamento.py [pasta]"""
import json, os, re, sys, time, urllib.request
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__)); OUT = sys.argv[1] if len(sys.argv) > 1 else ''; ok = bad = 0
def chk(n, c, x=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1
    print('ok   ' if c else 'FALHA', n, '' if c else x, flush=True)
def sql(q, p=None):
    r = urllib.request.Request('http://127.0.0.1:8099/__teste/sql', data=json.dumps({'sql': q, 'params': p or []}).encode(), headers={'content-type': 'application/json'}); return json.loads(urllib.request.urlopen(r).read()).get('rows')
base = lambda: sql("select data from public.app_workspace where id='nova_empresa_main'")[0]['data']
def por(d): sql("update public.app_workspace set data=$1, revision=revision+1, updated_at=now() where id='nova_empresa_main'", [json.dumps(d)])
num = lambda v: float(str(v or 0).replace(',', '.'))
# rotina do banco: a migração como ela é, com um agendador de mentira
sql("alter table public.app_workspace add column if not exists content_hash text, add column if not exists updated_by_device text, add column if not exists last_mutation_id text, add column if not exists last_mutation_hash text")
sql("create schema if not exists cron"); sql("create or replace function cron.schedule(a text, b text, c text) returns bigint language sql as 'select 1::bigint'")
sql("create or replace function private.crm_norm(p text) returns text language sql immutable as $$ select btrim(regexp_replace(translate(lower(coalesce(p,'')),'áàâãäéèêëíìîïóòôõöúùûüçñ','aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+', ' ', 'g')) $$")
sql(open(os.path.join(AQUI, '../../supabase/migrations/20261225150100_despesas_recorrentes.sql')).read())
rotina = lambda d: sql("select private.lancar_despesas_recorrentes($1::date) r", [d])[0]['r']
d0 = base(); guardado = json.dumps(d0)
d0['strategy'] = []; d0['recurringExpenses'] = []; d0['meta'] = {}; d0['financeEntries'] = [f for f in d0['financeEntries'] if not f.get('_autoRecorrente')]
for i, c in enumerate(d0['crm']): c.pop('Origem do contato', None); c.pop('_campanhaUid', None); c['Status comercial'] = ['Convertido/Fechado', 'Perdido', 'Em negociação'][i % 3]
por(d0); limpo = json.dumps(d0)
TELAS = ('estrategia/visao', 'estrategia/metas', 'estrategia/analises', 'estrategia/historico', 'financeiro/recorrentes')
try:
  with sync_playwright() as p:
    nav = p.chromium.launch()
    for W, H, mob, tema in ((412, 915, True, 'light'), (1440, 900, False, 'dark')):
        T = f'[{W}] '; er = []; por(json.loads(limpo))
        c = nav.new_context(viewport={'width': W, 'height': H}, is_mobile=mob, has_touch=mob, timezone_id='America/Sao_Paulo', locale='pt-BR'); c.add_init_script(f"try{{localStorage.setItem('ca2_theme','{tema}')}}catch(e){{}}")
        def entra():
            pg = c.new_page(); pg.set_default_timeout(9000); pg.on('pageerror', lambda e: er.append(str(e))); pg.goto('http://127.0.0.1:8099/'); pg.wait_for_timeout(700)
            if pg.is_visible('#loginForm'): pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
            pg.wait_for_function("() => window.CA && CA.S.data && document.getElementById('splash').hidden && !document.getElementById('app').hidden"); pg.wait_for_timeout(300); return pg
        pg = entra(); hoje = pg.evaluate('CA.today()'); Y, ym = hoje[:4], hoje[:7]; mais = lambda n: pg.evaluate('n => CA.addDays(CA.today(), n)', n)
        ir = lambda r: (pg.evaluate("r => { CA.closeLayers(); location.hash = '#/' + r }", r), pg.wait_for_timeout(500), pg.evaluate("document.getElementById('notifAlert').hidden = true"), pg.inner_text('#view'))[-1]
        def act(a, **kw): pg.evaluate("([a,o]) => { CA.closeLayers(); CA.action(a, { getAttribute: x => o[x.replace('data-','')] || null }) }", [a, kw]); pg.wait_for_timeout(120)
        def salvar(b='#bOk'):
            pg.click(b)
            try: pg.wait_for_function("() => document.getElementById('modal').hidden")
            except Exception: raise SystemExit(T + 'formulário não fechou: ' + pg.inner_text('#modal')[-300:])
            pg.wait_for_timeout(350)
        def erro(b='#bOk'): pg.click(b); pg.wait_for_timeout(500); t = pg.inner_text('#modal .form-err') if pg.is_visible('#modal .form-err') else ''; return t
        def sim(): pg.click('#cfYes'); pg.wait_for_timeout(700)
        puxar = lambda: (pg.evaluate("CA.pull(true).then(() => CA.render())"), pg.wait_for_timeout(500))
        R = lambda: base()['recurringExpenses']; E = lambda t: [x for x in base()['strategy'] if x['tipo'] == t]; F = lambda n: [f for f in base()['financeEntries'] if f.get('Serviço') == n]
        acc = lambda: pg.evaluate("[CA.M().acc.desp, CA.M().acc.res, CA.M().now.desp]")
        foto = lambda n: OUT and pg.screenshot(path=f'{OUT}/{n}_{W}.png', full_page=True)

        # ---- despesas recorrentes
        chk(T + 'tela vazia orienta', 'Nenhuma despesa recorrente' in ir('financeiro/recorrentes'))
        d1, dia = hoje[:8] + '01', str(int(hoje[8:]))
        pg.click('[data-act=recNova]'); chk(T + 'recusa sem dados', 'Informe a despesa' in erro()); pg.fill('#rcNm', 'Assinatura X'); pg.fill('#rcVl', '95,99'); pg.fill('#rcDi', '32'); chk(T + 'recusa dia 32', '1 a 31' in erro())
        pg.fill('#rcDi', dia); pg.fill('#rcIn', d1); chk(T + 'prévia do próximo lançamento', 'Próximo lançamento' in pg.inner_text('#rcPv'), pg.inner_text('#rcPv')); salvar(); rx = R()[0]; chk(T + 'cadastrada', rx['situacao'] == 'ativa' and rx['valor'] == 95.99 and rx['inicio'] == d1)
        pg.click('[data-act=recNova]'); pg.fill('#rcNm', 'assinatura x'); pg.fill('#rcVl', '1'); pg.fill('#rcDi', '1'); chk(T + 'nome repetido é recusado', 'Já existe' in erro())
        a0 = acc(); r = rotina(hoje); chk(T + 'rotina do banco lança uma', r['lancadas'] == 1, r); puxar(); a1 = acc(); chk(T + 'entra no resultado do mês', round(a1[0] - a0[0], 2) == 95.99 and round(a0[1] - a1[1], 2) == 95.99 and round(a1[2] - a0[2], 2) == 95.99, (a0, a1))
        t = ir('financeiro/recorrentes'); chk(T + 'marcada como automática, a conferir', 'Automático, a conferir' in t); foto('recorrentes')
        f = F('Assinatura X')[0]; chk(T + 'registro não diz que está pago', f['Status'] == 'Lançado automaticamente')
        t = ir('financeiro/despesas'); pg.evaluate("document.querySelectorAll('#view details').forEach(d => d.open = true)"); chk(T + 'lista de despesas identifica', 'automática, pagamento a conferir' in pg.inner_text('#view'))
        act('recConferir', uid=f['_uid']); pg.wait_for_timeout(700); chk(T + 'conferência registra a data', F('Assinatura X')[0].get('Pagamento conferido em') == hoje and F('Assinatura X')[0]['Status'] == 'Pago'); act('recConferir', uid=f['_uid']); pg.wait_for_timeout(700); chk(T + 'e pode ser retirada', 'Pagamento conferido em' not in F('Assinatura X')[0])
        act('newDesp'); pg.fill('#dN', 'ASSINATURA X'); pg.fill('#dV', '90'); pg.fill('#dD', hoje); chk(T + 'à mão no mesmo mês: avisa', 'despesa recorrente' in erro(), pg.inner_text('#modal')); pg.click('#bNo')
        act('undoDesp', uid=f['_uid']); chk(T + 'desfazer explica o efeito', 'próximos meses continuam' in pg.inner_text('#modal')); sim(); chk(T + 'desfeita sai de todos os cálculos', acc() == a0 and not F('Assinatura X'), (acc(), a0))
        chk(T + 'rotina não recria a desfeita', rotina(hoje)['lancadas'] == 0); d = base(); k = 'financeEntries:' + f['_uid']; chk(T + 'fica só a marca técnica, sem valor', k in d['meta']['deletedRecordsV496'] and '95' not in json.dumps(d['meta']['deletedRecordsV496'][k]).replace(f['_uid'], '') and R()[0]['situacao'] == 'ativa')
        prox = pg.evaluate("CA.dueIn(CA.ymAdd(CA.today().slice(0,7),1), +CA.today().slice(8))"); puxar(); chk(T + 'próximo é o mês seguinte', pg.evaluate('d => CA.dbr(d)', prox) in ir('financeiro/recorrentes'))
        act('recEditar', uid=rx['_uid']); pg.fill('#rcVl', '100'); salvar(); chk(T + 'editar guarda o histórico', R()[0]['valor'] == 100 and R()[0]['historico'][-1]['de']['valor'] == 95.99)
        pg.click('[data-act=recSuspender]'); sim(); chk(T + 'suspensa não lança', R()[0]['situacao'] == 'suspensa' and rotina(prox)['lancadas'] == 0); pg.click('[data-act=recReativar]'); sim(); chk(T + 'reativada volta de hoje em diante', R()[0]['retomada'] == hoje)
        chk(T + 'mês seguinte é lançado com o novo valor', rotina(prox)['lancadas'] == 1 and num(F('Assinatura X')[0]['Despesa/Custo']) == 100); puxar(); act('undoDesp', uid=F('Assinatura X')[0]['_uid']); sim()
        # dois aparelhos
        p2 = entra(); act('recEditar', uid=rx['_uid']); p2.evaluate("u => CA.action('recEditar', { getAttribute: () => u })", rx['_uid']); p2.fill('#rcVl', '70'); p2.click('#bOk'); p2.wait_for_function("() => document.getElementById('modal').hidden"); pg.fill('#rcVl', '80'); chk(T + 'dois aparelhos: o segundo é avisado e não sobrepõe', 'outro aparelho' in erro() and R()[0]['valor'] == 70); pg.click('#bNo'); p2.close()
        # sem rede: nada pela metade
        act('recEditar', uid=rx['_uid']); pg.fill('#rcVl', '81'); c.set_offline(True); pg.click('#bOk'); pg.wait_for_function("() => !document.querySelector('#modal .form-err').hidden"); chk(T + 'sem rede: avisa e nada muda', 'conexão' in pg.inner_text('#modal .form-err') and pg.input_value('#rcVl') == '81'); c.set_offline(False); salvar(); chk(T + 'com a rede de volta, grava', R()[0]['valor'] == 81)
        ir('financeiro/recorrentes'); pg.click('[data-act=recCancelar]'); sim(); chk(T + 'cancelada não lança mais', R()[0]['situacao'] == 'cancelada' and rotina(prox)['lancadas'] == 0)

        tudo = lambda: (pg.evaluate("document.querySelectorAll('#view details').forEach(d => d.open = true); document.querySelectorAll('#view .pe-ld').forEach(d => d.hidden = false)"), pg.wait_for_timeout(80), pg.inner_text('#view'))[-1]
        # ---- metas
        chk(T + 'sem metas, orienta', 'Nenhuma meta para este período' in ir('estrategia/visao') and 'Nenhuma meta cadastrada' in ir('estrategia/metas')); ir('estrategia/metas')
        def meta(i, tipo, q, v, ano=Y, ref=None):
            act('esMeta'); pg.select_option('#mtI', i); pg.select_option('#mtT', tipo); pg.fill('#mtY', ano); q and pg.select_option('#mtQ', q); pg.fill('#mtV', v); ref and pg.fill('#mtR', ref); salvar()
        n = pg.evaluate('CA.M().ativos.length'); meta('receita', 'mes', ym[5:], '9.000,00'); meta('mensalistas', 'mes', ym[5:], str(n + 5), ref=str(n)); meta('receita', 'ano', None, '90000'); meta('grupo', 'ano', None, '300', ref='50'); chk(T + 'quatro metas, com original guardado', len(E('meta')) == 4 and all(m['original']['valor'] == m['valor'] for m in E('meta')))
        act('esMeta'); pg.select_option('#mtT', 'ano'); pg.fill('#mtY', Y); pg.fill('#mtV', '1'); chk(T + 'meta repetida é recusada', 'Já existe meta' in erro()); pg.click('#bNo')
        t = (ir('estrategia/metas'), tudo())[-1]; mm = 'strategy_meta_receita_' + ym
        tela = pg.evaluate("() => { const D = CA.estrategiaDados(), a = ESTRATEGIA.avaliarMeta(D, ESTRATEGIA.metaDe(D, 'receita', CA.today().slice(0,7))); return [a.realizado, CA.M().now.rec, a.resta] }"); chk(T + 'realizado é igual ao do Financeiro', abs(tela[0] - tela[1]) < .01 and abs(tela[2] - (9000 - tela[1])) < .01, tela)
        chk(T + 'cartão mostra planejado, falta, ritmo, previsão e situação', all(x in t for x in ('Falta', 'Esperado até hoje', 'Ritmo necessário', 'Previsão no fim', 'Atrasada'))); foto('metas')
        act('esMeta', uid=mm); pg.fill('#mtV', '8000'); chk(T + 'revisar exige motivo', 'motivo' in erro()); pg.fill('#mtM', 'Mês curto'); salvar(); m = [x for x in E('meta') if x['_uid'] == mm][0]; chk(T + 'revisão preserva o original', m['valor'] == 8000 and m['original']['valor'] == 9000 and m['revisoes'][0]['de'] == 9000); chk(T + 'cartão cita o plano original', 'Plano original' in (ir('estrategia/metas'), tudo())[-1])
        # recebimento novo muda a meta sozinho
        d = base(); d['financeEntries'].append({'_uid': 'fx1', 'ID': 9999, 'Data': hoje, 'Serviço': 'Receita avulsa', 'Receita Recebida': 1000, 'Despesa/Custo': 0}); por(d); puxar(); novo = pg.evaluate("ESTRATEGIA.avaliarMeta(CA.estrategiaDados(), ESTRATEGIA.metaDe(CA.estrategiaDados(), 'receita', CA.today().slice(0,7))).realizado"); chk(T + 'recebimento novo atualiza a meta sozinho', round(novo - tela[0], 2) == 1000, novo)
        # calculadora
        ir('estrategia/analises'); pg.click('details[data-k=es-a-sv] summary'); pg.fill('#esSim', '2500'); pg.wait_for_timeout(700); t = pg.inner_text('#view'); esp = pg.evaluate("() => { const c = ESTRATEGIA.catalogo(CA.estrategiaDados()).filter(x => x.preco > 0).sort((a, b) => b.n6 - a.n6 || b.preco - a.preco)[0]; return [c.nome, Math.ceil(2500 / c.preco)] }"); chk(T + 'simulação por serviço', re.search(re.escape(esp[0]) + r'[\s\S]{0,140}?\b' + str(esp[1]) + r'\s*paga', t), esp); chk(T + 'combinações cobrem o valor', 'Combinações que cobrem' in t and pg.evaluate("document.activeElement.id") == 'esSim'); foto('calculadora')
        # premissas e preços
        ir('estrategia/analises'); chk(T + 'sem premissas não sugere preço', 'seria arbitrário' in tudo()); act('esPrem'); pg.fill('#pG', '200'); chk(T + 'margem de 200% é recusada', 'Margem mínima' in erro())
        for i, v in (('#pM', '120'), ('#pH', '80'), ('#pC', '20'), ('#pG', '20'), ('#pD', '15'), ('#pA', '10')): pg.fill(i, v)
        salvar(); act('esCustos'); [(x.fill('2') if i % 2 == 0 else x.fill('0')) for i, x in enumerate(pg.query_selector_all('.es-cst input'))]; salvar(); cat0 = json.dumps(base()['serviceCatalog'], sort_keys=True)
        t = (ir('estrategia/analises'), tudo())[-1]; P = pg.evaluate("ESTRATEGIA.precos(CA.estrategiaDados()).sugestoes.map(s => [s.tipo, s.normal, s.novo, s.piso])"); chk(T + 'preço sugerido respeita piso e desconto máximo', all(x[2] >= x[3] - .01 and (x[0] != 'promo' or x[2] >= x[1] * .85 - .01) for x in P) and len(P) > 0, P); foto('analises')
        chk(T + 'catálogo não é alterado', json.dumps(base()['serviceCatalog'], sort_keys=True) == cat0)
        # ciclo
        rg = pg.evaluate("ESTRATEGIA.recomendar(CA.estrategiaDados()).map(r => r.regra)"); chk(T + 'recomendações específicas', len(rg) >= 3, rg); ir('estrategia/visao'); tudo(); foto('decisoes'); pg.locator('[data-act=esAceitar][data-k=retomar-parados]').click(); pg.wait_for_timeout(800); e = E('estrategia')[0]; chk(T + 'aceita, com base e alvo medidos', e['situacao'] == 'aceita' and e['alvo'] == 0 and e['base'] > 0, e)
        chk(T + 'não é sugerida de novo', 'retomar-parados' not in pg.evaluate("ESTRATEGIA.recomendar(CA.estrategiaDados()).map(r => r.regra)")); tudo(); pg.locator('[data-act=esRecusar]').first.click(); pg.fill('#nM', 'Sem tempo'); salvar(); chk(T + 'recusada guarda o motivo', any(x['situacao'] == 'nao_executada' and x['motivo'] == 'Sem tempo' for x in E('estrategia')))
        U = e['_uid']; act('esSit', uid=U, v='em_execucao'); pg.wait_for_timeout(700); act('esSit', uid=U, v='concluida'); pg.wait_for_timeout(300); chk(T + 'concluir pede o que foi feito', pg.is_visible('#fF')); pg.fill('#fF', '3'); salvar(); act('esSit', uid=U, v='concluida'); pg.wait_for_timeout(700); act('esAvaliar', uid=U); chk(T + 'antes do prazo não avalia', not pg.is_visible('#aN') and [x for x in E('estrategia') if x['_uid'] == U][0]['situacao'] == 'concluida')
        d = base(); [x.update(inicio=mais(-9), fim=mais(-1)) for x in d['strategy'] if x['_uid'] == U]; por(d); puxar(); ir('estrategia/visao'); tudo(); pg.click('[data-act=esAvaliar]'); chk(T + 'avaliação traz causas', 'causas' in pg.inner_text('#modal')); pg.fill('#aN', 'Faltou volume'); salvar(); x = [x for x in E('estrategia') if x['_uid'] == U][0]; chk(T + 'avaliada com resultado medido', x['situacao'] == 'avaliada' and x['resultado'] in ('nao', 'parcial') and x['causas'], x); ir('estrategia/historico'); foto('historico')
        # ---- estratégia do mês: aprovar, trocar, preservar a decisão
        t = ir('estrategia/visao'); chk(T + 'quatro blocos na ordem da decisão', [x.strip() for x in pg.locator('#view .pe-bh h2').all_inner_texts()][0] == 'Diagnóstico' and all(x in t for x in ('Estratégia de ', 'Por que esta estratégia', 'Plano de ação', 'Acompanhamento dos resultados')) and 'Sugestão do sistema' in t)
        dg = pg.evaluate("() => { const g = ESTRATEGIA.diagnostico(CA.estrategiaDados(), CA.today().slice(0, 7)), n = CA.M().now; return [g.rec, n.rec, g.desp, n.desp, g.lucro, g.ativos, CA.M().ativos.length] }"); chk(T + 'diagnóstico igual ao Financeiro e à carteira', abs(dg[0] - dg[1]) < .01 and abs(dg[2] - dg[3]) < .01 and abs(dg[4] - (dg[1] - dg[3])) < .01 and dg[5] == dg[6], dg)
        pg.click('.pe-eb [data-act=esAprovar]'); mk = pg.eval_on_selector_all('.pe-fs input:checked', 'l => l.map(i => i.value)'); salvar('#modal .btn.primary'); PL = E('plano'); chk(T + 'aprovada com as ações marcadas', len(PL) == 1 and PL[0]['ym'] == ym and PL[0]['porque'] and all(any(e['regra'] == q and e['situacao'] == 'aceita' and e['como'] is not None for e in E('estrategia')) for q in mk), (PL, mk)); chk(T + 'tela mostra como aprovada', 'Aprovada em' in pg.inner_text('#view'))
        d = base(); d['financeEntries'].append({'_uid': 'fx2', 'ID': 9998, 'Data': hoje, 'Serviço': 'Receita avulsa', 'Receita Recebida': 9000, 'Despesa/Custo': 0}); por(d); puxar(); chk(T + 'dados mudam, a decisão do gestor fica', PL[0]['nome'] in ir('estrategia/visao') and E('plano') == PL)
        if pg.locator('[data-act=esAbre][data-k=outras]').count():
            pg.click('[data-act=esAbre][data-k=outras]'); p2 = entra(); p2.evaluate("location.hash = '#/estrategia/visao'"); p2.wait_for_timeout(600); p2.evaluate("document.getElementById('notifAlert').hidden = true"); p2.click('[data-act=esAbre][data-k=outras]'); p2.locator('#pex-outras [data-act=esAprovar]').last.click()
            pg.locator('#pex-outras [data-act=esAprovar]').first.click(); chk(T + 'trocar exige motivo', 'motivo' in erro('#modal .btn.primary')); pg.fill('#apM', 'Mudou o cenário'); salvar('#modal .btn.primary'); PL2 = E('plano'); chk(T + 'troca guarda a anterior', len(PL2) == 1 and PL2[0]['trocas'][-1]['de'] == PL[0]['nome'] and PL2[0]['foco'] != PL[0]['foco'])
            p2.fill('#apM', 'Outro aparelho'); p2.click('#modal .btn.primary'); p2.wait_for_timeout(700); chk(T + 'dois aparelhos: a troca atrasada não sobrepõe', 'outro aparelho' in p2.inner_text('#modal') and E('plano') == PL2); p2.close()
        else: chk(T + 'há outra opção de estratégia', False)
        px = pg.evaluate("CA.ymAdd(CA.today().slice(0, 7), 1)"); ir('estrategia/visao'); pg.click('.pe .month-nav [aria-label="Próximo mês"]'); pg.wait_for_timeout(400); t = pg.inner_text('#view'); chk(T + 'mês seguinte: projeção e estratégia própria', 'os números são projeções' in t and 'Projeção' in t); pg.click('.pe-eb [data-act=esAprovar]'); salvar('#modal .btn.primary'); chk(T + 'plano do mês seguinte é outro registro', sorted(x['ym'] for x in E('plano')) == [ym, px]); foto('mes_seguinte')
        pg.click('.pe .month-nav [aria-label="Mês anterior"]'); pg.wait_for_timeout(300); pg.click('.pe .month-nav [aria-label="Mês anterior"]'); pg.wait_for_timeout(400); t = pg.inner_text('#view'); chk(T + 'mês passado: só registro, sem sugestão', 'Mês encerrado' in t and 'Sugestão do sistema' not in t); pg.click('[data-act=esMes][data-v=""]'); pg.wait_for_timeout(300)
        t = (ir('estrategia/historico'), tudo())[-1]; chk(T + 'histórico por mês, com a troca e o motivo', 'Mudou o cenário' in t and PL2[0]['nome'] in t)
        d = base(); d['strategy'].append(dict(_uid='strategy_est_antiga', tipo='estrategia', regra='retomar-parados', chave='retomar-parados|' + ym, area='CRM', titulo='Registro da versão anterior', acao='Ligar', medida='parados', alvo=0, base=3, planejado=3, feito=0, inicio=mais(-2), fim=mais(3), situacao='aceita', passos=[])); por(d); puxar(); chk(T + 'ação gravada pela versão anterior continua funcionando', 'Registro da versão anterior' in (ir('estrategia/visao'), tudo())[-1])
        d['financeEntries'] += [{'_uid': 'dpA', 'ID': 9001, 'Data': hoje, 'Serviço': 'Dobrada', 'Despesa/Custo': 30, 'Receita Recebida': 0, '_autoRecorrente': '1'}, {'_uid': 'dpB', 'ID': 9002, 'Data': hoje, 'Serviço': 'dobrada', 'Despesa/Custo': 30, 'Receita Recebida': 0}]; por(d); puxar(); chk(T + 'despesa em dobro é apontada', 'Possível despesa em dobro' in ir('estrategia/visao'))
        for r in ('marketing', 'recomendacoes'): chk(T + f'endereço antigo ({r}) abre a central', 'Diagnóstico' in ir('estrategia/' + r))
        # marketing
        (ir('estrategia/analises'), tudo())[-1]; act('esGrupo'); pg.fill('#gN', '60'); pg.fill('#gD', mais(-30)); salvar(); act('esGrupo'); pg.fill('#gN', '75'); salvar(); act('esGrupo'); pg.fill('#gN', '80'); salvar(); chk(T + 'grupo: uma medição por dia, a última vale', [g['membros'] for g in E('grupo')] == [60, 80]); t = (ir('estrategia/analises'), tudo())[-1]; chk(T + 'crescimento calculado', '+20 desde' in t)
        act('esCamp'); pg.fill('#kN', 'Divulgação teste'); pg.select_option('#kC', 'Grupos do Telegram'); salvar(); k = E('campanha')[0]['_uid']; act('newLead'); pg.fill('#lN', 'Contato Campanha'); pg.select_option('#lOr', 'Grupos do Telegram'); pg.select_option('#lCa', k); salvar(); l = [x for x in base()['crm'] if x['Nome'] == 'Contato Campanha'][0]; chk(T + 'CRM guarda origem e campanha', l['Origem do contato'] == 'Grupos do Telegram' and l['_campanhaUid'] == k); t = (ir('estrategia/analises'), tudo())[-1]; chk(T + 'campanha conta o contato', re.search(r'Divulgação teste[\s\S]*?Contatos\s+1', t)); foto('marketing')
        act('lead', uid=l['_uid']); chk(T + 'ficha reabre com origem e campanha', pg.input_value('#lOr') == 'Grupos do Telegram' and pg.input_value('#lCa') == k); pg.click('#bNo'); act('esCampFim', uid=k); pg.wait_for_timeout(700); chk(T + 'campanha encerrada', E('campanha')[0]['situacao'] == 'encerrada')
        act('esMetaArq', uid=mm); sim(); chk(T + 'meta arquivada sai das contas e fica guardada', [x for x in E('meta') if x['_uid'] == mm][0]['situacao'] == 'arquivada' and pg.evaluate("ESTRATEGIA.necessidade(CA.estrategiaDados()).origem") == 'calculada')
        chk(T + 'referência calculada não é chamada de meta', 'Você não definiu meta' in (ir('estrategia/analises'), tudo())[-1])

        # ---- telas em todas as larguras
        if mob: pg.evaluate("CA.closeLayers()"); pg.click('#btnMenu'); chk(T + 'menu do celular leva ao planejamento', pg.is_visible('#menu a[href="#/estrategia"]')); pg.click('#menu a[href="#/estrategia"]'); pg.wait_for_timeout(700); chk(T + 'abre pelo menu', 'Diagnóstico' in pg.inner_text('#view'))
        else: chk(T + 'menu lateral tem o planejamento', pg.is_visible('#areas a[href="#/estrategia"]'))
        for w in ((320, 360, 390, 412) if mob else (768, 1024, 1366, 1536, 1920)):
            pg.set_viewport_size({'width': w, 'height': 850}); ruim = []
            for r in TELAS:
                ir(r); pg.evaluate("document.querySelectorAll('#view details').forEach(d => d.open = true); document.querySelectorAll('#view .pe-ld, #view .pe-ot').forEach(d => d.hidden = false)"); pg.wait_for_timeout(60)
                q = pg.evaluate("""() => { const o = [], v = document.getElementById('view'); if (document.documentElement.scrollWidth > innerWidth + 1) o.push('rolagem lateral'); if (/undefined|NaN|\\[object|Infinity/.test(v.innerText)) o.push('texto quebrado');
                  v.querySelectorAll('.panel, .grp, .es-cb, .fn-k, .pe-in, .pe-lb').forEach(p => { const R = p.getBoundingClientRect(); p.querySelectorAll('dd, dt, h2, h3, p, b, .chip, .btn, .btn-ghost, td').forEach(e => { if (e.closest('.tbl-wrap') && e.closest('.tbl-wrap').scrollWidth <= e.closest('.tbl-wrap').clientWidth + 1 || !e.closest('.tbl-wrap')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > R.right + 1.5 || r.left < R.left - 1.5)) o.push('fora do cartão: ' + e.textContent.slice(0, 40)) } }) });
                  v.querySelectorAll('.tbl-wrap').forEach(t => { if (t.offsetWidth && t.scrollWidth > t.clientWidth + 1) o.push('tabela ' + t.scrollWidth + '>' + t.clientWidth) }); return [...new Set(o)].slice(0, 5) }"""); q and ruim.append((r, q))
            chk(T + f'telas em {w} px', not ruim, ruim)
        pg.set_viewport_size({'width': W, 'height': H}); pg.evaluate("document.documentElement.setAttribute('data-private','')"); ir('estrategia/visao'); vaz = []
        for r in TELAS: ir(r); tudo(); vaz += pg.evaluate("""() => { const o = [], w = document.createTreeWalker(document.getElementById('view'), 4); let n; while (n = w.nextNode()) if (/R\\$\\s*\\d/.test(n.textContent) && !n.parentElement.closest('.pv, svg')) o.push(n.textContent.trim().slice(0, 60)); return o }""")
        chk(T + 'Ocultar valores cobre todos os valores em dinheiro', not vaz, vaz[:5]); chk(T + 'sem erro de JavaScript', not er, er[:3])
        # sair apaga os dados da tela
        pg.evaluate("CA.sairDaConta()"); pg.wait_for_timeout(700); chk(T + 'ao sair, nada do planejamento fica na página', pg.evaluate("document.getElementById('view').innerHTML") == ''); c.close()
    nav.close()
finally: por(json.loads(guardado))
print(f'{ok} de {ok + bad} verificações passaram.'); sys.exit(bad > 0)
