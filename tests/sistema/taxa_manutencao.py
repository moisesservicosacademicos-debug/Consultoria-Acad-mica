"""Taxa de manutenção (recesso) pela tela, no celular e no computador: conversão, reversão, volta automática no mês
seguinte, meses seguidos sem acumular, parciais, adiantamento, estorno, telas e indicadores. Confere no banco a cada passo.
Uso: servidor de testes ligado (porta 8099)."""
import datetime, json, os, sys, time
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
fonte = open(os.path.join(os.path.dirname(__file__), 'modulos.py')).read().split('with sync_playwright()')[0]
exec(fonte)  # mesmas funções de base, conferência de vínculos e contagem do percurso dos módulos
CAMPO = 'Taxas de Manutenção'; TX = 'Taxa de manutenção'
OUT = sys.argv[1] if len(sys.argv) > 1 else ''
with sync_playwright() as p:
    nav = p.chromium.launch()
    for n_, (W, H, mob, tema) in enumerate(((390, 844, True, 'light'), (1440, 900, False, 'dark'))):
        T = f'[{W}] '; k = f'{int(time.time()) % 10000:04d}{n_}'; er = []
        c = nav.new_context(viewport={'width': W, 'height': H}, is_mobile=mob, has_touch=mob); c.add_init_script(f"try{{localStorage.setItem('ca2_theme','{tema}')}}catch(e){{}}")
        def entra(relogio=None):
            pg = c.new_page(); pg.set_default_timeout(9000); pg.on('pageerror', lambda e: er.append(str(e)))
            if relogio: pg.clock.install(time=relogio)
            pg.goto('http://127.0.0.1:8099/')
            pg.wait_for_timeout(600)
            if pg.is_visible('#loginForm'): pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
            pg.wait_for_function("() => window.CA && CA.S.data && !document.getElementById('app').hidden"); pg.wait_for_function("() => document.getElementById('splash').hidden"); pg.wait_for_timeout(300); return pg
        pg = entra()
        act = lambda a, **kw: pg.evaluate("([a,o]) => { CA.closeLayers(); CA.action(a, { getAttribute: x => o[x.replace('data-','')] || null }) }", [a, kw])
        def salvar(de_novo=False):
            pg.click('#bOk')
            if de_novo: pg.wait_for_function("() => /Confirmar com/.test(document.querySelector('#bOk')?.textContent || '')"); pg.click('#bOk')
            try: pg.wait_for_function("() => document.getElementById('modal').hidden")
            except Exception: raise SystemExit(T + 'formulário não fechou: ' + pg.inner_text('#modal')[-400:])
            pg.wait_for_timeout(350)
        def passo(n, cond, x=''):
            d = base(); e = integridade(d); r = cond(d); chk(T + n, r and not e, (e[:3], x)); return d
        foto = lambda n: OUT and (pg.evaluate("document.querySelectorAll('.toast,.nt-pop,[class*=toast]').forEach(e => e.style.visibility='hidden')"), pg.evaluate("n => { const e = [...document.querySelectorAll('#view tr')].find(t => t.innerText.includes(n)); e && e.scrollIntoView({block:'center'}) }", m), pg.wait_for_timeout(250)) and pg.screenshot(path=f'{OUT}/{n}_{W}.png')
        tela = lambda r: (pg.evaluate("CA.closeLayers()"), pg.wait_for_timeout(200), pg.evaluate("r => { location.hash = '#/' + r; }", r), pg.wait_for_timeout(350), pg.evaluate("document.querySelectorAll('#view details.grp').forEach(d => d.open = true)"), pg.wait_for_timeout(120), pg.inner_text('#view'))[-1]
        ym = pg.evaluate('CA.today().slice(0,7)'); Y = lambda n: pg.evaluate('([y,n]) => CA.ymAdd(y,n)', [ym, n]); cur = lambda y: pg.evaluate('y => CA.ymShort(y).toLowerCase()', y); V = lambda y: pg.evaluate('y => CA.dueIn(y, 28)', y)
        m = f'Recesso Teste {k}'; R = lambda d: [x for x in d['recurringClients'] if x.get('Cliente') == m][0]; Pg = lambda d: sorted([x for x in d['recurringPayments'] if x.get('Cliente') == m], key=lambda x: x['Competência']); Fi = lambda d: [x for x in d['financeEntries'] if x.get('Cliente') == m]
        meses = lambda d: sorted((R(d).get(CAMPO) or {}).keys()); prox = lambda d: R(d)['Próximo Vencimento']
        X = lambda: pg.evaluate("n => { const M = CA.M(), x = M.rcl.find(r => r.nome === n); return { cobrar: x.cobrar, valor: x.valor, taxa: x.taxaAberta, comp: x.compAberta, prev: M.previstoMes, mrr: M.mrr, n: M.taxasMes, rec: M.acc.rec, mens: M.now.mens } }", m)
        act('newMensalista'); pg.fill('#fNome', m); pg.fill('#fTel', f'117{k}000'[:11].ljust(11, '3')); pg.fill('#fFac', 'Outra Faculdade'); pg.fill('#fValor', '80'); pg.fill('#fDia', '28'); pg.fill('#fIni', ym + '-01'); pg.fill('#fProx', V(ym)); salvar(); d = passo('mensalista de R$ 80', lambda d: R(d)['Valor Mensal'] in ('80', 80)); cid = R(d)['ID Cliente']; outros0 = json.dumps([x for x in d['recurringClients'] if x['ID Cliente'] != cid], sort_keys=True); fin0 = json.dumps(d['financeEntries'], sort_keys=True); a = X()
        # conversão pela lista do sistema (não por chamada direta)
        tela('mensalidades/situacao'); b = pg.locator(f'[data-act=taxaMens][data-cid="{cid}"]'); chk(T + 'opção junto do mensalista', b.count() == 1 and 'Converter' in b.inner_text()); foto('situacao_antes'); b.click(); pg.wait_for_selector('#tInfo')
        t = pg.inner_text('#modal'); chk(T + 'prévia: R$ 40,00, 50% de R$ 80,00 e volta no mês seguinte', '40,00' in t and '50% de R$' in t.replace('\xa0', ' ') and cur(Y(1)) in t, t); foto('modal'); chk(T + 'um toque dentro da linha não abre a ficha junto', not pg.is_visible('#drawer'))
        salvar(); d = passo('convertido só o mês escolhido; valor contratado e vencimento iguais', lambda d: meses(d) == [ym] and R(d)['Valor Mensal'] in ('80', 80) and prox(d) == V(ym) and R(d)[CAMPO][ym]['valor'] == 40)
        chk(T + 'nenhum lançamento criado e nenhum outro mensalista alterado', json.dumps(d['financeEntries'], sort_keys=True) == fin0 and json.dumps([x for x in d['recurringClients'] if x['ID Cliente'] != cid], sort_keys=True) == outros0)
        x = X(); chk(T + 'cobrança do mês R$ 40 e previsão do mês cai R$ 40, contratado igual', x['cobrar'] == 40 and x['taxa'] and round(a['prev'] - x['prev'], 2) == 40 and x['mrr'] == a['mrr'] and x['n'] == a['n'] + 1, (a, x))
        s = tela('mensalidades/situacao'); chk(T + 'situação identifica a taxa', TX in s and '50% de' in s and 'Reverter taxa' in s); foto('situacao')
        s = tela('mensalidades/competencia'); chk(T + 'competência mostra a taxa pendente', 'em taxa de manutenção' in s and '50% de' in s); foto('competencia')
        s = (pg.evaluate("location.hash = '#/painel'"), pg.wait_for_timeout(400), pg.evaluate("CA.painelExpand('me')"), pg.wait_for_timeout(200), pg.inner_text('body'))[-1]; chk(T + 'painel identifica a taxa', 'taxa de manutenção' in s)
        act('cli', cid=cid); pg.wait_for_timeout(350); s = pg.inner_text('#drawer'); chk(T + 'ficha: plano R$ 80 e cobrança do mês R$ 40', '80,00' in s and '40,00' in s and TX in s and 'Reverter taxa de manutenção' in s); foto('ficha')
        # não acumula: marcar de novo oferece só a volta
        pg.click('[data-a=taxa]'); pg.wait_for_selector('#tInfo'); chk(T + 'mês já convertido só oferece a volta', 'Voltar à mensalidade regular' in pg.inner_text('#bOk')); salvar(); passo('reversão devolve R$ 80', lambda d: meses(d) == [] and prox(d) == V(ym)); x = X(); chk(T + 'indicadores voltam ao que eram', x == a, (a, x))
        # converte de novo, paga e confere a volta automática
        act('taxaMens', cid=cid, comp=ym); salvar(); act('payMens', cid=cid); chk(T + 'recebimento sugere R$ 40 e explica', pg.input_value('#mV') == '40' and 'em taxa de manutenção' in pg.inner_text('#mInfo')); foto('pagar'); salvar()
        d = passo('pagamento da taxa: um pagamento e um lançamento, identificados', lambda d: len(Pg(d)) == 1 and len(Fi(d)) == 1 and Pg(d)[0]['Tipo de Cobrança'] == TX and Pg(d)[0]['Status da Mensalidade'].startswith('Taxa de manutenção') and 'quitada' in Pg(d)[0]['Status da Mensalidade'] and num(Fi(d)[0]['Receita Recebida']) == 40 and Fi(d)[0]['Serviço'].startswith(TX) and prox(d) == V(Y(1)))
        x = X(); chk(T + 'mês seguinte volta sozinho a R$ 80', x['cobrar'] == 80 and not x['taxa'] and x['comp'] == Y(1), x); chk(T + 'receita do mês sobe exatamente R$ 40', round(x['rec'] - a['rec'], 2) == 40 and round(x['mens'] - a['mens'], 2) == 40)
        s = tela('mensalidades/pagamentos'); chk(T + 'histórico de pagamentos distingue e soma as taxas', 'de manutenção.' in s and s.count(TX) >= 1); foto('pagamentos'); s = tela('financeiro/extrato'); chk(T + 'extrato distingue', f'{TX} {m}' in s); foto('extrato')
        act('taxaMens', cid=cid, comp=ym); chk(T + 'mês pago não pode mudar', pg.is_disabled('#bOk') and 'estorne' in pg.inner_text('#tInfo')); foto('bloqueio')
        # recesso continua: mais um mês, sem acumular
        act('taxaMens', cid=cid); chk(T + 'sugere o próximo mês em aberto', pg.input_value('#tM') == Y(1)); salvar(); act('taxaMens', cid=cid, comp=Y(2)); salvar(); passo('três meses, sempre 50% do valor original', lambda d: meses(d) == [ym, Y(1), Y(2)] and all(v['valor'] == 40 for v in R(d)[CAMPO].values()) and R(d)['Valor Mensal'] in ('80', 80)); chk(T + 'segundo mês cobra R$ 40, não R$ 20', X()['cobrar'] == 40)
        # valor maior atravessa meses com preços diferentes: 40 (taxa) + 40 (taxa) + 20 da mensalidade de 80
        act('payMens', cid=cid); pg.fill('#mV', '100'); salvar(de_novo=True); passo('adiantamento reparte 40 + 40 + 20', lambda d: [num(q['Valor Recebido']) for q in Pg(d)] == [40, 40, 40, 20] and [q.get('Tipo de Cobrança', '') for q in Pg(d)] == [TX, TX, TX, ''] and prox(d) == V(Y(3))); x = X(); chk(T + 'quarto mês é mensalidade: faltam R$ 60', x['cobrar'] == 60 and not x['taxa'], x)
        # converter um mês com parcela já recebida
        act('taxaMens', cid=cid); chk(T + 'prévia desconta o que já entrou', '20,00' in pg.inner_text('#tInfo')); salvar(); passo('parcela recebida acompanha a nova cobrança, sem mudar o valor', lambda d: num(Pg(d)[-1]['Valor Recebido']) == 20 and Pg(d)[-1]['Tipo de Cobrança'] == TX and num(Pg(d)[-1]['Saldo da Mensalidade']) == -20 and len(Fi(d)) == 4); chk(T + 'faltam R$ 20', X()['cobrar'] == 20)
        act('taxaMens', cid=cid); salvar(); d = passo('reversão com parcela volta a faltar R$ 60', lambda d: Pg(d)[-1]['Tipo de Cobrança'] == 'Mensalidade' and [f for f in Fi(d) if f['_linkUid'] == Pg(d)[-1]['_uid']][0]['Serviço'].startswith('Pagamento recorrente')); chk(T + 'faltam R$ 60', X()['cobrar'] == 60)
        act('payMens', cid=cid); pg.fill('#mV', '20'); salvar(de_novo=True); act('taxaMens', cid=cid); chk(T + 'avisa que o mês fica quitado', 'fica quitado' in pg.inner_text('#tInfo')); salvar(); passo('R$ 40 já pagos quitam a taxa e o vencimento avança', lambda d: prox(d) == V(Y(4)) and 'quitada' in ''.join(q['Status da Mensalidade'] for q in Pg(d)[-2:])); chk(T + 'mês seguinte R$ 80', X()['cobrar'] == 80)
        # estorno e novo lançamento
        u = Pg(base())[-1]['_uid']; act('undoMens', uid=u); chk(T + 'estorno fala em taxa de manutenção', TX.lower() in pg.inner_text('#modal').lower()); pg.click('#cfYes'); pg.wait_for_timeout(900); passo('estorno volta para a taxa em aberto', lambda d: prox(d) == V(Y(3)) and len(Pg(d)) == 5 - 1 and len(Fi(d)) == 4); chk(T + 'faltam R$ 20 da taxa', X()['cobrar'] == 20, X())
        # parcial acima da taxa
        act('newMensalista'); m2 = m; m = f'Recesso Dois {k}'; pg.fill('#fNome', m); pg.fill('#fTel', f'116{k}000'[:11].ljust(11, '3')); pg.fill('#fValor', '99,99'); pg.fill('#fDia', '28'); pg.fill('#fIni', ym + '-01'); pg.fill('#fProx', V(ym)); salvar(); c2 = R(base())['ID Cliente']
        act('payMens', cid=c2); pg.fill('#mV', '60'); salvar(de_novo=True); act('taxaMens', cid=c2); chk(T + 'parcial acima da taxa bloqueia, sem perder dinheiro', pg.is_disabled('#bOk') and 'mais do que a taxa' in pg.inner_text('#tInfo'))
        pg.fill('#tM', Y(1)); pg.wait_for_timeout(100); chk(T + 'centavos: 50% de 99,99 = 50,00', '50,00' in pg.inner_text('#tInfo')); salvar(); passo('mês futuro convertido não muda o atual', lambda d: meses(d) == [Y(1)] and prox(d) == V(ym)); chk(T + 'atual falta 39,99', X()['cobrar'] == 39.99)
        # plano alterado: a taxa segue o novo valor contratado
        act('cli', cid=c2); pg.click('[data-a=plan]'); pg.fill('#pV', '120'); salvar(); passo('alterar plano preserva a marcação', lambda d: meses(d) == [Y(1)]); chk(T + '50% do contratado atual', pg.evaluate("([n,y]) => { const M = CA.M(); return M.valorComp(M.rcl.find(r => r.nome === n), y) }", [m, Y(1)]) == 60)
        # outro aparelho mudou no meio
        act('taxaMens', cid=c2, comp=Y(2)); pg2 = c.new_page(); pg2.goto('http://127.0.0.1:8099/'); pg2.wait_for_timeout(600)
        if pg2.is_visible('#loginForm'): pg2.fill('#lgEmail', 't@e.dev'); pg2.fill('#lgPass', 'senha-teste'); pg2.click('#lgBtn')
        pg2.wait_for_function("() => window.CA && CA.S.data && document.getElementById('splash').hidden"); pg2.evaluate("([c,y]) => CA.action('taxaMens', { getAttribute: x => ({ 'data-cid': c, 'data-comp': y })[x] || null })", [c2, Y(2)]); pg2.click('#bOk'); pg2.wait_for_function("() => document.getElementById('modal').hidden"); pg2.close()
        pg.click('#bOk'); pg.wait_for_timeout(900); chk(T + 'dois aparelhos: não desfaz sem querer', 'outro aparelho' in pg.inner_text('#modal') and 'Voltar' in pg.inner_text('#bOk') and Y(2) in meses(base()), pg.inner_text('#modal')[-200:])
        # pausado
        act('cli', cid=c2); pg.click('[data-a=pause]'); pg.click('#cfYes'); pg.wait_for_timeout(800); act('cli', cid=c2); chk(T + 'pausado não oferece conversão', pg.locator('#drawer [data-a=taxa]').count() == 0)
        # virada do calendário: abre o sistema no mês seguinte ao último convertido
        m = m2; act('payMens', cid=cid); salvar(); pg.close()
        ano, mes = map(int, ym.split('-')); mes += 4; ano += (mes - 1) // 12; mes = (mes - 1) % 12 + 1
        pg = entra(datetime.datetime(ano, mes, 5, 12)); x = X(); chk(T + 'com o calendário virado, mensalidade integral de R$ 80 sem ninguém mexer', x['cobrar'] == 80 and not x['taxa'] and pg.evaluate("n => CA.M().rcl.find(r => r.nome === n).faixa", m) == 'emdia', x)
        for r in ('painel', 'mensalidades/situacao', 'mensalidades/competencia', 'mensalidades/pagamentos', 'financeiro/resumo', 'financeiro/extrato', 'financeiro/evolucao'):
            tela(r); v = pg.evaluate("[document.documentElement.scrollWidth - innerWidth, /undefined|NaN|\\[object/.test(document.getElementById('view').innerText)]"); chk(T + 'tela ' + r, v[0] <= 1 and not v[1], v)
        chk(T + 'sem erro de JavaScript', not er, er[:3]); c.close()
    # responsividade das telas alteradas
    c = nav.new_context(viewport={'width': 1440, 'height': 900}); pg = c.new_page(); pg.goto('http://127.0.0.1:8099/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn'); pg.wait_for_function("() => window.CA && CA.S.data && document.getElementById('splash').hidden")
    cid = pg.evaluate("CA.M().ativos.find(x => CA.M().restanteComp(x, x.compAberta) > 0 && !x.taxaAberta).cid")
    pg.evaluate("c => CA.action('taxaMens', { getAttribute: x => x === 'data-cid' ? c : null })", cid); pg.click('#bOk'); pg.wait_for_function("() => document.getElementById('modal').hidden")
    for w in (320, 360, 412, 600, 768, 900, 1024, 1280, 1920):
        pg.set_viewport_size({'width': w, 'height': 800}); ruim = []
        for r in ('mensalidades/situacao', 'mensalidades/competencia', 'mensalidades/pagamentos'):
            pg.evaluate("CA.closeLayers()"); pg.wait_for_timeout(150); pg.evaluate("r => { location.hash = '#/' + r }", r); pg.wait_for_timeout(250); pg.evaluate("document.querySelectorAll('#view details.grp').forEach(d => d.open = true)"); pg.wait_for_timeout(80)
            q = pg.evaluate("""() => { const o = []; if (document.documentElement.scrollWidth > innerWidth + 1) o.push('rolagem lateral'); document.querySelectorAll('#view .tbl-wrap').forEach(t => { if (t.offsetWidth && t.scrollWidth > t.clientWidth + 1) o.push('tabela ' + t.scrollWidth + '>' + t.clientWidth) }); document.querySelectorAll('#view [data-act=taxaMens], #view .chip').forEach(b => { const r = b.getBoundingClientRect(); if (r.width && (r.right > innerWidth + 1 || r.left < 0 || b.scrollWidth > b.clientWidth + 1)) o.push('corte ' + b.textContent) }); return [...new Set(o)] }"""); q and ruim.append((r, q))
        for f in ('taxaMens', 'cli'):
            pg.evaluate("([f,c]) => { CA.closeLayers(); CA.action(f, { getAttribute: x => x === 'data-cid' ? c : null }) }", [f, cid]); pg.wait_for_timeout(300); q = pg.evaluate("s => { const e = document.querySelector(s); return [...e.querySelectorAll('button,.chip,input')].filter(b => { const r = b.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) }).map(b => b.textContent) }", '#modal' if f == 'taxaMens' else '#drawer'); q and ruim.append((f, q))
        chk(f'[{w}] sem cortes nem rolagem lateral', not ruim, ruim)
    nav.close()
print(f'taxa_manutencao: {ok}/{ok + bad}'); sys.exit(bad > 0)
