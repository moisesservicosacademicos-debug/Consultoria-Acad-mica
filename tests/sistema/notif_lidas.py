"""Sino da central (v4.30): círculo vermelho com o número de notificações NÃO LIDAS.
Confere contagem exata, marcar uma / todas como lidas, Abrir/Resolver marcando como lida, volta a não lida quando
o aviso muda de etapa (a vencer -> hoje -> atraso), aviso novo chegando sozinho, sincronização entre aparelhos,
persistência após recarregar, queda na gravação (fica no aparelho e grava depois), limpeza de marcações antigas,
"99+", geometria do círculo em várias larguras e acessibilidade. Dados fictícios; servidor de testes na porta 8099."""
import datetime as dt
from playwright.sync_api import sync_playwright

ok = falhas = 0
def chk(nome, cond, extra=''):
    global ok, falhas
    if cond: ok += 1
    else: falhas += 1
    print(('ok   ' if cond else 'FALHA ') + nome, '' if cond else extra)

GRAVAR = "async (ops) => { await CA.fresh(); await CA.commit(ops, 'teste'); }"
SINO = "() => { const c = document.getElementById('notifCount'); return c.hidden ? 0 : c.textContent; }"
NL = "() => CA.notificacoesNaoLidas().length"
TOTAL = "() => (CA.notificacoes() || []).length"
REGS = "() => (CA.S.data.notificationReads || []).map(r => r.chave)"
hoje = dt.date.today()
def d(n): return (hoje + dt.timedelta(days=n)).isoformat()
def prazo(uid, dias, nome='Aluno Fictício Sino'):
    return {'type': 'upsert', 'dataset': 'deadlines', 'uid': uid, 'record': {'_uid': uid, 'Cliente/Aluno': nome, 'Serviço': 'TCC (teste sino)', 'Descrição / Etapa': 'Entrega', 'Prazo previsto': d(dias), 'Status': 'Em andamento', 'Entrega real': ''}}

with sync_playwright() as p:
    b = p.chromium.launch(); erros = []
    def abrir(w=1440, mob=False):
        c = b.new_context(viewport={'width': w, 'height': 844 if mob else 900}, is_mobile=mob, has_touch=mob); pg = c.new_page()
        pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.goto('http://127.0.0.1:8099/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
        pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden && document.getElementById('splash').hidden", timeout=20000)
        pg.add_style_tag(content='.nt-alert{display:none!important}')
        return pg
    pc = abrir(); cel = abrir(390, True)
    # base limpa de marcações e prazos de teste
    pc.evaluate(GRAVAR, [{'type': 'delete', 'dataset': 'notificationReads', 'uid': r} for r in pc.evaluate("() => (CA.S.data.notificationReads || []).map(r => r._uid)")] or [prazo('dl-sino-0', 1)])
    pc.evaluate(GRAVAR, [prazo('dl-sino-a', 1), prazo('dl-sino-b', 2), prazo('dl-sino-c', 0)])
    pc.wait_for_timeout(300)

    # 1) contagem inicial = todas as notificações (nenhuma lida), igual no sino, no painel e no leitor de tela
    tot = pc.evaluate(TOTAL)
    chk('sem marcações: não lidas = total da central', pc.evaluate(NL) == tot and tot > 0, f'{pc.evaluate(NL)} vs {tot}')
    chk('sino mostra o número exato', pc.evaluate(SINO) == (str(tot) if tot <= 99 else '99+'), str(pc.evaluate(SINO)))
    chk('leitor de tela recebe o número', (pc.get_attribute('#btnNotif', 'aria-label') or '') == str(tot) + ' Notificações não lidas', pc.get_attribute('#btnNotif', 'aria-label'))
    pc.click('#btnNotif'); pc.wait_for_timeout(300)
    chk('painel: linha "N não lidas" bate com o sino', pc.evaluate("document.querySelector('.nt-rd span').textContent").startswith(str(tot) + ' '))
    chk('painel: um ponto de "marcar como lida" por cartão não lido', pc.evaluate("document.querySelectorAll('#notifPanel .nc.nova [data-nlida]').length") == tot)
    chk('abrir a central não marca nada como lida', pc.evaluate(NL) == tot)

    # 2) marcar uma como lida pelo ponto
    k1 = pc.evaluate("() => CA.notificacoes().find(n => n.k === 'dl:dl-sino-a') && CA.chaveNotificacao(CA.notificacoes().find(n => n.k === 'dl:dl-sino-a'))")
    pc.click(f'#notifPanel [data-nlida="{k1}"]'); pc.wait_for_timeout(150)
    chk('marcou uma: sino diminui na hora', pc.evaluate(SINO) == str(tot - 1), str(pc.evaluate(SINO)))
    chk('marcou uma: cartão deixa de ser não lido', pc.evaluate(f"!document.querySelector('#notifPanel [data-nkey=\"{k1}\"]').classList.contains('nova')"))
    pc.wait_for_function(f"(CA.S.data.notificationReads || []).some(r => r.chave === '{k1}')", timeout=10000)
    chk('marcação gravada na base', True)
    cel.wait_for_function(f"(CA.S.data.notificationReads || []).some(r => r.chave === '{k1}') && document.getElementById('notifCount').textContent === '{tot - 1}'", timeout=70000)
    chk('outro aparelho: sino atualiza sozinho', True)

    # 3) aviso novo chegando pelo outro aparelho aparece sozinho como não lido
    cel.evaluate(GRAVAR, [prazo('dl-sino-novo', 1, 'Aluna Fictícia Nova')])
    pc.wait_for_function(f"document.getElementById('notifCount').textContent === '{tot}'", timeout=70000)
    chk('aviso novo: sino sobe sozinho, sem recarregar', True)

    # 4) Resolver no cartão conta como lida
    nb = pc.evaluate(NL)
    kb = pc.evaluate("() => CA.chaveNotificacao(CA.notificacoes().find(n => n.k === 'dl:dl-sino-b'))")
    if pc.evaluate("document.getElementById('notifPanel').hidden"): pc.click('#btnNotif'); pc.wait_for_timeout(300)
    pc.click(f'#notifPanel [data-nkey="{kb}"] [data-nact]')
    pc.wait_for_timeout(300); pc.evaluate("CA.closeLayers && CA.closeLayers()")
    chk('Abrir/Resolver no cartão marca como lida', pc.evaluate(NL) == nb - 1, f'{pc.evaluate(NL)} vs {nb - 1}')

    # 5) muda de etapa: lida como "a vencer", volta como não lida quando atrasa
    pc.wait_for_function("!CA.S.busy", timeout=10000); pc.wait_for_timeout(1500)
    chk('item lido "a vencer" não conta', 'dl:dl-sino-a' not in [n['k'] for n in pc.evaluate("() => CA.notificacoesNaoLidas().map(n => ({k: n.k}))")])
    pc.evaluate(GRAVAR, [prazo('dl-sino-a', -1)])
    chk('mesmo item ficou em atraso: volta como não lido', 'dl:dl-sino-a' in [n['k'] for n in pc.evaluate("() => CA.notificacoesNaoLidas().map(n => ({k: n.k}))")])

    # 6) marcar todas
    if pc.evaluate("document.getElementById('notifPanel').hidden"): pc.click('#btnNotif'); pc.wait_for_timeout(300)
    pc.click('#notifPanel [data-nlidas]'); pc.wait_for_timeout(150)
    chk('marcar todas: sino some na hora', pc.evaluate(SINO) == 0)
    chk('marcar todas: linha de não lidas some do painel', pc.evaluate("!document.querySelector('#notifPanel .nt-rd')"))
    chk('título da aba sem número', not pc.evaluate("/^\\(/.test(document.title)"))
    pc.wait_for_function("!CA.S.busy && (CA.S.data.notificationReads || []).length >= CA.notificacoes().length", timeout=15000)
    cel.wait_for_function("document.getElementById('notifCount').hidden", timeout=70000)
    chk('outro aparelho: sino some sozinho', True)

    # 7) recarregar mantém
    pc.reload(); pc.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden && document.getElementById('splash').hidden", timeout=20000)
    chk('depois de recarregar continua tudo lido', pc.evaluate(SINO) == 0 and pc.evaluate(NL) == 0)

    # 8) limpeza: aviso resolvido some e sua marcação é apagada na próxima gravação
    pc.evaluate(GRAVAR, [{'type': 'delete', 'dataset': 'deadlines', 'uid': 'dl-sino-c'}, prazo('dl-sino-d', 2)])
    pc.wait_for_timeout(200)
    chk('aviso novo após tudo lido: sino mostra 1', pc.evaluate(SINO) == '1', str(pc.evaluate(SINO)))
    pc.click('#btnNotif'); pc.wait_for_timeout(300); pc.click('#notifPanel [data-nlidas]')
    pc.wait_for_function("!CA.S.busy && (CA.S.data.notificationReads || []).every(r => !r.chave.startsWith('dl:dl-sino-c@'))", timeout=15000)
    chk('marcação de aviso que saiu da central foi apagada', True)
    chk('marcações na base = avisos atuais (sem sobras)', sorted(pc.evaluate(REGS)) == sorted(pc.evaluate("() => CA.notificacoes().map(CA.chaveNotificacao)")))

    # 9) queda na gravação: a marcação vale no aparelho e é gravada depois
    pc.evaluate(GRAVAR, [prazo('dl-sino-e', 1)]); pc.wait_for_timeout(200)
    pc.evaluate("() => { window.__mut = CA.api.mutate; CA.api.mutate = () => Promise.reject(new Error('Falha simulada de conexão')); }")
    if pc.evaluate("document.getElementById('notifPanel').hidden"): pc.click('#btnNotif'); pc.wait_for_timeout(300)
    pc.click('#notifPanel [data-nlidas]'); pc.wait_for_timeout(2500)
    chk('sem conexão: sino zera mesmo assim', pc.evaluate(SINO) == 0)
    chk('sem conexão: marcação guardada no aparelho', 'dl:dl-sino-e@' in pc.evaluate("localStorage.getItem('ca_notif_lidas_pend') || ''"))
    pc.evaluate("() => { CA.api.mutate = window.__mut; return CA.gravarNotificacoesLidas(); }")
    pc.wait_for_function("(CA.S.data.notificationReads || []).some(r => r.chave.startsWith('dl:dl-sino-e@'))", timeout=15000)
    chk('conexão voltou: marcação gravada e pendência limpa', pc.evaluate("localStorage.getItem('ca_notif_lidas_pend')") == '{}')

    # 10) gravação ocupada: a marcação espera e grava depois
    pc.evaluate(GRAVAR, [prazo('dl-sino-f', 1)]); pc.wait_for_timeout(200)
    pc.evaluate("() => { CA.S.busy = true; setTimeout(() => { CA.S.busy = false; }, 1500); }")
    if pc.evaluate("document.getElementById('notifPanel').hidden"): pc.click('#btnNotif'); pc.wait_for_timeout(300)
    pc.click('#notifPanel [data-nlidas]')
    pc.wait_for_function("(CA.S.data.notificationReads || []).some(r => r.chave.startsWith('dl:dl-sino-f@'))", timeout=15000)
    chk('outra gravação em andamento: marcação grava quando ela termina', True)
    pc.evaluate("CA.closeLayers && CA.closeLayers()"); pc.keyboard.press('Escape')

    # 11) 99+
    muitos = [prazo('dl-sino-m%03d' % i, 1, 'Aluno Fictício %03d' % i) for i in range(105)]
    pc.evaluate(GRAVAR, muitos); pc.wait_for_timeout(300)
    chk('mais de 99: mostra 99+', pc.evaluate(SINO) == '99+', str(pc.evaluate(SINO)))
    g = pc.evaluate("() => { const r = document.getElementById('notifCount').getBoundingClientRect(); return [r.width, r.height]; }")
    chk('99+ cabe numa cápsula da mesma altura (18 px)', abs(g[1] - 18) < .6 and g[0] > 18 and g[0] < 32, str(g))
    pc.evaluate(GRAVAR, [{'type': 'delete', 'dataset': 'deadlines', 'uid': x['uid']} for x in muitos]); pc.wait_for_timeout(300)

    # 12) geometria do círculo em várias larguras
    pc.evaluate(GRAVAR, [prazo('dl-sino-g', 1)]); pc.wait_for_timeout(200)
    for w, mob in ((320, True), (390, True), (768, True), (1024, False), (1440, False)):
        pg = abrir(w, mob); pg.wait_for_timeout(300)
        r = pg.evaluate("""() => { const c = document.getElementById('notifCount'), ic = document.querySelector('#btnNotif .nb-ic'), s = getComputedStyle(c);
          const a = c.getBoundingClientRect(), i = ic.getBoundingClientRect();
          return {w: a.width, h: a.height, rad: s.borderRadius, cx: a.x + a.width / 2 - (i.x + i.width), cy: a.y + a.height / 2 - i.y, top: a.top, right: a.right, vw: innerWidth, cor: s.backgroundColor, tx: s.color, txt: c.textContent}; }""")
        circ = abs(r['w'] - r['h']) < .6 if len(r['txt']) <= 2 else True
        chk(f'{w}px: círculo {r["w"]:.0f}x{r["h"]:.0f} no canto superior direito do sino, dentro da tela', circ and abs(r['h'] - 18) < .6 and -3 <= r['cx'] <= 1 and 0 <= r['cy'] <= 4 and r['top'] >= 0 and r['right'] <= r['vw'], str(r))
        chk(f'{w}px: vermelho com número branco', r['tx'] == 'rgb(255, 255, 255)' and 'rgb(208, 65, 70)' == r['cor'], str((r['cor'], r['tx'])))
        pg.context.close()

    # limpeza dos dados de teste
    regs = pc.evaluate("() => (CA.S.data.deadlines || []).filter(x => /^dl-sino-/.test(x._uid)).map(x => x._uid)")
    pc.evaluate(GRAVAR, [{'type': 'delete', 'dataset': 'deadlines', 'uid': u} for u in regs] + [{'type': 'delete', 'dataset': 'notificationReads', 'uid': r} for r in pc.evaluate("() => (CA.S.data.notificationReads || []).map(r => r._uid)")])
    chk('sem erros de JavaScript', not erros, str(erros[:3]))
    b.close()
print(f'{ok} de {ok + falhas} verificações passaram.')
raise SystemExit(1 if falhas else 0)
