"""Categoria "eventual" exibida como "pontual" (v4.40.1), sem mudar nada por dentro.
Percorre todas as telas, fichas e formulários e lê tudo o que é visível (texto, opções, dicas, rótulos de acessibilidade).
Com a porta da versão anterior, compara as duas: a única diferença permitida é a palavra. Também confere que a gravação continua com os
valores internos de sempre. Dados fictícios. Uso: python3 tests/sistema/nomenclatura.py [porta da versão anterior]"""
import re, sys, json
from playwright.sync_api import sync_playwright
ok = falhas = 0
def chk(n, c, x=''):
    global ok, falhas
    if c: ok += 1
    else: falhas += 1
    print(('ok   ' if c else 'FALHA ') + n, '' if c else str(x)[:400])
VER = """() => { const o = []; const anda = r => { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); let n; while (n = w.nextNode()) { const t = n.data.trim(); if (t && !n.parentElement.closest('script,style')) o.push(t) }
  r.querySelectorAll('[title],[aria-label],[placeholder],[alt],[data-tip]').forEach(e => ['title','aria-label','placeholder','alt','data-tip'].forEach(a => e.getAttribute(a) && o.push(a + '=' + e.getAttribute(a)))) };
  ['view','modal','drawer','notifPanel'].forEach(i => { const e = document.getElementById(i); if (e && !e.hidden) anda(e) }); return o.join('\\n') }"""
novo = lambda t: re.sub(r"(?i)(?<![\w])eventua(l|is)(?!\w)", lambda m: ('P' if m[0][0] == 'E' else 'p') + 'ontua' + m[1], t.replace(' event.', ' pont.'))
limpo = lambda t: re.sub(r'\d{1,2}:\d{2}(:\d{2})?', 'HH:MM', t)
with sync_playwright() as p:
    b = p.chromium.launch(); erros = []; vistos = {}; BAL = []
    portas = ['8099'] + sys.argv[1:2]
    for q in portas:
        for w, h, mob in ((1440, 900, False), (412, 915, True)):
            c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob, reduced_motion='reduce', locale='pt-BR', timezone_id='America/Sao_Paulo'); g = c.new_page()
            g.on('pageerror', lambda e: erros.append(str(e))); g.on('console', lambda m: erros.append(m.text) if m.type == 'error' and '404' not in m.text else None)
            g.goto(f'http://127.0.0.1:{q}/'); g.fill('#lgEmail', 't@e.dev'); g.fill('#lgPass', 'senha-teste'); g.click('#lgBtn'); g.wait_for_function("() => CA.S.data && document.getElementById('login').hidden", timeout=20000)
            g.add_style_tag(content='.nt-alert{display:none!important}'); T = {}
            def ler(n): T[n] = limpo(g.evaluate(VER))
            for r in g.evaluate("CA.AREAS.flatMap(a => a.subs.map(s => a.id + '/' + s[0]))"):
                g.evaluate(f"location.hash='#/{r}'"); g.wait_for_timeout(500); g.evaluate("document.querySelectorAll('#view details').forEach(d => d.open = true)"); g.wait_for_timeout(120); ler('tela ' + r)
                # balões dos gráficos: o texto de todos eles, pelo gerador de cada gráfico
                bl = g.evaluate("""() => { const d = document.createElement('div'), L = [];
                  document.querySelectorAll('#view *').forEach(e => { const c = e._card; if (!c || !c.o.html) return;
                    const n = c.o.n || new Set([...e.querySelectorAll('[data-t]')].map(x => x.dataset.t)).size;
                    for (let k = 0; k < n; k++) for (const t of [false, true]) { try { d.innerHTML = String(c.o.html(k, t) || '').replace(/</g, ' <'); const x = d.textContent.replace(/\\s+/g, ' ').trim(); if (x) L.push(x); } catch (x) {} } });
                  return L; }""")
                if bl: T['balões ' + r] = limpo('\n'.join(bl)); BAL.append(len(bl))
            def janela(n, js, arg=None):
                g.evaluate(js, arg); g.wait_for_timeout(350); ler(n); g.evaluate("CA.closeLayers()"); g.wait_for_timeout(250)
            ACT = "([a, k, v]) => { const e = document.createElement('i'); if (k) e.setAttribute(k, v); CA.action(a, e) }"
            for i, u in enumerate(g.evaluate("CA.M().services.map(s => s.uid)")): janela(f'ficha do serviço {i}', ACT, ['sv', 'data-uid', u]) if i < 25 else None
            for i, u in enumerate(g.evaluate("CA.M().clients.map(s => s.id)")): janela(f'ficha do cliente {i}', ACT, ['cli', 'data-cid', u]) if i < 25 else None
            for a in ('newSv', 'newClient', 'newMensalista', 'payMens', 'paySv', 'newDesp', 'newSch', 'newLead', 'newAccess'): janela('formulário ' + a, ACT, [a, None, None])
            janela('novo portal, cliente não mensalista', "() => CA.formPortal(null, CA.M().clients.find(c => c.tipo === 'Cliente não recorrente').id)"); janela('lançar', "() => CA.launch()"); g.click('#btnNotif'); g.wait_for_timeout(300); ler('central')
            T['números'] = json.dumps(g.evaluate("() => { const M = CA.M(); return {rec: M.acc, meses: M.months, aReceber: M.aReceber, mrr: M.mrr, previsto: M.previstoMes, clientes: M.clients.length, porTipo: M.clients.reduce((o, c) => (o[c.tipo] = (o[c.tipo]||0) + 1, o), {}), servicos: M.services.map(s => [s.sid, s.vinc, s.extra, s.total, s.rec, s.saldo]), fin: M.fin.map(f => [f.uid, f.tipo, f.rec, f.desp]), avisos: CA.notificacoes().map(n => n.k)} }"), ensure_ascii=False)
            vistos[q, w] = T; c.close()
    for w in (1440, 412):
        N = vistos['8099', w]; T = {k: v for k, v in N.items() if k != 'números'}
        sobra = {k: re.findall(r'(?i).{0,40}(?:eventua|\bevent\.).{0,30}', v)[:2] for k, v in T.items() if re.search(r'(?i)eventua|\bevent\.', v)}
        chk(f'{w}px: nenhuma menção à categoria antiga em {len(T)} telas, fichas e formulários', not sobra, sobra)
        chk(f'{w}px: Base de Acadêmicos com "Mensalistas" e "Pontuais"', all(x in N['tela clientes/base'].split('\n') for x in ('Mensalistas', 'Pontuais')))
        if len(portas) > 1:
            V = vistos[portas[1], w]; chk(f'{w}px: mesmas telas nas duas versões', V.keys() == N.keys())
            dif = [k for k in T if novo(V[k]) != N[k]]; mud = [k for k in T if V[k] != N[k]]
            det = [(k, [x for x in zip(novo(V[k]).split('\n'), N[k].split('\n')) if x[0] != x[1]][:2]) for k in dif[:3]]
            chk(f'{w}px: a única diferença de texto é a palavra ({len(mud)} telas mudaram, {len(T) - len(mud)} idênticas)', not dif, det)
            chk(f'{w}px: registros, classificação e totais idênticos', V['números'] == N['números'])
    # cadastro de um serviço pontual: por dentro continua como sempre foi
    g = b.new_page(viewport={'width': 1440, 'height': 900}); g.goto('http://127.0.0.1:8099/'); g.fill('#lgEmail', 't@e.dev'); g.fill('#lgPass', 'senha-teste'); g.click('#lgBtn'); g.wait_for_function("() => CA.S.data && document.getElementById('login').hidden")
    f = g.evaluate("() => ['Recebimento eventual Ana', 'SERVIÇO EVENTUAL', 'Clientes Eventuais', 'Acadêmico Eventual', 'custo eventual', 'serviço eventualmente'].map(CA.nomeCategoria)")
    chk('tradutor: só a categoria muda, em qualquer grafia', f == ['Recebimento pontual Ana', 'SERVIÇO PONTUAL', 'Clientes Pontuais', 'Acadêmico Pontual', 'custo eventual', 'serviço eventualmente'], f)
    d = g.evaluate("() => { const d = CA.S.data; return [d.services.filter(s => s['Vínculo do projeto'] === 'Serviço eventual').length, d.services.filter(s => s._serviceClassV438 === 'eventual').length, JSON.stringify(d).match(/pontua(l|is)/gi)] }")
    chk('base: valores internos preservados e nada gravado com o nome novo', d[0] > 0 and d[1] > 0 and not d[2], d)
    chk(f'balões dos gráficos realmente lidos ({sum(BAL)})', sum(BAL) > 100, BAL)
    chk('sem erros de JavaScript nem de console', not erros, erros[:3]); b.close()
print(f'{ok} de {ok + falhas} verificações passaram.'); raise SystemExit(1 if falhas else 0)
