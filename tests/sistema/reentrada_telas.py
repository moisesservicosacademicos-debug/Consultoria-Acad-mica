"""Regressão: sair e entrar de novo (botão Sair, inatividade ou outra aba) tem de deixar todas as telas
iguais à primeira entrada: botão "Bater ponto" com texto, Produtividade carregada, gráficos desenhados.
Uso: ambiente de dev no ar e  python3 tests/sistema/reentrada_telas.py"""
import sys
from playwright.sync_api import sync_playwright
import difflib
def entrar(pg):
    pg.fill('#lgEmail','t@e.dev'); pg.fill('#lgPass','senha-teste'); pg.click('#lgBtn')
    pg.wait_for_function("window.CA && CA.S.data && CA.M().services.length && !document.getElementById('app').hidden"); pg.wait_for_timeout(1800)
def foto(pg, rotas):
    out={}
    for r in rotas:
        pg.evaluate(f"location.hash='#/{r}'"); pg.wait_for_timeout(700)
        out[r]=pg.evaluate("""(()=>{var t=s=>{var e=document.querySelector(s);return e&&!e.hidden?e.innerText.replace(/\\d+:\\d\\d(:\\d\\d)?|\\d+min|\\d+ ?s\\b/g,'#'):'(oculto)'};
          return ['TOPO '+t('.top-actions'), 'PILL '+t('#ptPill'), 'DOCK '+t('#ptDock'), 'AVISO '+t('#notifAlert'), 'VIEW '+t('#view'), 'MENU '+t('#areas'), 'ABAS '+t('#subtabs'),
            'GRAF '+document.querySelectorAll('#view .chart-box svg, #view .chart-box canvas').length, 'VAZIOS '+[...document.querySelectorAll('#view .chart-box[data-chart]')].filter(b=>!b.firstChild).length].join('\\n')})()""")
    return out
with sync_playwright() as p:
    n=p.chromium.launch(); er=[]; falhas=[]
    for w,mob in [(1440,False),(390,True)]:
        c=n.new_context(viewport={'width':w,'height':900},is_mobile=mob,has_touch=mob,locale='pt-BR',timezone_id='America/Sao_Paulo')
        pg=c.new_page(); pg.on('pageerror',lambda e:er.append(str(e)[:160]))
        pg.goto('http://127.0.0.1:8099/'); entrar(pg)
        # ponto em andamento, para o botão mostrar o relógio
        if w==1440:
            pg.click('#ptPill'); pg.wait_for_timeout(500)
            b=pg.locator('#ptOk'); 
            if b.count(): b.click(); pg.wait_for_timeout(1500)
            pg.keyboard.press('Escape'); pg.wait_for_timeout(500)
        rotas=pg.evaluate("CA.AREAS.flatMap(a=>a.subs.map(s=>a.id+'/'+s[0]))")
        A=foto(pg, rotas)
        pg.evaluate("CA.sairDaConta()"); pg.wait_for_selector('#lgEmail:visible'); pg.wait_for_timeout(300); entrar(pg)
        B=foto(pg, rotas)
        dif=0
        for r in rotas:
            if A[r]!=B[r]:
                dif+=1; print(w,'DIFERENTE',r); print('\n'.join(list(difflib.unified_diff(A[r].split('\n'),B[r].split('\n'),lineterm='',n=0))[2:12]))
        pill=pg.evaluate("document.getElementById('ptPill').innerText.trim()")
        print(w,'telas comparadas',len(rotas),'diferentes',dif, '| botão do ponto:', repr(pill)); falhas.append(dif or (0 if pill else 1))
        c.close()
    print('erros',er); n.close()
    ok=not any(falhas) and not er
    print('OK: reentrada sem diferenças' if ok else 'FALHA na reentrada'); sys.exit(0 if ok else 1)
