/* Gráficos da tela "Evolução desde o início" (v4.5.0), no padrão visual dos modelos enviados:
   colunas planas, receitas para cima e despesas para baixo, linha de lucro com marcadores,
   área com degradê, anel de margem, rosca com percentuais, mostrador com ponteiro e barras horizontais.
   Todos usam o mesmo balão de detalhes do sistema (passar o mouse ou tocar). */
'use strict';
(function (CA) {
  var esc = CA.esc, G = CA._g, K = CA.KINDS;
  var r2 = function (v) { return Math.round(v * 100) / 100; };
  var MES3U = function (ym) { return CA.MES3[+ym.slice(5, 7) - 1].toUpperCase(); };
  function svgOpen(W, H, aria, extra) { return '<svg class="evx ' + (extra || '') + '" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(aria || '') + '">'; }
  function grad(id, c1, c2, vert) { return '<linearGradient id="' + id + '" x1="0" y1="0" x2="' + (vert === false ? 1 : 0) + '" y2="' + (vert === false ? 0 : 1) + '"><stop offset="0" style="stop-color:' + c1 + '"/><stop offset="1" style="stop-color:' + c2 + '"/></linearGradient>'; }
  /* Volume (3D) no mesmo padrão do painel: frente, topo mais claro e lateral mais escura */
  var dark = function (c, p) { return 'color-mix(in srgb, ' + c + ' ' + (p || 68) + '%, #0B1020)'; }, lite = function (c) { return 'color-mix(in srgb, ' + c + ' 76%, #fff)'; };
  function box3d(x, y, w, h, front, base, d, cls) {
    var top = 'M' + r2(x) + ',' + r2(y) + 'L' + r2(x + d) + ',' + r2(y - d) + 'L' + r2(x + w + d) + ',' + r2(y - d) + 'L' + r2(x + w) + ',' + r2(y) + 'Z';
    var side = 'M' + r2(x + w) + ',' + r2(y) + 'L' + r2(x + w + d) + ',' + r2(y - d) + 'L' + r2(x + w + d) + ',' + r2(y + h - d) + 'L' + r2(x + w) + ',' + r2(y + h) + 'Z';
    return '<g class="' + (cls || 'b') + '"><path d="' + side + '" style="fill:' + dark(base) + '"/><path d="' + top + '" style="fill:' + lite(base) + '"/><rect x="' + r2(x) + '" y="' + r2(y) + '" width="' + r2(w) + '" height="' + r2(h) + '" style="fill:' + front + '"/></g>';
  }
  // barra pendurada abaixo do zero (despesas): só a lateral aparece, o topo fica escondido na linha do zero
  function box3dDown(x, y, w, h, front, base, d) {
    var side = 'M' + r2(x + w) + ',' + r2(y) + 'L' + r2(x + w + d) + ',' + r2(y - d) + 'L' + r2(x + w + d) + ',' + r2(y + h - d) + 'L' + r2(x + w) + ',' + r2(y + h) + 'Z';
    return '<g class="b"><path d="' + side + '" style="fill:' + dark(base) + '"/><rect x="' + r2(x) + '" y="' + r2(y) + '" width="' + r2(w) + '" height="' + r2(h) + '" style="fill:' + front + '"/></g>';
  }
  // base em profundidade de um anel (fatias deslocadas para baixo e escurecidas)
  function ringBase(cx, cy, ro, ri, a0, a1, color, dz) { return '<path d="' + arcBand(cx, cy + dz, ro, ri, a0, a1) + '" style="fill:' + dark(color, 62) + '"/>'; }
  function uid(box) { return 'g' + String(box.getAttribute('data-chart') || Math.random()).replace(/[^a-z0-9]/gi, ''); }

  /* rótulos do eixo X: meses quando cabem, senão um a cada k meses (sempre inclui o último) */
  function xLabels(yms, st) {
    var n = yms.length, longF = n > 13, w = longF ? 40 : 26, k = Math.max(1, Math.ceil((w + 6) / st));
    if (longF) { var opts = [1, 2, 3, 4, 6, 12]; for (var j = 0; j < opts.length; j++) if (opts[j] >= k) { k = opts[j]; break; } }
    return yms.map(function (ym, i) { return (n - 1 - i) % k === 0 ? (longF ? MES3U(ym) + '/' + ym.slice(2, 4) : MES3U(ym)) : ''; });
  }
  // rótulo do eixo X sempre dentro do gráfico (o primeiro e o último não passam da borda)
  function lx(t, x, W) { var h = String(t).length * 3.3 + 1; return Math.max(h, Math.min(W - h, x)); }
  function pick(box, n, L, st, fn) {
    if (!fn) return;
    var sv = box.querySelector('svg'); sv.style.cursor = 'pointer';
    sv.addEventListener('click', function (e) { var r = sv.getBoundingClientRect(), k = Math.floor((e.clientX - r.left - L) / st); if (k >= 0 && k < n) fn(k); });
  }

  /* ===== Análise de resultados (modelo "Receita líquida"): eixo de valores, receitas para cima, despesas para baixo
     na MESMA escala, linha de lucro com marcadores, colunas com volume. Funciona por mês ou por trimestre. ===== */
  K.evres = function (box, cfg) {
    var ms = cfg.items, n = ms.length, W = Math.max(260, box.clientWidth), H = Math.max(100, box.clientHeight || cfg.height || 260), id = uid(box);
    if (!n) { box.innerHTML = '<div class="empty">Sem dados para o período.</div>'; return; }
    var up = 0, dn = 0; ms.forEach(function (m) { up = Math.max(up, m.rec, m.res); dn = Math.max(dn, m.desp, -Math.min(0, m.res)); });
    // passo "redondo" do eixo e quantas linhas acima/abaixo do zero
    var big = Math.max(up, dn, 1), mag = Math.pow(10, Math.floor(Math.log(big / 4) / Math.LN10)), step = mag;
    [1, 2, 2.5, 5, 10].some(function (f) { step = f * mag; return big / step <= 5; });
    var ku = Math.max(1, Math.ceil(up / step - 1e-9)), kd = dn > 0 ? Math.max(1, Math.ceil(dn / step - 1e-9)) : 0, kt = ku + kd;
    var lab = function (v) { return CA.brl(Math.abs(v)); }, lw = 0;
    for (var t = -kd; t <= ku; t++) lw = Math.max(lw, lab(t * step).length);
    var L = Math.round(lw * 5.9 + 12), R = 10, T = 10, B = 24, ph = H - T - B, zy = T + ph * ku / kt, k = ph / (kt * step);
    var st = (W - L - R) / n, cx = function (i) { return L + st * i + st / 2; }, bw = Math.max(3, Math.min(st * .56, 46)), dd = Math.max(2, Math.min(7, bw * .22));
    var labs = cfg.quarters ? ms.map(function (m) { return m.lab; }) : xLabels(ms.map(function (m) { return m.ym; }), st);
    if (cfg.quarters) { var kq = Math.max(1, Math.ceil(36 / st)); labs = labs.map(function (l, i) { return (n - 1 - i) % kq === 0 ? l : ''; }); }
    var s = svgOpen(W, H, cfg.aria, 'evres') + '<defs>' + grad(id + 'r', 'var(--ev-rl-1)', 'var(--ev-rl-2)') + grad(id + 'd', 'var(--ev-cu-2)', 'var(--ev-cu-1)') + '</defs>';
    for (t = -kd; t <= ku; t++) {
      var gy = r2(zy - t * step * k);
      s += '<line class="' + (t === 0 ? 'zl' : 'gl') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '"/><text class="yt" x="' + (L - 8) + '" y="' + r2(gy + 4) + '" text-anchor="end">' + lab(t * step) + '</text>';
    }
    var pts = [];
    ms.forEach(function (m, i) {
      var x = cx(i) - bw / 2, op = m.partial ? ' style="opacity:.5"' : '';
      s += '<g class="col' + (i === cfg.sel ? ' sel' : '') + '" data-i="' + i + '"><rect class="hl" x="' + r2(L + st * i + 1) + '" y="' + T + '" width="' + r2(Math.max(1, st - 2)) + '" height="' + ph + '" rx="4"/>';
      if (m.rec > 0) { var h = Math.max(1.5, m.rec * k); s += '<g' + op + '>' + box3d(x, zy - h, bw - dd, h, 'url(#' + id + 'r)', 'var(--ev-rl-1)', dd) + '</g>'; }
      if (m.desp > 0) { var hd = Math.max(1.5, m.desp * k); s += '<g' + op + '>' + box3dDown(x, zy, bw - dd, hd, 'url(#' + id + 'd)', 'var(--ev-cu-1)', dd) + '</g>'; }
      if (labs[i]) s += '<text class="xt' + (i === cfg.sel ? ' on' : '') + '" x="' + r2(lx(labs[i], cx(i), W)) + '" y="' + (H - 6) + '" text-anchor="middle">' + labs[i] + '</text>';
      s += '</g>';
      pts.push([r2(cx(i)), r2(zy - m.res * k)]);
    });
    s += '<polyline class="lucro3" points="' + pts.map(function (p) { return r2(p[0] + 1.5) + ',' + r2(p[1] + 2); }).join(' ') + '"/><polyline class="lucro" points="' + pts.map(function (p) { return p.join(','); }).join(' ') + '"/>';
    var dr = st >= 22 ? 3.6 : st >= 12 ? 3 : 2.2;
    pts.forEach(function (p, i) { s += '<circle class="dot' + (i === cfg.sel ? ' sel' : '') + '" cx="' + p[0] + '" cy="' + p[1] + '" r="' + dr + '"/>'; });
    s += '<rect class="hit" x="0" y="0" width="' + W + '" height="' + H + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s; G.hoverCols(box, n, L, st, cx, bw, cfg.tip); pick(box, n, L, st, cfg.onPick);
  };

  /* ===== Evolução da receita: área com degradê, marcadores e média de 3 meses ===== */
  K.evarea = function (box, cfg) {
    var ms = cfg.months, n = ms.length, W = Math.max(260, box.clientWidth), H = Math.max(140, box.clientHeight || cfg.height || 260), id = uid(box);
    if (!n) { box.innerHTML = '<div class="empty">Sem dados para o período.</div>'; return; }
    var L = 10, R = 10, T = 14, B = 24, st = (W - L - R) / n, cx = function (i) { return L + st * i + st / 2; };
    var mx = 1; ms.forEach(function (m, i) { mx = Math.max(mx, m.rec, cfg.avg[i] || 0); });
    var y = function (v) { return T + (H - T - B) * (1 - v / (mx * 1.08)); }, base = y(0), labs = xLabels(ms.map(function (m) { return m.ym; }), st);
    var pts = ms.map(function (m, i) { return [r2(cx(i)), r2(y(m.rec))]; });
    var s = svgOpen(W, H, cfg.aria, 'evarea') + '<defs><linearGradient id="' + id + 'a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--ev-area);stop-opacity:.55"/><stop offset="1" style="stop-color:var(--ev-area);stop-opacity:.04"/></linearGradient></defs>';
    s += '<line class="zl" x1="' + L + '" x2="' + (W - R) + '" y1="' + r2(base) + '" y2="' + r2(base) + '"/>';
    for (var i = 0; i < n; i++) s += '<g class="col" data-i="' + i + '"><rect class="hl" x="' + r2(L + st * i + 1) + '" y="' + T + '" width="' + r2(Math.max(1, st - 2)) + '" height="' + r2(base - T) + '" rx="5"/>' + (labs[i] ? '<text class="xt" x="' + r2(lx(labs[i], cx(i), W)) + '" y="' + (H - 6) + '" text-anchor="middle">' + labs[i] + '</text>' : '') + '</g>';
    s += '<path class="area" d="M' + pts[0][0] + ',' + r2(base) + 'L' + pts.map(function (p) { return p.join(','); }).join('L') + 'L' + pts[n - 1][0] + ',' + r2(base) + 'Z" fill="url(#' + id + 'a)"/>';
    var rb = 4, back = pts.map(function (p) { return [r2(p[0] + rb), r2(p[1] - rb)]; });
    s += '<polygon class="arib" points="' + pts.concat(back.slice().reverse()).map(function (p) { return p.join(','); }).join(' ') + '"/><polyline class="arl2" points="' + back.map(function (p) { return p.join(','); }).join(' ') + '"/>';
    s += '<polyline class="arl" points="' + pts.map(function (p) { return p.join(','); }).join(' ') + '"/>';
    var av = []; cfg.avg.forEach(function (v, i) { if (v != null) av.push([r2(cx(i)), r2(y(v))]); });
    if (av.length > 1) s += '<polyline class="avg" points="' + av.map(function (p) { return p.join(','); }).join(' ') + '"/>';
    var dr = st >= 22 ? 4.5 : st >= 12 ? 3.2 : 2.2;
    pts.forEach(function (p, i) { s += '<circle class="adot' + (cfg.partialLast && i === n - 1 ? ' part' : '') + '" cx="' + p[0] + '" cy="' + p[1] + '" r="' + dr + '"/>'; });
    s += '<rect class="hit" x="0" y="0" width="' + W + '" height="' + H + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s; G.hoverCols(box, n, L, st, cx, 8, cfg.tip);
  };

  /* ===== Anel da margem líquida (modelo "Margem líquida") ===== */
  function arcBand(cx, cy, ro, ri, a0, a1) {
    var p = function (r, a) { return r2(cx + r * Math.cos(a)) + ',' + r2(cy + r * Math.sin(a)); }, big = a1 - a0 > Math.PI ? 1 : 0;
    return 'M' + p(ro, a0) + 'A' + ro + ',' + ro + ' 0 ' + big + ' 1 ' + p(ro, a1) + 'L' + p(ri, a1) + 'A' + ri + ',' + ri + ' 0 ' + big + ' 0 ' + p(ri, a0) + 'Z';
  }
  K.evring = function (box, cfg) {
    var W = Math.max(120, box.clientWidth), H = Math.max(90, box.clientHeight || cfg.height || 220), id = uid(box);
    var sz = Math.min(W, H) - 6, cx = Math.round(W / 2), ro = Math.floor(sz / 2) - 2, ri = Math.round(ro * .72), dz = Math.max(3, Math.round(ro * .08)), cy = Math.round(H / 2 - dz / 2);
    var pct = cfg.pct, f = Math.max(0, Math.min(100, pct)) / 100, a0 = -Math.PI / 2;
    var s = svgOpen(W, H, cfg.aria, 'evring') + '<defs>' + grad(id + 'g', 'var(--ev-cy-1)', 'var(--ev-cy-2)', true) + '</defs>';
    var full = function (r0, r1, yy) { return arcBand(cx, yy, r0, r1, a0, a0 + Math.PI) + arcBand(cx, yy, r0, r1, a0 + Math.PI, a0 + 2 * Math.PI - 1e-4); }, ae = a0 + 2 * Math.PI * Math.min(f, .9999);
    s += '<g class="rg" data-t="0"><rect x="0" y="0" width="' + W + '" height="' + H + '" fill="transparent"/>';
    // base em profundidade: parte vazia em cinza escuro, parte preenchida em azul escuro
    s += '<path d="' + full(ro, ri, cy + dz) + '" style="fill:var(--ev-ring-d)"/>';
    if (f > 0) s += '<path d="' + (f >= .9999 ? full(ro, ri, cy + dz) : arcBand(cx, cy + dz, ro, ri, a0, ae)) + '" style="fill:var(--ev-cy-d)"/>';
    s += '<path class="trkf" d="' + full(ro, ri, cy) + '"/>';
    if (f > 0) s += '<path class="arc" d="' + (f >= .9999 ? full(ro, ri, cy) : arcBand(cx, cy, ro, ri, a0, ae)) + '" fill="url(#' + id + 'g)"/>';
    var txt = (pct < 0 ? '−' : '') + Math.abs(Math.round(pct)) + '%', fs = Math.round(Math.min(ri * .62, 44));
    s += '<text class="rv' + (pct < 0 ? ' neg' : '') + '" x="' + cx + '" y="' + r2(cy + fs * .36) + '" text-anchor="middle" style="font-size:' + fs + 'px">' + txt + '</text></g>';
    box.innerHTML = s + '</svg><div class="tip" hidden></div>'; G.tipOn(box, [cfg.tip]);
  };

  /* ===== Rosca com percentuais nas fatias e total no centro (modelo "Lucratividade") ===== */
  K.evdonut = function (box, cfg) {
    var W = Math.max(120, box.clientWidth), H = Math.max(90, box.clientHeight || cfg.height || 220);
    var sl = cfg.slices.filter(function (x) { return x.value > 0; }), tot = sl.reduce(function (t, x) { return t + x.value; }, 0);
    if (!tot) { box.innerHTML = '<div class="empty">' + esc(cfg.emptyText || 'Sem valores no período.') + '</div>'; return; }
    var sz = Math.min(W - 12, H) - 8, cx = Math.round(W / 2), ro = Math.floor(sz / 2) - 2, ri = Math.round(ro * .6), dz = Math.max(3, Math.round(ro * .09)), cy = Math.round(H / 2 - dz / 2), a = -Math.PI / 2, gap = sl.length > 1 ? .012 : 0;
    var s = svgOpen(W, H, cfg.aria, 'evdonut'), tips = [];
    (function () { var b0 = -Math.PI / 2; sl.forEach(function (x) { var b1 = b0 + 2 * Math.PI * x.value / tot; s += x.value / tot >= .9999 ? ringBase(cx, cy, ro, ri, b0, b0 + Math.PI, x.color, dz) + ringBase(cx, cy, ro, ri, b0 + Math.PI, b0 + 2 * Math.PI - 1e-4, x.color, dz) : ringBase(cx, cy, ro, ri, b0, b1, x.color, dz); b0 = b1; }); })();
    sl.forEach(function (x, i) {
      var f = x.value / tot, a1 = a + 2 * Math.PI * f, d = f >= .9999 ? arcBand(cx, cy, ro, ri, a, a + Math.PI) + arcBand(cx, cy, ro, ri, a + Math.PI, a + 2 * Math.PI - 1e-4) : arcBand(cx, cy, ro, ri, a + gap / 2, a1 - gap / 2);
      s += '<g class="sg" data-t="' + i + '"><path d="' + d + '" style="fill:' + x.color + '"/>';
      var p = Math.round(f * 100) + '%', am = (a + a1) / 2, rm = (ro + ri) / 2, th = ro - ri, fsz = th >= 26 ? 13 : 11.5;
      // cabe? largura do texto contra o espaço da fatia na horizontal e na vertical, no ângulo em que o rótulo fica
      var tw = p.length * fsz * .56 + 4, tht = fsz + 2, arc = 2 * Math.PI * rm * f - 4, ca = Math.max(.18, Math.abs(Math.cos(am))), sa = Math.max(.18, Math.abs(Math.sin(am)));
      var roomX = Math.min(th / ca, arc / sa), roomY = Math.min(th / sa, arc / ca);
      if (f < .9999 && tw <= roomX && tht <= roomY) s += '<text class="sp" x="' + r2(cx + rm * Math.cos(am)) + '" y="' + r2(cy + rm * Math.sin(am) + fsz * .36) + '" text-anchor="middle" style="font-size:' + fsz + 'px">' + p + '</text>';
      s += '</g>';
      tips.push(x.tip || CA.tipMonth(x.label, [[x.label, CA.brl(x.value), x.color], ['Participação', (Math.round(f * 1000) / 10).toString().replace('.', ',') + '%', x.color]], ''));
      a = a1;
    });
    // texto do centro sempre dentro do furo da rosca: o valor encolhe e a legenda some se não couber
    var v = String(cfg.center.v), fs = Math.max(9, Math.min(22, Math.floor(ri * 1.6 / (v.length * .5)))), lab = ri >= fs * .5 + 20;
    s += '<text class="cv" x="' + cx + '" y="' + r2(cy + (lab ? 1 : fs * .35)) + '" text-anchor="middle" style="font-size:' + fs + 'px">' + esc(v) + '</text>' + (lab ? '<text class="cl" x="' + cx + '" y="' + r2(cy + 14) + '" text-anchor="middle" style="font-size:' + Math.min(11, Math.max(9, Math.round(ri * .26))) + 'px">' + esc(cfg.center.l.toUpperCase()) + '</text>' : '');
    box.innerHTML = s + '</svg><div class="tip" hidden></div>'; G.tipOn(box, tips);
  };

  /* ===== Mostrador com ponteiro: este ano contra o mesmo período do ano anterior ===== */
  K.evneedle = function (box, cfg) {
    var W = Math.max(150, box.clientWidth), H = Math.max(120, box.clientHeight || cfg.height || 170);
    var ro = Math.floor(Math.min(W * .33, (H - 46) / 1.62)), cx = Math.round(W / 2), cy = Math.round(ro + 18), ri = Math.round(ro * .52);
    var A0 = Math.PI * .75, SW = Math.PI * 1.5, ang = function (t) { return A0 + SW * t; };
    var zones = [[0, .5, 'var(--ev-gz-1)'], [.5, .6, 'var(--ev-gz-2)'], [.6, 1, 'var(--ev-gz-3)']];
    var s = svgOpen(W, H, cfg.aria, 'evneedle') + '<g data-t="0"><rect x="0" y="0" width="' + W + '" height="' + H + '" fill="transparent"/>';
    var dz = Math.max(3, Math.round(ro * .09));
    zones.forEach(function (z) { s += ringBase(cx, cy, ro, ri, ang(z[0]), ang(z[1]), z[2], dz); });
    zones.forEach(function (z) { s += '<path d="' + arcBand(cx, cy, ro, ri, ang(z[0]), ang(z[1])) + '" style="fill:' + z[2] + '"/>'; });
    [[0, '−100%'], [.5, '0%'], [1, '+100%']].forEach(function (tk) {
      var a = ang(tk[0]), x = cx + (ro + 4) * Math.cos(a), yy = cy + (ro + 4) * Math.sin(a);
      s += '<text class="tk" x="' + r2(x) + '" y="' + r2(yy + (tk[0] === .5 ? -3 : 9)) + '" text-anchor="' + (tk[0] === 0 ? 'end' : tk[0] === 1 ? 'start' : 'middle') + '">' + tk[1] + '</text>';
    });
    var ok = cfg.ratio != null && isFinite(cfg.ratio);
    if (ok) {
      var t = Math.max(0, Math.min(1, cfg.ratio / 2)), a = ang(t), ln = ro * .9, bw = Math.max(3, ro * .07);
      var tipP = r2(cx + ln * Math.cos(a)) + ',' + r2(cy + ln * Math.sin(a)), l = r2(cx + bw * Math.cos(a + Math.PI / 2)) + ',' + r2(cy + bw * Math.sin(a + Math.PI / 2)), rr = r2(cx + bw * Math.cos(a - Math.PI / 2)) + ',' + r2(cy + bw * Math.sin(a - Math.PI / 2));
      s += '<polygon class="nd" points="' + tipP + ' ' + l + ' ' + rr + '"/>';
    }
    s += '<circle class="hub' + (ok && cfg.ratio >= 1.2 ? ' hot' : '') + '" cx="' + cx + '" cy="' + cy + '" r="' + Math.round(ro * .2) + '"/>';
    var g = ok ? Math.round((cfg.ratio - 1) * 100) : null, txt = ok ? (g > 0 ? '+' : g < 0 ? '−' : '') + Math.abs(g) + '%' : 'sem base';
    s += '<text class="nv' + (ok && g < 0 ? ' neg' : '') + '" x="' + cx + '" y="' + r2(Math.min(H - 4, cy + ro + 22)) + '" text-anchor="middle">' + txt + '</text></g>';
    box.innerHTML = s + '</svg><div class="tip" hidden></div>'; G.tipOn(box, [cfg.tip]);
  };

  /* ===== Colunas planas (uma ou várias séries), com projeção, valores opcionais e faixas de ano ===== */
  K.evcols = function (box, cfg) {
    var S = cfg.series, n = S[0].values.length, W = Math.max(240, box.clientWidth), H = Math.max(120, box.clientHeight || cfg.height || 240), id = uid(box);
    if (!n) { box.innerHTML = '<div class="empty">Sem dados para o período.</div>'; return; }
    var hasX = !!(cfg.cats || cfg.spans), L = 6, R = 10, T = cfg.valueLabels ? 28 : 14, B = hasX ? 24 : 8, ph = H - T - B, st = (W - L - R) / n, cx = function (i) { return L + st * i + st / 2; };
    var mx = 1; S.forEach(function (se) { se.values.forEach(function (v) { mx = Math.max(mx, v || 0); }); });
    var y = function (v) { return T + ph * (1 - v / (mx * 1.04)); }, gw = Math.min(st * (S.length > 1 ? .78 : .64), cfg.barMax || 64), bw = gw / S.length;
    var s = svgOpen(W, H, cfg.aria, 'evcols') + '<defs>' + S.map(function (se, k) { return grad(id + k, se.color, 'color-mix(in srgb, ' + se.color + ' 78%, #0B3B36)'); }).join('') + '</defs>';
    s += '<line class="zl" x1="' + L + '" x2="' + (W - R) + '" y1="' + r2(y(0)) + '" y2="' + r2(y(0)) + '"/>';
    var tw = function (t) { return String(t).length * 5.6; };
    var placed = [], prio = cfg.labelOrder || S.map(function (_, k) { return k; });
    for (var i = 0; i < n; i++) {
      var pj = cfg.proj && cfg.proj[i], cand = [];
      s += '<g class="col' + (pj ? ' pj' : '') + '" data-i="' + i + '"><rect class="hl" x="' + r2(L + st * i + 1) + '" y="' + T + '" width="' + r2(Math.max(1, st - 2)) + '" height="' + ph + '" rx="5"/>';
      S.forEach(function (se, k) {
        var v = se.values[i] || 0; if (!(v > 0)) return;
        var h = Math.max(1.5, y(0) - y(v)), x = cx(i) - gw / 2 + bw * k + (S.length > 1 ? 1 : 0), w = Math.max(2, bw - (S.length > 1 ? 2 : 0));
        var sh = cfg.shades && cfg.shades[i], fill = sh ? sh : 'url(#' + id + k + ')', d3 = Math.max(2, Math.min(7, w * .2));
        s += box3d(x, y(0) - h, w - d3, h, fill, sh || se.color, d3, 'b' + (pj ? ' pj' : ''));
        if (cfg.valueLabels) cand[k] = { x: x + (w - d3) / 2 + d3 / 2, y: y(0) - h - d3 - 5, t: CA.brl(v) };
      });
      // rótulos de valor só onde não encostam em outro rótulo (prioridade: receita, lucro, despesas)
      prio.forEach(function (k) {
        var c = cand[k]; if (!c) return; var cw = tw(c.t);
        if (c.x - cw / 2 < 0 || c.x + cw / 2 > W) return;
        if (placed.some(function (p) { return Math.abs(p.x - c.x) < (p.w + cw) / 2 + 4 && Math.abs(p.y - c.y) < 13; })) return;
        placed.push({ x: c.x, y: c.y, w: cw }); s += '<text class="vl" x="' + r2(c.x) + '" y="' + r2(c.y) + '" text-anchor="middle">' + esc(c.t) + '</text>';
      });
      if (cfg.cats) s += '<text class="xt" x="' + r2(cx(i)) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(G.cut(cfg.cats[i], st - 2, 6)) + '</text>';
      s += '</g>';
    }
    (cfg.spans || []).forEach(function (sp) {
      var x0 = L + st * sp.a, x1 = L + st * (sp.b + 1);
      if (sp.a > 0) s += '<line class="ysep" x1="' + r2(x0) + '" x2="' + r2(x0) + '" y1="' + T + '" y2="' + (H - 4) + '"/>';
      if (x1 - x0 >= 34) s += '<text class="xt yr" x="' + r2((x0 + x1) / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(sp.label) + '</text>';
    });
    s += '<rect class="hit" x="0" y="0" width="' + W + '" height="' + H + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s; G.hoverCols(box, n, L, st, cx, gw, function (i) { return cfg.tips[i]; });
  };

  /* ===== Barras horizontais coloridas (modelo "Top products in revenue") ===== */
  K.evhbars = function (box, cfg) {
    var W = Math.max(220, box.clientWidth), H = Math.max(100, box.clientHeight || cfg.height || 200), Rw = cfg.rows, n = Rw.length;
    if (!n) { box.innerHTML = '<div class="empty">' + esc(cfg.emptyText || 'Sem dados no período.') + '</div>'; return; }
    var nw = Math.min(118, Math.max(78, W * .3)), vw = 92, x0 = nw + 10, bmax = Math.max(20, W - x0 - vw), rh = (H - 4) / n, bh = Math.max(10, Math.min(30, rh * .62));
    var mx = Math.max.apply(null, Rw.map(function (r) { return r.v; }).concat([1]));
    var s = svgOpen(W, H, cfg.aria, 'evhbars') + '<line class="ax" x1="' + x0 + '" x2="' + x0 + '" y1="2" y2="' + (H - 2) + '"/>';
    Rw.forEach(function (r, i) {
      var yc = 2 + rh * i + rh / 2, w = Math.max(2, bmax * r.v / mx);
      s += '<g class="hr" data-t="' + i + '"><rect class="hl" x="0" y="' + r2(yc - rh / 2) + '" width="' + W + '" height="' + r2(rh) + '" rx="5"/><text class="hn" x="' + nw + '" y="' + r2(yc + 4) + '" text-anchor="end">' + esc(G.cut(r.name, nw, 6.2)) + '</text>'
        + box3d(x0, yc - bh / 2 + 2, Math.max(2, w - 4), bh - 2, r.color, r.color, 4, 'hb') + '<text class="hv" x="' + r2(x0 + w + 6) + '" y="' + r2(yc + 4) + '">' + esc(CA.brl(r.v)) + '</text></g>';
    });
    box.innerHTML = s + '</svg><div class="tip" hidden></div>'; G.tipOn(box, Rw.map(function (r) { return r.tip; }));
  };
  /* ===== Índices do negócio: pergunta, valor, barra com a referência, frase em reais e o cálculo no balão ===== */
  K.evind = function (box, cfg) {
    box.style.height = 'auto';
    var pc = function (v) { return (Math.round(v * 10) / 10).toString().replace('.', ',') + '%'; };
    var h = '<div class="ix">' + cfg.rows.map(function (x, i) {
      var has = x.v != null && isFinite(x.v), ok = has && (x.menor ? x.v <= x.ref : x.v >= x.ref), st = has ? (ok ? 'ix-ok' : 'ix-at') : 'ix-na';
      var w = has ? Math.max(2, Math.min(100, x.v / x.max * 100)) : 0, rf = Math.min(100, x.ref / x.max * 100);
      return '<div class="ix-i ' + st + '" data-t="' + i + '" tabindex="0">'
        + '<div class="ix-l"><span class="ix-n">' + esc(x.nm) + '</span><b class="ix-v num">' + (has ? pc(x.v) : '—') + '</b></div>'
        + '<div class="ix-b" aria-hidden="true"><i class="ix-f" style="width:' + w.toFixed(1) + '%"></i><i class="ix-r" style="left:' + rf.toFixed(1) + '%"></i></div>'
        + '<div class="ix-s"><span>Referência: ' + esc(x.refTxt) + '</span>' + (has ? '<span class="chip ' + (ok ? 'in' : 'warn') + '">' + (ok ? 'Saudável' : 'Atenção') + '</span>' : '<span class="chip mute">Sem dados</span>') + '</div></div>';
    }).join('') + '</div><div class="tip" hidden></div>';
    box.innerHTML = h;
    G.tipOn(box, cfg.rows.map(function (x) { return x.tip.replace('<div class="tf">', '<div class="tf">' + esc(x.frase) + '<br>'); }));
  };
})(window.CA);
