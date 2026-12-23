"""Monograma MS em relevo dourado, calculado a partir do mesmo vetor (o contorno não muda).

Uso: python3 tests/pwa/gerar_relevo.py      (precisa de rsvg-convert, numpy, scipy e Pillow)
Saídas: assets/marca/monograma-3d.webp (abertura do sistema) e assets/app-maskable-3d-192/512.png (ícone e abertura do Android).
Troque o nome dos ícones ao mudar o desenho: o Android só busca de novo quando o endereço muda.
"""
import os, subprocess, tempfile
import numpy as np
from PIL import Image
from scipy import ndimage as nd, sparse as sp
from scipy.sparse.linalg import splu
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
W,H=1236,1089; M=60  # meia resolução do vetor + margem para sombra
S = 4  # superamostragem do contorno
with tempfile.TemporaryDirectory() as t:
    subprocess.run(['rsvg-convert', '-w', str(W*S), '-h', str(H*S), RAIZ+'/assets/marca/monograma-ms.svg', '-o', t+'/m.png'], check=True)
    m = np.asarray(Image.open(t+'/m.png').convert('RGBA'), float)[..., 3]/255
a=np.pad(m.reshape(H,S,W,S).mean((1,3)),M); h_,w_=a.shape
dentro=a>.02
# inflação: ∇²u=-1 com u=0 na borda; sqrt(2u) dá seção arredondada, sem vincos
idx=-np.ones(a.shape,int); n=dentro.sum(); idx[dentro]=np.arange(n); y,x=np.nonzero(dentro)
I=[np.arange(n)];J=[np.arange(n)];V=[np.full(n,4.)]
for dy,dx in((0,1),(1,0),(0,-1),(-1,0)):
    q=idx[y+dy,x+dx]; k=q>=0; I.append(np.nonzero(k)[0]);J.append(q[k]);V.append(np.full(k.sum(),-1.))
A=sp.csc_matrix((np.concatenate(V),(np.concatenate(I),np.concatenate(J))))
u=np.zeros(a.shape); u[dentro]=splu(A,permc_spec='MMD_AT_PLUS_A',options=dict(SymmetricMode=True)).solve(np.ones(n))
tubo=np.sqrt(2*u)
R=78.; z=R*np.tanh(tubo/R)*1.0        # traços largos ganham face; finos ficam roliços
z=nd.gaussian_filter(z,2.2)
gy,gx=np.gradient(z); k=.82
N=np.dstack([-gx*k,gy*k,np.ones_like(z)]); N/=np.linalg.norm(N,axis=2,keepdims=True)
nx,ny,nz=N[...,0],N[...,1],N[...,2]
# reflexo (câmera de frente): r = 2(n·v)n - v ; leve variação de perspectiva para o brilho correr pela peça
yy,xx=np.mgrid[0:h_,0:w_]; px=(xx-w_/2)/w_; py=-(yy-h_/2)/w_
v=np.dstack([-px*.55,-py*.55,np.ones_like(px)]); v/=np.linalg.norm(v,axis=2,keepdims=True)
nv=(N*v).sum(2); r=2*nv[...,None]*N-v; rx,ry,rz=r[...,0],r[...,1],r[...,2]
ss=lambda e0,e1,t:(lambda q:q*q*(3-2*q))(np.clip((t-e0)/(e1-e0),0,1))
def caixa(cx,cy,lx,ly,s):  # softbox em coordenadas de direção
    return ss(lx+s,lx,abs(rx-cx))*ss(ly+s,ly,abs(ry-cy))
# estúdio: céu quente degradê, chão escuro, softbox grande no alto à esquerda, faixa lateral e contraluz
amb=.20+.62*ss(-.80,.75,ry*.85-rx*.35)
amb-= .20*ss(.05,-.55,ry)*ss(-.2,.5,rx)
luz=amb+1.30*caixa(-.36,.44,.24,.17,.13)+.55*caixa(.62,.25,.08,.45,.12)+.25*caixa(-.80,-.10,.06,.35,.10)+.22*caixa(.15,-.72,.35,.05,.12)
luz+=.20*ss(.2,1.,rz)                     # face voltada para a câmera não apaga
# oclusão: junto às bordas de outra peça e no pé dos relevos
viz=nd.gaussian_filter(z,16); oc=np.clip(1-.012*np.maximum(viz-z,0)-0.0,0.55,1); luz*=oc
luz=.17+luz*.90+.10*np.exp(-luz*3)   # sombra em bronze, nunca preta
ouro=np.array([.93,.665,.275]); fres=(1-np.clip(nv,0,1))**5
F=ouro+(1-ouro)*fres[...,None]
cor=F*luz[...,None]*1.02
cor+=np.array([.03,.05,.10])*(ss(.1,-.8,ry)*.55)[...,None]*.5   # azul do fundo refletido embaixo
esp=np.clip(caixa(-.36,.44,.15,.09,.12),0,1)**1.5; cor+=np.array([1,.96,.86])*(.30*esp)[...,None]
cor=np.where(cor>.8,.8+.2*np.tanh((cor-.8)/.2*.75),cor); 
srgb=np.clip(cor,0,1)**(1/1.75)
# parede lateral (espessura) logo abaixo da face, em bronze escuro, e sombra suave no azul
E=9; lado=np.zeros_like(a)
for i in range(1,E+1): lado=np.maximum(lado,nd.shift(a,(i,i*.18),order=1))
t=np.clip((nd.gaussian_filter(lado,1)),0,1)
corl=np.array([.40,.245,.07])*(.75+.5*np.linspace(1,.4,h_)[:,None,None])
s1=nd.gaussian_filter(nd.shift(a,(16,4),order=1),9)*.42; s2=nd.gaussian_filter(nd.shift(a,(26,6),order=1),20)*.30
som=1-(1-s1)*(1-s2); cs=np.array([.03,.10,.27])
def sobre(cb,ab,cf,af):
    ao=af+ab*(1-af); return np.where(ao[...,None]>1e-6,(cf*af[...,None]+cb*(ab*(1-af))[...,None])/np.maximum(ao,1e-6)[...,None],cb),ao
C=np.broadcast_to(cs,srgb.shape); C,Al=sobre(C,som,np.broadcast_to(corl,srgb.shape),lado); C,Al=sobre(C,Al,srgb,a)
im = Image.fromarray((np.dstack([C, Al]).clip(0, 1)*255+.5).astype('uint8'), 'RGBA')
A = lambda *p: os.path.join(RAIZ, 'assets', *p)
im.resize((678, round(678*h_/w_)), Image.LANCZOS).save(A('marca', 'monograma-3d.webp'), quality=80, alpha_quality=60, method=6)
for lado in (192, 512):  # mesmo tamanho do ícone anterior (54% da largura), agora no centro exato
    e = 4; k = lado*e*.54/W; q = im.resize((round(w_*k), round(h_*k)), Image.LANCZOS)
    f = Image.new('RGBA', (lado*e, lado*e), '#1F4E9E'); f.alpha_composite(q, ((lado*e-q.width)//2, (lado*e-q.height)//2))
    f.resize((lado, lado), Image.LANCZOS).convert('RGB').save(A('app-maskable-3d-%d.png' % lado), optimize=True)
if os.environ.get('MESTRE'): im.save(os.environ['MESTRE'])
print('relevo gerado; cor média da face', (srgb[a > .9].mean(0)*255).round())
