"""Central integrada (v4.40): CRM, agenda, financeiro, serviços e portais na mesma lista.
Cenários pedidos em 24/12/2026: retorno futuro, chegada do dia, vencido, reagendado antes e depois, concluído, convertido em cliente,
alteração e exclusão, lida mas pendente, sem duplicar, contador, virada de dia/mês/ano, dois aparelhos, queda da conexão, volume e base vazia.
Relógio simulado em Brasília; dados fictícios; servidor de testes na porta 8099."""
import datetime as dt, sys
from playwright.sync_api import sync_playwright
ok = falhas = 0
def chk(nome, cond, extra=''):
    global ok, falhas
    if cond: ok += 1
    else: falhas += 1
    print(('ok   ' if cond else 'FALHA ') + nome, '' if cond else str(extra)[:300])
BR = dt.timezone(dt.timedelta(hours=-3)); FOTOS = sys.argv[1] if len(sys.argv) > 1 else ''
def q(s, h=9, m=0): a, b, c = map(int, s.split('-')); return dt.datetime(a, b, c, h, m, tzinfo=BR)
GRAVAR = "async (ops) => { await CA.fresh(); await CA.commit(ops, 'teste'); }"
LER = "() => CA.notificacoes().map(n => ({k: n.k, mod: n.mod, tipo: n.tipo, titulo: n.titulo, nome: n.nome, data: n.data, dias: n.dias, linhas: n.linhas || []}))"
PRONTO = "() => window.CA && CA.S.data && !document.getElementById('app').hidden && document.getElementById('login').hidden"
def up(ds, uid, **r): return {'type': 'upsert', 'dataset': ds, 'uid': uid, 'record': {'_uid': uid, **r}}
def rm(ds, uid): return {'type': 'delete', 'dataset': ds, 'uid': uid}
def lead(uid, follow, st='Em negociação', **k): return up('crm', uid, **{'Nome': 'Contato Fictício ' + uid[-1], 'WhatsApp': '(11) 9 8001-0001', 'Serviço de interesse': 'TCC', 'Status comercial': st, 'Nível de interesse': 'Quente', 'Valor potencial': 500, 'Próximo follow-up': follow, 'Data do contato': '2026-12-24', 'Observações': '', **k})
with sync_playwright() as p:
    b = p.chromium.launch(); erros = []
    def abrir(w=1440, h=900, mob=False, t=q('2026-12-24'), tema='light', tz='America/Sao_Paulo'):
        c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob, timezone_id=tz, locale='pt-BR'); c.add_init_script(f"localStorage.setItem('ca2_theme','{tema}')")
        g = c.new_page(); g.on('pageerror', lambda e: erros.append(str(e))); g.clock.set_system_time(t)
        g.goto('http://127.0.0.1:8099/'); g.fill('#lgEmail', 't@e.dev'); g.fill('#lgPass', 'senha-teste'); g.click('#lgBtn'); g.wait_for_function(PRONTO, timeout=20000)
        g.evaluate("CA.idle && CA.idle.parar()"); g.add_style_tag(content='.nt-alert{display:none!important}'); return g
    def em(g, t): g.clock.set_system_time(t); return g.evaluate(LER)
    def de(L, uid): return [n for n in L if (':' + uid) in n['k']]
    def painel(g, aberto=True):
        if g.evaluate("document.getElementById('notifPanel').hidden") == aberto: g.evaluate("document.getElementById('btnNotif').click()"); g.wait_for_timeout(250)
    def fecha(g): g.evaluate("CA.closeLayers()"); g.wait_for_timeout(350)
    def botao(g, uid, act): painel(g); g.click(f'#notifPanel [data-nkey*=":{uid}"] [data-nact="{act}"]'); g.wait_for_selector('.modal'); g.wait_for_timeout(250)
    def reg(g, uid): return g.evaluate("async (u) => { const d = await CA.fresh(); return d.crm.find(x => x._uid === u) }", uid)
    def salvar(g): g.click('.modal #bOk'); g.wait_for_function("() => { const m = document.getElementById('modal'), e = m.querySelector('.form-err'), k = m.querySelector('#bOk'); return m.hidden || (e && !e.hidden && !k.disabled) }", timeout=15000); g.wait_for_timeout(300)
    pc = abrir(); cel = abrir(412, 915, True)
    # base só com o que interessa ao teste (a base fictícia tem prazos próprios em outras datas)
    limpa = pc.evaluate("() => ['crm','schedules','deadlines','portals','services','recurringClients','notificationReads'].flatMap(ds => (CA.S.data[ds]||[]).map(r => ({type:'delete',dataset:ds,uid:r._uid})))")
    original = pc.evaluate("() => ['crm','schedules','deadlines','portals','services','recurringClients'].flatMap(ds => (CA.S.data[ds]||[]).map(r => ({type:'upsert',dataset:ds,uid:r._uid,record:r})))")
    pc.evaluate(GRAVAR, limpa)

    # nenhuma pendência
    chk('base sem pendências: central vazia', pc.evaluate(LER) == [], pc.evaluate(LER)[:2])
    painel(pc); t = pc.inner_text('#notifPanel'); chk('base sem pendências: mensagem própria e sino sem número', 'Nenhuma notificação no momento' in t and pc.evaluate("document.getElementById('notifCount').hidden")); painel(pc, False)

    # 1) o exemplo do pedido, pelo formulário: registrado em 24/12, retorno em 28/12
    pc.evaluate("CA.action('newLead')"); pc.wait_for_selector('#lN'); pc.fill('#lN', 'Contato Fictício Exemplo'); pc.fill('#lT', '11980010009'); pc.fill('#lS', 'TCC'); pc.fill('#lF', '2026-12-28'); pc.fill('#lM', 'Enviar proposta revisada'); salvar(pc)
    ex = pc.evaluate("() => CA.S.data.crm.find(x => x.Nome === 'Contato Fictício Exemplo')"); u = ex and ex['_uid']
    chk('cadastro com retorno futuro: gravado com data e motivo', ex and ex['Próximo follow-up'] == '2026-12-28' and ex['Motivo do retorno'] == 'Enviar proposta revisada', ex)
    for d in ('2026-12-24', '2026-12-26', '2026-12-27'): chk(f'{d}: retorno de 28/12 ainda não aparece', not de(em(pc, q(d)), u))
    em(pc, q('2026-12-27', 23, 59)); chk('27/12 23:59: ainda não', not de(pc.evaluate(LER), u))
    L = de(em(pc, q('2026-12-28', 0, 0)), u); chk('28/12 00:00: aparece sozinho, uma única vez', len(L) == 1 and L[0]['dias'] == 0 and L[0]['mod'] == 'crm', L)
    pc.evaluate("CA.sincronizarSino()"); chk('contador do sino: 1', pc.inner_text('#notifCount') == '1')
    painel(pc); t = pc.inner_text('#notifPanel .nc'); chk('cartão: nome, motivo, situação, prazo e origem', all(x in t for x in ('Contato Fictício Exemplo', 'Enviar proposta revisada', 'Novo contato', '28/12/2026', 'Hoje')) and 'CRM' in t.upper(), t)
    # 2) lida continua pendente
    pc.click('#notifPanel [data-nlidas]'); pc.wait_for_timeout(300)
    chk('lida: sai do contador e continua na lista', pc.evaluate("document.getElementById('notifCount').hidden") and len(de(pc.evaluate(LER), u)) == 1)
    pc.wait_for_function("() => !CA.S.busy && (CA.S.data.notificationReads||[]).length === 1", timeout=10000)
    L = de(em(pc, q('2026-12-29')), u); pc.evaluate("CA.sincronizarSino()")
    chk('29/12: não realizado fica atrasado há 1 dia e volta como não lido', len(L) == 1 and L[0]['dias'] == -1 and pc.inner_text('#notifCount') == '1', L)
    painel(pc, False); painel(pc); chk('29/12: cartão vermelho na seção "Em atraso"', pc.evaluate("document.querySelector('#notifPanel .nc').classList.contains('late') && /em atraso/i.test(document.querySelector('#notifPanel .nt-sec').innerText)")); painel(pc, False)
    # 3) reagendar depois do vencimento
    antes = reg(pc, u); botao(pc, u, 'leadRe'); salvar(pc); chk('reagendar sem data: recusa com aviso', 'nova data' in pc.inner_text('.modal .form-err').lower())
    pc.fill('#rD', '2026-12-20'); salvar(pc); chk('reagendar para o passado: recusado', 'anterior' in pc.inner_text('.modal .form-err'))
    pc.fill('#rD', '2027-01-02'); salvar(pc); r = reg(pc, u)
    chk('reagendado após vencer: prazo novo substitui o antigo', r['Próximo follow-up'] == '2027-01-02' and not de(pc.evaluate(LER), u))
    chk('histórico guarda o prazo anterior', len(r['Histórico de retornos']) == 1 and r['Histórico de retornos'][0]['prazo'] == '2026-12-28' and r['Histórico de retornos'][0]['resultado'] == 'Reagendado', r.get('Histórico de retornos'))
    chk('reagendar não muda etapa nem outros campos', all(r.get(k) == antes.get(k) for k in ('Status comercial', 'Etapa do funil', 'Nome', 'Valor potencial', 'Data de fechamento', '_clientId')))
    # virada de mês e ano
    chk('31/12 e 01/01: ainda não', not de(em(pc, q('2026-12-31', 23, 59)), u) and not de(em(pc, q('2027-01-01')), u))
    chk('02/01/2027: aparece como hoje', [n['dias'] for n in de(em(pc, q('2027-01-02')), u)] == [0]); chk('01/02/2027: 30 dias de atraso', [n['dias'] for n in de(em(pc, q('2027-02-01')), u)] == [-30])
    # 4) reagendar antes do vencimento, pela ficha
    pc.clock.set_system_time(q('2026-12-30')); pc.evaluate("u => CA.action('lead', Object.assign(document.createElement('i'), {getAttribute: () => u}))", u); pc.wait_for_selector('#lF')
    chk('ficha mostra os retornos anteriores', 'Retornos anteriores (1)' in pc.inner_text('.modal')); pc.fill('#lF', '2027-01-05'); salvar(pc)
    chk('reagendado antes do vencimento: vale só a data nova', not de(em(pc, q('2027-01-02')), u) and len(de(em(pc, q('2027-01-05')), u)) == 1)
    # 5) dois aparelhos: o outro recebe sozinho; retorno já tratado não é tratado duas vezes
    cel.clock.set_system_time(q('2027-01-05')); cel.evaluate("CA.pull(false)"); cel.wait_for_function("u => CA.notificacoes().some(n => n.k.includes(u))", arg=u, timeout=70000); chk('segundo aparelho recebe o aviso', True)
    botao(cel, u, 'leadOk'); botao(pc, u, 'leadOk'); pc.fill('#rN', 'Cliente pediu novo prazo'); salvar(pc); r = reg(pc, u)
    chk('concluir: sai da central e fica no histórico', r['Próximo follow-up'] == '' and not de(pc.evaluate(LER), u) and r['Histórico de retornos'][-1]['resultado'] == 'Concluído' and r['Histórico de retornos'][-1]['nota'] == 'Cliente pediu novo prazo')
    chk('concluir não converte nem muda a etapa', r['Status comercial'] == antes['Status comercial'] and r.get('Etapa do funil') == antes.get('Etapa do funil') and not r.get('_clientId') and not r.get('Data de fechamento'))
    salvar(cel); chk('outro aparelho com a janela aberta: avisa que já foi alterado', 'outro aparelho' in cel.inner_text('.modal .form-err')); chk('sem gravação repetida no histórico', len(reg(pc, u)['Histórico de retornos']) == len(r['Histórico de retornos'])); fecha(cel)
    # 6) concluir já marcando o próximo
    pc.evaluate(GRAVAR, [lead('crm-t-2', '2027-01-05')]); botao(pc, 'crm-t-2', 'leadOk'); pc.click('.modal [data-rd="2027-01-08"]'); pc.fill('#rM', 'Confirmar pagamento'); salvar(pc); r = reg(pc, 'crm-t-2')
    chk('concluir com próximo retorno: conclui e agenda', r['Próximo follow-up'] == '2027-01-08' and r['Motivo do retorno'] == 'Confirmar pagamento' and r['Histórico de retornos'][0]['resultado'] == 'Concluído')
    # 7) conversão, perda e exclusão
    pc.evaluate(GRAVAR, [lead('crm-t-3', '2027-01-04'), lead('crm-t-4', '2027-01-04', 'Convertido/Fechado'), lead('crm-t-5', '2027-01-04', 'Perdido'), lead('crm-t-6', '', 'Aguardando retorno'), lead('crm-t-7', '2027-01-04', '', **{'Etapa do funil': 'Fechado'})]); L = pc.evaluate(LER)
    chk('só negociação aberta com data avisa', len(de(L, 'crm-t-3')) == 1 and not any(de(L, 'crm-t-' + x) for x in '4567'), L)
    botao(pc, 'crm-t-3', 'lead'); pc.select_option('#lSt', 'Convertido/Fechado'); pc.wait_for_timeout(100); chk('etapa fechada esconde data e motivo do retorno', pc.is_hidden('#lF') and pc.is_hidden('#lM')); salvar(pc); fecha(pc)
    r = reg(pc, 'crm-t-3'); chk('convertido em cliente: aviso sai e o retorno vai para o histórico', not de(pc.evaluate(LER), 'crm-t-3') and r['Próximo follow-up'] == '' and r['Histórico de retornos'][0]['resultado'] == 'Negociação encerrada')
    pc.evaluate(GRAVAR, [lead('crm-t-8', '2027-01-05')]); a = len(de(pc.evaluate(LER), 'crm-t-8')); pc.evaluate(GRAVAR, [rm('crm', 'crm-t-8')]); chk('contato excluído: aviso some', a == 1 and not de(pc.evaluate(LER), 'crm-t-8'))
    # 8) agenda: antecedência, horário, alteração, cancelamento
    ag = lambda **k: up('schedules', 'sch-t-1', **{'ID': 'AG-901', 'Tipo': 'Reunião', 'Cliente/Aluno': 'Aluno Fictício Agenda', 'Descrição': 'Reunião de orientação', 'Data agendada': '2027-01-07', 'Horário': '14:00', 'Status': 'Pendente', 'Situação do agendamento': 'Pendente', **k})
    pc.evaluate(GRAVAR, [ag()]); chk('agendamento aparece 2 dias antes', [n['dias'] for n in de(pc.evaluate(LER), 'sch-t-1')] == [2]); chk('3 dias antes não', not de(em(pc, q('2027-01-04')), 'sch-t-1'))
    pc.clock.set_system_time(q('2027-01-07', 13)); painel(pc, False); painel(pc); t = pc.inner_text('[data-nkey*="sch-t-1"]'); chk('no dia, antes da hora: "Vence hoje · 14:00"', 'Vence hoje · 14:00' in t, t); painel(pc, False)
    pc.clock.set_system_time(q('2027-01-07', 15)); painel(pc); t = pc.inner_text('[data-nkey*="sch-t-1"]'); chk('depois da hora: "Era hoje às 14:00", ainda sem atraso', 'Era hoje às 14:00' in t and not pc.evaluate("document.querySelector('[data-nkey*=\"sch-t-1\"]').classList.contains('late')"), t); painel(pc, False)
    pc.evaluate(GRAVAR, [ag(**{'Data agendada': '2027-01-09'})]); L = de(pc.evaluate(LER), 'sch-t-1'); chk('data alterada: aviso acompanha', len(L) == 1 and L[0]['data'] == '2027-01-09')
    botao(pc, 'sch-t-1', 'sch'); pc.click('.modal #bCa'); chk('cancelar pede confirmação', pc.inner_text('.modal #bCa') == 'Confirmar cancelamento'); pc.click('.modal #bCa'); pc.wait_for_selector('.modal', state='hidden', timeout=10000)
    chk('agendamento cancelado: aviso sai, registro fica', not de(pc.evaluate(LER), 'sch-t-1') and pc.evaluate("CA.S.data.schedules.find(x => x._uid === 'sch-t-1').Status") == 'Cancelado')
    pc.evaluate("location.hash='#/agenda/agendamentos'"); pc.wait_for_timeout(700); chk('tela de agendamentos mostra "Cancelado"', 'Cancelado' in pc.evaluate("document.getElementById('view').textContent"))
    # 9) financeiro e serviços
    cli = pc.evaluate("() => CA.M().clients[0]"); cid = cli['id']; pc.clock.set_system_time(q('2027-01-08'))
    men = lambda **k: up('recurringClients', 'rc-t-1', **{'ID Cliente': cid, '_clientId': cid, 'Cliente': cli['nome'], 'Status': 'Ativo', 'Valor Mensal': 100, 'Dia Vencimento': 10, 'Próximo Vencimento': '2027-01-10', **k})
    sv = lambda **k: up('services', 'sv-t-1', **{'ID Serviço': 'SV-901', '_clientId': cid, 'Cliente': cli['nome'], 'Serviço/Projeto': 'TCC fictício', 'Valor Total Contratado': 500, 'Total Recebido': 200, 'Saldo a Receber': 300, 'Status Entrega': 'Em produção', 'Data Entrega Prevista': '2027-01-09', 'Data Prevista Próx. Pgto': '2027-01-08', **k})
    pc.evaluate(GRAVAR, [men(), sv()]); L = pc.evaluate(LER); ks = sorted(n['k'] for n in L if n['mod'] in ('fin', 'sv')); chk('mensalidade, entrega e pagamento do serviço entram como avisos distintos', ks == ['mn:rc-t-1:2027-01', 'pg:sv-t-1:2027-01-08', 'sv:sv-t-1'], ks)
    botao(pc, 'rc-t-1', 'payMens'); chk('"Receber" abre o pagamento da mensalidade certa', cli['nome'] in pc.inner_text('.modal') or cli['nome'] in pc.evaluate("[...document.querySelectorAll('.modal input,.modal select')].map(x => x.value + ' ' + (x.selectedOptions ? x.selectedOptions[0].text : '')).join(' ')"), pc.inner_text('.modal')[:200]); fecha(pc)
    botao(pc, 'sv-t-1', 'paySv'); chk('"Receber" abre o recebimento do serviço', pc.is_visible('.modal')); fecha(pc)
    pc.evaluate(GRAVAR, [men(**{'Status': 'Pausado'}), sv(**{'Status Entrega': 'Concluído', 'Saldo a Receber': 0, 'Total Recebido': 500})]); L = pc.evaluate(LER); chk('mensalista pausado e serviço concluído e pago: nada a avisar', not [n for n in L if n['mod'] in ('fin', 'sv')], L)
    # 10) filtro, ordem e duplicados
    pc.evaluate(GRAVAR, [men(), sv(), ag(), lead('crm-t-9', '2027-01-06'), up('portals', 'pt-t-1', **{'_clientId': cid, 'Cliente/Aluno': cli['nome'], 'Instituição': 'Faculdade Fictícia', 'Status do acompanhamento': 'Ativo', 'Situação constatada': 'em_dia', 'Próxima conferência': '2027-01-08', 'Eventos': [], 'Histórico': []})])
    L = pc.evaluate(LER); chk('cinco módulos na mesma central', {n['mod'] for n in L} == {'crm', 'ag', 'fin', 'sv', 'pt'}, L); chk('sem chave repetida', len({n['k'] for n in L}) == len(L)); chk('ordenada do mais atrasado ao mais distante', [n['dias'] for n in L] == sorted(n['dias'] for n in L))
    painel(pc, False); painel(pc); s = pc.evaluate("[...document.querySelectorAll('#notifPanel .nt-sec span')].map(x => x.textContent)"); chk('seções: Em atraso, Hoje, Próximos', s == ['Em atraso', 'Hoje', 'Próximos'], s)
    if FOTOS: pc.screenshot(path=FOTOS + '/central_pc.png')
    pc.click('#notifPanel [data-nfil="crm"]'); chk('filtro mostra só o CRM', pc.evaluate("[...document.querySelectorAll('#notifPanel .nc')].every(x => /^crm:/.test(x.dataset.nkey)) && !!document.querySelector('#notifPanel .nc')"))
    n1 = pc.evaluate("CA.notificacoesNaoLidas().length"); c1 = pc.evaluate("document.querySelectorAll('#notifPanel .nc.nova').length"); pc.click('#notifPanel [data-nlidas]'); pc.wait_for_timeout(200); chk('marcar todas com filtro: só as do filtro', pc.evaluate("CA.notificacoesNaoLidas().length") == n1 - c1); painel(pc, False)
    pc.wait_for_function("() => !CA.S.busy", timeout=10000); pc.wait_for_timeout(600)
    # um módulo com erro não derruba a central
    pc.evaluate("() => { CA.fontesNotif.push({mod: 'x', nome: 'X', itens: () => { throw new Error('falha simulada') }}) }"); pc.evaluate(GRAVAR, [lead('crm-t-a', '2027-01-08')]); chk('fonte com erro não derruba as outras', len(pc.evaluate(LER)) >= len(L)); pc.evaluate("() => { CA.fontesNotif.pop() }")
    # tocar em Concluir marca como lida; as duas gravações não podem se atropelar
    pc.evaluate(GRAVAR, [lead('crm-t-b', '2027-01-08')]); painel(pc, False); painel(pc); pc.evaluate("() => { document.querySelector('#notifPanel [data-nkey*=\":crm-t-b\"] [data-nact=\"leadOk\"]').click(); document.querySelector('#bOk').click() }"); pc.wait_for_function("() => document.getElementById('modal').hidden || !document.querySelector('#modal .form-err').hidden", timeout=15000)
    chk('concluir no mesmo instante da marcação de lida: grava de primeira', pc.evaluate("document.getElementById('modal').hidden") and not de(pc.evaluate(LER), 'crm-t-b'), pc.evaluate("document.querySelector('#modal .form-err')?.textContent")); pc.wait_for_timeout(1500)
    # 11) queda da conexão ao concluir
    pc.evaluate("() => { window.__m = CA.api.mutate; CA.api.mutate = () => Promise.reject(new TypeError('Failed to fetch')) }"); botao(pc, 'crm-t-a', 'leadOk'); salvar(pc)
    chk('sem conexão: mostra erro, não fecha e não finge que concluiu', pc.is_visible('.modal .form-err') and 'gravação anterior' not in pc.inner_text('.modal .form-err') and len(de(pc.evaluate(LER), 'crm-t-a')) == 1)
    pc.evaluate("() => { CA.api.mutate = window.__m }"); salvar(pc); chk('conexão voltou: conclui na segunda tentativa', not de(pc.evaluate(LER), 'crm-t-a') and len(reg(pc, 'crm-t-a')['Histórico de retornos']) == 1, [pc.evaluate("document.querySelector('#modal .form-err')?.textContent"), pc.evaluate('document.getElementById("modal").hidden'), de(pc.evaluate(LER), 'crm-t-a'), reg(pc, 'crm-t-a').get('Histórico de retornos')])
    # 12) aparelho em outro fuso segue o dia de Brasília
    fora = abrir(tz='Asia/Tokyo', t=q('2027-01-05', 20)); chk('aparelho em outro fuso: vale o dia de Brasília', not de(fora.evaluate(LER), 'crm-t-9') and [n['dias'] for n in de(em(fora, q('2027-01-06', 8)), 'crm-t-9')] == [0]); fora.context.close()
    # 13) celular e temas
    for w, h in ((360, 740), (390, 844), (412, 915), (768, 1024)):
        for tema in ('light', 'dark'):
            g = abrir(w, h, True, q('2027-01-08'), tema); painel(g); g.wait_for_timeout(250)
            v = g.evaluate("""() => { const P = document.getElementById('notifPanel').getBoundingClientRect(), o = []; document.querySelectorAll('#notifPanel .nc, #notifPanel .nc button, #notifPanel .nt-pill, #notifPanel .nt-rd-b').forEach(e => { const r = e.getBoundingClientRect(); if (r.left < P.left - .5 || r.right > P.right + .5) o.push(e.className) }); return {fora: o, rola: document.documentElement.scrollWidth > innerWidth, dentro: P.left >= 0 && P.right <= innerWidth && P.bottom <= innerHeight, alvo: Math.min(...[...document.querySelectorAll('#notifPanel .nc-act button')].map(x => x.getBoundingClientRect().height))} }""")
            chk(f'{w}px {tema}: painel inteiro na tela, nada cortado', not v['fora'] and not v['rola'] and v['dentro'], v)
            if FOTOS and w in (412, 360): g.screenshot(path=f'{FOTOS}/central_{w}_{tema}.png')
            if w == 412:
                g.click('#notifPanel [data-nact="leadRe"]'); g.wait_for_selector('.modal'); g.wait_for_timeout(400); chk(f'{w}px {tema}: janela de reagendar cabe na largura', g.evaluate("document.querySelector('.modal').scrollWidth <= innerWidth && [...document.querySelectorAll('.modal button,.modal input')].every(e => { const r = e.getBoundingClientRect(); return !r.width || r.right <= innerWidth + .5 })"))
                if FOTOS: g.screenshot(path=f'{FOTOS}/reagendar_{tema}.png')
            g.context.close()
    # 14) grande volume
    pc.evaluate(GRAVAR, [lead(f'crm-v-{i:04d}', '2027-01-0%d' % (1 + i % 8)) for i in range(3000)])
    ms = pc.evaluate("() => { const t = performance.now(); CA.S.revision; CA.invalidate && CA.invalidate(); const n = CA.notificacoes().length; return [n, performance.now() - t] }"); chk('3 mil retornos pendentes: lista em menos de 400 ms', ms[0] > 3000 and ms[1] < 400, ms)
    painel(pc, False); t = pc.evaluate("() => { const t = performance.now(); document.getElementById('btnNotif').click(); document.getElementById('notifPanel').offsetHeight; return performance.now() - t }"); chk('3 mil: painel abre em menos de 400 ms', t < 400, t); print(f'       lista {ms[1]:.0f} ms, painel {t:.0f} ms')
    chk('3 mil: mostra 100 e oferece o restante; sino 99+', pc.evaluate("document.querySelectorAll('#notifPanel .nc').length") == 100 and pc.inner_text('#notifCount') == '99+'); pc.click('[data-nmais]'); chk('mostrar mais: 200', pc.evaluate("document.querySelectorAll('#notifPanel .nc').length") == 200)
    # devolve a base fictícia como estava, para os testes seguintes
    pc.evaluate("() => CA.closeLayers()"); pc.wait_for_function("() => !CA.S.busy", timeout=10000)
    pc.evaluate(GRAVAR, pc.evaluate("() => ['crm','schedules','deadlines','portals','services','recurringClients','notificationReads'].flatMap(ds => (CA.S.data[ds]||[]).map(r => ({type:'delete',dataset:ds,uid:r._uid})))") + original)
    chk('base de teste devolvida como estava', pc.evaluate("() => ['crm','schedules','deadlines','portals','services','recurringClients'].reduce((t, ds) => t + CA.S.data[ds].length, 0)") == len(original))
    chk('sem erros de JavaScript', not erros, erros[:3]); b.close()
print(f'{ok} de {ok + falhas} verificações passaram.'); raise SystemExit(1 if falhas else 0)
