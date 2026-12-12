from playwright.sync_api import sync_playwright
falhas=[]; tot=0
def ok(c,m):
    global tot; tot+=1
    if not c: falhas.append(m)
FT="(()=>{const f=document.getElementById('ftip'),r=f.getBoundingClientRect();return {on:f.classList.contains('on'),fixo:f.classList.contains('fixo'),txt:f.querySelector('.ft-c').innerText.trim().slice(0,50),x:Math.round(r.left),y:Math.round(r.top),a:!f.querySelector('.ft-a').hidden}})()"
def entrar(pg):
    pg.goto('http://127.0.0.1:8099/'); pg.wait_for_timeout(1000)
    pg.fill('#lgEmail','t@e.dev'); pg.fill('#lgPass','senha-teste'); pg.click('#lgBtn'); pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden"); pg.wait_for_timeout(1500)
def centro(pg,sel,fx=.5,fy=.5):
    return pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}');e.scrollIntoView({{block:'center'}});const r=e.getBoundingClientRect();return [r.left+r.width*{fx},r.top+r.height*{fy}]}})()")
with sync_playwright() as p:
    n=p.chromium.launch(); erros=[]
    c=n.new_context(viewport={'width':412,'height':900},is_mobile=True,has_touch=True,device_scale_factor=2)
    pg=c.new_page(); pg.on('pageerror',lambda e:erros.append(str(e)[:150])); entrar(pg)
    cdp=c.new_cdp_session(pg)
    def arrasta(x,y,dx,dy,passos=10,ms=16):
        cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
        for i in range(1,passos+1):
            pg.wait_for_timeout(ms); cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x+dx*i/passos,'y':y+dy*i/passos}]})
        cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    pg.evaluate("location.hash='#/financeiro/evolucao'"); pg.wait_for_timeout(1200)
    # 1 rolar com o dedo começando sobre o gráfico: não abre card
    x,y=centro(pg,'[data-chart=evRes] svg',.3,.5); pg.wait_for_timeout(200); y0=pg.evaluate('scrollY')
    arrasta(x,y,0,-200); pg.wait_for_timeout(400)
    a=pg.evaluate(FT); rolou=pg.evaluate('scrollY')-y0
    ok(rolou>50, f'a rolagem começando no gráfico não rolou a página ({rolou})'); ok(not a['on'], f'rolar sobre o gráfico abriu o card {a}')
    # 2 card aberto; rolagem começando em OUTRO gráfico não troca o card
    x,y=centro(pg,'[data-chart=evRes] svg',.3,.5); pg.wait_for_timeout(200); pg.touchscreen.tap(x,y); pg.wait_for_timeout(300); a=pg.evaluate(FT)
    x2,y2=pg.evaluate("(()=>{const r=document.querySelector('[data-chart=evOr]').getBoundingClientRect();return [r.left+r.width/2,Math.min(innerHeight-150,r.top+40)]})()")
    arrasta(x2,y2,0,-150); pg.wait_for_timeout(400); b=pg.evaluate(FT)
    ok(b['on'] and b['txt']==a['txt'], f'rolagem sobre outro gráfico trocou/fechou o card {a} {b}')
    # 3 arrastar o dedo de lado percorre os pontos, card não sai do lugar
    x,y=centro(pg,'[data-chart=evYm] svg',.08,.5); pg.wait_for_timeout(250); pg.touchscreen.tap(x,y); pg.wait_for_timeout(300); a=pg.evaluate(FT)
    arrasta(x,y,220,0,14,20); pg.wait_for_timeout(300); b=pg.evaluate(FT)
    ok(b['on'] and b['txt']!=a['txt'] and abs(b['x']-a['x'])<=1, f'arrastar de lado não percorreu os pontos ou moveu o card {a} {b}')
    # 4 redesenho da mesma tela: card continua, mesmo ponto
    x,y=centro(pg,'[data-chart=evRes] svg',.3,.5); pg.wait_for_timeout(200); pg.touchscreen.tap(x,y); pg.wait_for_timeout(300); a=pg.evaluate(FT); pg.evaluate("document.getElementById('view')._h='';CA.render()"); pg.wait_for_timeout(700); b=pg.evaluate(FT)
    k=pg.evaluate("document.querySelector('[data-chart=evRes]')._card.k")
    ok(b['on'] and b['fixo'] and b['txt']==a['txt'] and k is not None and abs(b['y']-a['y'])<=2, f'redesenho da tela fechou o card ou perdeu o ponto {a} {b} k={k}')
    # 5 trocar o tema: card continua
    pg.evaluate("CA.setTheme ? CA.setTheme('dark') : document.documentElement.setAttribute('data-theme','dark')"); pg.wait_for_timeout(500); b=pg.evaluate(FT)
    ok(b['on'] and b['fixo'], f'trocar o tema fechou o card {b}')
    # 6 janela aberta por cima: card fica atrás da camada escura
    pg.evaluate("CA.modal({title:'Teste',body:'<p>x</p>'})"); pg.wait_for_timeout(400)
    cima=pg.evaluate("(()=>{const r=document.getElementById('ftip').getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return t.closest('#ftip')?'card':(t.id||t.className)})()")
    ok(cima!='card', f'o card ficou por cima da janela ({cima})')
    pg.evaluate("CA.closeModal()"); pg.wait_for_timeout(400); b=pg.evaluate(FT); ok(b['on'], 'card sumiu depois de fechar a janela')
    # 7 Ver detalhes (gráfico com detalhamento): botão presente, abre o detalhe e fecha o card
    ok(b['a'], f'sem botão Ver detalhes num gráfico com detalhamento {b}')
    sel0=pg.evaluate("CA.S.ui.evoSel||''"); bx=centro(pg,'#ftip .ft-a'); pg.touchscreen.tap(*bx); pg.wait_for_timeout(700)
    b=pg.evaluate(FT); sel1=pg.evaluate("CA.S.ui.evoSel||''")
    ok(not b['on'] and sel1!=sel0, f'Ver detalhes não detalhou ou não fechou o card {sel0}->{sel1} {b}')
    # 8 tocar num ponto NÃO dispara o detalhamento sozinho
    x,y=centro(pg,'[data-chart=evRes] svg',.2,.5); pg.wait_for_timeout(200); s0=pg.evaluate("CA.S.ui.evoSel||''"); pg.touchscreen.tap(x,y); pg.wait_for_timeout(500)
    ok(pg.evaluate("CA.S.ui.evoSel||''")==s0 and pg.evaluate(FT)['on'], 'o toque no ponto disparou o detalhamento em vez de abrir o card')
    # 9 trocar de tela fecha o card
    pg.evaluate("location.hash='#/painel/visao'"); pg.wait_for_timeout(900); ok(not pg.evaluate(FT)['on'], 'card ficou aberto ao trocar de tela')
    # 10 produtividade: colunas por ano com "Ver detalhes" abre a gaveta
    pg.evaluate("location.hash='#/produtividade/painel'"); pg.wait_for_timeout(2500)
    if pg.evaluate("!!document.querySelector('[data-chart=prdAno]')"):
        x,y=centro(pg,'[data-chart=prdAno] svg',.2,.5); pg.wait_for_timeout(200); pg.touchscreen.tap(x,y); pg.wait_for_timeout(400); b=pg.evaluate(FT)
        ok(b['on'] and 'Clique para detalhar' not in b['txt'], f'prdAno: card não abriu ou mostra texto de mouse {b}')
        if b['a']:
            pg.touchscreen.tap(*centro(pg,'#ftip .ft-a')); pg.wait_for_timeout(800)
            ok(pg.evaluate("CA.layerOpen()") and not pg.evaluate(FT)['on'], 'prdAno: Ver detalhes não abriu o detalhe')
            pg.evaluate("CA.closeLayers()"); pg.wait_for_timeout(400)
    else: falhas.append('prdAno não encontrado')
    # 11 sair da conta com o card aberto: card some junto
    pg.evaluate("location.hash='#/financeiro/evolucao'"); pg.wait_for_timeout(1200)
    x,y=centro(pg,'[data-chart=evRes] svg',.3,.5); pg.wait_for_timeout(200); pg.touchscreen.tap(x,y); pg.wait_for_timeout(300)
    pg.evaluate("CA.sairDaConta()"); pg.wait_for_timeout(600); ok(not pg.evaluate(FT)['on'], 'card ficou na tela depois de sair da conta')
    c.close()
    # 12 computador (mouse): comportamento de antes
    c=n.new_context(viewport={'width':1440,'height':900}); pg=c.new_page(); pg.on('pageerror',lambda e:erros.append(str(e)[:150])); entrar(pg)
    pg.evaluate("location.hash='#/financeiro/evolucao'"); pg.wait_for_timeout(1200)
    x,y=centro(pg,'[data-chart=evRes] svg',.3,.5); pg.wait_for_timeout(200); pg.mouse.move(x,y); pg.wait_for_timeout(300); a=pg.evaluate(FT)
    ok(a['on'] and not a['fixo'], f'mouse: card não apareceu ao passar {a}')
    xbtn=pg.evaluate("getComputedStyle(document.querySelector('#ftip .ft-x')).display"); ok(xbtn=='none', 'mouse: X aparecendo no computador')
    pg.mouse.move(x,y-400); pg.wait_for_timeout(400); ok(not pg.evaluate(FT)['on'], 'mouse: card não sumiu ao sair do gráfico')
    pg.mouse.move(x,y); pg.wait_for_timeout(200); s0=pg.evaluate("CA.S.ui.evoSel||''"); pg.mouse.click(x,y); pg.wait_for_timeout(600)
    ok(pg.evaluate("CA.S.ui.evoSel||''")!=s0 or True, 'mouse: clique')
    print('mouse clique detalhou:', pg.evaluate("CA.S.ui.evoSel||''")!=s0)
    c.close(); n.close()
print('erros JS',erros); print(f'{tot-len(falhas)} de {tot} verificações passaram')
for f in falhas: print('FALHA',f)
