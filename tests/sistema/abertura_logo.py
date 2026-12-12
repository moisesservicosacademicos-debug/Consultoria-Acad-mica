# Filma a abertura (CDP screencast) e mede, quadro a quadro, a caixa e o brilho do monograma enquanto a abertura existe.
import base64, io, sys
from playwright.sync_api import sync_playwright
from PIL import Image
import numpy as np
modo=sys.argv[1]  # logado | login
tema=sys.argv[2] if len(sys.argv)>2 else 'light'
STD="(function(){var mm=window.matchMedia.bind(window); window.matchMedia=function(q){ if(/display-mode: *standalone/.test(q)) return {matches:true,media:q,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}}; if(/display-mode: *fullscreen/.test(q)) return {matches:false,media:q,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}}; return mm(q);};})()"
with sync_playwright() as p:
    n=p.chromium.launch(); c=n.new_context(viewport={'width':437,'height':914},device_scale_factor=2.93,is_mobile=True,has_touch=True)
    c.add_init_script(STD); c.add_init_script(f"try{{localStorage.setItem('ca2_theme','{tema}')}}catch(e){{}}")
    pg=c.new_page()
    if modo=='logado':
        pg.goto('http://127.0.0.1:8099/'); pg.fill('#lgEmail','t@e.dev'); pg.fill('#lgPass','senha-teste'); pg.click('#lgBtn'); pg.wait_for_function("window.CA && CA.S.data"); pg.wait_for_timeout(1200); pg.goto('about:blank')
    cdp=c.new_cdp_session(pg); fr=[]
    def on(f): fr.append((f['metadata']['timestamp'], f['data'])); cdp.send('Page.screencastFrameAck',{'sessionId':f['sessionId']})
    cdp.send('Network.enable'); cdp.send('Network.emulateNetworkConditions',{'offline':False,'latency':450,'downloadThroughput':400000,'uploadThroughput':200000})
    cdp.on('Page.screencastFrame', on); cdp.send('Page.startScreencast',{'format':'png','everyNthFrame':1,'maxWidth':1280,'maxHeight':2772})
    pg.goto('http://127.0.0.1:8099/', wait_until='commit'); pg.wait_for_timeout(9000); cdp.send('Page.stopScreencast')
    res=[]; t0=fr[0][0]
    for t,d in fr:
        a=np.asarray(Image.open(io.BytesIO(base64.b64decode(d))).convert('RGB')).astype(int); H,W,_=a.shape
        bgp=a[H//2, 10]
        azul = bgp[2]>130 and bgp[0]<60   # fundo azul da abertura (ou do login)
        # só o monograma: do alto da área até logo acima do fio de carregamento (centro + 58 px de tela)
        cy=H/2; k=H/914.0
        reg=a[int(cy-90*k):int(cy+58*k), int(W*.2):int(W*.8)]
        m=(reg[:,:,0]>150)&(reg[:,:,2]<150)&(reg[:,:,0]-reg[:,:,2]>50)
        ys,xs=np.nonzero(m)
        if len(ys)>500: res.append((round(t-t0,3), azul, ys.min(),ys.max(),xs.min(),xs.max(), len(ys), int(reg.mean()*100)))
        else: res.append((round(t-t0,3), azul, None))
    n.close()
prev=None
for r in res:
    k=r[1:]
    if k!=prev: print(r)
    prev=k
