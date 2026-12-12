import sys, json
from playwright.sync_api import sync_playwright
W=int(sys.argv[1]) if len(sys.argv)>1 else 412; H=int(sys.argv[2]) if len(sys.argv)>2 else 900
TEMAS=sys.argv[3].split(',') if len(sys.argv)>3 else ['light','dark']
JS_FT="""()=>{const f=document.getElementById('ftip'),r=f.getBoundingClientRect(),x=f.querySelector('.ft-x');
return {on:f.classList.contains('on'),fixo:f.classList.contains('fixo'),txt:f.querySelector('.ft-c').innerText.trim().slice(0,60),
x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height),op:+getComputedStyle(f).opacity,
xbtn:x?getComputedStyle(x).display:'',n:document.querySelectorAll('#ftip').length,
tb:Math.round(Math.max(document.querySelector('.topbar').getBoundingClientRect().bottom, ...[...document.querySelectorAll('#notifAlert:not([hidden])')].map(e=>{const r=e.getBoundingClientRect();return r.top<innerHeight/2?r.bottom:0}))),
bn:(()=>{const b=document.getElementById('bottomnav');return b&&b.getClientRects().length?Math.round(b.getBoundingClientRect().top):innerHeight})()}}"""
falhas=[]; total=0
def ok(c,m):
    global total; total+=1
    if not c: falhas.append(m)
with sync_playwright() as p:
    n=p.chromium.launch(); erros=[]
    for tema in TEMAS:
        c=n.new_context(viewport={'width':W,'height':H},is_mobile=True,has_touch=True,device_scale_factor=2)
        c.add_init_script(f"localStorage.setItem('ca2_theme','{tema}')")
        pg=c.new_page(); pg.on('pageerror',lambda e:erros.append(str(e)[:150]))
        pg.goto('http://127.0.0.1:8099/'); pg.wait_for_timeout(1200)
        pg.fill('#lgEmail','t@e.dev'); pg.fill('#lgPass','senha-teste'); pg.click('#lgBtn'); pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden"); pg.wait_for_timeout(1500)
        rotas=pg.evaluate("CA.AREAS.flatMap(a=>a.subs.map(s=>a.id+'/'+s[0]))")
        vistos=0
        for r in rotas:
            pg.evaluate(f"location.hash='#/{r}'"); pg.wait_for_timeout(900)
            if r.startswith('produtividade'): pg.wait_for_timeout(1500)
            nb=pg.evaluate("document.querySelectorAll('#view .chart-box, #view .rt2').length")
            for bi in range(nb):
                info=pg.evaluate("""(i)=>{const b=[...document.querySelectorAll('#view .chart-box, #view .rt2')][i]; if(!b||!b._card) return null;
                  b.scrollIntoView({block:'center'}); const dentro=(e)=>{const r=e.getBoundingClientRect();for(const fy of [.5,.3,.7,.15,.85])for(const fx of [.5,.3,.7,.15,.85,.05,.95]){const x=r.left+r.width*fx,y=r.top+r.height*fy,t=document.elementFromPoint(x,y);if(t&&e.contains(t))return [x,y]}return null};
                  const alvos=[...b.querySelectorAll('[data-t],.dn')].map(e=>({e,p:dentro(e)})).filter(o=>o.p&&o.e.getBoundingClientRect().width>6);
                  const sv=b.querySelector(':scope svg'); const rr=(sv||b).getBoundingClientRect();
                  const multi = alvos.length>1 || (!alvos.length && sv && b._card.o.n>1);
                  let p1=alvos.length?alvos[0].p:[rr.left+rr.width*0.3, rr.top+rr.height*0.5], p2=alvos.length>1?alvos[1].p:[rr.left+rr.width*0.8, rr.top+rr.height/2];
                  window.__hl0=[...b.querySelectorAll('.hov,.on')].length+(b.classList.contains('hov')?1:0);
                  return {id:b.getAttribute('data-chart')||b.className, p1, p2, multi, n:b._card.o.n}}""",bi)
                if not info: continue
                livre=pg.evaluate("(p)=>{const t=document.elementFromPoint(p[0],p[1]);return !!(t&&t.closest('#view .chart-box, #view .rt2'))}",info['p1'])
                if not livre: print('  (coberto por painel flutuante, não dá para tocar):',tema,r,info['id']); continue
                pg.wait_for_timeout(250); vistos+=1; nome=f"{tema} {r} {info['id']}"
                pg.touchscreen.tap(*info['p1']); pg.wait_for_timeout(60)
                a=pg.evaluate(JS_FT)
                ok(a['on'] and a['fixo'] and a['txt'], f"{nome}: card não abriu no toque {a}")
                if not a['on']: continue
                pg.wait_for_timeout(700); b=pg.evaluate(JS_FT)
                ok(b['on'] and b['op']>0.99 and (b['x'],b['y'])==(a['x'],a['y']), f"{nome}: card sumiu ou mexeu depois de soltar o dedo {a} {b}")
                ok(b['xbtn']=='grid', f"{nome}: sem botão X")
                ok('Clique' not in pg.evaluate("document.querySelector('#ftip .ft-c').innerText"), f"{nome}: texto de mouse (Clique...) no card do toque")
                vw=pg.evaluate("document.documentElement.clientWidth")
                topo=pg.evaluate("Math.round(Math.max(...[...document.querySelectorAll('.topbar,#app .subbar')].map(e=>e.getBoundingClientRect().bottom)))")
                vis=pg.evaluate("(()=>{const r=document.getElementById('ftip').getBoundingClientRect();return [[.1,.1],[.9,.1],[.5,.5],[.1,.9],[.9,.9]].every(([a,c])=>{const t=document.elementFromPoint(r.left+r.width*a,r.top+r.height*c);return t&&t.closest('#ftip')})})()")
                ok(b['x']>=8 and b['x']+b['w']<=vw-7 and b['y']>=topo+7 and b['y']+b['h']<=b['bn']-7, f"{nome}: card fora da área útil {b} vw={vw}")
                ok(vis, f"{nome}: card escondido atrás de outro elemento {b}")
                # tocar fora (no título da página)
                fora=pg.evaluate("""()=>{const I='.chart-box,.rt2,#ftip,a,button,input,select,textarea,summary,label,[role=button],[tabindex],.topbar,#bottomnav,[data-k],[data-act],[data-open],.pnt-dock,.nt-alert,tr,li';
                  for(let y=innerHeight-120;y>60;y-=23)for(let x=20;x<innerWidth-20;x+=31){const t=document.elementFromPoint(x,y);if(t&&t!==document.documentElement&&!t.closest(I))return [x,y]}return null}""")
                if fora: pg.touchscreen.tap(*fora)
                pg.wait_for_timeout(300)
                c2=pg.evaluate(JS_FT); ok(c2['on'] and c2['fixo'], f"{nome}: card fechou ao tocar fora")
                # rolar a página: o card rola junto com o gráfico
                y0=pg.evaluate("scrollY"); pg.evaluate("scrollBy(0,120)"); pg.wait_for_timeout(250); dy=pg.evaluate("scrollY")-y0
                d=pg.evaluate(JS_FT); ok(d['on'] and abs((c2['y']-d['y'])-dy)<=1, f"{nome}: card não acompanhou a rolagem (rolou {dy}) {c2} {d}")
                pg.evaluate(f"scrollBy(0,{-dy})"); pg.wait_for_timeout(200)
                e0=pg.evaluate(JS_FT)
                if info['multi']:
                    pg.touchscreen.tap(*info['p2']); pg.wait_for_timeout(300)
                    e=pg.evaluate(JS_FT)
                    ok(e['on'] and e['fixo'] and e['n']==1, f"{nome}: card fechou/duplicou ao trocar de ponto {e}")
                    ok(abs(e['x']-e0['x'])<=1 and (abs(e['y']-e0['y'])<=1 or e['h']!=e0['h']), f"{nome}: card mudou de lugar ao trocar de ponto {e0} {e}")
                # fechar pelo X
                pg.evaluate("document.querySelector('#ftip .ft-x').scrollIntoView({block:'center'})"); pg.wait_for_timeout(100)
                bx=pg.evaluate("(()=>{const r=document.querySelector('#ftip .ft-x').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()")
                pg.touchscreen.tap(*bx); pg.wait_for_timeout(350)
                f=pg.evaluate(JS_FT)
                lim=pg.evaluate("(i)=>{const b=[...document.querySelectorAll('#view .chart-box, #view .rt2')][i];return ([...b.querySelectorAll('.hov,.on')].length+(b.classList.contains('hov')?1:0))===window.__hl0 && b._card.k==null}",bi)
                ok(not f['on'] and lim, f"{nome}: X não fechou ou deixou destaque {f} limpo={lim}")
                ok(pg.evaluate("location.hash").endswith(r), f"{nome}: o toque navegou para outra tela")
        print(tema,'gráficos testados:',vistos)
        c.close()
    print('erros JS',erros); n.close()
print(f"{total-len(falhas)} de {total} verificações passaram")
for f in falhas[:40]: print('FALHA',f)
