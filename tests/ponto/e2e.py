"""Validação ponta a ponta do Ponto e Horas no ambiente de desenvolvimento (dados fictícios, banco local).
Pré-requisitos: banco recriado (ambiente.sql + migração) e servidor-dev.js rodando em http://127.0.0.1:8099.
Rodar: python3 tests/ponto/e2e.py [pasta_para_prints]"""
import json, sys, time, urllib.request
from playwright.sync_api import sync_playwright

URL = 'http://127.0.0.1:8099/'
PRINTS = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
UID = '11111111-1111-1111-1111-111111111111'
resultados = []


def ok(cond, nome):
    resultados.append((bool(cond), nome))
    print(('ok   ' if cond else 'FALHA ') + nome, flush=True)


def sql(q, params=None):
    req = urllib.request.Request(URL + '__teste/sql', data=json.dumps({'sql': q, 'params': params or []}).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(req).read())['rows']


def rede(modo):
    urllib.request.urlopen(URL + '__teste/rede?modo=' + modo).read()


def dur(ms):  # mesmo formato do motor: 1h35, 2h, 35min
    m = round(ms / 60000); h, r = divmod(m, 60)
    return f'{r}min' if not h else f'{h}h' + (f'{r:02d}' if r else '')


def abertas():
    return sql("select id from ponto.jornada where fim is null and excluida_em is null")


def blocos(jid):
    return sql("select tipo, vinculo, ref_uid, tipo_nome, atividade, inicio, fim from ponto.bloco where jornada_id = $1 order by inicio", [jid])


def entrar(pg):
    pg.goto(URL)
    pg.fill('#lgEmail', 'teste@exemplo.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
    pg.wait_for_selector('#app:not([hidden])')
    pg.wait_for_function("window.CA && CA.PontoEstado && CA.PontoEstado.dados")


def esperar_salvo(pg):
    pg.wait_for_function("!CA.PontoEstado.enviando && !CA.PontoEstado.pend", timeout=10000)


def salvar_editor(pg):
    pg.click('#ptOk'); pg.wait_for_selector('#modal', state='hidden', timeout=10000); esperar_salvo(pg)


def tocar(pg, sel):  # rola até o centro antes de tocar (a barra inferior do celular fica por cima da borda da tela)
    pg.locator(sel).first.evaluate("e => e.scrollIntoView({ block: 'center' })"); pg.click(sel)


def classif_modal(pg, busca=None, opcao=None, atividade=None, outro=None):
    pg.wait_for_selector('#modal:not([hidden]) #ptOl')
    if busca is not None:
        pg.fill('#ptQ', busca); pg.wait_for_timeout(300)
    if opcao:
        pg.locator('#ptOl .pnt-opt', has_text=opcao).first.click()
    if outro:
        pg.fill('#ptOutro', outro)
    if atividade:
        pg.locator('#ptCh .pnt-chip', has_text=atividade).first.click()


with sync_playwright() as p:
    nav = p.chromium.launch()
    desk = nav.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='America/Sao_Paulo', locale='pt-BR')
    pg = desk.new_page()
    erros = []
    pg.on('pageerror', lambda e: erros.append(str(e)))
    entrar(pg)

    # 1. Dispensar o card não inicia a contagem e mantém o botão acessível
    ok(pg.is_visible('#ptDock .pnt-card.ask'), '1. card "Vai começar a trabalhar agora?" na tela inicial')
    pg.click('#ptDock [data-pt=dispensar]'); pg.wait_for_timeout(300)
    ok(not pg.is_visible('#ptDock .pnt-card.ask') and len(sql("select 1 from ponto.jornada")) == 0, '1. "Agora não" não cria ponto')
    ok(pg.is_visible('#ptPill') and 'Bater ponto' in pg.inner_text('#ptPill'), '1. botão "Bater ponto" continua acessível no topo')
    pg.reload(); pg.wait_for_function("CA.PontoEstado && CA.PontoEstado.dados")
    ok(not pg.is_visible('#ptDock .pnt-card.ask'), '1. card dispensado não volta no mesmo dia')

    # 2. Iniciar e encerrar sem classificar
    pg.click('#ptPill')
    pg.wait_for_selector('#modal:not([hidden]) #ptOl')
    ok('sem classificar' in pg.inner_text('#ptOk'), '2. um toque no topo já abre a escolha do trabalho')
    pg.click('#ptOk'); esperar_salvo(pg)
    a = abertas()
    ok(len(a) == 1 and blocos(a[0]['id'])[0]['vinculo'] is None and blocos(a[0]['id'])[0]['atividade'] is None, '2. ponto iniciado sem classificação')
    ok(pg.locator('.toast', has_text='Ponto iniciado às').count() > 0, '2. confirmação só depois do servidor ("Ponto iniciado às…")')
    pg.screenshot(path=f'{PRINTS}/02-ponto-aberto-desktop.png')
    pg.wait_for_timeout(1500)
    pg.click('#ptPill'); pg.click('#ptDock [data-pt=encerrar]'); pg.click('#cfYes'); esperar_salvo(pg)
    j1 = sql("select id, fim from ponto.jornada order by criada_em limit 1")[0]
    ok(j1['fim'] is not None and len(abertas()) == 0, '2. ponto encerrado sem classificar')

    # 3. Iniciar classificado, trocar serviço, pausar e retomar
    pg.evaluate("""() => CA.commit([{ type: 'upsert', dataset: 'services', uid: 'sv-slides', record: { _uid: 'sv-slides', 'ID Serviço': 'SV-940', _clientId: 'CR-901', Cliente: 'Aluno Fictício Um', 'Serviço/Projeto': 'Slides', 'Valor Total Contratado': '150', 'Status Entrega': 'Em produção', 'Data Contratação': '2026-12-06' } }], 'teste-slides')""")
    pg.click('#ptPill')
    classif_modal(pg, opcao='TCC'); ok(pg.inner_text('#ptOk') == 'Começar', '3. escolher o serviço já basta para começar'); pg.click('#ptOk'); esperar_salvo(pg)
    jid = abertas()[0]['id']
    pg.wait_for_timeout(1200)
    pg.click('#ptPill'); pg.click('#ptDock [data-pt=trocarServ]')
    classif_modal(pg, opcao='Slides', atividade='Revisão'); pg.click('#ptOk'); esperar_salvo(pg)
    pg.wait_for_timeout(1200)
    pg.click('#ptPill'); pg.click('#ptDock [data-pt=pausar]'); esperar_salvo(pg)
    pg.wait_for_timeout(1200)
    pg.click('#ptPill'); pg.click('#ptDock [data-pt=retomar]'); esperar_salvo(pg)
    bs = blocos(jid)
    ok([b['tipo'] for b in bs] == ['trabalho', 'trabalho', 'pausa', 'trabalho'], '3. sequência trabalho → troca → pausa → retomada')
    ok(bs[0]['tipo_nome'] == 'TCC' and bs[1]['tipo_nome'] == 'Slides' and bs[3]['tipo_nome'] == 'Slides' and bs[3]['atividade'] == 'revisao', '3. retomar mantém o serviço e a atividade escolhidos na troca')
    ok(all(bs[i]['fim'] == bs[i + 1]['inicio'] for i in range(3)), '3. cada trecho termina no mesmo instante em que o próximo começa (sem minuto em dobro)')
    pg.click('#ptPill'); pg.click('#ptDock [data-pt=trocarServ]')
    classif_modal(pg, atividade='Atendimento pelo WhatsApp'); pg.click('#ptOk'); esperar_salvo(pg)
    bs = blocos(jid)
    ok(bs[-1]['atividade'] == 'whatsapp' and bs[-1]['tipo_nome'] == 'Slides', '3. trocar só a atividade mantém o serviço')

    # 4. Trabalho novo lançado no portal aparece sem recadastro
    pg.evaluate("""() => CA.commit([{ type: 'upsert', dataset: 'services', uid: 'sv-novo', record: { _uid: 'sv-novo', 'ID Serviço': 'SV-950', _clientId: 'CR-902', Cliente: 'Aluno Fictício Dois', 'Serviço/Projeto': 'Artigo científico', 'Valor Total Contratado': '400', 'Status Entrega': 'Em produção', 'Data Contratação': '2026-12-06' } }], 'teste-novo-servico')""")
    pg.click('#ptPill'); pg.click('#ptDock [data-pt=trocarServ]')
    pg.wait_for_selector('#modal:not([hidden]) #ptOl')
    ok(pg.locator('#ptOl .pnt-opt', has_text='Artigo científico').count() == 1, '4. serviço recém-lançado aparece no seletor sem recadastro')
    classif_modal(pg, opcao='Artigo científico'); pg.click('#ptOk'); esperar_salvo(pg)
    ok(blocos(jid)[-1]['ref_uid'] == 'sv-novo', '4. tempo registrado no serviço novo, com cliente e tipo dele')

    # 5. Ajuste em trabalho já entregue (pesquisa por entregues)
    pg.click('#ptPill'); pg.click('#ptDock [data-pt=trocarServ]')
    pg.wait_for_selector('#modal:not([hidden]) #ptOl')
    ok(pg.locator('#ptOl .pnt-opt', has_text='SV-902').count() == 0, '5. entregues não aparecem entre os trabalhos em aberto')
    classif_modal(pg, atividade='Ajuste após entrega'); classif_modal(pg, opcao='SV-902'); pg.click('#ptOk'); esperar_salvo(pg)
    ok(blocos(jid)[-1]['ref_uid'] == 'sv2' and blocos(jid)[-1]['atividade'] == 'ajustes', '5. ajuste registrado no mesmo trabalho entregue')
    pg.wait_for_timeout(1500)

    # 6. Falha de conexão: comando não aparece como salvo; tentar de novo não duplica
    rede('perder-resposta')
    pg.click('#ptPill'); pg.click('#ptDock [data-pt=pausar]')
    pg.wait_for_function("CA.PontoEstado.falhou === true", timeout=15000)
    ok(pg.is_visible('#ptDock .pnt-pend') and 'ainda não foi confirmado' in pg.inner_text('#ptDock'), '6. sem resposta do servidor: aparece como não confirmado')
    pg.screenshot(path=f'{PRINTS}/06-falha-conexao.png')
    rede('ok')
    pg.click('#ptDock [data-pt=retry]'); esperar_salvo(pg)
    ok(len(sql("select 1 from ponto.bloco where jornada_id = $1 and tipo = 'pausa'", [jid])) == 2, '6. tentar de novo não grava a pausa duas vezes')
    pg.wait_for_timeout(1000)
    pg.click('#ptPill'); pg.click('#ptDock [data-pt=retomar]'); esperar_salvo(pg)

    # 7. Bloqueio por inatividade não encerra o ponto; fechar a aba e retomar pelo celular
    pg.evaluate("(() => { const real = Date.now; Date.now = () => real() + 121 * 60 * 1000; })()")  # 121 minutos parado
    pg.wait_for_selector('#login:not([hidden])', timeout=5000)
    ok(pg.is_visible('#login') and not pg.is_visible('#ptPill'), '7. inatividade bloqueia a tela e esconde o ponto')
    ok(len(abertas()) == 1 and abertas()[0]['id'] == jid, '7. o ponto continua aberto no servidor')
    pg.close()
    cel = nav.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, timezone_id='America/Sao_Paulo', locale='pt-BR')
    pm = cel.new_page(); pm.on('pageerror', lambda e: erros.append(str(e)))
    entrar(pm)
    ok(pm.evaluate("CA.PontoEstado.dados.aberta && CA.PontoEstado.dados.aberta.id") == jid, '7. no celular, a mesma sessão é recuperada')
    ok(pm.is_visible('#ptPill.on') and not pm.is_visible('#ptDock .pnt-card'), '7. no celular o ponto aberto fica só no botão compacto do topo, sem cartão na tela')
    pm.screenshot(path=f'{PRINTS}/07-celular-mesma-sessao.png')

    # 8. Sessão duplicada: computador com a tela desatualizada tenta bater ponto de novo
    desk2 = nav.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='America/Sao_Paulo', locale='pt-BR')
    pd = desk2.new_page(); pd.on('pageerror', lambda e: erros.append(str(e)))
    entrar(pd)
    pd.evaluate("CA.PontoEstado.dados.aberta = null; CA.pontoAtualizar()")  # simula a tela antiga, antes de saber do celular
    pd.click('#ptPill'); pd.wait_for_selector('#modal:not([hidden]) #ptOl'); pd.click('#ptOk'); esperar_salvo(pd)
    ok(len(abertas()) == 1 and pd.evaluate("CA.PontoEstado.dados.aberta.id") == jid, '8. não cria segunda sessão; mostra a que já estava aberta')
    ok(pd.locator('.toast', has_text='Já havia um ponto aberto').count() > 0, '8. aviso de ponto já aberto em outro aparelho')
    pd.click('#ptPill'); pd.click('#ptDock [data-pt=encerrar]'); pd.click('#cfYes'); esperar_salvo(pd)
    pm.wait_for_timeout(300); pm.evaluate("CA.carregarPonto(true)"); pm.wait_for_function("!CA.PontoEstado.dados.aberta")
    ok(not pm.is_visible('#ptPill.on') and not pm.is_visible('#ptDock .pnt-st'), '8. celular reflete o encerramento feito no computador')
    desk2.close()

    # 9. Ponto esquecido aberto até o dia seguinte: pendente até confirmar o horário real
    sql("""insert into ponto.jornada (id, user_id, inicio) values ('aaaaaaaa-0000-0000-0000-000000000009', $1, (date_trunc('day', now() at time zone 'America/Sao_Paulo') - interval '4 hours') at time zone 'America/Sao_Paulo')""", [UID])
    sql("""insert into ponto.bloco (jornada_id, tipo, inicio, vinculo, atividade) values ('aaaaaaaa-0000-0000-0000-000000000009', 'trabalho', (date_trunc('day', now() at time zone 'America/Sao_Paulo') - interval '4 hours') at time zone 'America/Sao_Paulo', 'sem', 'gestao')""")
    pm.evaluate("CA.carregarPonto(true)"); pm.wait_for_function("CA.PontoEstado.dados.aberta")
    ok(pm.is_visible('#ptDock [data-pt=encerrarReal]'), '9. ponto aberto desde ontem aparece como pendente')
    pm.screenshot(path=f'{PRINTS}/09-pendente-celular.png')
    pm.click('#ptDock [data-pt=encerrarReal]'); pm.wait_for_selector('#ptFimR')
    ontem = sql("select to_char((date_trunc('day', now() at time zone 'America/Sao_Paulo') - interval '1 day'), 'YYYY-MM-DD') d")[0]['d']
    pm.fill('#ptFimR', ontem + 'T22:00'); pm.click('#ptOk'); esperar_salvo(pm)
    j9 = sql("select fim, conferida_em, (select sum(extract(epoch from fim - inicio)) from ponto.bloco where jornada_id = j.id and tipo = 'trabalho') s from ponto.jornada j where id = 'aaaaaaaa-0000-0000-0000-000000000009'")[0]
    ok(j9['conferida_em'] is not None and float(j9['s']) == 7200, '9. horário real informado (22h): 2h contadas, madrugada fora')

    # 10. Lançar horário esquecido com aviso de sobreposição, e corrigir classificação pelo editor
    pm.goto(URL + '#/ponto/registros'); pm.wait_for_selector('.pnt-tela')
    tocar(pm, '.pnt-tela [data-pt=novo]'); pm.wait_for_selector('#ptRows .pnt-er')
    pm.fill('#ptRows [data-f=ini]', ontem + 'T21:00'); pm.fill('#ptRows [data-f=fim]', ontem + 'T21:30'); pm.wait_for_timeout(200)
    ok('Sobrepõe o ponto de' in pm.inner_text('#ptWarn') and pm.is_disabled('#ptOk'), '10. sobreposição avisada antes de salvar (botão travado)')
    pm.screenshot(path=f'{PRINTS}/10-sobreposicao.png')
    pm.fill('#ptRows [data-f=ini]', '2026-12-01T14:00'); pm.fill('#ptRows [data-f=fim]', '2026-12-01T15:00'); pm.wait_for_timeout(200)
    pm.click('#ptRows [data-cl]'); classif_modal(pm, busca='SV-902', opcao='SV-902'); pm.click('#ptOk2')
    pm.wait_for_selector('#ptRows .pnt-er')
    ok('Slides' in pm.inner_text('#ptRows') and pm.input_value('#ptRows [data-f=ini]') == '2026-12-01T14:00', '10. editor volta da classificação com os horários preservados')
    pm.click('[data-add=trabalho]')
    pm.locator('#ptRows .pnt-er').nth(1).locator('[data-f=ini]').fill('2026-12-02T08:00')
    pm.locator('#ptRows .pnt-er').nth(1).locator('[data-f=fim]').fill('2026-12-02T08:35')
    pm.locator('#ptRows .pnt-er').nth(1).locator('[data-cl]').click()
    classif_modal(pm, atividade='Ajuste após entrega'); classif_modal(pm, busca='SV-902', opcao='SV-902'); pm.click('#ptOk2'); pm.wait_for_selector('#ptRows .pnt-er')
    ok(not pm.is_disabled('#ptOk'), '10. lançamento sem sobreposição liberado')
    salvar_editor(pm)
    man = sql("select id from ponto.jornada where origem = 'manual' and excluida_em is null")
    ok(len(man) == 1, '10. lançamento manual gravado')

    # 11. Corrigir um ponto esquecido: mudar o início do primeiro ponto do dia
    pm.goto(URL + '#/ponto/registros'); pm.wait_for_selector('.pnt-tela')
    j1i = sql("select to_char(inicio at time zone 'America/Sao_Paulo', 'YYYY-MM-DD\"T\"HH24:MI') i, to_char((inicio - interval '25 minutes') at time zone 'America/Sao_Paulo', 'YYYY-MM-DD\"T\"HH24:MI') n from ponto.jornada where id = $1", [j1['id']])[0]
    tocar(pm, f'.pnt-tela [data-pt=editar][data-j="{j1["id"]}"]'); pm.wait_for_selector('#ptRows .pnt-er')
    pm.fill('#ptRows [data-f=ini]', j1i['n']); pm.wait_for_timeout(200)
    salvar_editor(pm)
    novo = sql("select to_char(inicio at time zone 'America/Sao_Paulo', 'YYYY-MM-DD\"T\"HH24:MI') i from ponto.jornada where id = $1", [j1['id']])[0]['i']
    ok(novo == j1i['n'] and len(sql("select 1 from ponto.historico where jornada_id = $1 and acao = 'correcao'", [j1['id']])) == 1, '11. início corrigido e registrado no histórico')

    # 12. Totais batem: relatório mensal x banco; ficha do trabalho x banco
    pm.goto(URL + '#/ponto/fechamento'); pm.wait_for_selector('.pnt-kpis')
    ym = sql("select to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM') m")[0]['m']
    tot = sql("""select coalesce(sum(extract(epoch from (least(b.fim, ((m.ini + interval '1 month') at time zone 'America/Sao_Paulo')) - greatest(b.inicio, m.ini at time zone 'America/Sao_Paulo')))) * 1000, 0) ms
      from ponto.bloco b join ponto.jornada j on j.id = b.jornada_id, (select date_trunc('month', now() at time zone 'America/Sao_Paulo') ini) m
      where b.tipo = 'trabalho' and j.excluida_em is null and b.fim is not null
        and (j.conferida_em is not null or (j.inicio at time zone 'America/Sao_Paulo')::date = ((j.fim - interval '1 millisecond') at time zone 'America/Sao_Paulo')::date)
        and b.inicio < ((m.ini + interval '1 month') at time zone 'America/Sao_Paulo') and b.fim > (m.ini at time zone 'America/Sao_Paulo')""")[0]['ms']
    kpi = pm.locator('.pnt-k').nth(0).locator('.pnt-k-v').inner_text()
    ok(kpi == dur(float(tot)), f'12. horas líquidas do mês: tela {kpi} = banco {dur(float(tot))}')
    rec = 720.0
    por_hora = rec / (float(tot) / 3600000)
    tela_ph = pm.locator('.pnt-k').nth(3).locator('.pnt-k-v').inner_text().replace('\xa0', ' ')
    ok(f'{por_hora:.2f}'.replace('.', ',') in tela_ph, f'12. recebimento por hora: tela {tela_ph.splitlines()[0]} ≈ R$ {por_hora:.2f} (R$ 720,00 do mês ÷ horas)')
    soma = pm.evaluate("""() => { const F = PONTO.fechamento(CA.PontoEstado.dados, '%s', 0, new Date()); return [F.porAtividade, F.porTipo, F.porTrabalho].map(l => l.reduce((t, x) => t + x.ms, 0) - F.ms); }""" % ym)
    ok(all(abs(d) < 1 for d in soma), '12. as três visões repartem o mesmo total')
    ok(pm.locator('.pnt-tab tbody tr').count() == pm.evaluate("PONTO.fechamento(CA.PontoEstado.dados, '%s', 0, new Date()).porTrabalho.length" % ym), '12. uma linha por trabalho na tabela de horas e valor')

    # 12b. Agendamento em aberto: um toque em "Começar" registra execução com o nome dele
    pm.evaluate("""() => CA.commit([{ type: 'upsert', dataset: 'schedules', uid: 'ag-novo', record: { _uid: 'ag-novo', ID: 'AG-901', Tipo: 'Reunião', 'Cliente/Aluno': 'Aluno Fictício Um', 'Descrição': 'Alinhar entrega', 'Data agendada': '2030-01-10', Status: 'Pendente' } }], 'teste-agenda')""")
    pm.goto(URL + '#/ponto/hoje'); pm.wait_for_selector('.pnt-ab')
    linha = pm.locator('.pnt-ab .row', has_text='Alinhar entrega')
    linha.locator('[data-pt=comecar]').evaluate("e => e.scrollIntoView({ block: 'center' })"); linha.locator('[data-pt=comecar]').click(); esperar_salvo(pm)
    b = sql("select vinculo, outro_desc, atividade from ponto.bloco where fim is null")
    ok(len(b) == 1 and b[0]['vinculo'] == 'outro' and b[0]['outro_desc'] == 'Agendamento: Alinhar entrega · Aluno Fictício Um' and b[0]['atividade'] == 'execucao', '12b. agendamento em aberto começa com um toque e fica identificado')
    ok(pm.locator('.pnt-ab .row.agora', has_text='Alinhar entrega').count() == 1, '12b. a lista marca o trabalho que está no ponto')
    pm.screenshot(path=f'{PRINTS}/12-fechamento-celular.png', full_page=True)
    sv2 = sql("select sum(extract(epoch from b.fim - b.inicio)) * 1000 ms from ponto.bloco b join ponto.jornada j on j.id = b.jornada_id where b.ref_uid = 'sv2' and b.tipo = 'trabalho' and j.excluida_em is null")[0]['ms']
    pm.evaluate("CA.action('sv', { getAttribute: () => 'sv2' })"); pm.wait_for_selector('#drawer .pnt-ficha')
    ficha = pm.inner_text('#drawer .pnt-ficha')
    ok(dur(float(sv2)) in ficha, f'12. ficha do trabalho SV-902: {dur(float(sv2))} acumuladas (entrega + ajustes em outro dia)')
    ok('Ajustes após entrega' in ficha and 'Execução' in ficha, '12. ficha mostra as duas etapas')
    ph = 120.0 / (float(sv2) / 3600000)
    ok(f'{ph:.2f}'.replace('.', ',') in ficha.replace('\xa0', ' '), f'12. recebido por hora no trabalho: R$ {ph:.2f} (R$ 120,00 ÷ todas as horas dele)')
    pm.screenshot(path=f'{PRINTS}/12-ficha-trabalho.png')

    ok(not erros, '13. nenhum erro de JavaScript em todo o roteiro' + (': ' + ' | '.join(erros[:3]) if erros else ''))
    nav.close()

falhas = [n for c, n in resultados if not c]
print(f'\n{len(resultados) - len(falhas)} de {len(resultados)} verificações passaram.')
sys.exit(1 if falhas else 0)
