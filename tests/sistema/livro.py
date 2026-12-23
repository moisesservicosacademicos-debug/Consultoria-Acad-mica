"""Logomarca animada, conferida quadro a quadro (a cada 20 ms) direto no motor js/abertura-livro.js:
livro sempre dentro da linha interna da moldura, simetria em repouso, nenhum salto entre quadros, ponta do lápis no fim do traço.
Uso: python3 tests/sistema/livro.py"""
import re, sys, numpy as np, base64
from pathlib import Path
from playwright.sync_api import sync_playwright
R = Path(__file__).resolve().parents[2]; E = 4; ok = bad = 0
def chk(n, c, x=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1
    print('ok   ' if c else 'FALHA', n, '' if c else x)
d = re.search(r'<svg class="sp-logo"[^>]*><path[^>]* d="([^"]+)"', (R / 'index.html').read_text()).group(1)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(); pg.set_content('<canvas></canvas>'); pg.add_script_tag(path=str(R / 'js/abertura-livro.js'))
    pg.evaluate('''([d,e])=>{const cr=(w,h)=>{const x=document.createElement('canvas');x.width=w;x.height=h;return x};window.l=Livro(d,cr,e);window.c=document.querySelector('canvas');c.width=290*e;c.height=256*e;window.x=c.getContext('2d',{willReadFrequently:true});
      window.px=()=>{const a=x.getImageData(0,0,c.width,c.height).data;let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode.apply(null,a.subarray(i,i+32768));return btoa(s)}}''', [d, E])
    def q(t, so=None): return np.frombuffer(base64.b64decode(pg.evaluate('([t,s])=>{l.desenhar(x,t,s);return px()}', [t, so])), np.uint8).reshape(256 * E, 290 * E, 4).astype(int)
    U = lambda v, o: v / E + o
    lim = [999, -999, 999, -999]; ant = None; salto = (0, 0); meio = np.zeros(0)
    for k in range(0, 226):
        t = k * .02; a = q(t, 'livro'); al = a[:, :, 3]
        ys, xs = np.nonzero(al > 90); box = [U(xs.min(), -24), U(xs.max() + 1, -24), U(ys.min(), -50), U(ys.max() + 1, -50)]
        for i in range(4): lim[i] = (min if i % 2 == 0 else max)(lim[i], box[i])
        g = (a[::4, ::4, :3] * a[::4, ::4, 3:] / 255).mean(2)
        if ant is not None:
            s = np.abs(g - ant).mean(); salto = max(salto, (round(s, 2), round(t, 2)))
        ant = g
    chk('livro sempre dentro da linha interna da moldura (45–195 × 23–139)', lim[0] >= 45 and lim[1] <= 195 and lim[2] >= 23 and lim[3] <= 139, lim); print('     extremos em toda a animação: x %.2f–%.2f, y %.2f–%.2f' % tuple(lim))
    f = q(4.5, 'livro'); bra = (f[:, :, 3] > 200) & (f[:, :, 0] > 170)
    ys, xs = np.nonzero(bra); m = [U(xs.min(), -24) - 44, 196 - U(xs.max() + 1, -24), U(ys.min(), -50) - 22, 140 - U(ys.max() + 1, -50)]
    chk('margens iguais em repouso (diferença ≤ 0,5)', max(m) - min(m) <= .5, m); print('     margens até a moldura: esq %.2f, dir %.2f, alto %.2f, baixo %.2f' % tuple(m))
    c0 = int((120 + 24) * E); w = int(70 * E); e_, d_ = f[:, c0 - w:c0, 3] > 128, f[:, c0:c0 + w, 3][:, ::-1] > 128
    chk('páginas simétricas em relação à lombada', (e_ != d_).mean() < .001, (e_ != d_).mean())
    # monograma pousado × marca original desenhada direto, no mesmo lugar e tamanho
    pg.evaluate('''([d,e])=>{x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,c.width,c.height);const k=50/2472*e;x.setTransform(k,0,0,k,(120-67.5/2+24-25)*e-24*k,(84-4.8+50)*e-(2177/2+24)*k);x.fillStyle='#B88A3E';x.fill(new Path2D(d),'evenodd')}''', [d, E]); ref = np.frombuffer(base64.b64decode(pg.evaluate('px()')), np.uint8).reshape(256 * E, 290 * E, 4)[:, :, 3] > 127
    ouro = (f[:, :, 0] - f[:, :, 2] > 60) & (f[:, :, 3] > 200); dif = (ouro != ref).sum() / ref.sum()
    chk('monograma pousado idêntico à marca original (diferença < 3% nas bordas)', dif < .03, dif); print('     diferença: %.1f%%' % (dif * 100))
    chk('nenhum salto entre quadros seguidos', salto[0] < 9, salto); print('     maior mudança entre dois quadros:', salto)
    chk('repouso é imóvel', np.abs(q(4.4) - q(4.8)).max() <= 2, np.abs(q(4.4) - q(4.8)).max())
    # ponta do lápis × fim do traço: o traço cresce sem recuar e a ponta (azul-escura) está sobre ele
    larg = []; dist = []
    for k in range(0, 24):
        t = 2.9 + k * .012; a = q(t); y = int((57 + 50) * E); lin = a[y, :, :]; tr = np.nonzero((np.abs(lin - [142, 157, 188, 255]).sum(1) < 30))[0]
        po = np.argwhere((a[:, :, 0] < 40) & (a[:, :, 2] > 80) & (a[:, :, 2] < 115) & (a[:, :, 3] > 240)); po = po[(po[:, 0] < y + 3 * E) & (po[:, 0] > y - 8 * E)]
        if len(tr) and len(po): larg.append(tr.max()); dist.append((po[po[:, 0].argmax()][1] - tr.max()) / E)
    chk('traço cresce de forma contínua', len(larg) > 12 and all(b_ >= a_ for a_, b_ in zip(larg, larg[1:])), larg)
    chk('ponta do lápis acompanha o fim do traço (≤ 2 unidades)', max(map(abs, dist)) <= 2, [round(v, 1) for v in dist])
    ini, fim = q(4.36 + .5), q(4.36 + .5 + 2.5 - .001); v1, v2 = np.abs(q(4.85) - ini).mean(), np.abs(fim - q(4.36 + 3.01)).mean(); chk('nova passada emenda sem corte', v1 < .3 and v2 < .3, (v1, v2))
    ms = pg.evaluate('()=>{const n=performance.now();for(let i=0;i<200;i++){l.desenhar(x,1.2+i*.008);x.getImageData(0,0,1,1)}return (performance.now()-n)/200}'); chk('desenho barato (< 8 ms por quadro, sem placa de vídeo)', ms < 8, ms); print('     %.1f ms por quadro' % ms)
    b.close()
print(f'livro: {ok}/{ok + bad}'); sys.exit(bad > 0)
