"""Percurso completo pelos módulos, pela tela, no celular e no computador: cliente → serviço → entrada → saldo → entrega →
reabrir → estorno; mensalista → parcial → quitação → adiantamento → estorno → pausa → reativação → plano; despesa; agenda;
CRM; catálogo; acesso de portal. Depois de cada passo confere no banco se as contas e os vínculos fecham.
Uso: servidor de testes ligado (porta 8099)."""
import json, sys, time, urllib.request
from playwright.sync_api import sync_playwright
ok = bad = 0
def chk(n, c, x=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1
    print('ok   ' if c else 'FALHA', n, '' if c else x, flush=True)
def base():
    r = urllib.request.Request('http://127.0.0.1:8099/__teste/sql', data=json.dumps({'sql': "select data from public.app_workspace where id='nova_empresa_main'"}).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(r).read())['rows'][0]['data']
num = lambda v: float(str(v or 0).replace(',', '.'))
def integridade(d):
    """vínculos e somas que precisam valer sempre; devolve a lista do que não fecha"""
    e = []; fin = d['financeEntries']; ids = [c['ID Cliente'] for c in d['clients']]
    for k in d:
        if isinstance(d[k], list):
            u = [x.get('_uid') for x in d[k]]; len(u) != len(set(u)) and e.append(k + ': registro repetido')
    len(ids) != len(set(ids)) and e.append('cliente repetido'); sv = [s['ID Serviço'] for s in d['services']]; len(sv) != len(set(sv)) and e.append('serviço repetido')
    for ds in ('servicePayments', 'recurringPayments'):
        for p in d[ds]:
            if not str(p['_uid']).split('_')[1:2] == ['web']: continue
            f = [x for x in fin if x.get('_linkUid') == p['_uid']]
            if len(f) != 1 or abs(num(f[0]['Receita Recebida']) - num(p['Valor Recebido'])) > .004: e.append(f'{ds} {p["_uid"]}: {len(f)} lançamento(s)')
    for f in fin:
        if f.get('_linkUid') and '_web_' in f['_uid'] and not any(p['_uid'] == f['_linkUid'] for p in d[f['_linkDs']]): e.append('lançamento sem pagamento ' + f['_uid'])
    for s in d['services']:
        if '_web_' not in s['_uid']: continue
        rec = sum(num(p['Valor Recebido']) for p in d['servicePayments'] if p['ID Serviço'] == s['ID Serviço'] and p['_clientId'] == s['_clientId']); tot = num(s['Valor Total Contratado'])
        if abs(rec - num(s['Total Recebido'])) > .004 or abs(max(0, tot - rec) - num(s['Saldo a Receber'])) > .004: e.append(f'{s["ID Serviço"]}: soma {rec}, gravado {s["Total Recebido"]}/{s["Saldo a Receber"]}')
        if s['_clientId'] not in ids: e.append(s['ID Serviço'] + ' sem cliente')
        dl = [x for x in d['deadlines'] if x.get('_linkUid') == s['_uid']]
        if len(dl) != 1 or (dl[0]['Status'] == 'Concluído') != (s['Status Entrega'] == 'Concluído'): e.append(s['ID Serviço'] + ' com prazo divergente')
    return e
with sync_playwright() as p:
    nav = p.chromium.launch()
    for n_, (W, H, mob) in enumerate(((412, 915, True), (1440, 900, False))):
        T = f'[{W}] '; k = f'{int(time.time()) % 10000:04d}{n_}'; er = []
        c = nav.new_context(viewport={'width': W, 'height': H}, is_mobile=mob, has_touch=mob); pg = c.new_page(); pg.set_default_timeout(9000)
        pg.on('pageerror', lambda e: er.append(str(e))); pg.goto('http://127.0.0.1:8099/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn'); pg.wait_for_function("() => window.CA && CA.S.data && document.getElementById('splash').hidden && !document.getElementById('app').hidden"); pg.wait_for_timeout(300)
        act = lambda a, **kw: pg.evaluate("([a,o]) => { CA.closeLayers(); CA.action(a, { getAttribute: x => o[x.replace('data-','')] || null }) }", [a, kw])
        def salvar(b='#bOk', de_novo=False):
            pg.click(b)
            if de_novo: pg.wait_for_function("() => /Confirmar com/.test(document.querySelector('#bOk')?.textContent || '')"); pg.click(b)
            try: pg.wait_for_function("() => document.getElementById('modal').hidden || document.querySelector('#modal #cfYes')")
            except Exception: raise SystemExit(T + 'formulário não fechou: ' + pg.inner_text('#modal')[-300:])
            pg.wait_for_timeout(350)
        def passo(n, cond, x=''):
            d = base(); e = integridade(d); r = cond(d); chk(T + n, r and not e, (e[:3], x)); return d
        hoje = pg.evaluate('CA.today()'); mais = lambda n: pg.evaluate('n => CA.addDays(CA.today(), n)', n)
        nome = f'Aluno Percurso {k}'; ach = lambda d, ds, q=nome, f='Cliente': [x for x in d[ds] if x.get(f) == q]
        # cliente
        act('newClient'); pg.fill('#fNome', nome); pg.fill('#fTel', f'119{k}000'[:11].ljust(11, '7')); pg.fill('#fFac', 'Faculdade Teste'); salvar(); d = passo('cliente cadastrado', lambda d: len(ach(d, 'clients', f='Nome')) == 1); cid = ach(d, 'clients', f='Nome')[0]['ID Cliente']; uidc = ach(d, 'clients', f='Nome')[0]['_uid']
        act('newClient'); pg.fill('#fNome', 'Outro Nome'); pg.fill('#fTel', ach(d, 'clients', f='Nome')[0]['WhatsApp']); pg.click('#bOk'); pg.wait_for_timeout(500); chk(T + 'WhatsApp repetido é recusado', 'já está no cadastro' in pg.inner_text('#modal'))
        # serviço com entrada, saldo, entrega, reabertura e estorno
        act('newSv', cid=cid); pg.wait_for_selector('#sS'); 
        if not pg.input_value('#sC'): pg.fill('#sC_q', nome); pg.wait_for_timeout(200); pg.locator('#sC_l li').first.click()
        pg.fill('#sS', f'Artigo {k}'); pg.press('#sS', 'Tab'); pg.fill('#sT', '333,33'); pg.fill('#sPz', mais(5)); pg.select_option('#sPg', 'entrada'); pg.fill('#sPV', '111,11'); salvar()
        d = passo('serviço com entrada: saldo 222,22, prazo e financeiro', lambda d: len(ach(d, 'services')) == 1 and num(ach(d, 'services')[0]['Saldo a Receber']) == 222.22); su = ach(d, 'services')[0]['_uid']
        act('paySv', uid=su); pg.fill('#rV', '999'); pg.click('#bOk'); pg.wait_for_timeout(500); chk(T + 'recebimento acima do saldo é recusado', 'maior que o saldo' in pg.inner_text('#modal'))
        act('paySv', uid=su); pg.fill('#rV', '22,22'); salvar(); passo('parcela', lambda d: num(ach(d, 'services')[0]['Saldo a Receber']) == 200)
        act('paySv', uid=su); salvar(); passo('saldo final quita', lambda d: ach(d, 'services')[0]['Status Financeiro'] == 'Quitado' and len(ach(d, 'servicePayments')) == 3)
        act('finish', uid=su); salvar(); passo('entrega concluída encerra o prazo', lambda d: ach(d, 'services')[0]['Status Entrega'] == 'Concluído')
        act('sv', uid=su); pg.click('[data-a=reopen]'); pg.click('#cfYes'); pg.wait_for_timeout(700); passo('reabrir devolve à produção', lambda d: ach(d, 'services')[0]['Status Entrega'] == 'Em produção')
        d = base(); ult = [x for x in ach(d, 'servicePayments') if num(x['Valor Recebido']) == 200][0]['_uid']; act('undoSvPay', uid=ult); salvar(); passo('estorno devolve o saldo e apaga o lançamento', lambda d: num(ach(d, 'services')[0]['Saldo a Receber']) == 200)
        act('sv', uid=su); pg.click('[data-a=edit]'); pg.fill('#eT', '400'); pg.fill('#eP', mais(1)); salvar(); passo('editar valor e prazo', lambda d: num(ach(d, 'services')[0]['Saldo a Receber']) == 266.67 and [x for x in d['deadlines'] if x.get('_linkUid') == su][0]['Prazo previsto'] == mais(1))
        pg.evaluate('CA.closeLayers()'); pg.wait_for_timeout(300); chk(T + 'central de notificações mostra a entrega de amanhã', pg.evaluate("n => { document.getElementById('btnNotif').click(); const t = document.getElementById('notifPanel').innerText; document.getElementById('btnNotif').click(); return t.includes(n) }", f'Artigo {k}'))
        # mensalista
        m = f'Mensalista Percurso {k}'; ini = pg.evaluate("CA.dueIn(CA.today().slice(0,7), 10)"); ym = hoje[:7]
        act('newMensalista'); pg.fill('#fNome', m); pg.fill('#fTel', f'118{k}000'[:11].ljust(11, '5')); pg.fill('#fValor', '100'); pg.fill('#fDia', '10'); pg.fill('#fIni', ym + '-01'); pg.fill('#fProx', ini); salvar(); d = passo('mensalista cadastrado', lambda d: len(ach(d, 'recurringClients', m)) == 1); mc = ach(d, 'recurringClients', m)[0]; prox = lambda d: ach(d, 'recurringClients', m)[0]['Próximo Vencimento']; p1 = pg.evaluate('y => CA.proxVenc(y, 10)', ym); p2 = pg.evaluate('y => CA.proxVenc(CA.ymAdd(y, 1), 10)', ym)
        act('payMens', cid=mc['ID Cliente']); pg.fill('#mV', '40'); salvar(de_novo=True); passo('pagamento parcial mantém o vencimento', lambda d: prox(d) == ini and num(ach(d, 'recurringPayments', m)[0]['Valor Recebido']) == 40)
        act('payMens', cid=mc['ID Cliente']); chk(T + 'sugere só o restante', pg.input_value('#mV') == '60', pg.input_value('#mV')); salvar(); passo('quitação avança o vencimento', lambda d: prox(d) == p1)
        act('payMens', cid=mc['ID Cliente']); salvar(); d = passo('adiantamento avança mais um mês', lambda d: prox(d) == p2 and len(ach(d, 'recurringPayments', m)) == 3)
        ad = max(ach(d, 'recurringPayments', m), key=lambda x: x['Competência']); act('undoMens', uid=ad['_uid']); pg.click('#cfYes'); pg.wait_for_timeout(800); passo('estorno volta o vencimento', lambda d: prox(d) == p1 and len(ach(d, 'recurringPayments', m)) == 2)
        act('cli', cid=mc['ID Cliente']); pg.click('[data-a=pause]'); pg.click('#cfYes'); pg.wait_for_timeout(800); passo('pausar', lambda d: ach(d, 'recurringClients', m)[0]['Status'] == 'Pausado')
        act('reactivate', uid=mc['_uid']); salvar(); passo('reativar mantém o que já foi pago', lambda d: ach(d, 'recurringClients', m)[0]['Status'] == 'Ativo' and prox(d) == p1, prox(base()))
        act('cli', cid=mc['ID Cliente']); pg.click('[data-a=plan]'); pg.fill('#pV', '120'); salvar(); passo('alterar plano', lambda d: num(ach(d, 'recurringClients', m)[0]['Valor Mensal']) == 120)
        # despesa
        soma = lambda: pg.evaluate("[CA.M().acc.rec, CA.M().acc.desp, CA.M().acc.res]"); a0 = soma(); act('newDesp'); pg.fill('#dN', f'Ferramenta {k}'); pg.fill('#dV', '49,90'); salvar(); a1 = soma()
        d = passo('despesa entra no resultado', lambda d: round(a1[1] - a0[1], 2) == 49.9 and round(a0[2] - a1[2], 2) == 49.9 and a1[0] == a0[0], (a0, a1)); du = [x for x in d['financeEntries'] if num(x.get('Despesa/Custo')) == 49.9][-1]['_uid']
        act('undoDesp', uid=du); pg.click('#cfYes'); pg.wait_for_timeout(800); chk(T + 'estorno da despesa zera o efeito', soma() == a0, (soma(), a0))
        # agenda, CRM, catálogo e acesso
        act('newSch'); pg.fill('#aC_q', nome); pg.wait_for_timeout(200); pg.locator('#aC_l li').first.click(); pg.fill('#aD', hoje); pg.fill('#aX', f'Prova {k}'); salvar(); d = passo('agendamento', lambda d: len([x for x in d['schedules'] if x['Descrição'] == f'Prova {k}']) == 1); hu = [x for x in d['schedules'] if x['Descrição'] == f'Prova {k}'][0]['_uid']
        act('sch', uid=hu); salvar(); passo('agendamento resolvido', lambda d: 'esolvid' in json.dumps([x for x in d['schedules'] if x['_uid'] == hu], ensure_ascii=False))
        act('newLead'); pg.fill('#lN', f'Contato {k}'); pg.fill('#lS', 'TCC'); salvar(); passo('contato no CRM', lambda d: len([x for x in d['crm'] if x['Nome'] == f'Contato {k}']) == 1)
        act('newCat'); pg.fill('#kN', f'Item {k}'); pg.fill('#kV', '77'); salvar(); passo('item do catálogo', lambda d: any(x.get('Serviço') == f'Item {k}' for x in d['serviceCatalog']))
        act('newAccess'); pg.fill('#xC_q', nome); pg.wait_for_timeout(200); pg.locator('#xC_l li').first.click(); pg.fill('#xF', 'Fac'); pg.fill('#xL', 'login'); pg.fill('#xS', 'x'); salvar(); passo('acesso de portal', lambda d: any(x.get('_clientId') == cid for x in d['access']))
        # serviço lançado por engano: estorno apaga serviço, prazo e lançamento
        act('newSv', cid=cid); pg.wait_for_selector('#sS')
        if not pg.input_value('#sC'): pg.fill('#sC_q', nome); pg.wait_for_timeout(200); pg.locator('#sC_l li').first.click()
        pg.fill('#sS', f'Engano {k}'); pg.press('#sS', 'Tab'); pg.fill('#sT', '10'); pg.fill('#sPz', mais(9)); pg.select_option('#sPg', 'unico'); salvar(); eu = [x for x in base()['servicePayments'] if x['Serviço/Projeto'] == f'Engano {k}'][0]['_uid']
        act('undoSvPay', uid=eu); pg.check('#delSv'); salvar(); passo('serviço lançado por engano some por inteiro', lambda d: f'Engano {k}' not in json.dumps({x: d[x] for x in d if x != 'meta'}, ensure_ascii=False))
        # telas: todas abrem, sem rolagem lateral, e o aparelho está igual ao banco
        for r in ('painel', 'academicos', 'crm', 'servicos', 'mensalistas', 'financeiro', 'agenda/prazos', 'agenda/agendamentos', 'agenda/portais', 'ponto/hoje', 'produtividade', 'recursos'):
            pg.evaluate('r => location.hash = "#/" + r', r); pg.wait_for_timeout(260)
            v = pg.evaluate("[document.documentElement.scrollWidth - innerWidth, document.getElementById('view').innerText.trim().length, /undefined|NaN|\\[object/.test(document.getElementById('view').innerText)]"); chk(T + 'tela ' + r, v[0] <= 1 and v[1] > 40 and not v[2], v)
        chk(T + 'tela e banco com a mesma base', pg.evaluate("async () => { const a = JSON.stringify(CA.S.data); await CA.pull(true); return a === JSON.stringify(CA.S.data) }")); chk(T + 'sem erro de JavaScript', not er, er[:3]); c.close()
    nav.close()
print(f'modulos: {ok}/{ok + bad}'); sys.exit(bad > 0)
