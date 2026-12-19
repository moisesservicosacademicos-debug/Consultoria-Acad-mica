"""Central de notificações: a conferência de portal aparece SÓ no dia marcado (v4.28); os demais avisos mantêm a antecedência.
Simula o relógio de Brasília (dias antes, no dia, depois, virada da meia-noite), reagendamentos pela base e pelo
formulário, sincronização entre dois aparelhos, aparelho em outro fuso e ausência de duplicados.
Uso: servidor de testes ligado (porta 8099), dados fictícios. python3 tests/sistema/notif_conferencia.py"""
import datetime as dt
from playwright.sync_api import sync_playwright

ok = falhas = 0
def chk(nome, cond, extra=''):
    global ok, falhas
    if cond: ok += 1
    else: falhas += 1
    print(('ok   ' if cond else 'FALHA ') + nome, extra if not cond else '')

BR = dt.timezone(dt.timedelta(hours=-3))
D = dt.date(2026, 12, 1)                       # dia fictício da conferência (no passado: o relógio simulado fica atrás do real e a sessão não expira)
def iso(d): return d.isoformat()
def quando(d, h=12, m=0, s=0): return dt.datetime(d.year, d.month, d.day, h, m, s, tzinfo=BR)
U1, U2, U3 = 'teste-notif-pt-1', 'teste-notif-pt-2', 'teste-notif-pt-3'

def portal(uid, prox, eventos=None, nome='Aluno Fictício Conferência'):
    return {'_uid': uid, '_clientId': '', 'Cliente/Aluno': nome, 'Instituição': 'Faculdade Fictícia ' + uid[-1], 'Curso': 'Pedagogia',
            'Endereço do portal': 'https://portal.exemplo.dev/', 'Matrícula': '', 'Antecedência do aviso': 7, 'Status do acompanhamento': 'Ativo',
            'Situação constatada': 'em_dia', 'Última conferência': iso(D - dt.timedelta(days=7)) + 'T10:00', 'Próxima conferência': prox,
            'Recesso': None, 'Eventos': eventos or [], 'Histórico': []}

def prova(data):
    return [{'id': 'ev-notif-prova', 'tipo': 'prova', 'disciplina': 'Didática', 'descricao': '', 'inicio': '', 'fim': '', 'prova': data, 'obs': '',
             'status': 'previsto', 'criado': '2026-11-20T10:00:00.000Z', 'atualizado': '2026-11-20T10:00:00.000Z'}]

GRAVAR = "async (ops) => { await CA.fresh(); await CA.commit(ops, 'teste'); return CA.S.revision; }"
# leitura do que está no sino agora, sem forçar nada (o próprio sistema refaz a lista quando a base ou o dia mudam)
LER = """() => (CA.notificacoes() || []).map(n => ({k: n.k, tipo: n.tipo, titulo: n.titulo, data: n.data, dias: n.dias, conf: !!n.conf, linhas: n.linhas || []}))"""

def portais(L, uid): return [n for n in L if n['k'].startswith('pt:' + uid + ':')]
def confs(L, uid): return [n for n in portais(L, uid) if n['conf']]

with sync_playwright() as p:
    b = p.chromium.launch(); erros = []
    def abrir(tz, **kw):
        c = b.new_context(timezone_id=tz, **kw); pg = c.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.clock.set_system_time(quando(D - dt.timedelta(days=3)))
        pg.goto('http://127.0.0.1:8099/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
        pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden && document.getElementById('splash').hidden", timeout=20000)
        # o relógio simulado pula dias de uma vez; o encerramento por inatividade (correto, mas fora do assunto
        # deste teste) é desligado só nesta janela para a sessão não cair a cada pulo
        pg.evaluate("CA.idle && CA.idle.parar()")
        return pg
    pc = abrir('America/Sao_Paulo', viewport={'width': 1440, 'height': 900})
    cel = abrir('America/Sao_Paulo', viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    def em(pg, t): pg.clock.set_system_time(t); return pg.evaluate(LER)

    # cenário: portal 1 com conferência no dia D; portal 2 com conferência E prova no mesmo dia D;
    # portal 3 com conferência em D+2; e serviços/agendamentos para conferir que a antecedência deles continua
    ops = [{'type': 'upsert', 'dataset': 'portals', 'uid': U1, 'record': portal(U1, iso(D))},
           {'type': 'upsert', 'dataset': 'portals', 'uid': U2, 'record': portal(U2, iso(D), prova(iso(D)))},
           {'type': 'upsert', 'dataset': 'portals', 'uid': U3, 'record': portal(U3, iso(D + dt.timedelta(days=2)))},
           {'type': 'upsert', 'dataset': 'schedules', 'uid': 'teste-notif-ag', 'record': {'_uid': 'teste-notif-ag', 'ID': 'TN-1', 'Tipo': 'Trabalho', 'Cliente/Aluno': 'Aluno Fictício', 'Descrição': 'Relatório de estágio (teste)', 'Data agendada': iso(D + dt.timedelta(days=2)), 'Status': 'Aberto'}},
           {'type': 'upsert', 'dataset': 'deadlines', 'uid': 'teste-notif-dl', 'record': {'_uid': 'teste-notif-dl', 'Cliente/Aluno': 'Aluno Fictício', 'Serviço': 'TCC (teste)', 'Descrição / Etapa': 'Entrega final', 'Prazo previsto': iso(D + dt.timedelta(days=1)), 'Status': 'Em andamento', 'Entrega real': ''}}]
    pc.evaluate(GRAVAR, ops)

    # 1) dias antes: nada de conferência; o resto mantém a antecedência
    for k in (3, 2, 1):
        L = em(pc, quando(D - dt.timedelta(days=k)))
        chk(f'D-{k}: conferência do portal 1 não aparece', not portais(L, U1), str(portais(L, U1)))
        chk(f'D-{k}: conferência do portal 2 não aparece', not confs(L, U2), str(confs(L, U2)))
        if k <= 2: chk(f'D-{k}: prova do portal 2 (evento acadêmico) continua com antecedência', len(portais(L, U2)) == 1 and 'Prova' in portais(L, U2)[0]['titulo'] and not portais(L, U2)[0]['conf'], str(portais(L, U2)))
        else: chk(f'D-{k}: prova do portal 2 ainda fora da janela de 2 dias', not portais(L, U2))
    L = em(pc, quando(D - dt.timedelta(days=1)))
    chk('D-1: entrega de TCC (amanhã+1) continua aparecendo antes', any(n['k'] == 'dl:teste-notif-dl' for n in L))
    chk('D-1: agendamento de D+2 ainda fora da janela (3 dias)', not any(n['k'] == 'sch:teste-notif-ag' for n in L))
    L = em(pc, quando(D))
    chk('D: agendamento de relatório em D+2 aparece 2 dias antes (regra antiga preservada)', any(n['k'] == 'sch:teste-notif-ag' and n['dias'] == 2 for n in L))

    # 2) virada da meia-noite em Brasília, sem nenhuma ação: o sistema troca de dia sozinho
    pc.evaluate("location.hash = '#/painel/visao'"); pc.wait_for_timeout(500)
    em(pc, quando(D - dt.timedelta(days=1), 23, 59, 40)); pc.evaluate("CA.atualizarNotificacoes()")
    chk('23:59 de D-1: sino sem a conferência', not portais(pc.evaluate(LER), U1))
    n0 = pc.evaluate("document.getElementById('notifCount').hidden ? 0 : +document.getElementById('notifCount').textContent")
    pc.clock.set_system_time(quando(D, 0, 0, 20))
    pc.wait_for_timeout(65000)   # a conferência de minuto em minuto do próprio sistema
    pc.evaluate("document.getElementById('btnNotif').click()"); pc.wait_for_timeout(400)
    painel = pc.evaluate("document.getElementById('notifPanel').innerText")
    chk('00:00 de D: a conferência entra no painel sozinha, sem recarregar', 'Conferência programada para hoje' in painel and 'Faculdade Fictícia 1' in painel, painel[:300])
    pc.evaluate("document.getElementById('btnNotif').click()")

    # 3) no dia: um aviso por portal e por data (sem duplicar), conferência junto com a prova do mesmo dia
    L = em(pc, quando(D, 9))
    chk('D: conferência do portal 1 aparece uma única vez', len(portais(L, U1)) == 1 and confs(L, U1) and confs(L, U1)[0]['titulo'] == 'Conferência programada para hoje', str(portais(L, U1)))
    chk('D: portal 2 tem um só aviso com conferência e prova juntas', len(portais(L, U2)) == 1 and confs(L, U2) and any('Prova' in x for x in confs(L, U2)[0]['linhas']), str(portais(L, U2)))
    chk('D: portal 3 (conferência em D+2) ainda não aparece', not portais(L, U3))
    chk('D: nenhuma chave repetida na central', len({n['k'] for n in L}) == len(L))
    chk('D: chave do aviso da prova (D-1) e da conferência (D) é a mesma: o celular não recebe aviso duplicado do mesmo portal/dia', portais(L, U2)[0]['k'] == 'pt:' + U2 + ':' + iso(D))

    # 4) passou o dia sem registrar: continua avisando como atrasada (não some)
    L = em(pc, quando(D + dt.timedelta(days=1), 8))
    chk('D+1 sem registro: conferência segue na central como atrasada', confs(L, U1) and confs(L, U1)[0]['dias'] == -1 and 'atrasada' in confs(L, U1)[0]['titulo'], str(portais(L, U1)))

    # 5) reagendamentos
    em(pc, quando(D, 10))
    pc.evaluate(GRAVAR, [{'type': 'upsert', 'dataset': 'portals', 'uid': U1, 'record': portal(U1, iso(D + dt.timedelta(days=4)))}])
    L = pc.evaluate(LER)
    chk('reagendada de D para D+4: sai da central na hora', not portais(L, U1), str(portais(L, U1)))
    for k in (1, 2, 3):
        chk(f'reagendada: D+{k} sem aviso antecipado', not portais(em(pc, quando(D + dt.timedelta(days=k))), U1))
    chk('reagendada: aparece em D+4', len(confs(em(pc, quando(D + dt.timedelta(days=4))), U1)) == 1)
    em(pc, quando(D, 10))
    pc.evaluate(GRAVAR, [{'type': 'upsert', 'dataset': 'portals', 'uid': U3, 'record': portal(U3, iso(D))}])
    chk('reagendada de D+2 para hoje: entra na central na hora', len(confs(pc.evaluate(LER), U3)) == 1)

    # 6) outro aparelho: o celular recebe o reagendamento pela sincronização automática (sem tocar em nada)
    em(cel, quando(D, 10)); cel.evaluate("CA.fresh()")
    chk('celular: vê a conferência do portal 3 de hoje', len(confs(cel.evaluate(LER), U3)) == 1)
    pc.evaluate(GRAVAR, [{'type': 'upsert', 'dataset': 'portals', 'uid': U3, 'record': portal(U3, iso(D + dt.timedelta(days=1)))}])
    cel.wait_for_function("!(CA.notificacoes()||[]).some(n => n.k.indexOf('pt:" + U3 + ":') === 0)", timeout=70000)
    chk('celular: reagendamento feito no computador some do sino sozinho (sincronização)', True)

    # 7) reagendamento pelo formulário real ("Registrar conferência" com +7 dias)
    em(pc, quando(D, 11)); pc.evaluate(GRAVAR, [{'type': 'upsert', 'dataset': 'portals', 'uid': U1, 'record': portal(U1, iso(D))}])
    pc.evaluate(f"(() => {{ const e = document.createElement('button'); e.setAttribute('data-uid', '{U1}'); CA.action('ptCheck', e); }})()")
    pc.wait_for_selector('#cNx', timeout=5000)
    pc.click('.pt-quick [data-q="7"]')
    nx = pc.input_value('#cNx')
    pc.click('#bOk')
    pc.wait_for_function(f"CA.S.data.portals.some(r => r._uid === '{U1}' && r['Próxima conferência'] === '{nx}')", timeout=10000)
    L = pc.evaluate(LER)
    chk('formulário: conferência registrada sai da central', not portais(L, U1), str(portais(L, U1)))
    chk('formulário: próxima conferência gravada para +7 dias', nx == iso(D + dt.timedelta(days=7)), nx)
    chk('formulário: sem aviso na véspera da nova data', not portais(em(pc, quando(D + dt.timedelta(days=6))), U1))
    chk('formulário: aviso no dia da nova data', len(confs(em(pc, quando(D + dt.timedelta(days=7))), U1)) == 1)

    # 8) aparelho em outro fuso (Manaus, -1 h): o dia da conferência segue o de Brasília
    em(pc, quando(D, 10)); pc.evaluate(GRAVAR, [{'type': 'upsert', 'dataset': 'portals', 'uid': U1, 'record': portal(U1, iso(D))}])
    mn = abrir('America/Manaus', viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    chk('Manaus 23:30 de D-1 (já 00:30 de D em Brasília): conferência aparece', len(confs(em(mn, quando(D, 0, 30)), U1)) == 1)
    chk('Manaus: 22:30 de D-1 em Brasília ainda não aparece', not portais(em(mn, quando(D - dt.timedelta(days=1), 22, 30)), U1))

    # limpeza dos registros fictícios
    em(pc, quando(D, 12))
    pc.evaluate(GRAVAR, [{'type': 'delete', 'dataset': ds, 'uid': u} for ds, u in (('portals', U1), ('portals', U2), ('portals', U3), ('schedules', 'teste-notif-ag'), ('deadlines', 'teste-notif-dl'))])
    chk('sem erros de JavaScript', not erros, str(erros[:3]))
    b.close()
print(f'{ok} de {ok + falhas} verificações passaram.')
raise SystemExit(1 if falhas else 0)
