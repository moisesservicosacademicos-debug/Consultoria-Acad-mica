"""Gera todos os ícones do aplicativo a partir do arquivo mestre vetorial.

Mestre: assets/marca/monograma-ms.svg (monograma MS dourado, vetorizado da logomarca oficial).
Uso:    python3 tests/pwa/gerar_icones.py      (precisa de rsvg-convert e Pillow)

Cada tamanho é desenhado direto do vetor, sem ampliar imagem pequena, por isso fica nítido.
"""
import os, re, subprocess, tempfile
from PIL import Image

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MESTRE = os.path.join(RAIZ, 'assets', 'marca', 'monograma-ms.svg')
FUNDO = '#081D3C'   # azul-marinho da tela de acesso, igual ao manifesto e ao primeiro quadro do sistema
_svg = open(MESTRE, encoding='utf-8').read()
VB = [float(x) for x in re.search(r'viewBox="([^"]+)"', _svg).group(1).split()]
PATH = re.search(r'(<path[^>]+/>)', _svg).group(1)

def icone(lado, logo_frac, raio_frac=0.0, fundo=FUNDO):
    """SVG quadrado com fundo azul e o monograma centralizado ocupando logo_frac da largura."""
    w = lado * logo_frac; esc = w / VB[2]; h = VB[3] * esc
    x = (lado - w) / 2 - VB[0] * esc
    y = (lado - h) / 2 - VB[1] * esc + lado * 0.012  # leve ajuste óptico: o livro pesa embaixo
    r = lado * raio_frac
    fundo_el = '<rect width="%g" height="%g" rx="%g" fill="%s"/>' % (lado, lado, r, fundo) if fundo else ''
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">%s'
            '<g transform="translate(%.3f %.3f) scale(%.6f)">%s</g></svg>') % (lado, lado, lado, lado, fundo_el, x, y, esc, PATH)

def png(svg, lado, destino, rgb=False):
    with tempfile.NamedTemporaryFile('w', suffix='.svg', delete=False) as f: f.write(svg); nome = f.name
    grande = nome + '.png'
    subprocess.run(['rsvg-convert', '-w', str(lado * 4), '-h', str(lado * 4), nome, '-o', grande], check=True)
    im = Image.open(grande).convert('RGBA').resize((lado, lado), Image.LANCZOS)  # 4x supersampling
    if rgb: im = im.convert('RGB')
    im.save(destino, optimize=True); os.remove(nome); os.remove(grande)

A = lambda *p: os.path.join(RAIZ, 'assets', *p)
for lado in (192, 512):
    png(icone(lado, 0.60, 0.22), lado, A('app-marinho-%d.png' % lado))                 # purpose any (cantos arredondados)
    png(icone(lado, 0.54), lado, A('app-marinho-maskable-%d.png' % lado), rgb=True)   # purpose maskable (zona segura de 80%)
png(icone(180, 0.62), 180, A('app-marinho-apple-180.png'), rgb=True)                 # iPhone (o iOS arredonda sozinho)
png(icone(48, 0.70, 0.22), 48, A('favicon-48.png'))
png(icone(32, 0.74, 0.22), 32, A('favicon-32.png'))
png(icone(1024, 0.60, 0.22), 1024, A('marca', 'icone-1024.png'))             # cópia em alta para outros usos
print('ícones gerados')
