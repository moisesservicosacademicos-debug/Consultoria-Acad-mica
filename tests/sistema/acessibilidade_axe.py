# Acessibilidade (WCAG 2.1 AA + boas práticas) com axe-core em todas as telas, celular e computador, claro e escuro.
# Requer: npm i axe-core em /tmp/lint (caminho AXE abaixo) e servidor-dev.js em 8099. Dados fictícios.
import sys, json, collections
from playwright.sync_api import sync_playwright
AXE=open('/tmp/lint/node_modules/axe-core/axe.min.js').read()
achados=collections.defaultdict(lambda: {'n':0,'onde':set(),'ex':''})
with sync_playwright() as p:
    n=p.chromium.launch()
    for W,H,mob in [(412,900,True),(1440,900,False)]:
        for tema in ['light','dark']:
            c=n.new_context(viewport={'width':W,'height':H},is_mobile=mob,has_touch=mob); c.add_init_script(f"try{{localStorage.setItem('ca2_theme','{tema}')}}catch(e){{}}")
            pg=c.new_page(); pg.goto('http://127.0.0.1:8099/'); pg.wait_for_timeout(800)
            rotas=['login']
            pg.evaluate(AXE)
            def run(nome):
                r=pg.evaluate("async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','best-practice']},resultTypes:['violations']});return r.violations.map(v=>({id:v.id,imp:v.impact,help:v.help,n:v.nodes.length,ex:v.nodes.slice(0,3).map(x=>x.target.join(' ')+' :: '+(x.failureSummary||'').split('\\n').slice(1,2).join(''))}))}")
                for v in r:
                    a=achados[(v['id'],v['imp'],v['help'])]; a['n']+=v['n']; a['onde'].add(f"{W}/{tema}/{nome}"); a['ex']=a['ex'] or ' | '.join(v['ex'])
            run('login')
            pg.fill('#lgEmail','t@e.dev'); pg.fill('#lgPass','senha-teste'); pg.click('#lgBtn'); pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden"); pg.wait_for_timeout(1200)
            for r in pg.evaluate("CA.AREAS.flatMap(a=>a.subs.map(s=>a.id+'/'+s[0]))"):
                pg.evaluate(f"location.hash='#/{r}'"); pg.wait_for_timeout(1500 if r.startswith('produtividade') else 700)
                pg.evaluate(AXE) if not pg.evaluate("!!window.axe") else None
                run(r)
            c.close()
    n.close()
for (i,imp,h),a in sorted(achados.items(), key=lambda x:({'critical':0,'serious':1,'moderate':2,'minor':3}.get(x[0][1],4), -x[1]['n'])):
    onde=sorted(a['onde']); print(f"[{imp}] {i}: {h} — {a['n']} elementos em {len(onde)} telas (ex.: {onde[:3]})\n     {a['ex'][:400]}")
