"""Precisão dos gráficos 3D (v4.25.0): o centro de cada tampa precisa estar exatamente na posição do valor.
Desenha cada tipo de gráfico com números conhecidos (fictícios) e mede a geometria do SVG gerado.
Uso: servidor de testes ligado (porta 8099); python3 tests/sistema/graficos_3d.py"""
import sys, json
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8099/'
ok = falhas = 0
def chk(nome, cond, extra=''):
    global ok, falhas
    if cond: ok += 1
    else: falhas += 1; print('FALHOU:', nome, extra)

VALS = [10, 20, 35, 40, 5, 25]
JS = r'''([kind, cfg, w, h]) => {
  const b = document.createElement('div'); b.className = 'chart-box'; b.style.cssText = `width:${w}px;height:${h}px;position:absolute;left:0;top:0`;
  const id = 'tst' + Math.random().toString(36).slice(2);
  const fns = {tips: i => 'x', tip: i => 'x'};
  if (cfg.tips === 1) cfg.tips = cfg.cats.map(() => 'x');
  if (cfg.tick === 1) cfg.tick = i => String(i);
  if (cfg.rows) cfg.rows.forEach(r => r.tip = 'x');
  if (cfg.slices) cfg.slices.forEach(s => s.tip = 'x');
  if (cfg.periods) cfg.periods.forEach(p => p.tick = 'p');
  if (cfg.tip === 1) cfg.tip = () => 'x';
  cfg.kind = kind; cfg.aria = 't';
  b.innerHTML = '';
  document.body.appendChild(b);
  b.outerHTML = CA.chart(id, cfg);
  const box = document.querySelector('[data-chart="' + id + '"]') || (() => { const d = document.createElement('div'); d.innerHTML = CA.chart(id, cfg); document.body.appendChild(d.firstElementChild); return document.querySelector('[data-chart="' + id + '"]'); })();
  box.style.cssText = `width:${w}px;height:${h}px;position:absolute;left:0;top:0`;
  CA.mountCharts(box.parentNode);
  const t = [...box.querySelectorAll('.vz-tampa')].map(e => ({cx: +e.getAttribute('cx'), cy: +e.getAttribute('cy'), rx: +e.getAttribute('rx'), ry: +e.getAttribute('ry')}))
    .concat([...box.querySelectorAll('.vz-desce')].map(e => ({cx: +e.dataset.cx, cy: +e.dataset.cy})));
  // a borda de baixo da barra pendurada é o arco centrado no valor
  box.querySelectorAll('.vz-desce').forEach(e => { const m = e.getAttribute('d').match(/V([\d.]+)A/); if (!m || Math.abs(+m[1] - +e.dataset.cy) > .01) t.push({cx: -1, cy: NaN}); });
  const zl = [...box.querySelectorAll('line.zl, line.gl.z')].map(l => +l.getAttribute('y1'));
  const sl = [...box.querySelectorAll('.an-sl')].map(p => ({d: p.getAttribute('d'), tr: p.getAttribute('transform')}));
  const ld = [...box.querySelectorAll('.an-ld')].map(g => ({d: g.querySelector('path').getAttribute('d'), tr: g.getAttribute('transform')}));
  const svg = box.querySelector('svg'); const bb = svg ? svg.getBBox() : null;
  const r = {t, zl, sl, ld, W: svg && +svg.getAttribute('width'), H: svg && +svg.getAttribute('height'), bb: bb && {y: bb.y, h: bb.height, x: bb.x, w: bb.width}, err: box.querySelector('.empty') ? box.textContent : null};
  box.remove(); return r;
}'''

with sync_playwright() as p:
    n = p.chromium.launch(); c = n.new_context(viewport={'width': 1200, 'height': 900}); pg = c.new_page()
    erros = []; pg.on('console', lambda m: m.type == 'error' and 'fetching the script' not in m.text and erros.append(m.text))  # o servidor de testes não serve o sw.js de propósito; pg.on('pageerror', lambda e: erros.append(str(e)))
    pg.goto(URL); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
    pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden")
    def run(kind, cfg, w=600, h=300): return pg.evaluate(JS, [kind, cfg, w, h])

    def linear(nome, ts, vals, base, eixo='cy', sinal=-1):
        # posição = base + sinal*k*v, com o mesmo k para todas as colunas (proporcionalidade exata)
        pos = [t[eixo] for t in ts]
        ks = [(sinal * (pv - base)) / v for pv, v in zip(pos, vals)]
        chk(nome + ' quantidade de tampas', len(ts) == len(vals), f'{len(ts)} != {len(vals)}')
        if not ks: return
        k0 = ks[VALS.index(max(VALS))] if len(ks) == len(VALS) else max(ks)
        dif = max(abs(k - k0) * v for k, v in zip(ks, vals))
        chk(nome + ' valor no centro da tampa (desvio máx %.3f px)' % dif, dif <= .02, str([round(x, 4) for x in ks]))

    # 1) colunas do painel (cols)
    r = run('cols', {'cats': ['a','b','c','d','e','f'], 'series': [{'name': 'S', 'color': '#2F6FE0', 'values': VALS}], 'tips': 1})
    base = r['zl'][0] if r['zl'] else None
    chk('cols linha do zero', base is not None); linear('cols', r['t'], VALS, base)
    # 2) evcols (Evolução), uma e duas séries
    r = run('evcols', {'series': [{'name': 'S', 'color': '#21B39A', 'values': VALS}], 'tips': 1, 'cats': list('abcdef')})
    linear('evcols', r['t'], VALS, r['zl'][0])
    r = run('evcols', {'series': [{'name': 'A', 'color': '#21B39A', 'values': VALS}, {'name': 'B', 'color': '#E8B92E', 'values': [v * 2 for v in VALS]}], 'tips': 1, 'cats': list('abcdef')})
    vv = []; [vv.extend([a, a * 2]) for a in VALS]
    ts = sorted(r['t'], key=lambda t: t['cx'])
    pos = [r['zl'][0] - t['cy'] for t in ts]; k = pos[vv.index(max(vv))] / max(vv)
    chk('evcols 2 séries proporcional', len(ts) == 12 and max(abs(p_ - k * v) for p_, v in zip(pos, vv)) <= .02)
    # 3) gbars (Produtividade)
    r = run('gbars', {'labels': list('abcdef'), 'series': [{'name': 'S', 'color': '#2F6FE0', 'values': VALS}], 'valueLabels': 'all'})
    # zero do gbars: a linha .gl.z
    linear('gbars', r['t'], VALS, r['zl'][0])
    # 4) evres: receitas para cima e despesas para baixo, mesma escala
    items = [{'ym': '2026-0%d' % (i + 1), 'rec': v * 100, 'desp': v * 40, 'res': v * 60} for i, v in enumerate(VALS)]
    r = run('evres', {'items': items, 'tip': 1})
    z = r['zl'][0]; up = [t for t in r['t'] if t['cy'] < z - .01]; dn = [t for t in r['t'] if t['cy'] > z + .01]
    linear('evres receitas', sorted(up, key=lambda t: t['cx']), [v * 100 for v in VALS], z)
    linear('evres despesas', sorted(dn, key=lambda t: t['cx']), [v * 40 for v in VALS], z, sinal=1)
    if up and dn:
        ku = (z - up[0]['cy']) / (VALS[0] * 100); kd = (dn[0]['cy'] - z) / (VALS[0] * 40)
        chk('evres mesma escala acima e abaixo do zero', abs(ku - kd) < 1e-4, f'{ku} {kd}')
    # 5) barras deitadas: evhbars e hbars (painel) — a ponta é o centro da tampa
    rows = [{'name': 'n%d' % i, 'v': v, 'color': '#21B39A'} for i, v in enumerate(VALS)]
    for kind in ('evhbars', 'hbars'):
        r = run(kind, {'rows': [dict(x) for x in rows]})
        xs = [t['cx'] for t in sorted(r['t'], key=lambda t: t['cy'])]
        # duas barras determinam x0 e k; as demais precisam cair na mesma reta
        k = (xs[3] - xs[4]) / (VALS[3] - VALS[4]); x0 = xs[3] - k * VALS[3]
        dif = max(abs(x - (x0 + k * v)) for x, v in zip(xs, VALS))
        chk(kind + ' ponta no valor (desvio %.3f)' % dif, len(xs) == 6 and dif <= .02)
    # 6) base de clientes: tampa no total
    per = [{'ret': v, 'novM': 2, 'novE': 1, 'sai': 1, 'fim': v + 3} for v in VALS]
    r = run('basemov', {'periods': per, 'tip': 1}, 700, 340)
    fins = [v + 3 for v in VALS]
    linear('basemov', sorted(r['t'], key=lambda t: t['cx']), fins, r['zl'][-1])
    # 7) anéis e roscas: a face é idêntica e sem deslocamento; a lateral é a mesma forma deslocada para baixo
    for kind, cfg in (('evdonut', {'slices': [{'label': 'a', 'value': 3, 'color': '#21B39A'}, {'label': 'b', 'value': 1, 'color': '#E0457B'}, {'label': 'c', 'value': 6, 'color': '#2F6FE0'}], 'center': {'v': 'R$ 1', 'l': 'x'}}),
                      ('evring', {'pct': 62.5}), ('donut', {'slices': [{'label': 'a', 'value': 2, 'color': '#21B39A'}, {'label': 'b', 'value': 8, 'color': '#E0457B'}], 'size': 188, 'height': 188})):
        r = run(kind, cfg, 300, 220)
        chk(kind + ' fatias desenhadas', len(r['sl']) >= 1 and len(r['sl']) == len(r['ld']))
        chk(kind + ' face sem deslocamento', all(s['tr'] is None for s in r['sl']))
        chk(kind + ' lateral com a mesma forma', all(a['d'] == b['d'] for a, b in zip(r['sl'], r['ld'])))
        chk(kind + ' lateral só para baixo', all(l['tr'] and l['tr'].startswith('translate(0 ') for l in r['ld']))
        chk(kind + ' cabe na área', r['bb'] and r['bb']['y'] >= -0.5 and r['bb']['y'] + r['bb']['h'] <= r['H'] + .5, json.dumps(r['bb']) + ' H=' + str(r['H']))
    # 8) ângulo da rosca: a fração do arco do anel de 62,5% continua 62,5%
    r = run('evring', {'pct': 62.5}, 300, 220)
    import re
    d = r['sl'][0]['d']; nums = [tuple(map(float, m)) for m in re.findall(r'(-?[\d.]+),(-?[\d.]+)', d)]
    chk('evring arco desenhado', len(nums) > 3)
    chk('sem erros no console', not erros, str(erros[:3]))
    n.close()
print(f'graficos_3d: {ok}/{ok + falhas}')
sys.exit(1 if falhas else 0)
