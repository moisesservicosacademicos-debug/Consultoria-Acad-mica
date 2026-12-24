"""Desempenho da abertura: duas versões servidas ao mesmo tempo, mesma base, mesma máquina, medidas alternadas.
Uso: python3 tests/desempenho/abertura.py <porta antiga> <porta nova> [rodadas]"""
import sys, json, statistics as st
from playwright.sync_api import sync_playwright
PORTAS = sys.argv[1:3]; N = int(sys.argv[3]) if len(sys.argv) > 3 else 5
INI = r"""for (const k of ['hardwareConcurrency','deviceMemory']) Object.defineProperty(navigator,k,{get:()=>8});
window.__m={f:[],cls:0,lcp:0,lt:0,loaf:0};
new PerformanceObserver(l=>l.getEntries().forEach(e=>{if(!e.hadRecentInput)__m.cls+=e.value})).observe({type:'layout-shift',buffered:true});
new PerformanceObserver(l=>l.getEntries().forEach(e=>{__m.lcp=e.startTime})).observe({type:'largest-contentful-paint',buffered:true});
new PerformanceObserver(l=>l.getEntries().forEach(e=>{__m.lt+=e.duration})).observe({type:'longtask',buffered:true});
const p=t=>{const s=document.getElementById('splash'),a=document.getElementById('app');if(s&&!s.hidden)__m.f.push(t);if(!__m.dados&&window.CA&&CA.S&&CA.S.data&&a&&!a.hidden)__m.dados=t;if(!__m.livre&&s&&s.hidden&&a&&!a.hidden)__m.livre=t;requestAnimationFrame(p)};requestAnimationFrame(p);"""
def med(v): return round(st.median(v), 2)
with sync_playwright() as p:
    out = {}
    for nome, w, h, mob, cpu, lat in (('computador', 1440, 900, False, 1, 0), ('celular', 390, 844, True, 4, 0), ('celular em rede 4G', 390, 844, True, 4, 120)):
        R = {x: [] for x in PORTAS}
        for i in range(N):
            for porta in PORTAS:
                b = p.chromium.launch(); c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob); c.add_init_script(INI); g = c.new_page(); u = f'http://127.0.0.1:{porta}/'
                g.goto(u); g.wait_for_selector('#lgEmail:visible'); g.fill('#lgEmail', 't@e.dev'); g.fill('#lgPass', 'senha-teste'); g.click('#lgBtn'); g.wait_for_function('window.__m && __m.livre', timeout=30000)
                cdp = c.new_cdp_session(g); cdp.send('Performance.enable'); cdp.send('Network.enable'); by = [0, 0]
                cdp.on('Network.loadingFinished', lambda e: by.__setitem__(0, by[0] + e['encodedDataLength'])); 
                if cpu > 1: cdp.send('Emulation.setCPUThrottlingRate', {'rate': cpu})
                if lat: cdp.send('Network.emulateNetworkConditions', {'offline': False, 'latency': lat, 'downloadThroughput': 1.25e6, 'uploadThroughput': 6e5})
                M = lambda: {m['name']: m['value'] for m in cdp.send('Performance.getMetrics')['metrics']}
                g.evaluate('sessionStorage.clear()') # abertura nova, e não recarga da mesma aba
                g.goto('about:blank'); m0 = M(); g.goto(u); g.wait_for_function('window.__m && __m.livre', timeout=40000); m1 = M(); r = g.evaluate('__m'); f = r['f']; d = [b_ - a_ for a_, b_ in zip(f, f[1:])]
                g.wait_for_timeout(1500); m2 = M(); g.wait_for_timeout(3000); m3 = M(); cdp.send('HeapProfiler.collectGarbage'); m4 = M()
                t0 = g.evaluate("(()=>{const t=performance.now();location.hash='#/clientes/base';return t})()"); g.wait_for_function("document.querySelector('#view h1') && location.hash.includes('base')"); nav = g.evaluate("new Promise(r=>requestAnimationFrame(()=>r(performance.now())))") - t0
                fcp = g.evaluate("(performance.getEntriesByName('first-contentful-paint')[0]||{}).startTime||0")
                R[porta].append({'FCP ms': fcp, 'LCP ms': r['lcp'], 'CLS': r['cls'], 'base pronta ms': r['dados'], 'sistema livre ms': r['livre'], 'FPS na abertura': 1000 * len(d) / sum(d), 'quadros > 34 ms': sum(x > 34 for x in d), 'maior quadro ms': max(d), 'tarefas longas ms': r['lt'], 'CPU principal na abertura s': m1['TaskDuration'] - m0['TaskDuration'], 'CPU em repouso % (3 s)': (m3['TaskDuration'] - m2['TaskDuration']) / 3 * 100, 'memória JS MB': m4['JSHeapUsedSize'] / 1e6, 'nós no DOM': m4['Nodes'], 'KB baixados': by[0] / 1024, 'trocar de tela ms': nav})
                b.close()
        out[nome] = {k: [med([x[k] for x in R[q]]) for q in PORTAS] for k in R[PORTAS[0]][0]}
        print(f'\n{nome} (CPU {cpu}x)  mediana de {N}'); [print(f'  {k:32}{v[0]:>10}{v[1]:>10}') for k, v in out[nome].items()]
json.dump(out, open('/tmp/desempenho.json', 'w'), ensure_ascii=False)
