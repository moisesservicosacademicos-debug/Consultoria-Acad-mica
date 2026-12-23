import base64, io, sys
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont
import numpy as np
STD=open('/home/claude/dt/filma_logo.py').read().split('STD="')[1].split('"\n')[0]
tema=sys.argv[1]
with sync_playwright() as p:
    n=p.chromium.launch(); c=n.new_context(viewport={'width':437,'height':914},device_scale_factor=1,is_mobile=True,has_touch=True)
    c.add_init_script(STD); c.add_init_script(f"try{{localStorage.setItem('ca2_theme','{tema}')}}catch(e){{}}")
    pg=c.new_page(); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.goto('http://127.0.0.1:8099/'); pg.fill('#lgEmail','t@e.dev'); pg.fill('#lgPass','senha-teste'); pg.click('#lgBtn'); pg.wait_for_function("window.CA && CA.S.data"); pg.wait_for_timeout(800); pg.goto('about:blank')
    cdp=c.new_cdp_session(pg); fr=[]
    cdp.send('Emulation.setCPUThrottlingRate',{'rate':4}); cdp.send('Network.enable'); cdp.send('Network.emulateNetworkConditions',{'offline':False,'latency':300,'downloadThroughput':600000,'uploadThroughput':300000})
    def on(f): fr.append((f['metadata']['timestamp'], f['data'])); cdp.send('Page.screencastFrameAck',{'sessionId':f['sessionId']})
    cdp.on('Page.screencastFrame', on); cdp.send('Page.startScreencast',{'format':'png','everyNthFrame':1})
    pg.goto('http://127.0.0.1:8099/', wait_until='commit'); pg.wait_for_timeout(8000); cdp.send('Page.stopScreencast')
    ims=[(t,Image.open(io.BytesIO(base64.b64decode(d))).convert('RGB')) for t,d in fr]
    n.close()
ini=[i for i,(t,im) in enumerate(ims) if (lambda px: px[2]>120 and px[0]<70)(im.getpixel((5,im.height//2)))]
t0=ims[ini[0]][0]
# estabilidade do monograma: centro de massa dourado numa caixa justa em volta dele
res=[]
for t,im in ims[ini[0]:ini[-1]+1]:
    a=np.asarray(im).astype(float); H,W,_=a.shape; cy=H/2-8.8; cx=W/2
    reg=a[int(cy-62):int(cy+62), int(cx-72):int(cx+72)]
    g=np.clip((reg[:,:,0]-reg[:,:,2]-40)/80,0,1); s=g.sum()
    if s>200:
        ys,xs=np.mgrid[0:g.shape[0],0:g.shape[1]]; res.append((t-t0,(g*ys).sum()/s,(g*xs).sum()/s,s))
cs=[r for r in res if r[3]>max(x[3] for x in res)*0.9]
for r in res: print("  t=%.2f y=%.2f x=%.2f massa=%d"%r) if "-v" in sys.argv else None
print(tema,'quadros com abertura:',len(ini),'| duração', round(ims[ini[-1]][0]-t0,2),'s | centro do monograma: y',round(min(r[1] for r in cs),2),'a',round(max(r[1] for r in cs),2),'| x',round(min(r[2] for r in cs),2),'a',round(max(r[2] for r in cs),2),'| erros',er)
# folha de quadros
alvo=[0,.1,.2,.3,.4,.5,.6,.7,.8,1.0,1.3,2.0]
sel=[min(ims[ini[0]:ini[-1]+1],key=lambda x:abs(x[0]-t0-k)) for k in alvo]
F=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',16)
out=Image.new('RGB',(6*226+10,2*(480+30)+10),'#e9edf3'); d=ImageDraw.Draw(out)
for k,(t,im) in enumerate(sel):
    x=10+(k%6)*226; y=10+(k//6)*510; out.paste(im.resize((216,452)),(x,y+24)); d.text((x,y+2),f'{t-t0:.2f} s',fill='#1b2a44',font=F)
out.save(f'/tmp/ondas_{tema}_lento.png')
ts=[t-t0 for t,im in ims[ini[0]:ini[-1]+1]]
win=[b-a for a,b in zip(ts,ts[1:]) if 0.25<a<1.3]
seq=ims[ini[0]:ini[-1]+1]
for (ta,ia),(tb,ib) in zip(seq,seq[1:]):
    if tb-ta>0.034:
        dif=np.abs(np.asarray(ia).astype(int)-np.asarray(ib).astype(int)).max(2)
        print('  pausa de %.0f ms a partir de %.2f s: pixels que mudaram %d, maior mudança %d de 255'%((tb-ta)*1000,ta-t0,(dif>2).sum(),dif.max()))
big=[(round(a,3),round((b-a)*1000)) for a,b in zip(ts,ts[1:]) if b-a>0.034]; print('pausas (início s, duração ms):',big)
print('intervalo entre quadros durante as ondas (ms): mediana %.1f, maior %.1f, quadros > 34 ms: %d de %d'%(sorted(win)[len(win)//2]*1000, max(win)*1000, sum(1 for w in win if w>0.034), len(win)))
