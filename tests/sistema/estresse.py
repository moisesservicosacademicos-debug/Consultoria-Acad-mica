"""Estresse do sistema inteiro com a base fictícia no formato real (tests/sistema/base_ficticia.py).
Pré-requisito: servidor de desenvolvimento (tests/ponto/servidor-dev.js) com a base fictícia carregada.
Rodar: python3 tests/sistema/estresse.py [pasta_prints]"""
import json, sys, urllib.request
from playwright.sync_api import sync_playwright

URL = 'http://127.0.0.1:8099/'
PRINTS = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
res = []


def ok(c, n):
    res.append((bool(c), n)); print(('ok   ' if c else 'FALHA ') + n, flush=True)


def sql(q, p=None):
    r = urllib.request.Request(URL + '__teste/sql', data=json.dumps({'sql': q, 'params': p or []}).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(r).read())['rows']


INTEGRIDADE = """with w as (select data d from public.app_workspace where id='nova_empresa_main'),
sv as (select e from w, jsonb_array_elements(d->'services') e), sp as (select e from w, jsonb_array_elements(d->'servicePayments') e),
rp as (select e from w, jsonb_array_elements(d->'recurringPayments') e), fe as (select e from w, jsonb_array_elements(d->'financeEntries') e)
select (select count(*) from sp where not exists (select 1 from sv where sv.e->>'ID Serviço' = sp.e->>'ID Serviço')) pag_sem_servico,
 (select count(*) from fe where coalesce(fe.e->>'_linkDs','')<>'' and not exists (select 1 from w, jsonb_array_elements(coalesce(d->(fe.e->>'_linkDs'),'[]')) x where x->>'_uid'=fe.e->>'_linkUid')) fin_orfao,
 (select count(*) from sp where not exists (select 1 from fe where fe.e->>'_linkUid'=sp.e->>'_uid')) pag_sem_fin,
 (select count(*) from rp where coalesce((rp.e->>'Valor Recebido')::numeric,0) > 0 and rp.e->>'_clientId' <> 'CR-900' and not exists (select 1 from fe where fe.e->>'_linkUid'=rp.e->>'_uid')) mens_sem_fin,
 (select count(*) from (select fe.e->>'_linkUid' from fe where coalesce(fe.e->>'_linkUid','')<>'' group by 1 having count(*)>1) z) fin_duplicado,
 (select count(*) from sv where abs(coalesce(nullif(sv.e->>'Total Recebido','')::numeric,0) - coalesce((select sum((sp.e->>'Valor Recebido')::numeric) from sp where sp.e->>'ID Serviço'=sv.e->>'ID Serviço'),0)) > 0.009) total_errado,
 (select count(*) from sv where greatest(0, coalesce(nullif(sv.e->>'Valor Total Contratado','')::numeric,0) - coalesce(nullif(sv.e->>'Total Recebido','')::numeric,0)) <> coalesce(nullif(sv.e->>'Saldo a Receber','')::numeric,0)) saldo_errado,
 (select count(*) from (select rp.e->>'_clientId', left(rp.e->>'Competência',7) from rp where rp.e->>'_clientId' <> 'CR-900' group by 1,2 having sum((rp.e->>'Valor Recebido')::numeric) > max(coalesce((rp.e->>'Valor Mensal Previsto')::numeric, 999999)) + 0.009) z) competencia_paga_a_mais"""


def integridade(nome):
    r = sql(INTEGRIDADE)[0]
    ruins = {k: v for k, v in r.items() if int(v)}
    ok(not ruins, f'{nome}: integridade da base' + (f' {ruins}' if ruins else ''))


with sync_playwright() as p:
    nav = p.chromium.launch()
    erros = []
    base_integra = sql(INTEGRIDADE)[0]
    print('base fictícia antes dos testes:', base_integra)

    # ---------- 1. todas as telas, fichas e formulários, em 4 tamanhos e 2 temas ----------
    for nome, vp, mob, tema in [('computador 1440', {'width': 1440, 'height': 900}, False, 'light'), ('notebook 1366', {'width': 1366, 'height': 768}, False, 'light'),
                                ('celular 390', {'width': 390, 'height': 844}, True, 'light'), ('escuro 1440', {'width': 1440, 'height': 900}, False, 'dark')]:
        c = nav.new_context(viewport=vp, is_mobile=mob, has_touch=mob, timezone_id='America/Sao_Paulo', locale='pt-BR')
        pg = c.new_page(); er = []
        pg.on('pageerror', lambda e, er=er: er.append(str(e)[:160]))
        pg.on('console', lambda m, er=er: er.append('console: ' + m.text[:160]) if m.type == 'error' and 'sw.js' not in m.text and '404' not in m.text else None)
        pg.add_init_script(f"localStorage.setItem('ca2_theme','{tema}')")
        pg.goto(URL); pg.fill('#lgEmail', 'teste@exemplo.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
        pg.wait_for_function("window.CA && CA.S.data && CA.PontoEstado && CA.PontoEstado.dados")
        rotas = pg.evaluate("CA.AREAS.flatMap(a => a.subs.map(s => a.id + '/' + s[0]))")
        falhas, estouro = [], []
        for r in rotas:
            pg.goto(URL + '#/' + r); pg.wait_for_timeout(120)
            pg.evaluate("document.querySelectorAll('#view details').forEach(d => d.open = true)"); pg.wait_for_timeout(60)
            if 'Não foi possível montar esta tela' in pg.inner_text('#view'): falhas.append(r)
            if pg.evaluate("document.documentElement.scrollWidth") > vp['width'] + 1: estouro.append(r)
        ok(not falhas, f'{nome}: {len(rotas)} telas montam com a base completa' + (f' (falharam {falhas})' if falhas else ''))
        ok(not estouro, f'{nome}: nada estoura para o lado' + (f' ({estouro})' if estouro else ''))
        if nome == 'computador 1440':
            n = pg.evaluate("""async () => { const M = CA.M(); let n = 0;
              for (const x of M.clients) { CA.action('cli', { getAttribute: a => a === 'data-cid' ? x.id : a === 'data-uid' ? x.uid : null }); n++; }
              for (const s of M.services) { CA.action('sv', { getAttribute: () => s.uid }); n++; }
              for (const x of M.deadlines) { CA.action('dl', { getAttribute: () => x.uid }); n++; }
              for (const x of M.schedules) { CA.action('sch', { getAttribute: () => x.uid }); n++; }
              for (const x of M.crm) { CA.action('lead', { getAttribute: () => x.uid }); CA.closeLayers(); n++; }
              for (const k of ['an','la','me','sv']) { location.hash = '#/painel'; CA.painelExpand(k); n++; }
              CA.closeLayers(); return n; }""")
            ok(True, f'{nome}: {n} fichas abertas (todos os clientes, serviços, prazos, agendamentos, contatos e quadros do painel)')
            formularios = ['newClient', 'newMensalista', 'payMens', 'newSv', 'paySv', 'newDesp', 'newSch', 'newLead', 'newCat', 'newAccess']
            for f in formularios:
                pg.evaluate(f"CA.action('{f}', {{ getAttribute: () => null }})"); pg.wait_for_timeout(80)
                ok(pg.is_visible('#modal') or pg.is_visible('#drawer'), f'{nome}: formulário "{f}" abre'); pg.evaluate("CA.closeLayers()")
            pg.evaluate("CA.launch()"); pg.wait_for_timeout(100); ok(pg.is_visible('#modal'), f'{nome}: menu Lançar abre'); pg.evaluate("CA.closeLayers()")
            for q in ['Fictício 07', 'SV-012', 'TCC', '11 9 8003', 'zzz-inexistente', '<script>', '%']:
                pg.evaluate("CA.search()"); pg.wait_for_timeout(60)
                campo = pg.locator('#modal input').first; campo.fill(q); pg.wait_for_timeout(150)
                pg.evaluate("CA.closeLayers()")
            ok(True, f'{nome}: busca com 7 termos (inclusive inexistente, símbolos e código)')
            pg.screenshot(path=f'{PRINTS}/estresse-painel.png')
        ok(not er, f'{nome}: nenhum erro de JavaScript' + (': ' + ' | '.join(er[:3]) if er else ''))
        erros += er
        c.close()

    # ---------- 2. lançamentos reais pelo formulário, conferindo a base depois de cada um ----------
    c = nav.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='America/Sao_Paulo', locale='pt-BR')
    pg = c.new_page(); er = []
    pg.on('pageerror', lambda e: er.append(str(e)[:160]))
    pg.on('dialog', lambda d: d.accept())
    pg.goto(URL); pg.fill('#lgEmail', 'teste@exemplo.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
    pg.wait_for_function("window.CA && CA.S.data")

    def esperar():
        pg.wait_for_function("!CA.S.busy", timeout=15000); pg.wait_for_timeout(250)

    def form_mens(cid, valor=None, comp=None):
        pg.evaluate(f"CA.action('payMens', {{ getAttribute: a => a === 'data-cid' ? '{cid}' : null }})"); pg.wait_for_selector('#modal #mC')
        if comp: pg.fill('#mComp', comp); pg.dispatch_event('#mComp', 'change')
        if valor is not None: pg.fill('#mV', str(valor).replace('.', ','))
        pg.click('#bOk'); pg.wait_for_timeout(300)
        if pg.is_visible('#modal #bOk') and 'Confirmar' in pg.inner_text('#modal #bOk'): pg.click('#bOk')
        esperar()
        err = pg.locator('#modal .form-err:not([hidden])')
        t = err.inner_text() if err.count() and err.is_visible() else ''
        pg.evaluate("CA.closeLayers()"); return t

    ativo = pg.evaluate("CA.M().rcl.filter(x => x.status === 'Ativo' && x.dia)[0].cid")
    antes = sql("select count(*) n from public.app_workspace w, jsonb_array_elements(w.data->'recurringPayments') e where e->>'_clientId'=$1", [ativo])[0]['n']
    e1 = form_mens(ativo)
    depois = sql("select count(*) n from public.app_workspace w, jsonb_array_elements(w.data->'recurringPayments') e where e->>'_clientId'=$1", [ativo])[0]['n']
    ok(not e1 and int(depois) == int(antes) + 1, 'mensalidade com mês e valor sugeridos é registrada' + (f' ({e1})' if e1 else ''))
    integridade('após mensalidade')
    comp_paga = sql("select left(e->>'Competência',7) c from public.app_workspace w, jsonb_array_elements(w.data->'recurringPayments') e where e->>'_clientId'=$1 order by e->>'_createdAt' desc limit 1", [ativo])[0]['c']
    e2 = form_mens(ativo, comp=comp_paga)
    ok('já está quitada' in e2, f'pagar de novo a mesma competência ({comp_paga}) é bloqueado')
    valor_plano = pg.evaluate(f"CA.M().rcByCid['{ativo}'].valor")
    e3 = form_mens(ativo, valor=valor_plano * 2.5)
    ok(not e3, 'pagamento de 2,5 mensalidades é dividido em adiantamentos')
    integridade('após adiantamento')
    e4 = form_mens(ativo, valor=valor_plano * 20)
    ok('mais de 12' in e4, 'valor absurdo (20 mensalidades) é recusado')

    # serviço novo com entrada, recebimento do saldo e conclusão
    pg.evaluate("CA.action('newSv', { getAttribute: () => null })"); pg.wait_for_selector('#modal #sC_q')
    cli = pg.evaluate("CA.M().clients[5].id")
    pg.fill('#sC_q', cli); pg.wait_for_timeout(150); pg.keyboard.press('Enter'); pg.fill('#sS', 'Artigo científico'); pg.fill('#sT', '500,00')
    pg.fill('#sPz', (__import__('datetime').date.today() + __import__('datetime').timedelta(days=30)).isoformat())  # prazo sempre no futuro (a data fixa venceu em 20/12/2026)
    if pg.locator('#sPg').count():
        opcoes = pg.eval_on_selector('#sPg', "s => [...s.options].map(o => o.value)")
        alvo = [o for o in opcoes if o and o not in ('nao', 'não', 'none', '0')]
        if alvo: pg.select_option('#sPg', alvo[0]); pg.dispatch_event('#sPg', 'change')
    if pg.locator('#sPV').count() and pg.is_visible('#sPV'): pg.fill('#sPV', '200,00')
    pg.click('#bOk'); pg.wait_for_timeout(300)
    if pg.is_visible('#modal #bOk') and 'Confirmar' in pg.inner_text('#modal #bOk'): pg.click('#bOk')
    esperar()
    msg = pg.locator('#modal .form-err:not([hidden])'); t = msg.inner_text() if msg.count() and msg.is_visible() else ''
    pg.evaluate("CA.closeLayers()")
    novo = pg.evaluate("(CA.M().services.filter(s => s.servico === 'Artigo científico' && s.total === 500)[0] || {}).uid")
    ok(novo and not t, 'serviço novo com entrada é lançado' + (f' ({t})' if t else ''))
    integridade('após serviço novo')
    if novo:
        pg.evaluate(f"CA.action('paySv', {{ getAttribute: () => '{novo}' }})"); pg.wait_for_selector('#modal #rV')
        saldo = pg.evaluate(f"CA.M().svByUid['{novo}'].saldo")
        pg.fill('#rV', str(saldo).replace('.', ',')); pg.click('#bOk'); pg.wait_for_timeout(300)
        if pg.is_visible('#modal #bOk') and 'Confirmar' in pg.inner_text('#modal #bOk'): pg.click('#bOk')
        esperar(); pg.evaluate("CA.closeLayers()")
        s = pg.evaluate(f"(s => ({{ saldo: s.saldo, rec: s.rec, fin: s.fin }}))(CA.M().svByUid['{novo}'])")
        ok(s['saldo'] == 0 and abs(s['rec'] - 500) < .01 and s['fin'] == 'Quitado', f'saldo do serviço recebido: quitado ({s})')
        integridade('após receber saldo')
        pg.evaluate(f"CA.action('finish', {{ getAttribute: () => '{novo}' }})"); pg.wait_for_selector('#modal #fD')
        pg.click('#bOk'); esperar(); pg.evaluate("CA.closeLayers()")
        s = pg.evaluate(f"CA.M().svByUid['{novo}'].ent")
        ok(s == 'Concluído', 'conclusão da entrega grava "Concluído"')
        dl = sql("select e->>'Status' s from public.app_workspace w, jsonb_array_elements(w.data->'deadlines') e where e->>'_linkUid'=$1", [novo])
        ok(all('Conclu' in x['s'] for x in dl), 'prazo ligado ao serviço também é concluído')
        # estorno de um recebimento do serviço
        pay = pg.evaluate(f"CA.M().paysOf(CA.M().svByUid['{novo}'])[0].uid")
        pg.evaluate(f"CA.action('undoSvPay', {{ getAttribute: () => '{pay}' }})"); pg.wait_for_timeout(200)
        if pg.is_visible('#modal #bOk'): pg.click('#bOk')
        esperar(); pg.evaluate("CA.closeLayers()")
        ok(pg.evaluate(f"!CA.M().spay.some(p => p.uid === '{pay}')"), 'estorno remove o recebimento')
        integridade('após estorno de recebimento')

    # despesa e estorno
    pg.evaluate("CA.action('newDesp', { getAttribute: () => null })"); pg.wait_for_selector('#modal #dN')
    pg.fill('#dN', 'Material de escritório'); pg.fill('#dV', '45,90'); pg.click('#bOk'); esperar(); pg.evaluate("CA.closeLayers()")
    du = pg.evaluate("(CA.M().fin.filter(f => f.tipo === 'desp' && f.desc === 'Material de escritório')[0] || {}).uid")
    ok(bool(du), 'despesa lançada')
    if du:
        pg.evaluate(f"CA.action('undoDesp', {{ getAttribute: () => '{du}' }})"); pg.wait_for_selector('#modal #cfYes')
        pg.click('#cfYes')
        esperar(); pg.evaluate("CA.closeLayers()")
        ok(pg.evaluate(f"!CA.M().fin.some(f => f.uid === '{du}')"), 'estorno de despesa remove o lançamento')
    integridade('final')
    ok(not er, 'lançamentos: nenhum erro de JavaScript' + (': ' + ' | '.join(er[:3]) if er else ''))
    c.close(); nav.close()

f = [n for cnd, n in res if not cnd]
print(f'\n{len(res) - len(f)} de {len(res)} verificações passaram.')
sys.exit(1 if f else 0)
