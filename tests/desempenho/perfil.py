"""Perfil de desempenho com evidência (v4.27). Simula um celular intermediário (CPU 6x mais lenta, 390 px) e um
computador (CPU 4x, 1440 px). Mede, por interação real (toques/cliques nos menus, fichas, formulário, busca,
alternâncias de gráfico, rolagem e a conferência automática da base):
 - tempo de resposta do toque até a tela pintar (Event Timing, como o INP do Chrome);
 - quadros longos (Long Animation Frames) com o script e a função responsáveis;
 - perfil de CPU (funções com mais tempo próprio).
Uso: servidor de testes ligado (porta 8099); python3 tests/desempenho/perfil.py [porta] [saida.json]"""
import sys, json, time, collections
from playwright.sync_api import sync_playwright
PORTA = next((a for a in sys.argv[1:] if a.isdigit()), '8099')
SAIDA = next((a for a in sys.argv[1:] if a.endswith('.json')), None)
INIT = r'''(() => { window.__ev = []; window.__loaf = [];
  try { new PerformanceObserver(l => l.getEntries().forEach(e => { if (e.interactionId || e.name === 'click' || e.name === 'keydown' || e.name === 'pointerup') __ev.push({ n: e.name, d: e.duration, t: e.startTime, i: e.interactionId, ps: e.processingStart - e.startTime, pe: e.processingEnd - e.processingStart }); })).observe({ type: 'event', durationThreshold: 16, buffered: true }); } catch (e) {}
  try { new PerformanceObserver(l => l.getEntries().forEach(e => __loaf.push({ t: e.startTime, d: e.duration, b: e.blockingDuration, r: e.renderStart ? e.duration - (e.renderStart - e.startTime) : 0, st: e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0,
      s: e.scripts.map(s => ({ f: (s.sourceFunctionName || s.invoker || '').slice(0, 60), u: (s.sourceURL || '').split('/').pop().split('?')[0], d: s.duration, fl: s.forcedStyleAndLayoutDuration })) }))).observe({ type: 'long-animation-frame', buffered: true }); } catch (e) {}
})();'''
def rodar(nome, w, h, mob, cpu):
    out = {'interacoes': [], 'loaf': [], 'perfil': []}
    with sync_playwright() as p:
        b = p.chromium.launch()
        c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob)
        c.add_init_script(INIT); pg = c.new_page(); erros = []
        pg.on('pageerror', lambda e: erros.append(str(e)[:200]))
        pg.goto(f'http://127.0.0.1:{PORTA}/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
        pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden && document.getElementById('splash').hidden", timeout=30000)
        pg.add_style_tag(content='.nt-alert{display:none!important}'); pg.wait_for_timeout(1500)
        cdp = c.new_cdp_session(pg); cdp.send('Emulation.setCPUThrottlingRate', {'rate': cpu})
        cdp.send('Profiler.enable'); cdp.send('Profiler.setSamplingInterval', {'interval': 200}); cdp.send('Profiler.start')
        pg.evaluate("__ev.length = 0; __loaf.length = 0")
        def acao(rotulo, fn, espera=900):
            n0 = pg.evaluate("__ev.length"); l0 = pg.evaluate("__loaf.length"); t0 = time.time()
            try: fn()
            except Exception as e: out['interacoes'].append({'a': rotulo, 'erro': str(e)[:120]}); return
            pg.wait_for_timeout(espera)
            ev = pg.evaluate(f"__ev.slice({n0})"); lf = pg.evaluate(f"__loaf.slice({l0})")
            resp = max([e['d'] for e in ev if e['n'] in ('click', 'pointerup', 'keydown')] or [0])
            out['interacoes'].append({'a': rotulo, 'resposta': round(resp), 'quadros_longos': len(lf), 'maior_quadro': round(max([x['d'] for x in lf] or [0])), 'bloqueio': round(sum(x['b'] for x in lf))})
            for x in lf: x['acao'] = rotulo; out['loaf'].append(x)
        areas = pg.evaluate("CA.AREAS.map(a => [a.id, a.subs.map(s => s[0])])")
        for area, subs in areas:
            if mob:
                # celular: barra inferior quando a área está nela, senão pelo menu
                acao(f'abrir {area}', lambda: pg.locator(f'#bottomnav a[href^="#/{area}"]:visible').first.click(timeout=3000) if pg.locator(f'#bottomnav a[href^="#/{area}"]:visible').count() else pg.evaluate(f"location.hash = '#/{area}/{subs[0]}'"))
            else:
                acao(f'abrir {area}', lambda: pg.locator(f'#areas a[href="#/{area}"]:visible').first.click(timeout=3000))
            for s in subs[1:]:
                acao(f'aba {area}/{s}', lambda: pg.locator(f'a[href="#/{area}/{s}"]:visible').first.click(timeout=3000))
            acao(f'rolar {area}/{subs[-1]}', lambda: pg.mouse.wheel(0, 2500) if not mob else pg.evaluate("window.scrollBy(0, 2500)"), 600)
        pg.evaluate("location.hash='#/clientes/base'"); pg.wait_for_timeout(900)
        acao('abrir ficha de cliente', lambda: pg.locator('#view [data-act="cli"]').first.click(timeout=3000))
        acao('fechar ficha', lambda: pg.keyboard.press('Escape'))
        pg.evaluate("location.hash='#/servicos/andamento'"); pg.wait_for_timeout(900)
        acao('abrir grupo', lambda: pg.locator('#view summary').first.click(timeout=3000))
        acao('abrir ficha de serviço', lambda: pg.locator('#view [data-act="sv"]').first.click(timeout=3000))
        acao('fechar ficha', lambda: pg.keyboard.press('Escape'))
        acao('abrir Lançar', lambda: pg.click('#btnLaunch'))
        acao('fechar Lançar', lambda: pg.keyboard.press('Escape'))
        acao('abrir busca', lambda: pg.click('#btnSearch'))
        acao('digitar na busca', lambda: pg.keyboard.type('aluno fic', delay=60), 1200)
        acao('fechar busca', lambda: pg.keyboard.press('Escape'))
        pg.evaluate("location.hash='#/painel/visao'"); pg.wait_for_timeout(900)
        acao('trocar ano do gráfico', lambda: pg.locator('#view .seg button').first.click(timeout=3000))
        acao('abrir notificações', lambda: pg.click('#btnNotif'))
        acao('fechar notificações', lambda: pg.keyboard.press('Escape'))
        acao('trocar tema', lambda: pg.evaluate("document.querySelector('[data-theme-toggle], #btnTheme') ? document.querySelector('[data-theme-toggle], #btnTheme').click() : (CA.setTheme ? CA.setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark') : null)"))
        # conferência automática da base com mudança no servidor (outro aparelho gravou)
        pg.evaluate("fetch('/__teste/sql',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({sql:\"update public.app_workspace set revision = revision + 1, updated_at = now() where id = 'nova_empresa_main'\"})})")
        acao('conferência automática (base mudou)', lambda: pg.evaluate("CA.pull().then(m => m && (CA.renderQuiet ? CA.renderQuiet() : CA.render()))"), 1500)
        acao('conferência automática (sem mudança)', lambda: pg.evaluate("CA.pull()"), 1200)
        prof = cdp.send('Profiler.stop')['profile']
        # tempo próprio por função
        dt = prof['timeDeltas']; amostras = prof['samples']; ids = {n['id']: n for n in prof['nodes']}; tempo = collections.Counter()
        for i, sid in enumerate(amostras):
            n = ids[sid]['callFrame']; u = n['url'].split('/')[-1].split('?')[0]
            if n['functionName'] in ('(idle)', '(program)', '(root)'): k = n['functionName']
            else: k = f"{n['functionName'] or '(anônima)'} {u}:{n['lineNumber'] + 1}"
            tempo[k] += (dt[i] if i < len(dt) else 0) / 1000
        total = sum(v for k, v in tempo.items() if k != '(idle)')
        out['perfil'] = [(k, round(v), round(100 * v / total, 1)) for k, v in tempo.most_common(45) if k != '(idle)']
        out['erros'] = erros
        b.close()
    return out
res = {}
for nome, w, h, mob, cpu in (('celular 6x', 390, 844, True, 6), ('computador 4x', 1440, 900, False, 4)):
    r = rodar(nome, w, h, mob, cpu); res[nome] = r
    it = [x for x in r['interacoes'] if 'resposta' in x]
    print(f'\n=== {nome}: {len(it)} interações | resposta mediana {sorted(x["resposta"] for x in it)[len(it)//2]} ms | pior {max(x["resposta"] for x in it)} ms | quadros longos {sum(x["quadros_longos"] for x in it)} | bloqueio total {sum(x["bloqueio"] for x in it)} ms | erros {r["erros"][:2]}')
    for x in sorted(it, key=lambda x: -max(x['resposta'], x['maior_quadro']))[:16]: print('  ', x)
    for x in r['interacoes']:
        if 'erro' in x: print('   ERRO', x)
    agg = collections.Counter()
    for l in r['loaf']:
        for s in l['s']: agg[f"{s['u']} {s['f']}"] += s['d']
    print('  scripts nos quadros longos:', [(k, round(v)) for k, v in agg.most_common(12)])
    print('  perfil de CPU:'); [print('    ', p) for p in r['perfil'][:28]]
if SAIDA: json.dump(res, open(SAIDA, 'w'), ensure_ascii=False, indent=1)
