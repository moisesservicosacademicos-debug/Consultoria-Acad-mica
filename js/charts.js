/* Gráficos interativos em SVG, desenhados na largura real do contêiner */
'use strict';
(function (CA) {
  var esc = CA.esc;
  var REG = {}; // id -> config, redesenhado ao redimensionar

  /* Série mensal contínua (meses sem movimento entram com zero) */
  CA.monthSeries = function (M, from, to) {
    var out = [], ym = from;
    while (ym <= to) { var m = M.monthOf(ym); out.push({ ym: ym, rec: m.rec, desp: m.desp, res: m.res, pl: m.pl || 0, mens: m.mens, event: m.event, extra: m.extra, outro: m.outro }); ym = CA.ymAdd(ym, 1); }
    return out;
  };
  CA.movAvg = function (arr, n) { return arr.map(function (_, i) { if (i < n - 1) return null; var s = 0; for (var j = i - n + 1; j <= i; j++) s += arr[j]; return s / n; }); };

  function nice(max, min) {
    var span = Math.max(1, max - min), raw = span / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
    return { step: step, lo: Math.floor(min / step) * step, hi: Math.ceil(max / step) * step };
  }
  /* Escala justa: escolhe o passo "redondo" que deixa o topo do eixo mais perto do maior valor (4 a 6 divisões) */
  function niceTight(max, min) {
    var best = null, span = Math.max(1, max - min);
    [4, 5, 6].forEach(function (k) {
      var raw = span / k, p = Math.pow(10, Math.floor(Math.log10(raw)));
      [1, 2, 2.5, 5, 10].forEach(function (f) {
        var step = f * p; if (step < raw) return;
        var lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, d = Math.round((hi - lo) / step);
        if (d < 3 || d > 6) return;
        if (!best || hi - lo < best.hi - best.lo || (hi - lo === best.hi - best.lo && d < (best.hi - best.lo) / best.step)) best = { step: step, lo: lo, hi: hi };
      });
    });
    return best || nice(max, min);
  }
  function kfmt(v) { return CA.brl(v); }
  CA.kfmt = kfmt;
  function axisW(nk, mobile, fmt) { fmt = fmt || CA.brl; var w = Math.max(fmt(nk.hi).length, fmt(nk.lo).length); return Math.round(w * (mobile ? 5.6 : 6.1)) + 12; }
  /* Curva monotônica (não passa do ponto, sem "ondas" falsas) */
  function smooth(pts) {
    var n = pts.length; if (n < 2) return pts.length ? 'M' + pts[0][0] + ',' + pts[0][1] : '';
    if (n === 2) return 'M' + pts[0][0] + ',' + pts[0][1] + 'L' + pts[1][0] + ',' + pts[1][1];
    var dx = [], dy = [], m = [], t = [];
    for (var i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; dy[i] = pts[i + 1][1] - pts[i][1]; m[i] = dy[i] / dx[i]; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    for (i = 0; i < n - 1; i++) {
      if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
      var a = t[i] / m[i], b = t[i + 1] / m[i], h = a * a + b * b;
      if (h > 9) { var s = 3 / Math.sqrt(h); t[i] = s * a * m[i]; t[i + 1] = s * b * m[i]; }
    }
    var d = 'M' + pts[0][0] + ',' + pts[0][1];
    for (i = 0; i < n - 1; i++) {
      var c = dx[i] / 3;
      d += 'C' + (pts[i][0] + c) + ',' + (pts[i][1] + c * t[i]) + ' ' + (pts[i + 1][0] - c) + ',' + (pts[i + 1][1] - c * t[i + 1]) + ' ' + pts[i + 1][0] + ',' + pts[i + 1][1];
    }
    return d;
  }

  /*
    cfg = {
      labels: [..] rótulos do eixo X (um por ponto),
      ticks: fn(i) -> rótulo exibido ou '' (opcional),
      series: [{ key, label, color, type: 'bar'|'line'|'area'|'dash', values: [...] , width }],
      tip: fn(i) -> HTML do quadro de detalhe,
      partialLast: bool, markers: [{ i, label }], height, zero: bool
    }
  */
  CA.chart = function (id, cfg) { REG[id] = cfg; return '<div class="chart-box' + (cfg.fill ? ' fill' : '') + '" data-chart="' + esc(id) + '"' + (cfg.fill ? '' : ' style="height:' + (cfg.height || 280) + 'px"') + '></div>'; };
  /* Esconde itens da linha do tempo que não cabem no cartão (nada fica cortado pela metade) */
  CA.fitTimeline = function (root) {
    (root || document).querySelectorAll('.tl:not(.tl-all)').forEach(function (tl) {
      var kids = [].slice.call(tl.children); kids.forEach(function (k) { k.hidden = false; });
      var lim = tl.getBoundingClientRect().bottom, hid = 0;
      kids.forEach(function (k) { if (k.getBoundingClientRect().bottom > lim + 1) { k.hidden = true; if (k.classList.contains('tl-i')) hid++; } });
      for (var i = kids.length - 1; i >= 0; i--) { if (kids[i].hidden) continue; if (kids[i].classList.contains('tl-d')) kids[i].hidden = true; break; }
      var more = tl.parentNode.querySelector('.tl-more'); if (more) { more.textContent = hid ? '+' + hid + ' na agenda' : ''; more.hidden = !hid; }
    });
  };
  CA.fitLists = function (root) {
    (root || document).querySelectorAll('.fitl').forEach(function (ls) {
      var kids = [].slice.call(ls.children); kids.forEach(function (k) { k.hidden = false; });
      var lim = ls.getBoundingClientRect().bottom;
      kids.forEach(function (k, i) { if (i > 0 && k.getBoundingClientRect().bottom > lim + 1) k.hidden = true; });
    });
  };
  CA.mountCharts = function (root) {
    defsVidro();
    CA.fitTimeline(root);
    CA.fitLists(root); // síncrono: evita itens aparecerem e sumirem (piscada)
    var boxes = [].slice.call((root || document).querySelectorAll('.chart-box[data-chart]'));
    // durante a troca de tela no celular: desenha agora só o que aparece; o resto logo depois do movimento
    if (CA.mov && CA.mov.emCurso && CA.mov.depois) {
      var lim = innerHeight + 160, agora = [], depois = [];
      // posição na página nova (ela abre do topo)
      boxes.forEach(function (b) { (b.closest('#view') && b.getBoundingClientRect().top + window.scrollY > lim ? depois : agora).push(b); });
      if (depois.length) {
        boxes = agora;
        CA.mov.depois(function () {
          var i = 0;
          (function passo() {
            var b = depois[i++]; if (!b) { CA.snapCharts(root); return; }
            if (b.isConnected) desenhar(b);
            requestAnimationFrame(passo);
          })();
        });
      }
    }
    boxes.forEach(desenhar);
    CA.snapCharts(root);
  };
  function desenhar(box) { var cfg = REG[box.getAttribute('data-chart')]; if (cfg && CA.KINDS[cfg.kind]) { try { CA.KINDS[cfg.kind](box, cfg); } catch (e) { box.innerHTML = '<div class="empty">Não foi possível desenhar este gráfico.</div>'; if (window.console) console.error(e); } return; } if (cfg) (cfg.kind === 'hero' ? drawHero : cfg.kind === 'bars' ? drawBars : cfg.kind === 'analise' ? drawAnalise : cfg.kind === 'mini' ? drawMini : cfg.kind === 'ystack' ? drawYStack : cfg.kind === 'gbars' ? drawGBars : cfg.kind === 'donut' ? drawDonut : cfg.kind === 'basecombo' ? drawBaseCombo : cfg.kind === 'basemov' ? drawBaseMov : cfg.kind === 'rcbar' ? drawRcBar : cfg.kind === 'pieq' ? drawPieQ : cfg.kind === 'gauge2' ? drawGauge : cfg.kind === 'cols' ? drawCols : cfg.kind === 'hbars' ? drawHBars : cfg.kind === 'receita' ? drawReceita : cfg.kind === 'despesa' ? drawDespesa : draw)(box, cfg); }
  // redimensionamento: tratado em views.js (um só ouvinte, ignora mudanças só de altura no celular)

  function draw(box, cfg) {
    var W = Math.max(280, box.clientWidth), H = cfg.height || 280, mobile = W < 560;
    var n = cfg.labels.length; if (!n) { box.innerHTML = '<div class="empty">Sem dados para o período.</div>'; return; }
    var R = 12, T = 14, B = 30, L;
    var all = []; cfg.series.forEach(function (s) { if (!s.hidden) s.values.forEach(function (v) { if (v != null && isFinite(v)) all.push(v); }); });
    // a linha de meta também entra na escala, para ficar dentro da grade
    var mx = Math.max.apply(null, all.concat((cfg.hlines || []).map(function (h) { return h.v; }), [0])), mn = Math.min.apply(null, all.concat([0]));
    var nk = nice(mx || 1, mn < 0 ? mn : 0);
    var fmt = cfg.yfmt || kfmt; L = axisW(nk, mobile, fmt);
    var y = function (v) { return T + (H - T - B) * (1 - (v - nk.lo) / ((nk.hi - nk.lo) || 1)); };
    var step = (W - L - R) / n, cx = function (i) { return L + step * i + step / 2; };
    var s = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || 'Gráfico') + '">';
    for (var v = nk.lo; v <= nk.hi + 1e-6; v += nk.step) s += '<line class="gl' + (Math.abs(v) < 1e-6 ? ' z' : '') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="yt" x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + esc(fmt(v)) + '</text>';
    // faixas de ano
    if (cfg.yearBands) {
      for (var i = 0; i < n; i++) if (i > 0 && cfg.labels[i].slice(5, 7) === '01') s += '<line class="yb" x1="' + (L + step * i) + '" x2="' + (L + step * i) + '" y1="' + T + '" y2="' + (H - B) + '"/>';
    }
    // barras agrupadas
    var bars = cfg.series.filter(function (x) { return x.type === 'bar' && !x.hidden; }), gw = Math.min(step * .72, cfg.barMax || (mobile ? 26 : 44)), bw = bars.length ? gw / bars.length : 0;
    bars.forEach(function (ser, k) {
      ser.values.forEach(function (val, i) {
        if (val == null) return; var x0 = cx(i) - gw / 2 + k * bw, y0 = y(Math.max(0, val)), y1 = y(Math.min(0, val));
        s += '<rect class="bar" x="' + (x0 + .5) + '" y="' + y0 + '" width="' + Math.max(1, bw - 1.5) + '" height="' + Math.max(0, y1 - y0) + '" rx="' + Math.min(3, bw / 3) + '" style="fill:' + ser.color + (cfg.partialLast && i === n - 1 ? ';opacity:.45' : '') + '"/>';
      });
    });
    // linhas e áreas
    cfg.series.forEach(function (ser) {
      if (ser.type === 'bar' || ser.hidden) return;
      var pts = []; ser.values.forEach(function (val, i) { if (val != null && isFinite(val)) pts.push([cx(i), y(val)]); });
      if (!pts.length) return;
      var d = smooth(pts);
      if (ser.type === 'area') s += '<path d="' + d + 'L' + pts[pts.length - 1][0] + ',' + y(Math.max(nk.lo, 0)) + 'L' + pts[0][0] + ',' + y(Math.max(nk.lo, 0)) + 'Z" style="fill:' + ser.color + ';opacity:.12"/>';
      if (ser.type !== 'dash') s += '<path class="ln ln3 x3" d="' + d + '" transform="translate(1 3)" style="stroke:' + ser.color + ';stroke-width:' + (ser.width || 2.5) + '"/>';
      s += '<path class="ln' + (ser.type === 'dash' ? ' dash' : '') + '" d="' + d + '" style="stroke:' + ser.color + ';stroke-width:' + (ser.width || (ser.type === 'dash' ? 2 : 2.5)) + '"/>';
      if (ser.endDot !== false && ser.type !== 'dash') { var lp = pts[pts.length - 1]; s += '<circle class="end" cx="' + lp[0] + '" cy="' + lp[1] + '" r="4.5" style="stroke:' + ser.color + '"/>'; }
    });
    (cfg.hlines || []).forEach(function (hl) { s += '<line class="hl" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(hl.v) + '" y2="' + y(hl.v) + '"/><text class="hlt" x="' + (L + 6) + '" y="' + (y(hl.v) + 15) + '" text-anchor="start">' + esc(hl.label) + '</text>'; });
    // marcos
    (cfg.markers || []).forEach(function (mk) {
      var mxp = cx(mk.i), myp = y(mk.v);
      s += '<circle class="mk" cx="' + mxp + '" cy="' + myp + '" r="4"/>' + (mobile ? '' : '<text class="mkt" x="' + (mxp - 6) + '" y="' + (myp - 10) + '" text-anchor="end">' + esc(mk.label) + '</text>');
    });
    // eixo X
    var every = Math.max(1, Math.ceil(n / (mobile ? 6 : 13)));
    for (i = 0; i < n; i++) {
      var tl = cfg.ticks ? cfg.ticks(i, every) : (i % every === 0 ? cfg.labels[i] : '');
      if (tl) s += '<text class="xt" x="' + cx(i) + '" y="' + (H - 9) + '" text-anchor="middle">' + esc(tl) + '</text>';
    }
    s += '<line class="guide" x1="0" x2="0" y1="' + T + '" y2="' + (H - B) + '" style="opacity:0"/>';
    s += '<rect class="hit" x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + (H - T - B) + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s;
    if (!cfg.tip) return;
    var svg = box.querySelector('svg'), guide = box.querySelector('.guide');
    function idx(clientX) { var r = svg.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.floor((clientX - r.left - L) / step))); }
    var card = CA.cardGrafico.liga(box, { alvo: svg, n: n, chave: function (e) { return idx(e.clientX); }, html: function (i) { return cfg.tip(i); },
      marca: function (i) { if (i == null) { guide.style.opacity = 0; return; } guide.setAttribute('x1', cx(i)); guide.setAttribute('x2', cx(i)); guide.style.opacity = 1; },
      pick: cfg.onPick ? function (i) { cfg.onPick(i); } : null });
    if (cfg.onPick) { svg.style.cursor = 'pointer'; svg.addEventListener('click', function (e) { var i = idx(e.clientX); card.aplicar(i); cfg.onPick(i); }); }
    if (cfg.initialTip != null) card.aplicar(cfg.initialTip);
  }


  /* ===== Gráfico principal do painel: colunas empilhadas (lucro + despesas por grupo) e linha da receita =====
     cfg = { kind:'hero', months:[{ym,rec,desp,res,g:{grupo:valor}}], groups:[[nome,cor]], partialLast, tick:fn(i), tip:fn(i) } */
  function txtW(t, px) { return t.length * px * .56; }
  function drawHero(box, cfg) {
    var W = Math.max(280, box.clientWidth), H = cfg.height || 320, mobile = W < 620, id = box.getAttribute('data-chart');
    var ms = cfg.months, n = ms.length, groups = cfg.groups;
    var mx = 0; ms.forEach(function (m) { mx = Math.max(mx, m.rec, m.desp); });
    var nk = nice((mx || 1) * 1.08, 0);
    var callW = mobile ? 0 : 150, L = axisW(nk, mobile) + (mobile ? 0 : 18), R = (mobile ? 6 : 10) + callW, T = 30, B = 34;
    var y = function (v) { return T + (H - T - B) * (1 - v / (nk.hi || 1)); };
    var step = (W - L - R) / n, cx = function (i) { return L + step * i + step / 2; };
    var gw = Math.min(step * (n > 8 ? .6 : .7), 100), lx = [], best = 0;
    ms.forEach(function (m, i) { if (!(cfg.partialLast && i === n - 1) && m.rec > ms[best].rec) best = i; });
    var s = '<svg class="hero" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || '') + '">'
      + '<defs><pattern id="' + id + 'hx" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="#fff" stroke-width="2.4" opacity=".35"/></pattern></defs>';
    for (var v = 0; v <= nk.hi + 1e-6; v += nk.step) s += '<line class="gl' + (v === 0 ? ' z' : '') + '" x1="' + L + '" x2="' + (W - R + (mobile ? 0 : 6)) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="yt" x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + esc(CA.brl(v)) + '</text>';
    if (!mobile) s += '<text class="ytit" transform="translate(12,' + ((T + H - B) / 2) + ') rotate(-90)" text-anchor="middle">Receita mensal (R$)</text>';
    var i, segsLast = [];
    for (i = 0; i < n; i++) {
      var m = ms[i], x = cx(i) - gw / 2, part = cfg.partialLast && i === n - 1, base = 0;
      var stack = [['Lucro líquido', 'var(--st-lucro)', Math.max(0, m.rec - m.desp), true]];
      groups.forEach(function (g) { if (m.g[g[0]] > 0) stack.push([g[0], g[1], m.g[g[0]]]); });
      s += '<g class="col" data-i="' + i + '">';
      stack.forEach(function (sg) {
        var y1 = y(base), y2 = y(base + sg[2]); base += sg[2];
        var hgt = Math.max(0, y1 - y2);
        s += '<rect x="' + x + '" y="' + y2 + '" width="' + gw + '" height="' + hgt + '" style="fill:' + sg[1] + '"/>';
        if (part && hgt > 0) s += '<rect x="' + x + '" y="' + y2 + '" width="' + gw + '" height="' + hgt + '" fill="url(#' + id + 'hx)"/>';
        if (i === n - 1) segsLast.push([sg[0], sg[1], (y1 + y2) / 2]);
        if (sg[3] && hgt > 24) {
          var t = CA.brl(sg[2]), fs = mobile ? 9.5 : 11;
          if (txtW(t, fs) <= gw - 4) s += '<text class="inl pv" x="' + cx(i) + '" y="' + ((y1 + y2) / 2 + 4) + '" text-anchor="middle" style="font-size:' + fs + 'px">' + esc(t) + '</text>';
        }
      });
      s += '</g>';
      lx.push([cx(i), y(m.rec)]);
    }
    // linha da receita
    s += '<path class="rln" d="M' + lx.map(function (p) { return p[0] + ',' + p[1]; }).join('L') + '"/>';
    var lfs = mobile ? 9.5 : 11.5;
    lx.forEach(function (p, k) {
      s += '<g class="col" data-i="' + k + '"><circle class="rdot" cx="' + p[0] + '" cy="' + p[1] + '" r="' + (mobile ? 4 : 5.5) + '"/>';
      var t = CA.brl(ms[k].rec), fits = txtW(t, lfs) <= step - 4;
      if (fits || k === best || k === n - 1) s += '<text class="rlbl pv' + (k === best ? ' b' : '') + '" x="' + Math.min(Math.max(p[0], L + txtW(t, lfs) / 2), W - R - txtW(t, lfs) / 2 + (mobile ? 0 : 8)) + '" y="' + (p[1] - 12) + '" text-anchor="middle" style="font-size:' + lfs + 'px">' + esc(t) + '</text>';
      s += '</g>';
    });
    // rótulos com setas (como na referência), alinhados à última coluna
    if (!mobile) {
      var ax = cx(n - 1) + gw / 2, tx = W - callW + 22, items = [['Receita', 'var(--st-line)', lx[n - 1][1], true]].concat(segsLast.slice().reverse());
      var lastY = -1e9; items.forEach(function (it) { it.ly = Math.max(it[2], lastY + 19); lastY = it.ly; });
      var over = lastY - (H - B - 4); if (over > 0) items.forEach(function (it) { it.ly -= over; });
      items.forEach(function (it) {
        var sx = it[3] ? lx[n - 1][0] + 8 : ax;
        s += '<g class="callout"><circle cx="' + sx + '" cy="' + it[2] + '" r="3.2" style="fill:var(--surface);stroke:' + it[1] + '"/><path d="M' + (sx + 3.5) + ',' + it[2] + ' L' + (tx - 22) + ',' + it[2] + ' L' + (tx - 12) + ',' + it.ly + ' L' + (tx - 6) + ',' + it.ly + '"/><path class="arw" d="M' + (tx - 6) + ',' + (it.ly - 3.5) + ' L' + (tx - 1) + ',' + it.ly + ' L' + (tx - 6) + ',' + (it.ly + 3.5) + 'Z"/><text x="' + (tx + 3) + '" y="' + (it.ly + 4) + '">' + esc(it[0]) + '</text></g>';
      });
    }
    for (i = 0; i < n; i++) s += '<text class="xt' + (cfg.partialLast && i === n - 1 ? ' now' : '') + '" x="' + cx(i) + '" y="' + (H - 14) + '" text-anchor="middle">' + esc(cfg.tick(i)) + '</text>' + (cfg.partialLast && i === n - 1 ? '<text class="xs" x="' + cx(i) + '" y="' + (H - 2) + '" text-anchor="middle">em andamento</text>' : '');
    s += '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + (H - B) + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s;
    hoverCols(box, n, L, step, cx, gw, cfg.tip);
  }


  /* ===== Colunas de receita com despesas no topo, média e projeção do mês =====
     cfg = { kind:'bars', fill, months:[{ym,rec,desp}], avg, proj, partialLast, tick:fn(i), tip:fn(i) } */
  function topRound(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h));
    return 'M' + x + ',' + (y + h) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y + 'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h) + 'Z';
  }
  function drawBars(box, cfg) {
    var W = Math.max(280, box.clientWidth), H = Math.max(160, box.clientHeight || cfg.height || 280), mobile = W < 620;
    var ms = cfg.months, n = ms.length, last = n - 1;
    var mx = Math.max(1, cfg.avg || 0, cfg.proj || 0); ms.forEach(function (m) { mx = Math.max(mx, m.rec, m.desp); });
    var nk = nice(mx * 1.06, 0), L = axisW(nk, mobile) + 6, R = 8, T = 22, B = 24;
    var y = function (v) { return T + (H - T - B) * (1 - v / (nk.hi || 1)); };
    var st = (W - L - R) / n, cx = function (i) { return L + st * i + st / 2; }, bw = Math.min(st * .52, 46);
    var best = -1; ms.forEach(function (m, i) { if (!(cfg.partialLast && i === last) && (best < 0 || m.rec > ms[best].rec)) best = i; });
    var s = '<svg class="bars" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || '') + '">';
    for (var v = 0; v <= nk.hi + 1e-6; v += nk.step) s += '<line class="gl' + (v === 0 ? ' z' : '') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="yt" x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + esc(CA.brl(v)) + '</text>';
    ms.forEach(function (m, i) {
      var x = cx(i) - bw / 2, part = cfg.partialLast && i === last, top = Math.max(m.rec, m.desp), r = Math.min(4, bw / 4);
      s += '<g class="col" data-i="' + i + '">';
      if (top > 0) {
        s += '<path class="b' + (part ? ' part' : i === best ? ' best' : '') + '" d="' + topRound(x, y(top), bw, y(0) - y(top), r) + '"/>';
        if (m.desp > 0) { var hd = Math.max(3, y(0) - y(m.desp)); s += '<path class="dsp" d="' + topRound(x, y(top), bw, Math.min(hd, y(0) - y(top)), r) + '"/>'; }
      }
      if (part && cfg.proj > top) s += '<rect class="proj" x="' + x + '" y="' + y(cfg.proj) + '" width="' + bw + '" height="' + (y(top) - y(cfg.proj)) + '" rx="' + r + '"/>';
      var lbl = i === best || (part && (m.rec > 0 || cfg.proj > 0));
      if (lbl) { var ly = part ? y(Math.max(top, cfg.proj || 0)) : y(top); s += '<text class="bl pv' + (i === best ? ' b' : '') + '" x="' + Math.min(cx(i), W - R - 34) + '" y="' + (ly - 7) + '" text-anchor="middle">' + esc(CA.brl(m.rec)) + '</text>'; }
      s += '<text class="xt' + (part ? ' now' : '') + '" x="' + cx(i) + '" y="' + (H - 7) + '" text-anchor="middle">' + esc(cfg.tick(i)) + '</text></g>';
    });
    if (cfg.avg > 0) s += '<line class="avg" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(cfg.avg) + '" y2="' + y(cfg.avg) + '"/><text class="avgt" x="' + (L + 8) + '" y="' + (y(cfg.avg) - 6) + '">média mensal ' + esc(CA.brl(cfg.avg)) + '</text>';
    s += '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s;
    hoverCols(box, n, L, st, cx, bw, cfg.tip);
  }


  /* ===== Análise de receita (modelo ERP): colunas coloridas por desempenho + curva de tendência com área ===== */
  function drawAnalise(box, cfg) {
    var W = Math.max(260, box.clientWidth), H = Math.max(140, box.clientHeight || 220), mobile = W < 520;
    var ms = cfg.months, n = ms.length, last = n - 1, tr = cfg.trend;
    var mx = 1; ms.forEach(function (m, i) { mx = Math.max(mx, m.rec, tr[i] || 0); });
    var nk = nice(mx * 1.08, 0), L = axisW(nk, mobile) + 4, R = 8, T = cfg.padTop || 10, B = 22;
    var y = function (v) { return T + (H - T - B) * (1 - v / (nk.hi || 1)); };
    var st = (W - L - R) / n, cx = function (i) { return L + st * i + st / 2; }, bw = Math.min(st * .42, 26);
    var id = box.getAttribute('data-chart');
    var s = '<svg class="anl" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || '') + '"><defs>'
      + '<linearGradient id="' + id + 'g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--c-blue);stop-opacity:.22"/><stop offset="1" style="stop-color:var(--c-blue);stop-opacity:0"/></linearGradient>'
      + '<pattern id="' + id + 'h" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" style="fill:var(--c-blue);opacity:.18"/><line x1="0" y1="0" x2="0" y2="5" style="stroke:var(--c-blue);stroke-width:2;opacity:.5"/></pattern></defs>';
    for (var v = 0; v <= nk.hi + 1e-6; v += nk.step) s += '<line class="gl' + (v === 0 ? ' z' : '') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="yt" x="' + (L - 6) + '" y="' + (y(v) + 3.5) + '" text-anchor="end">' + esc(CA.brl(v)) + '</text>';
    ms.forEach(function (m, i) {
      var part = cfg.partialLast && i === last, r = m.rec, col = r >= cfg.avg ? 'var(--c-green)' : r >= cfg.avg * .6 ? 'var(--c-yellow)' : 'var(--c-red)';
      s += '<g class="col" data-i="' + i + '">';
      if (r > 0) s += '<path d="' + topRound(cx(i) - bw / 2, y(r), bw, y(0) - y(r), 3) + '" style="fill:' + (part ? 'url(#' + id + 'h)' : col) + '"/>';
      s += '<text class="xt' + (part ? ' now' : '') + '" x="' + cx(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(cfg.tick(i)) + '</text></g>';
    });
    var pts = tr.map(function (v, i) { return v == null ? null : [cx(i), y(v)]; }).filter(Boolean);
    if (pts.length > 1) {
      var d = smooth(pts);
      s += '<path d="' + d + 'L' + pts[pts.length - 1][0] + ',' + y(0) + 'L' + pts[0][0] + ',' + y(0) + 'Z" style="fill:url(#' + id + 'g)"/>';
      s += '<path class="tl-ln" pathLength="1" d="' + d + '"/>';
      pts.forEach(function (p) { s += '<circle class="tl-dt" cx="' + p[0] + '" cy="' + p[1] + '" r="3"/>'; });
    }
    s += '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s; hoverCols(box, n, L, st, cx, bw, cfg.tip);
  }

  /* ===== Receita do painel: colunas de receita + linha de lucro líquido + média + projeção do mês corrente =====
     cfg = { kind:'receita', months:[{ym,rec,desp,res}], avg, proj, partialLast, tick(i), tip(i), padTop } */
  function drawReceita(box, cfg) {
    var W = Math.max(260, box.clientWidth), H = Math.max(150, box.clientHeight || 230), mobile = W < 520;
    var ms = cfg.months, n = ms.length, last = n - 1, part = cfg.partialLast;
    var mx = 1, mn = 0; ms.forEach(function (m, i) { mx = Math.max(mx, m.rec, m.res, part && i === last ? cfg.proj || 0 : 0); mn = Math.min(mn, m.res); });
    var nk = niceTight(mx * 1.06, mn < 0 ? mn * 1.12 : 0), L = axisW(nk, mobile) + 4, R = mobile ? 8 : 52, T = cfg.padTop || 12, B = 24;
    var y = function (v) { return T + (H - T - B) * (1 - (v - nk.lo) / ((nk.hi - nk.lo) || 1)); };
    var st = (W - L - R) / n, cx = function (i) { return L + st * i + st / 2; }, bw = Math.max(6, Math.min(st * .62, 36));
    var id = box.getAttribute('data-chart');
    var s = '<svg class="rcx" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || '') + '"><defs>'
      + '<linearGradient id="' + id + 'b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--rc-bar-1)"/><stop offset="1" style="stop-color:var(--rc-bar-2)"/></linearGradient>'
      + '<linearGradient id="' + id + 'a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--c-green);stop-opacity:.16"/><stop offset="1" style="stop-color:var(--c-green);stop-opacity:0"/></linearGradient></defs>';
    for (var v = nk.lo; v <= nk.hi + 1e-6; v += nk.step) s += '<line class="gl' + (Math.abs(v) < 1e-9 ? ' z' : '') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="yt" x="' + (L - 8) + '" y="' + (y(v) + 3.5) + '" text-anchor="end">' + esc(CA.brl(v)) + '</text>';
    ms.forEach(function (m, i) {
      var p = part && i === last, r = m.rec, x = cx(i) - bw / 2;
      s += '<g class="col" data-i="' + i + '"><rect class="hl" x="' + (L + st * i + 1) + '" y="' + T + '" width="' + (st - 2) + '" height="' + (H - T - B) + '" rx="6"/>';
      if (p && cfg.proj > r) s += '<path class="proj" d="' + topRound(x, y(cfg.proj), bw, y(Math.max(r, 0)) - y(cfg.proj), Math.min(5, bw / 2)) + '"/>';
      if (r > 0) { var hb = Math.max(3, y(0) - y(r)); s += '<path class="bar' + (p ? ' cur' : '') + '" d="' + topRound(x, y(0) - hb, bw, hb, Math.min(5, bw / 2, hb)) + '" style="fill:url(#' + id + 'b)"/>'; }
      if (st >= 30 || (last - i) % 2 === 0) s += '<text class="xt' + (p ? ' now' : '') + '" x="' + cx(i) + '" y="' + (H - 7) + '" text-anchor="middle">' + esc(cfg.tick(i)) + '</text>';
      s += '</g>';
    });
    // maior receita do período em destaque (fora do mês em andamento, que tem a projeção tracejada)
    if (cfg.peak && n > 2) {
      var ip = -1; ms.forEach(function (m, i) { if (!(part && i === last) && m.rec > 0 && (ip < 0 || m.rec > ms[ip].rec)) ip = i; });
      if (ip >= 0 && st >= 22) {
        var lx = Math.min(Math.max(cx(ip), L + 30), W - R - 30), ly = Math.min(y(ms[ip].rec), y(ms[ip].res)) - 11;
        if (ly > 13) s += '<text class="pk-t" x="' + lx + '" y="' + ly + '" text-anchor="middle">' + esc(mobile ? CA.shortBRL(ms[ip].rec) : CA.brl(ms[ip].rec)) + '</text>';
      }
    }
    // média (tracejada) com etiqueta à direita
    if (cfg.avg > 0) { var ya = y(cfg.avg); s += '<line class="avg" x1="' + L + '" x2="' + (W - R) + '" y1="' + ya + '" y2="' + ya + '"/>' + (mobile ? '' : '<text class="avg-t" x="' + (W - R + 6) + '" y="' + (ya + 3.5) + '">média</text>'); }
    // lucro líquido
    var pts = ms.map(function (m, i) { return [cx(i), y(m.res)]; });
    // contorno claro por baixo da linha: ela continua visível mesmo quando o lucro fica rente ao topo das colunas
    if (n > 1) s += '<path class="res-h" d="' + smooth(pts) + '"/><path class="res" d="' + smooth(pts) + '"/>';
    pts.forEach(function (q, i) { s += '<circle class="res-d' + (i === last ? ' last' : '') + '" cx="' + q[0] + '" cy="' + q[1] + '" r="' + (i === last ? 4.5 : 3.4) + '"/>'; });
    s += '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s; hoverCols(box, n, L, st, cx, bw, cfg.tip);
  }
  /* ===== Análise de receita do painel (layout de 5 quadros) ===== */
  /* peças com data-t (fatias, barras, linhas da lista): o ponto é a peça sob o dedo/cursor */
  function tipOn(box, tips) {
    var els = box.querySelectorAll('[data-t]');
    return CA.cardGrafico.liga(box, { n: tips.length,
      chave: function (e) { var t = e.target && e.target.closest && e.target.closest('[data-t]'); return t && box.contains(t) ? +t.getAttribute('data-t') : null; },
      html: function (k) { return tips[k]; },
      marca: function (k) { els.forEach(function (o) { o.classList.toggle('on', k != null && +o.getAttribute('data-t') === k); }); box.classList.toggle('hov', k != null); } });
  }

  function svgOpen(cls, W, H, aria) { return '<svg class="' + cls + '" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(aria || '') + '">'; }
  function cut(t, px, cw) { t = String(t); var n = Math.max(3, Math.floor(px / (cw || 5.6))); return t.length > n ? t.slice(0, n - 1).trim() + '…' : t; }
  /* Acabamento "verniz": degradê de luz sobre a cor, brilho especular e sombra colorida (painel principal) */
  var tom = function (c, p, com) { return 'color-mix(in srgb, ' + c + ' ' + p + '%, ' + com + ')'; };
  function lg(id, stops, x2, y2) { return '<linearGradient id="' + id + '" x1="0" y1="0" x2="' + x2 + '" y2="' + y2 + '">' + stops.map(function (s) { return '<stop offset="' + s[0] + '" style="stop-color:' + s[1] + ';stop-opacity:' + (s[2] == null ? 1 : s[2]) + '"/>'; }).join('') + '</linearGradient>'; }
  function gid(box) { return 'vz' + String(box.getAttribute('data-chart') || '').replace(/[^a-z0-9]/gi, ''); }
  /* rosca com volume e verniz, legenda ao lado — cfg.parts [{ label, v, color, tip }] */
  function drawPieQ(box, cfg) {
    var W = Math.max(220, box.clientWidth), H = Math.max(80, box.clientHeight || 150), P = cfg.parts.filter(function (p) { return p.v > 0; });
    var tot = P.reduce(function (t, p) { return t + p.v; }, 0);
    var s = svgOpen('apq a3d', W, H, cfg.aria);
    if (!tot) { box.innerHTML = s + '<text class="em" x="' + W / 2 + '" y="' + H / 2 + '" text-anchor="middle">Sem receita no ano</text></svg>'; return; }
    var f = function (v) { return Math.round(v * 100) / 100; }, id = gid(box);
    var lw = Math.min(190, Math.max(150, W * .56)), dw = W - lw - 8;
    var dep = Math.max(5, Math.min(11, H * .07)), rx = Math.max(26, Math.min(dw / 2 - 4, (H - dep - 10) / 1.64)), ry = rx * .82, ix = rx * .6, iy = ry * .6;
    var cx = f(Math.max(rx + 4, dw / 2)), cy = f((H - dep) / 2);
    var pt = function (a, ax, ay, dy) { return f(cx + ax * Math.cos(a)) + ',' + f(cy + ay * Math.sin(a) + (dy || 0)); };
    var sec = function (a, b, dy) { if (b - a > Math.PI * 2 - .002) b = a + Math.PI * 2 - .002; var big = b - a > Math.PI ? 1 : 0; return 'M' + pt(a, rx, ry, dy) + 'A' + f(rx) + ',' + f(ry) + ' 0 ' + big + ' 1 ' + pt(b, rx, ry, dy) + 'L' + pt(b, ix, iy, dy) + 'A' + f(ix) + ',' + f(iy) + ' 0 ' + big + ' 0 ' + pt(a, ix, iy, dy) + 'Z'; };
    var a0 = -Math.PI / 2, S = P.map(function (p, i) { var a1 = a0 + p.v / tot * Math.PI * 2, o = { i: i, p: p, a0: a0, a1: a1 }; a0 = a1; return o; });
    var defs = S.map(function (o) { return lg(id + o.i, [[0, tom(o.p.color, 62, '#fff')], [.55, o.p.color], [1, tom(o.p.color, 82, '#10173A')]], .35, 1); }).join('')
      + lg(id + 'g', [[0, '#fff', .75], [.42, '#fff', .12], [.62, '#fff', 0]], 0, 1);
    s += '<defs>' + defs + '</defs><ellipse class="vz-sombra" cx="' + cx + '" cy="' + f(cy + ry + dep - 1) + '" rx="' + f(rx * .82) + '" ry="' + f(Math.max(3, rx * .1)) + '"/>';
    // espessura (de baixo para cima, em camadas) e depois a face
    for (var d = dep; d >= 1.5; d -= 1.5) S.forEach(function (o) { s += '<path class="x3" d="' + sec(o.a0, o.a1, d) + '" style="fill:' + tom(o.p.color, 66, '#10173A') + '"/>'; });
    S.forEach(function (o) { s += '<g class="sl3" data-t="' + o.i + '"><path d="' + sec(o.a0, o.a1) + '" style="fill:url(#' + id + o.i + ')"/></g>'; });
    s += '<path class="x3" fill-rule="evenodd" fill="url(#' + id + 'g)" d="M' + f(cx - rx + 2) + ',' + cy + 'a' + f(rx - 2) + ',' + f(ry - 2) + ' 0 1 0 ' + f(2 * rx - 4) + ',0a' + f(rx - 2) + ',' + f(ry - 2) + ' 0 1 0 ' + f(4 - 2 * rx) + ',0ZM' + f(cx - ix - 2) + ',' + cy + 'a' + f(ix + 2) + ',' + f(iy + 2) + ' 0 1 0 ' + f(2 * ix + 4) + ',0a' + f(ix + 2) + ',' + f(iy + 2) + ' 0 1 0 ' + f(-2 * ix - 4) + ',0Z"/>';
    var best = S.slice().sort(function (a, b) { return b.p.v - a.p.v; })[0], pc = function (v) { return (Math.round(v / tot * 1000) / 10).toString().replace('.', ',') + '%'; };
    if (ix >= 21) s += '<text class="vz-c" x="' + cx + '" y="' + (cy + 1) + '" text-anchor="middle" style="font-size:' + f(Math.max(11, Math.min(17, ix * .46))) + 'px">' + esc(pc(best.p.v)) + '</text><text class="vz-s" x="' + cx + '" y="' + (cy + 12) + '" text-anchor="middle">' + esc(best.p.label) + '</text>';
    var n = S.length, rh = Math.min(30, (H - 4) / n), y0 = (H - rh * n) / 2, x0 = W - lw;
    S.forEach(function (o, k) {
      var y = y0 + rh * k, mid = f(y + rh / 2);
      s += '<g class="cl" data-t="' + o.i + '"><rect class="cl-b" x="' + x0 + '" y="' + f(y + 1.5) + '" width="' + (lw - 2) + '" height="' + f(rh - 3) + '" rx="' + f(Math.min(9, (rh - 3) / 2)) + '"/>'
        + '<rect x="' + (x0 + 7) + '" y="' + f(mid - Math.min(7, rh * .3)) + '" width="5" height="' + f(Math.min(14, rh * .6)) + '" rx="2.5" style="fill:' + o.p.color + '"/>'
        + '<text class="cl-t" x="' + (x0 + 18) + '" y="' + (mid + 3.8) + '">' + esc(o.p.label) + '<tspan class="cl-p" dx="5">' + esc(pc(o.p.v)) + '</tspan></text>'
        + '<text class="cl-v" x="' + (x0 + lw - 9) + '" y="' + (mid + 4) + '" text-anchor="end">' + esc(CA.brl(o.p.v)) + '</text></g>';
    });
    box.innerHTML = s + '</svg><div class="tip" hidden></div>'; tipOn(box, P.map(function (p) { return p.tip; }));
  }
  /* meio círculo (receita do ano) — cfg = { v, max, center, left, right, sub } */
  function drawGauge(box, cfg) {
    var W = Math.max(200, box.clientWidth), H = Math.max(80, box.clientHeight || 150);
    var foot = 30, r = Math.max(30, Math.min(W / 2 - 70, H - foot - 8)), th = Math.max(9, r * .17), cx = W / 2, cy = 4 + r + (H - foot - 4 - r) / 2;
    var p = cfg.max > 0 ? Math.max(0, Math.min(1, cfg.v / cfg.max)) : 0, rm = r - th / 2;
    var arc = function (f0, f1) { var a = Math.PI * (1 + f0), b = Math.PI * (1 + f1); return 'M' + (cx + rm * Math.cos(a)) + ',' + (cy + rm * Math.sin(a)) + 'A' + rm + ',' + rm + ' 0 0 1 ' + (cx + rm * Math.cos(b)) + ',' + (cy + rm * Math.sin(b)); };
    var inner = r - th - 3, fs = Math.max(12, Math.min(17, inner * .26)), subOk = cfg.sub && cfg.sub.length * 5 / 2 < inner - 4;
    var s = svgOpen('agg', W, H, cfg.aria) + '<path class="gt" data-t="0" d="' + arc(0, 1) + '" style="stroke-width:' + th + ';stroke-linecap:butt"/>' + (p > 0 ? '<path class="gf" data-t="0" d="' + arc(0, Math.max(.004, p)) + '" style="stroke-width:' + th + ';stroke-linecap:butt"/>' : '')
      + '<text class="gv" x="' + cx + '" y="' + (cy - (subOk ? 14 : 3)) + '" text-anchor="middle" style="font-size:' + fs + 'px">' + esc(cfg.center) + '</text>'
      + (subOk ? '<text class="gs" x="' + cx + '" y="' + (cy - 1) + '" text-anchor="middle">' + esc(cfg.sub) + '</text>' : '');
    [[cx - rm, cfg.left, cfg.leftCap], [cx + rm, cfg.right, cfg.rightCap]].forEach(function (e) {
      var x = Math.min(Math.max(e[0], 48), W - 48);
      s += '<text class="ge" x="' + x + '" y="' + (cy + 15) + '" text-anchor="middle">' + esc(e[1]) + '</text>' + (e[2] ? '<text class="gc" x="' + x + '" y="' + (cy + 27) + '" text-anchor="middle">' + esc(e[2]) + '</text>' : '');
    });
    box.innerHTML = s + '</svg><div class="tip" hidden></div>'; tipOn(box, [cfg.tip]);
  }
  /* colunas: agrupadas (2 séries) ou simples com tons — cfg = { cats:[], series:[{name,color,values}], shades:[], tips:[] } */
  /* Vidro compartilhado: um único conjunto de reflexos na página, aplicado por cima da cor de cada barra ou anel */
  function defsVidro() {
    if (document.getElementById('vzDefs')) return;
    var st = function (o, c, a) { return '<stop offset="' + o + '" stop-color="' + c + '" stop-opacity="' + a + '"/>'; };
    var g = function (id, x2, y2, stops) { return '<linearGradient id="' + id + '" x1="0" y1="0" x2="' + x2 + '" y2="' + y2 + '">' + stops + '</linearGradient>'; };
    var d = document.createElement('div'); d.id = 'vzDefs'; d.setAttribute('aria-hidden', 'true'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    d.innerHTML = '<svg width="0" height="0"><defs>'
      + g('vzV', 1, 0, st(0, '#fff', .3) + st(.45, '#fff', 0) + st(.7, '#0B1030', 0) + st(1, '#0B1030', .2))   // volume de coluna
      + g('vzH', 0, 1, st(0, '#fff', .34) + st(.45, '#fff', .02) + st(.7, '#0B1030', 0) + st(1, '#0B1030', .2))  // volume de barra deitada
      + g('vzB', 0, 1, st(0, '#fff', .78) + st(1, '#fff', .04))                                                  // reflexo
      + g('vzC', 1, 0, st(0, '#0B1030', .26) + st(.12, '#0B1030', .06) + st(.3, '#fff', .34) + st(.46, '#fff', .06) + st(.72, '#0B1030', .04) + st(1, '#0B1030', .32))  // cilindro: luz da esquerda, sombra na borda direita
      + g('vzT', .4, 1, st(0, '#fff', .62) + st(.55, '#fff', .3) + st(1, '#fff', .12))                            // tampa iluminada
      + g('vzS', 0, 1, st(0, '#fff', .38) + st(.42, '#fff', .05) + st(.62, '#fff', 0) + st(1, '#0B1030', .12))    // verniz de anel
      + '</defs></svg>';
    document.body.appendChild(d);
  }
  /* Profundidade 3D (v4.25.0): colunas e barras viram cilindros de vidro vistos levemente de cima.
     Precisão: o valor é lido no CENTRO da tampa elíptica (topo da coluna ou ponta da barra), exatamente
     onde antes ficava o topo plano; a base fica no zero. A elipse só acrescenta o volume, não muda a altura.
     e = meia altura da elipse (a "profundidade" aparente), proporcional à largura e limitada a 5 px. */
  function prof(w) { return Math.round(Math.max(1.2, Math.min(5, w * .17)) * 100) / 100; }
  /* barra de vidro. modo: 'up' (padrão, cresce para cima), 'down' (pendurada abaixo do zero) ou 'right' (deitada) */
  function vidro(x, y, w, h, fill, modo) {
    var r = function (v) { return Math.round(v * 100) / 100; }; x = r(x); y = r(y); w = r(Math.max(0, w)); h = r(Math.max(0, h));
    var e, d, tampa, br = '', sombra = '';
    if (modo === 'right') {
      e = prof(h); var cy = r(y + h / 2), ry = r(h / 2);
      // corpo: do zero (borda esquerda curva) até a ponta; a tampa fica centrada na ponta (x + w)
      d = 'M' + x + ',' + y + 'H' + r(x + w) + 'V' + r(y + h) + 'H' + x + 'A' + e + ',' + ry + ' 0 0 1 ' + x + ',' + y + 'Z';
      tampa = '<ellipse cx="' + r(x + w) + '" cy="' + cy + '" rx="' + e + '" ry="' + ry + '" style="fill:' + fill + '"/><ellipse class="x3 vz-tampa" data-v="' + r(x + w) + '" cx="' + r(x + w) + '" cy="' + cy + '" rx="' + e + '" ry="' + ry + '" fill="url(#vzT)"/>';
      if (w > 14 && h > 9) br = '<rect class="x3" x="' + r(x + 3) + '" y="' + r(y + h * .14) + '" width="' + r(Math.max(1, w - 9)) + '" height="' + r(h * .24) + '" rx="' + r(h * .12) + '" fill="url(#vzB)"/>';
      return '<path d="' + d + '" style="fill:' + fill + '"/><path class="x3" d="' + d + '" fill="url(#vzH)"/>' + br + tampa;
    }
    e = prof(w); var cx = r(x + w / 2), rx = r(w / 2);
    if (modo === 'down') {
      // pendurada: a face de cima fica no zero (y); o valor é o centro da tampa de baixo (y + h)
      d = 'M' + x + ',' + y + 'V' + r(y + h) + 'A' + rx + ',' + e + ' 0 0 0 ' + r(x + w) + ',' + r(y + h) + 'V' + y + 'Z';
      tampa = '<ellipse class="x3" cx="' + cx + '" cy="' + y + '" rx="' + rx + '" ry="' + e + '" style="fill:' + fill + '"/><ellipse class="x3 vz-face" cx="' + cx + '" cy="' + y + '" rx="' + rx + '" ry="' + e + '" fill="url(#vzT)"/>';
      if (h > 12 && w > 9) br = '<rect class="x3" x="' + r(x + w * .17) + '" y="' + r(y + e + 2) + '" width="' + r(Math.max(2, w * .15)) + '" height="' + r(Math.max(1, h * .68 - e)) + '" rx="' + r(Math.max(1, w * .075)) + '" fill="url(#vzB)"/>';
      return '<path class="vz-desce" data-cx="' + cx + '" data-cy="' + r(y + h) + '" d="' + d + '" style="fill:' + fill + '"/><path class="x3" d="' + d + '" fill="url(#vzC)"/>' + br + tampa;
    }
    // em pé: corpo do topo (y) até a base (y + h) com a borda de baixo curva; tampa centrada no topo
    d = 'M' + x + ',' + y + 'V' + r(y + h) + 'A' + rx + ',' + e + ' 0 0 0 ' + r(x + w) + ',' + r(y + h) + 'V' + y + 'Z';
    sombra = w >= 12 ? '<ellipse class="x3 vz-chao" cx="' + cx + '" cy="' + r(y + h + e * .6) + '" rx="' + r(w * .66) + '" ry="' + r(Math.max(1.4, e * .75)) + '"/>' : '';
    tampa = '<ellipse cx="' + cx + '" cy="' + y + '" rx="' + rx + '" ry="' + e + '" style="fill:' + fill + '"/><ellipse class="x3 vz-tampa" data-v="' + y + '" cx="' + cx + '" cy="' + y + '" rx="' + rx + '" ry="' + e + '" fill="url(#vzT)"/>';
    if (h > 12 && w > 9) br = '<rect class="x3" x="' + r(x + w * .17) + '" y="' + r(y + e + 2) + '" width="' + r(Math.max(2, w * .15)) + '" height="' + r(Math.max(1, Math.min(h - 6, h * .7) - e)) + '" rx="' + r(Math.max(1, w * .075)) + '" fill="url(#vzB)"/>';
    return sombra + '<path d="' + d + '" style="fill:' + fill + '"/><path class="x3" d="' + d + '" fill="url(#vzC)"/>' + br + tampa;
  }
  vidro.prof = prof;
  CA.vidro = vidro;
  /* coluna de vidro envernizado (painel): o mesmo cilindro, com o degradê de cor do próprio gráfico */
  function capsula(x, y, w, h, url) { return vidro(x, y, w, h, url); }
  function drawCols(box, cfg) {
    var W = Math.max(220, box.clientWidth), H = Math.max(80, box.clientHeight || 150), S = cfg.series, n = cfg.cats.length;
    var mx = 1; S.forEach(function (se) { se.values.forEach(function (v) { mx = Math.max(mx, v || 0); }); });
    var nk = niceTight(mx * 1.05, 0), lines = cfg.wrap ? 2 : 1, B = 8 + 11 * lines, T = cfg.legend ? 18 : 8, L = axisW(nk, false) - 2, R = 6;
    var ph = H - T - B; while (nk.hi / nk.step * 15 > ph && nk.step < nk.hi) { nk = { step: nk.step * 2, lo: 0, hi: Math.ceil(mx * 1.05 / (nk.step * 2)) * nk.step * 2 }; }
    var y = function (v) { return T + (H - T - B) * (1 - v / (nk.hi || 1)); }, st = (W - L - R) / n, cx = function (i) { return L + st * i + st / 2; };
    var gw = Math.min(st * .62, S.length > 1 ? 56 : 38), bw = gw / S.length;
    var id = gid(box), s = svgOpen('acl', W, H, cfg.aria) + '<defs>'
      + S.map(function (se, k) { return lg(id + k, [[0, tom(se.color, 72, '#fff')], [.45, se.color], [1, tom(se.color, 80, '#10173A')]], 0, 1); }).join('')
      + lg(id + 'v', [[0, '#fff', .26], [.45, '#fff', 0], [.72, '#0B1030', 0], [1, '#0B1030', .2]], 1, 0) + lg(id + 'b', [[0, '#fff', .8], [1, '#fff', .04]], 0, 1) + '</defs>';
    for (var v = 0; v <= nk.hi + 1e-6; v += nk.step) s += '<line class="gl' + (v === 0 ? ' z' : '') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="yt" x="' + (L - 6) + '" y="' + (y(v) + 3.5) + '" text-anchor="end">' + esc(CA.brl(v)) + '</text>';
    if (cfg.legend) { var lx = W - R; S.slice().reverse().forEach(function (se) { var w = se.name.length * 5.6 + 16; lx -= w; s += '<rect x="' + lx + '" y="3" width="8" height="8" rx="2" style="fill:' + se.color + '"/><text class="lg" x="' + (lx + 11) + '" y="10.5">' + esc(se.name) + '</text>'; lx -= 8; }); }
    for (var i = 0; i < n; i++) {
      s += '<g class="col" data-i="' + i + '"><rect class="hl" x="' + (L + st * i + 1) + '" y="' + T + '" width="' + (st - 2) + '" height="' + (H - T - B) + '" rx="5"/>';
      S.forEach(function (se, k) { var vv = se.values[i] || 0; if (vv > 0) { var h = Math.max(2, y(0) - y(vv)), x = cx(i) - gw / 2 + bw * k + (S.length > 1 ? 1 : 0); var bwi = bw - (S.length > 1 ? 3 : 0); s += '<g class="cb">' + capsula(x, y(0) - h, bwi, h, 'url(#' + id + k + ')') + '</g>'; } });
      var lbl = String(cfg.cats[i]), maxc = Math.max(4, Math.floor((st - 4) / 5.5));
      if (lines === 2 && lbl.length > maxc) { var w = lbl.split(' '), l1 = ''; while (w.length && (l1 + ' ' + w[0]).trim().length <= maxc) l1 = (l1 + ' ' + w.shift()).trim(); if (!l1) l1 = cut(w.shift(), (st - 4)); s += '<text class="xt" x="' + cx(i) + '" y="' + (H - B + 13) + '" text-anchor="middle">' + esc(l1) + '</text><text class="xt" x="' + cx(i) + '" y="' + (H - B + 24) + '" text-anchor="middle">' + esc(cut(w.join(' '), st - 4)) + '</text>'; }
      else s += '<text class="xt" x="' + cx(i) + '" y="' + (H - B + 13) + '" text-anchor="middle">' + esc(cut(lbl, st - 4)) + '</text>';
      s += '</g>';
    }
    s += '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s; hoverCols(box, n, L, st, cx, gw, function (i) { return cfg.tips[i]; });
  }
  /* barras horizontais (clientes que mais pagaram) — cfg = { rows:[{ name, v, tip }], color } */
  function drawHBars(box, cfg) {
    var W = Math.max(220, box.clientWidth), H = Math.max(70, box.clientHeight || 150), R = cfg.rows, n = Math.max(1, R.length);
    var id = gid(box), s = svgOpen('ahb', W, H, cfg.aria) + '<defs>' + lg(id + 'g', [[0, tom('var(--ranking-cor)', 82, '#10173A')], [.55, 'var(--ranking-cor)'], [1, tom('var(--ranking-cor)', 66, '#fff')]], 1, 0) + lg(id + 'b', [[0, '#fff', .7], [1, '#fff', .05]], 0, 1) + '</defs>';
    if (!R.length) { box.innerHTML = s + '<text class="em" x="' + W / 2 + '" y="' + H / 2 + '" text-anchor="middle">Sem recebimentos de clientes no ano</text></svg>'; return; }
    var nw = Math.min(150, Math.max(80, W * .3)), vw = 78, x0 = nw + 8, bwMax = W - x0 - vw - 4, rh = (H - 6) / n, bh = Math.max(8, Math.min(16, rh * .56)), mx = Math.max.apply(null, R.map(function (r) { return r.v; }).concat([1]));
    R.forEach(function (r, i) {
      var yc = 3 + rh * i + rh / 2, w = Math.max(2, bwMax * r.v / mx);
      s += '<g class="hr" data-t="' + i + '"><rect class="hl" x="0" y="' + (yc - rh / 2) + '" width="' + W + '" height="' + rh + '" rx="5"/><text class="hn" x="' + nw + '" y="' + (yc + 3.5) + '" text-anchor="end">' + esc(cut(r.name, nw, 5.9)) + '</text>'
        + '<rect class="vz-trilho" x="' + x0 + '" y="' + (yc - bh / 2) + '" width="' + bwMax + '" height="' + bh + '" rx="' + bh / 2 + '"/><g class="hb3">' + vidro(x0, yc - bh / 2, w, bh, 'url(#' + id + 'g)', 'right') + '</g><text class="hv" x="' + (x0 + w + prof(bh) + 6) + '" y="' + (yc + 3.5) + '">' + esc(CA.brl(r.v)) + '</text></g>';
    });
    box.innerHTML = s + '</svg><div class="tip" hidden></div>'; tipOn(box, R.map(function (r) { return r.tip; }));
  }
  /* ===== Receita mês a mês (painel): coluna = receita, dividida em lucro líquido (base) e despesas (topo);
     valor da receita escrito acima de cada coluna, média tracejada e projeção do mês em andamento.
     cfg = { kind:'rcbar', months:[{ym,rec,desp,res}], avg, proj, partialLast, tick(i), tip(i) } */
  function drawRcBar(box, cfg) {
    var W = Math.max(240, box.clientWidth), H = Math.max(96, box.clientHeight || 240), mobile = W < 420;
    var ms = cfg.months, n = ms.length, last = n - 1, part = cfg.partialLast;
    var topV = function (i) { return Math.max(ms[i].rec, part && i === last ? cfg.proj || 0 : 0); };
    var mx = 1; ms.forEach(function (m, i) { mx = Math.max(mx, topV(i), cfg.avg || 0); });
    var L = 6, R = mobile ? 6 : 40, T = cfg.values ? 22 : 10, B = 22;
    var nk = niceTight(mx * (cfg.values ? 1.04 : 1.02), 0);
    var y = function (v) { return T + (H - T - B) * (1 - v / (nk.hi || 1)); };
    var st = (W - L - R) / n, cx = function (i) { return L + st * i + st / 2; }, bw = Math.max(8, Math.min(st * .64, 46));
    // rótulos: completos (R$ 0,00) se couberem, senão sem o "R$"; se nem assim couberem, só maior, menor e mês atual
    var tw = function (t) { var w = 0; String(t).split('').forEach(function (c) { w += /[0-9$]/.test(c) ? 5.7 : c === 'R' ? 6.6 : 2.9; }); return w; };
    var full = ms.every(function (m) { return tw(CA.brl(m.rec)) <= st - 6; });
    var fmt = function (v) { return full ? CA.brl(v) : CA.brl(v).replace(/^R\$\s?/, ''); };
    var fit = ms.every(function (m) { return tw(fmt(m.rec)) <= st - 3; });
    var iMax = 0, iMin = -1; ms.forEach(function (m, i) { if (m.rec > ms[iMax].rec) iMax = i; if (m.rec > 0 && (iMin < 0 || m.rec < ms[iMin].rec)) iMin = i; });
    var show = {}; if (fit) ms.forEach(function (m, i) { show[i] = 1; }); else [iMax, last, iMin].forEach(function (i) { if (i < 0 || !(ms[i].rec > 0)) return; var wi = tw(fmt(ms[i].rec)); if (Object.keys(show).every(function (j) { return Math.abs(i - j) * st >= (wi + tw(fmt(ms[+j].rec))) / 2 + 4; })) show[i] = 1; });
    var id = box.getAttribute('data-chart');
    var s = '<svg class="rcb" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || '') + '"><defs>'
      + '<linearGradient id="' + id + 'l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--rc-bar-1)"/><stop offset="1" style="stop-color:var(--rc-bar-2)"/></linearGradient></defs>';
    for (var v = nk.step; v <= nk.hi + 1e-6; v += nk.step) s += '<line class="gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>';
    ms.forEach(function (m, i) {
      var p = part && i === last, x = cx(i) - bw / 2, r = Math.max(0, m.rec), dsp = Math.min(r, Math.max(0, m.desp)), rr = Math.min(5, bw / 4);
      s += '<g class="col" data-i="' + i + '"><rect class="hl" x="' + (L + st * i + 1) + '" y="' + (T - 18) + '" width="' + (st - 2) + '" height="' + (H - T - B + 18) + '" rx="6"/>';
      if (p && cfg.proj > r) s += '<path class="proj" d="' + topRound(x, y(cfg.proj), bw, y(r) - y(cfg.proj), rr) + '"/>';
      if (r > 0) {
        var h = Math.max(3, y(0) - y(r)), hd = dsp > 0 ? Math.max(2, h * dsp / r) : 0, hl = h - hd;
        if (hl > 0) s += (hd > 0 ? '<rect class="bl" x="' + x + '" y="' + (y(0) - hl) + '" width="' + bw + '" height="' + hl + '" style="fill:url(#' + id + 'l)"/>' : '<path class="bl" d="' + topRound(x, y(0) - hl, bw, hl, Math.min(rr, hl)) + '" style="fill:url(#' + id + 'l)"/>');
        if (hd > 0) s += '<path class="bd" d="' + topRound(x, y(0) - h, bw, hd, Math.min(rr, hd)) + '"/>';
        if (cfg.values && show[i]) {
          var ty = (p && cfg.proj > r ? y(cfg.proj) : y(0) - h) - 6, tx = Math.min(Math.max(cx(i), L + 24), W - R - 24);
          s += '<text class="tv' + (i === iMax ? ' mx' : '') + (p ? ' cur' : '') + '" x="' + tx + '" y="' + ty + '" text-anchor="middle">' + esc(fmt(m.rec)) + '</text>';
        }
      }
      if (st >= 30 || (last - i) % 2 === 0) s += '<text class="xt' + (p ? ' now' : '') + '" x="' + cx(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(cfg.tick(i)) + '</text>';
      s += '</g>';
    });
    s += '<line class="gl z" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
    if (cfg.avg > 0) { var ya = y(cfg.avg); s += '<line class="avg" x1="' + L + '" x2="' + (W - R) + '" y1="' + ya + '" y2="' + ya + '"/>' + (mobile ? '' : '<text class="avg-t" x="' + (W - R + 5) + '" y="' + (ya + 3.5) + '">média</text>'); }
    s += '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s; hoverCols(box, n, L, st, cx, bw, cfg.tip);
  }
  /* ===== Despesas do painel: colunas discretas, mês corrente em destaque e média =====
     cfg = { kind:'despesa', values:[], avg, partialLast, tick(i), tip(i) } */
  function drawDespesa(box, cfg) {
    var W = Math.max(140, box.clientWidth), H = Math.max(80, box.clientHeight || 120), v = cfg.values, n = v.length, last = n - 1;
    var mx = Math.max.apply(null, v.concat([cfg.avg || 0, 1])), T = 16, B = 18, L = 2, R = 2;
    var y = function (x) { return T + (H - T - B) * (1 - x / (mx * 1.08)); };
    var st = (W - L - R) / n, cx = function (i) { return L + st * i + st / 2; }, bw = Math.max(4, Math.min(st * .56, 18));
    var imax = v.indexOf(Math.max.apply(null, v));
    var s = '<svg class="dsx" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || '') + '"><line class="gl z" x1="0" x2="' + W + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
    v.forEach(function (x, i) {
      var p = cfg.partialLast && i === last;
      s += '<g class="col" data-i="' + i + '"><rect class="hl" x="' + (L + st * i + 1) + '" y="0" width="' + (st - 2) + '" height="' + (H - B + 4) + '" rx="5"/>'
        + (x > 0 ? '<path class="bar' + (i === last ? ' cur' : '') + (p ? ' part' : '') + '" d="' + topRound(cx(i) - bw / 2, y(x), bw, y(0) - y(x), Math.min(3, bw / 2)) + '"/>' : '')
        + ((i === last || i === imax) && x > 0 && st >= 16 && (i === last || Math.abs(i - last) > 2) ? '<text class="vl' + (i === last ? ' cur' : '') + '" x="' + (cx(i) > W - 34 ? cx(i) + bw / 2 : cx(i) < 34 ? cx(i) - bw / 2 : cx(i)) + '" y="' + (y(x) - 4) + '" text-anchor="' + (cx(i) > W - 34 ? 'end' : cx(i) < 34 ? 'start' : 'middle') + '">' + esc(CA.brl(x)) + '</text>' : '')
        + '<text class="xt' + (i === last ? ' now' : '') + '" x="' + cx(i) + '" y="' + (H - 4) + '" text-anchor="middle">' + esc(cfg.tick(i)) + '</text></g>';
    });
    if (cfg.avg > 0) s += '<line class="avg" x1="0" x2="' + W + '" y1="' + y(cfg.avg) + '" y2="' + y(cfg.avg) + '"/>';
    s += '<rect class="hit" x="0" y="0" width="' + W + '" height="' + H + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s; hoverCols(box, n, L, st, cx, bw, cfg.tip);
  }

  /* ===== Colunas empilhadas por ano (novos clientes por tipo) + linha da base acumulada ===== */
  function drawYStack(box, cfg) {
    var W = Math.max(280, box.clientWidth), H = Math.max(240, box.clientHeight || cfg.height || 340);
    var cats = cfg.cats, yrs = cfg.years, n = yrs.length, acc = cfg.acc;
    var tot = yrs.map(function (y) { return cats.reduce(function (t, c) { return t + (y.v[c[0]] || 0); }, 0); });
    var mxB = Math.max.apply(null, tot.concat([1])), mxL = Math.max.apply(null, acc.concat([1]));
    var L = 34, R = 14, T = 8, B = 30;
    // faixa superior: base acumulada; faixa inferior: colunas (sem sobreposição)
    var bandH = Math.round((H - T - B) * .3), gap = 26, bT = T + bandH + gap;
    var nkB = nice(mxB * 1.18, 0);
    var yB = function (v) { return bT + (H - B - bT) * (1 - v / (nkB.hi || 1)); };
    var yL = function (v) { return T + 30 + (bandH - 40) * (1 - v / mxL); };
    var st = (W - L - R) / n, cx = function (i) { return L + st * i + st / 2; }, bw = Math.min(st * .46, 74);
    var s = '<svg class="ystk" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || '') + '">';
    s += '<rect class="band" x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + bandH + '" rx="8"/>';
    s += '<text class="band-t" x="' + (L + 10) + '" y="' + (T + 16) + '">Base acumulada (clientes cadastrados até o fim de cada ano)</text>';
    for (var v = 0; v <= nkB.hi + 1e-6; v += nkB.step) s += '<line class="gl' + (v === 0 ? ' z' : '') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + yB(v) + '" y2="' + yB(v) + '"/><text class="yt" x="' + (L - 8) + '" y="' + (yB(v) + 4) + '" text-anchor="end">' + v + '</text>';
    var pts = acc.map(function (a, i) { return [cx(i), yL(a)]; });
    if (pts.length > 1) s += '<path class="acc-a" d="' + smooth(pts) + 'L' + pts[n - 1][0] + ',' + (T + bandH) + 'L' + pts[0][0] + ',' + (T + bandH) + 'Z"/><path class="acc" d="' + smooth(pts) + '"/>';
    yrs.forEach(function (y, i) {
      var base = 0, x = cx(i) - bw / 2, part = y.partial;
      s += '<g class="col" data-i="' + i + '">';
      s += '<line class="guide-v" x1="' + cx(i) + '" x2="' + cx(i) + '" y1="' + (pts[i][1] + 6) + '" y2="' + (yB(tot[i]) - 24) + '"/>';
      cats.forEach(function (c) {
        var val = y.v[c[0]] || 0; if (!val) return;
        var y1 = yB(base), y2 = yB(base + val); base += val;
        var top = base === tot[i];
        s += top ? '<path d="' + topRound(x, y2, bw, y1 - y2, 5) + '" style="fill:' + c[2] + '"' + (part ? ' class="part"' : '') + '/>' : '<rect x="' + x + '" y="' + y2 + '" width="' + bw + '" height="' + (y1 - y2) + '" style="fill:' + c[2] + '"' + (part ? ' class="part"' : '') + '/>';
        if (y1 - y2 >= 16 && bw >= 26) s += '<text class="sv" x="' + cx(i) + '" y="' + ((y1 + y2) / 2 + 4) + '" text-anchor="middle">' + val + '</text>';
      });
      s += '<text class="tv" x="' + cx(i) + '" y="' + (yB(tot[i]) - 8) + '" text-anchor="middle">' + (i === 0 ? tot[i] + ' no início' : tot[i] + (tot[i] === 1 ? ' novo' : ' novos')) + (part ? '*' : '') + '</text>';
      // ponto e etiqueta da base acumulada (etiqueta acima do ponto, nunca sobre a linha)
      var lbl = acc[i] + ' na base', lw = lbl.length * 6.4 + 14;
      s += '<circle class="acc-d" cx="' + pts[i][0] + '" cy="' + pts[i][1] + '" r="5"/>'
        + '<rect class="acc-p" x="' + (pts[i][0] - lw / 2) + '" y="' + (pts[i][1] - 27) + '" width="' + lw + '" height="18" rx="9"/>'
        + '<text class="acc-t" x="' + pts[i][0] + '" y="' + (pts[i][1] - 14) + '" text-anchor="middle">' + lbl + '</text>';
      var ctn = cfg.contatos ? cfg.contatos[i] : 0;
      if (ctn) s += '<g class="ct-mk"><circle cx="' + (cx(i) + bw / 2 + 12) + '" cy="' + (yB(0) - 8) + '" r="4"/><text x="' + (cx(i) + bw / 2 + 20) + '" y="' + (yB(0) - 4) + '">' + ctn + (ctn === 1 ? ' contato' : ' contatos') + '</text></g>';
      s += '<text class="xt' + (part ? ' now' : '') + '" x="' + cx(i) + '" y="' + (H - 9) + '" text-anchor="middle">' + y.y + (part ? ' (até hoje)' : '') + '</text></g>';
    });
    s += '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s; hoverCols(box, n, L, st, cx, bw, cfg.tip);
  }

  /* Base de clientes: colunas empilhadas (entradas no período, eixo esquerdo) + linha da base acumulada (eixo direito)
     cfg = { kind:'basecombo', cats:[[chave, rótulo, cor]], periods:[{ v:{chave:n}, acc, tick, parcial }], tip(i), onPick(i) } */
  /* Base de clientes por período (um único gráfico): coluna = base no fim do período,
     cinza = já eram clientes, verde/azul = novos mensalistas/eventuais; abaixo do zero, em vermelho, as saídas.
     cfg = { kind:'basemov', periods:[{ ret, novM, novE, sai, fim, tick, parcial }], tip(i) } */
  function drawBaseMov(box, cfg) {
    var W = Math.max(280, box.clientWidth), H = Math.max(220, box.clientHeight || cfg.height || 320), mobile = W < 560;
    var P = cfg.periods, n = P.length;
    var mxF = Math.max.apply(null, P.map(function (p) { return p.fim; }).concat([1])), mxS = Math.max.apply(null, P.map(function (p) { return p.sai; }).concat([0]));
    var nk = nice(mxF * 1.12, 0); if (nk.step < 1) nk = { step: 1, lo: 0, hi: Math.max(1, Math.ceil(nk.hi)) };
    var L = 34, R = 10, T = 22, B = 24, plotH = H - T - B, negH = mxS ? Math.max(34, plotH * .14) : 0, posH = plotH - negH, y0 = T + posH;
    var yP = function (v) { return y0 - posH * (v / nk.hi); }, yN = function (v) { return y0 + (negH - 16) * (v / (mxS || 1)); };
    var st = (W - L - R) / n, cx = function (i) { return L + st * i + st / 2; }, bw = Math.max(4, Math.min(st * .56, 34));
    var labels = n <= (mobile ? 12 : 20), every = Math.max(1, Math.ceil(n / Math.floor((W - L - R) / (mobile ? 44 : 56))));
    var s = '<svg class="bmov" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || '') + '">';
    for (var v = 0; v <= nk.hi + 1e-9; v += nk.step) s += '<line class="gl' + (v === 0 ? ' z' : '') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + yP(v) + '" y2="' + yP(v) + '"/><text class="yt" x="' + (L - 7) + '" y="' + (yP(v) + 4) + '" text-anchor="end">' + v + '</text>';
    P.forEach(function (p, i) {
      var x = cx(i) - bw / 2, segs = [['ret', p.ret], ['nm', p.novM], ['ne', p.novE]].filter(function (q) { return q[1] > 0; }), base = 0;
      s += '<g class="col" data-i="' + i + '"><rect class="hl" x="' + (L + st * i) + '" y="' + (T - 6) + '" width="' + st + '" height="' + (plotH + 6) + '"/>';
      segs.forEach(function (q, k) {
        var ya = yP(base), yb = yP(base + q[1]); base += q[1];
        s += '<rect class="sg ' + q[0] + (p.parcial ? ' part' : '') + '" x="' + x + '" y="' + yb + '" width="' + bw + '" height="' + (ya - yb) + '"/>';
      });
      // volume de cilindro sobre a pilha inteira e tampa no total (o valor é o centro da tampa)
      if (segs.length) { var yt = yP(base), q3 = segs[segs.length - 1][0], e3 = prof(bw);
        s += '<rect class="x3" x="' + x + '" y="' + yt + '" width="' + bw + '" height="' + (y0 - yt) + '" fill="url(#vzC)"/>'
          + '<ellipse class="sg ' + q3 + (p.parcial ? ' part' : '') + '" cx="' + cx(i) + '" cy="' + yt + '" rx="' + bw / 2 + '" ry="' + e3 + '"/><ellipse class="x3 vz-tampa" data-v="' + yt + '" cx="' + cx(i) + '" cy="' + yt + '" rx="' + bw / 2 + '" ry="' + e3 + '" fill="url(#vzT)"/>'; }
      if (labels && p.fim) s += '<text class="tv" x="' + cx(i) + '" y="' + (yP(p.fim) - 6 - prof(bw)) + '" text-anchor="middle">' + p.fim + '</text>';
      if (p.sai) {
        var yb2 = yN(p.sai), r = Math.min(3, bw / 2);
        s += '<path class="sg out" d="M' + x + ',' + (y0 + 1) + 'H' + (x + bw) + 'V' + (yb2 - r) + 'Q' + (x + bw) + ',' + yb2 + ' ' + (x + bw - r) + ',' + yb2 + 'H' + (x + r) + 'Q' + x + ',' + yb2 + ' ' + x + ',' + (yb2 - r) + 'Z"/>';
        if (labels) s += '<text class="tv out" x="' + cx(i) + '" y="' + (yb2 + 12) + '" text-anchor="middle">−' + p.sai + '</text>';
      }
      if ((i % every === 0 && n - 1 - i >= every * .6) || i === n - 1) s += '<text class="xt' + (p.parcial ? ' now' : '') + '" x="' + cx(i) + '" y="' + (H - 7) + '" text-anchor="middle">' + esc(p.tick) + '</text>';
      s += '</g>';
    });
    s += '<line class="gl z" x1="' + L + '" x2="' + (W - R) + '" y1="' + y0 + '" y2="' + y0 + '"/>';
    s += '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s; hoverCols(box, n, L, st, cx, bw, cfg.tip);
  }

  function drawBaseCombo(box, cfg) {
    /* Dois painéis no mesmo eixo de tempo: em cima a base acumulada (linha), embaixo os clientes novos (colunas).
       Assim a linha nunca passa por cima dos números das colunas. */
    var W = Math.max(280, box.clientWidth), H = Math.max(240, box.clientHeight || cfg.height || 340), mobile = W < 560;
    var P = cfg.periods, n = P.length, cats = cfg.cats;
    var tot = P.map(function (p) { return cats.reduce(function (t, c) { return t + (p.v[c[0]] || 0); }, 0); });
    var L = 34, R = 14, T = 18, B = 26, GAP = 26;
    var topH = Math.round((H - T - B - GAP) * .38), t0 = T, t1 = T + topH, b0 = t1 + GAP, b1 = H - B;
    var mxR = Math.max.apply(null, P.map(function (p) { return p.acc; }).concat([1])), nkR = nice(mxR * 1.18, 0);
    var nkL = nice(Math.max.apply(null, tot.concat([1])) * 1.25, 0); if (nkL.step < 1) nkL = { step: 1, lo: 0, hi: Math.max(1, Math.ceil(nkL.hi)) };
    var yR = function (v) { return t1 - (t1 - t0 - 14) * (v / nkR.hi); }, yL = function (v) { return b1 - (b1 - b0 - 16) * (v / nkL.hi); };
    var st = (W - L - R) / n, cx = function (i) { return L + st * i + st / 2; }, bw = Math.max(3, Math.min(st * .58, 30));
    var s = '<svg class="bcmb" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || '') + '">';
    s += '<defs><linearGradient id="bcmbG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--c-violet)" stop-opacity=".18"/><stop offset="1" stop-color="var(--c-violet)" stop-opacity="0"/></linearGradient></defs>';
    // painel superior: base acumulada
    s += '<text class="ax yr" x="' + L + '" y="' + (t0 - 6) + '">Base acumulada</text>';
    [0, nkR.hi / 2, nkR.hi].forEach(function (v, k) { var y = yR(v); s += '<line class="gl' + (k === 0 ? ' z' : '') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '"/><text class="yt yr" x="' + (L - 7) + '" y="' + (y + 4) + '" text-anchor="end">' + Math.round(v) + '</text>'; });
    // painel inferior: novos por período
    s += '<text class="ax" x="' + L + '" y="' + (b0 - 6) + '">Novos clientes</text>';
    for (var k = 0, tk = Math.round(nkL.hi / nkL.step); k <= tk; k++) { var vL = nkL.step * k, y2 = yL(vL); s += '<line class="gl' + (k === 0 ? ' z' : '') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y2 + '" y2="' + y2 + '"/><text class="yt" x="' + (L - 7) + '" y="' + (y2 + 4) + '" text-anchor="end">' + vL + '</text>'; }
    var every = Math.max(1, Math.ceil(n / Math.floor((W - L - R) / (mobile ? 46 : 58)))), labels = n <= (mobile ? 8 : 18);
    P.forEach(function (p, i) {
      var base = 0, x = cx(i) - bw / 2;
      s += '<g class="col" data-i="' + i + '"><rect class="hl" x="' + (L + st * i) + '" y="' + (t0 - 4) + '" width="' + st + '" height="' + (b1 - t0 + 4) + '"/>';
      cats.forEach(function (c) {
        var val = p.v[c[0]] || 0; if (!val) return;
        var ya = yL(base), yb = yL(base + val); base += val;
        s += base === tot[i] ? '<path d="' + topRound(x, yb, bw, ya - yb, Math.min(4, bw / 2)) + '" style="fill:' + c[2] + '"' + (p.parcial ? ' class="part"' : '') + '/>'
          : '<rect x="' + x + '" y="' + yb + '" width="' + bw + '" height="' + (ya - yb) + '" style="fill:' + c[2] + '"' + (p.parcial ? ' class="part"' : '') + '/>';
      });
      if (labels && tot[i]) s += '<text class="tv" x="' + cx(i) + '" y="' + (yL(tot[i]) - 6) + '" text-anchor="middle">' + tot[i] + '</text>';
      if ((i % every === 0 && n - 1 - i >= every * .6) || i === n - 1) s += '<text class="xt' + (p.parcial ? ' now' : '') + '" x="' + cx(i) + '" y="' + (H - 9) + '" text-anchor="middle">' + esc(p.tick) + '</text>';
      s += '</g>';
    });
    var pts = P.map(function (p, i) { return [cx(i), yR(p.acc)]; });
    if (n > 1) s += '<path class="acc-a" d="' + smooth(pts) + 'L' + pts[n - 1][0] + ',' + yR(0) + 'L' + pts[0][0] + ',' + yR(0) + 'Z" fill="url(#bcmbG)"/><path class="acc" d="' + smooth(pts) + '"/>';
    pts.forEach(function (q, i) { if (n <= 24 || i === n - 1) s += '<circle class="acc-d' + (i === n - 1 ? ' last' : '') + '" cx="' + q[0] + '" cy="' + q[1] + '" r="' + (i === n - 1 ? 4.5 : 3) + '"/>'; });
    var lq = pts[n - 1];
    s += '<text class="acc-t" x="' + (lq[0] - 9) + '" y="' + Math.max(t0 + 2, lq[1] - 9) + '" text-anchor="end">' + P[n - 1].acc + ' clientes</text>';
    s += '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s; hoverCols(box, n, L, st, cx, bw, cfg.tip, cfg.onPick || null);
    if (cfg.onPick) { var sv = box.querySelector('svg'); sv.style.cursor = 'pointer'; sv.addEventListener('click', function (e) { var rr = sv.getBoundingClientRect(), k2 = Math.max(0, Math.min(n - 1, Math.floor((e.clientX - rr.left - L) / st))); cfg.onPick(k2); }); }
  }

  /* Mini colunas (despesas por mês) */
  function drawMini(box, cfg) {
    var W = Math.max(120, box.clientWidth), H = Math.max(60, box.clientHeight || 90), v = cfg.values, n = v.length;
    var mx = Math.max.apply(null, v.concat([1])), T = 6, B = 16, st = W / n, bw = Math.min(st * .5, 14);
    var y = function (x) { return T + (H - T - B) * (1 - x / mx); };
    var s = '<svg class="mini" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || '') + '"><line class="gl z" x1="0" x2="' + W + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
    v.forEach(function (x, i) {
      var c = cfg.colors[i % cfg.colors.length];
      s += '<g class="col" data-i="' + i + '">' + (x > 0 ? '<path d="' + topRound(st * i + st / 2 - bw / 2, y(x), bw, y(0) - y(x), 2) + '" style="fill:' + c + '"/>' : '') + '<text class="xt" x="' + (st * i + st / 2) + '" y="' + (H - 3) + '" text-anchor="middle">' + esc(cfg.tick(i)) + '</text></g>';
    });
    s += '<rect class="hit" x="0" y="0" width="' + W + '" height="' + H + '" fill="transparent"/></svg><div class="tip" hidden></div>';
    box.innerHTML = s; hoverCols(box, n, 0, st, function (i) { return st * i + st / 2; }, bw, cfg.tip);
  }
  /* colunas: o ponto é a coluna sob o dedo/cursor (toda a altura do gráfico conta) */
  function hoverCols(box, n, L, st, cx, bw, tipFn, pick) {
    var svg = box.querySelector('svg'), cols = svg.querySelectorAll('.col');
    return CA.cardGrafico.liga(box, { alvo: svg, n: n,
      chave: function (e) { var rr = svg.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.floor((e.clientX - rr.left - L) / st))); },
      html: function (k) { return tipFn(k); },
      marca: function (k) { svg.classList.toggle('hov', k != null); cols.forEach(function (c) { c.classList.toggle('on', k != null && +c.getAttribute('data-i') === k); }); },
      pick: pick || null });
  }

  CA.KINDS = CA.KINDS || {}; // tipos de gráfico registrados por outros arquivos
  CA._g = { nice: nice, niceTight: niceTight, smooth: smooth, hoverCols: hoverCols, tipOn: tipOn, cut: cut };
  /* Rosca (donut) estática */
  CA.donut = function (parts, center, sub) {
    var tot = parts.reduce(function (t, p) { return t + p[1]; }, 0) || 1, r = 38, c = 2 * Math.PI * r, off = 0;
    var s = '<svg viewBox="0 0 100 100" class="donut" aria-hidden="true"><circle cx="50" cy="50" r="' + r + '" class="d-tr"/>';
    parts.forEach(function (p) { var len = c * p[1] / tot; if (len > 0) s += '<circle cx="50" cy="50" r="' + r + '" style="stroke:' + p[2] + '" stroke-dasharray="' + Math.max(0, len - 1.2) + ' ' + c + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 50 50)"/>'; off += len; });
    return s + '</svg><div class="d-c"><b class="num pv">' + center + '</b><span>' + sub + '</span></div>';
  };

  /* Medidor em arco (270°) */
  CA.gauge = function (pct, label, sub, tone) {
    var p = Math.max(0, Math.min(100, pct == null ? 0 : pct)), r = 42, c = 2 * Math.PI * r, arc = c * .75;
    var txt = pct == null ? '—' : (tone === 'signed' ? (pct >= 0 ? '+' : '−') + Math.abs(Math.round(pct)) : Math.round(pct)) + (pct == null ? '' : '%');
    var p2 = tone === 'signed' ? Math.min(100, Math.abs(pct || 0)) : p;
    return '<div class="gauge' + (tone === 'signed' && pct < 0 ? ' neg' : '') + '"><div class="g-w"><svg viewBox="0 0 100 100" aria-hidden="true"><g transform="rotate(135 50 50)">'
      + '<circle class="g-tr" cx="50" cy="50" r="' + r + '" stroke-dasharray="' + arc + ' ' + c + '"/>'
      + '<circle class="g-v" cx="50" cy="50" r="' + r + '" stroke-dasharray="' + (arc * p2 / 100) + ' ' + c + '"/></g></svg>'
      + '<b class="num">' + txt + '</b></div><div class="g-txt"><span class="g-l">' + esc(label) + '</span>' + (sub ? '<span class="g-s">' + sub + '</span>' : '') + '</div></div>';
  };

  /* ===== Colunas agrupadas com seleção, rótulos de valor e faixas (histórico / projeção) =====
     cfg = { kind:'gbars', labels:[..], series:[{name,color,values}], sel:i, onPick:fn(i), valueLabels:'all'|'sel'|'none',
             proj:[bool], brackets:[{a,b,label}], tick:fn(i), tip:fn(i), height, barMax } */
  function short(v) {
    var a = Math.abs(v), sg = v < 0 ? '−' : '';
    if (a >= 1e6) return sg + 'R$ ' + (a / 1e6).toFixed(1).replace('.', ',') + ' mi';
    if (a >= 1e4) return sg + 'R$ ' + Math.round(a / 1e3) + ' mil';
    if (a >= 1e3) return sg + 'R$ ' + (a / 1e3).toFixed(1).replace('.', ',') + ' mil';
    return sg + 'R$ ' + Math.round(a);
  }
  CA.shortBRL = short;
  function drawGBars(box, cfg) {
    var W = Math.max(280, box.clientWidth), H = cfg.height || 300, mobile = W < 560;
    var n = cfg.labels.length; if (!n) { box.innerHTML = '<div class="empty">Sem dados para o período.</div>'; return; }
    var ser = cfg.series, ns = ser.length, vmode = cfg.valueLabels || 'none';
    var R = 8, T = vmode === 'none' ? 12 : 26, B = 30 + (cfg.brackets && cfg.brackets.length ? 34 : 0);
    var mx = 0, mn = 0; ser.forEach(function (sr) { sr.values.forEach(function (v) { if (v != null && isFinite(v)) { mx = Math.max(mx, v); mn = Math.min(mn, v); } }); });
    var nk = nice(mx || 1, mn), fmt = cfg.yfmt || short, L = Math.max(44, axisW(nk, mobile, fmt) - 6);
    var y = function (v) { return T + (H - T - B) * (1 - (v - nk.lo) / ((nk.hi - nk.lo) || 1)); };
    var step = (W - L - R) / n, cx = function (i) { return L + step * i + step / 2; };
    var gw = Math.min(step * .76, cfg.barMax || 64), gap = ns > 1 ? 2 : 0, bw = (gw - gap * (ns - 1)) / ns;
    var s = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || 'Gráfico de colunas') + '">';
    s += '<defs><pattern id="hatch-' + esc(box.getAttribute('data-chart')) + '" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" class="hatch"/></pattern></defs>';
    for (var v = nk.lo; v <= nk.hi + 1e-6; v += nk.step) s += '<line class="gl' + (Math.abs(v) < 1e-6 ? ' z' : '') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="yt" x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + esc(fmt(v)) + '</text>';
    if (cfg.sel != null && cfg.sel >= 0 && cfg.sel < n) s += '<rect class="selbox" x="' + (cx(cfg.sel) - Math.min(step / 2 - 1, gw / 2 + 8)) + '" y="' + (T - (vmode === 'none' ? 4 : 22)) + '" width="' + (Math.min(step - 2, gw + 16)) + '" height="' + (H - B - T + (vmode === 'none' ? 8 : 26)) + '" rx="8"/>';
    var labs = '';
    for (var i = 0; i < n; i++) {
      var pj = cfg.proj && cfg.proj[i], hasSel = cfg.sel != null && cfg.sel >= 0, dim = hasSel && cfg.dimOthers && i !== cfg.sel;
      ser.forEach(function (sr, k) {
        var val = sr.values[i]; if (val == null || !isFinite(val)) return;
        var x0 = cx(i) - gw / 2 + k * (bw + gap), y0 = y(Math.max(0, val)), y1 = y(Math.min(0, val)), h = Math.max(0, y1 - y0);
        var st = 'fill:' + (pj ? 'url(#hatch-' + esc(box.getAttribute('data-chart')) + ')' : sr.color) + ';color:' + sr.color + (pj ? ';stroke:' + sr.color + ';stroke-width:1.2' : '') + (dim ? ';opacity:.55' : '');
        if (h > 0) { s += pj || val < 0 ? '<path class="gb" d="' + topRound(x0, y0, bw, h, Math.min(4, bw / 2)) + '" style="' + st + '"/>' : '<g class="gb gb3"' + (dim ? ' style="opacity:.55"' : '') + '>' + vidro(x0, y0, bw, h, sr.color) + '</g>'; }
        if (!val || !(vmode === 'all' || vmode === 'sel' && i === cfg.sel)) return;
        var t = cfg.vfmt ? cfg.vfmt(val) : short(val), tw = t.length * 6.1;
        if (tw <= bw + gap + 2) labs += '<text class="vlab pv on" x="' + (x0 + bw / 2) + '" y="' + (y0 - 6 - (val > 0 && !pj ? prof(bw) : 0)) + '" text-anchor="middle">' + esc(t) + '</text>';
        else if (k === 0 && tw <= step - 4 + (i === cfg.sel ? 16 : 0)) { var top = y0; ser.forEach(function (o) { var w = o.values[i]; if (w != null && w > 0) top = Math.min(top, y(w)); }); labs += '<text class="vlab pv on" x="' + cx(i) + '" y="' + (top - 6 - prof(bw)) + '" text-anchor="middle">' + esc(t) + '</text>'; }
      });
    }
    s += labs;
    var every = Math.max(1, Math.ceil(n / (mobile ? 6 : 14)));
    for (i = 0; i < n; i++) {
      if (cfg.sel != null && cfg.sel >= 0 && i !== cfg.sel && Math.abs(i - cfg.sel) < every && n > 14) continue;
      var tl = cfg.ticks ? cfg.ticks(i, every, mobile) : (i % every === 0 ? cfg.labels[i] : '');
      if (tl) s += '<text class="xt' + (i === cfg.sel ? ' on' : '') + '" x="' + cx(i) + '" y="' + (H - B + 19) + '" text-anchor="middle">' + esc(tl) + '</text>';
    }
    (cfg.brackets || []).forEach(function (bk) {
      var x1 = L + step * bk.a + 8, x2 = L + step * (bk.b + 1) - 8, yb = H - 26;
      if (x2 - x1 < 20) return;
      s += '<line class="brk" x1="' + x1 + '" x2="' + x2 + '" y1="' + yb + '" y2="' + yb + '"/><path class="brkd" d="M' + x1 + ',' + (yb - 3) + 'l3,3l-3,3l-3,-3zM' + x2 + ',' + (yb - 3) + 'l3,3l-3,3l-3,-3z"/>'
        + '<text class="brkt" x="' + ((x1 + x2) / 2) + '" y="' + (yb + 18) + '" text-anchor="middle">' + esc(bk.label) + '</text>';
    });
    s += '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + (H - B + 26) + '" fill="transparent"' + (cfg.onPick ? ' style="cursor:pointer"' : '') + '/></svg><div class="tip" hidden></div>';
    box.innerHTML = s;
    var svg = box.querySelector('svg'), card = null;
    function idx(clientX) { var r = svg.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.floor((clientX - r.left - L) / step))); }
    if (cfg.tip) card = CA.cardGrafico.liga(box, { alvo: svg, n: n, chave: function (e) { return idx(e.clientX); },
      // "clique para detalhar" é do mouse; no toque o detalhamento fica no botão do card
      html: function (i, toque) { return cfg.tip(i) + (!toque && cfg.onPick && i !== cfg.sel ? '<div class="tf">Clique para detalhar este ' + (cfg.pickWord || 'mês') + '</div>' : ''); },
      pick: cfg.onPick ? function (i) { cfg.onPick(i); } : null, temPick: function (i) { return i !== cfg.sel; } });
    svg.addEventListener('click', function (e) { var i = idx(e.clientX); if (cfg.onPick && i !== cfg.sel) { if (card) card.limpar(); cfg.onPick(i); } else if (card) card.aplicar(i); });
  }

  /* ===== Anel padrão (acabamento v4.15.1): setores preenchidos com cantos suaves, vão paralelo entre as fatias
     e um volume em degradê contínuo, sem faixa desenhada por cima (que serrilhava na tela). ===== */
  var anelN = 0;
  function setor(cx, cy, R, r, a0, a1, cr, vao) {
    var P = function (rr, a) { return (cx + rr * Math.cos(a)).toFixed(3) + ',' + (cy + rr * Math.sin(a)).toFixed(3); };
    if (a1 - a0 >= 2 * Math.PI - 1e-4) return [R, r].map(function (q) { return 'M' + P(q, 0) + 'A' + q + ',' + q + ' 0 1 1 ' + P(q, Math.PI) + 'A' + q + ',' + q + ' 0 1 1 ' + P(q, 0) + 'Z'; }).join('');
    var gR = Math.asin(vao / 2 / R), gr = Math.asin(vao / 2 / r), o0 = a0 + gR, o1 = a1 - gR, i0 = a0 + gr, i1 = a1 - gr;
    if (i1 < i0) i0 = i1 = (a0 + a1) / 2;
    // o canto nunca é maior que metade da largura nem que a metade do arco interno da fatia
    var s = Math.sin(Math.min((i1 - i0) / 2, 1.4)), c = Math.max(0, Math.min(cr, (R - r) / 2, r * s / Math.max(.001, 1 - s)));
    var dR = Math.asin(c / (R - c)), dr = Math.asin(c / (r + c)), eR = (R - c) * Math.cos(dR), er = (r + c) * Math.cos(dr);
    var arc = function (q, g, sw) { return 'A' + q + ',' + q + ' 0 ' + g + ' ' + sw + ' '; }, k = c.toFixed(3);
    return 'M' + P(eR, o0) + arc(k, 0, 1) + P(R, o0 + dR) + arc(R, o1 - o0 - 2 * dR > Math.PI ? 1 : 0, 1) + P(R, o1 - dR) + arc(k, 0, 1) + P(eR, o1)
      + 'L' + P(er, i1) + arc(k, 0, 1) + P(r, i1 - dr) + arc(r, i1 - i0 - 2 * dr > Math.PI ? 1 : 0, 0) + P(r, i0 + dr) + arc(k, 0, 1) + P(er, i0) + 'Z';
  }
  CA.anel = function (cx, cy, R, lw) {
    var r = R - lw, id = 'an' + (++anelN), f = r / R, st = function (o, c, a) { return '<stop offset="' + (f + (1 - f) * o).toFixed(4) + '" stop-color="' + c + '" stop-opacity="' + a + '"/>'; };
    var cr = lw * .32, vao = Math.max(2.5, lw * .16);
    /* espessura 3D (v4.25.0): a mesma peça repetida alguns pixels abaixo, escurecida, forma a lateral do anel.
       A face fica exatamente no lugar de antes: ângulos e proporções das fatias não mudam. */
    var dz = CA.anel.esp(lw), lado = function (d, cor) { return '<g class="an-ld" transform="translate(0 ' + dz + ')"><path fill-rule="evenodd" d="' + d + '" style="fill:' + cor + '"/><path class="x3 an-ldx" fill-rule="evenodd" d="' + d + '"/></g>'; };
    var peca = function (d, cor) { return lado(d, cor) + '<path class="an-sl" fill-rule="evenodd" d="' + d + '" style="fill:' + cor + '"/><path class="an-vol" fill-rule="evenodd" d="' + d + '" fill="url(#' + id + ')"/>'; };
    return {
      defs: '<defs><radialGradient id="' + id + '" gradientUnits="userSpaceOnUse" cx="' + cx + '" cy="' + cy + '" r="' + R + '">' + st(0, '#0B1030', .16) + st(.2, '#0B1030', 0) + st(.62, '#fff', .26) + st(.86, '#fff', .06) + st(1, '#0B1030', .08) + '</radialGradient></defs>',
      trilho: function (a0, a1) { var d = setor(cx, cy, R, r, a0 || 0, a1 == null ? 2 * Math.PI : a1, cr, 0); return '<path class="an-tr an-trl" fill-rule="evenodd" transform="translate(0 ' + dz + ')" d="' + d + '"/><path class="an-tr" fill-rule="evenodd" d="' + d + '"/>'; },
      arco: function (a0, a1, cor) { return peca(setor(cx, cy, R, r, a0, a1, cr, 0), cor); },
      // fatias proporcionais; as muito pequenas ganham um mínimo visível (o valor exato fica na legenda)
      fatias: function (vals, cores) {
        var tot = vals.reduce(function (t, v) { return t + v; }, 0), n = vals.length, TAU = 2 * Math.PI;
        if (n === 1) return [peca(setor(cx, cy, R, r, 0, TAU, 0, 0), cores[0])];
        var mn = (vao + 4) / r, ang = vals.map(function (v) { return v / tot * TAU; }), falta = 0, sobra = 0;
        ang.forEach(function (a) { if (a < mn) falta += mn - a; else sobra += a - mn; });
        var a = -Math.PI / 2;
        return ang.map(function (q, i) { var w = q < mn ? mn : q - (sobra ? falta * (q - mn) / sobra : 0), d = setor(cx, cy, R, r, a, a + w, cr, vao); a += w; return peca(d, cores[i]); });
      }
    };
  };

  CA.anel.esp = function (lw) { return Math.round(Math.max(2, Math.min(6, lw * .2)) * 10) / 10; };

  /* ===== Rosca com fatias separadas por um vão e detalhe ao passar o mouse =====
     cfg = { kind:'donut', slices:[{label,value,color}], center:{v,l}, size } */
  function drawDonut(box, cfg) {
    var sl = (cfg.slices || []).filter(function (x) { return x.value > 0; }), tot = sl.reduce(function (t, x) { return t + x.value; }, 0);
    var S = Math.min(cfg.size || 200, Math.max(140, box.clientWidth)), c = S / 2;
    if (!tot) { box.innerHTML = '<div class="empty">' + esc(cfg.emptyText || 'Sem valores neste mês') + '</div>'; return; }
    var lwD = Math.round(S * .115), an = CA.anel(c, c - CA.anel.esp(lwD) / 2, c - 6, lwD);
    var s = '<svg width="' + S + '" height="' + S + '" viewBox="0 0 ' + S + ' ' + S + '" role="img" aria-label="' + esc(cfg.aria || 'Gráfico de rosca') + '">' + an.defs + an.trilho()
      + an.fatias(sl.map(function (x) { return x.value; }), sl.map(function (x) { return x.color; })).map(function (p, k) { return '<g class="dn" data-k="' + k + '">' + p + '</g>'; }).join('') + '</svg>';
    var ctr = cfg.center ? '<div class="dn-c"><b class="num pv">' + esc(cfg.center.v) + '</b><span>' + esc(cfg.center.l) + '</span></div>' : '';
    box.innerHTML = '<div class="dn-w" style="width:' + S + 'px;height:' + S + 'px">' + s + ctr + '</div><div class="tip" hidden></div>';
    var wrap = box.querySelector('.dn-w'), dns = box.querySelectorAll('.dn');
    CA.cardGrafico.liga(box, { n: sl.length,
      chave: function (e) { var t = e.target && e.target.closest && e.target.closest('.dn'); return t && box.contains(t) ? +t.getAttribute('data-k') : null; },
      html: function (k) { var x = sl[k]; return CA.tipMonth(x.label, [['Valor', cfg.fmt ? cfg.fmt(x.value) : CA.brl(x.value), x.color], ['Participação', (Math.round(x.value / tot * 1000) / 10).toString().replace('.', ',') + '%', 'transparent']]); },
      marca: function (k) { wrap.classList.toggle('hov', k != null); dns.forEach(function (o) { o.classList.toggle('on', k != null && +o.getAttribute('data-k') === k); }); } });
  }

  /* Quadro de detalhe padrão de um mês */
  CA.tipMonth = function (title, rows, foot) {
    return '<b>' + esc(title) + '</b>' + rows.map(function (r) { return '<div class="tr"><span class="sw" style="background:' + r[2] + '"></span><span>' + esc(r[0]) + '</span><span class="v">' + r[1] + '</span></div>'; }).join('') + (foot ? '<div class="tf">' + foot + '</div>' : '');
  };
})(window.CA);

/* Alinha cada gráfico à grade de pixels da tela (evita bordas "escovadas" em telas com escala de 125%, 150%...) */
/* Acabamento de vidro nas demais colunas e barras do sistema: um reflexo por cima de cada barra (a forma não muda) */
CA.extrude = function (root) {
  var SKIP = /(^|\s)(hl|hit|selbox|proj|bg|tr|track|gl|z|x3|dn)(\s|$)/;
  (root || document).querySelectorAll('.chart-box svg:not(.a3d):not(.apq):not(.ahb):not(.acl):not(.evx)').forEach(function (sv) {
    if (sv.getAttribute('data-x3')) return; sv.setAttribute('data-x3', '1');
    var alvos = [];
    sv.querySelectorAll('path, rect').forEach(function (el) {
      if (el.closest('g.cb, g.gb3, g.hb3, defs, pattern, clipPath, mask, .dn-w')) return;
      if (SKIP.test(el.getAttribute('class') || '')) return;
      var cs = getComputedStyle(el); if (cs.fill === 'none' || cs.fill === 'transparent' || +cs.fillOpacity === 0 || cs.strokeDasharray !== 'none') return;
      var b; try { b = el.getBBox(); } catch (e) { return; }
      if (b.width < 4 || b.width > 90 || b.height < 2 || b.height > b.width * 40) return;
      if (!(el.closest('g.col, g.hr, g.bar, g.grp') || b.height >= b.width * .6)) return;
      alvos.push(el);
    });
    // primeiro mede tudo, depois escreve: evita o navegador recalcular o desenho a cada barra
    alvos.forEach(function (el) {
      var g = el.cloneNode(false); g.removeAttribute('style'); g.setAttribute('class', 'x3'); g.setAttribute('fill', 'url(#vzV)');
      el.parentNode.insertBefore(g, el.nextSibling);
    });
  });
};
CA.snapCharts = function (root) {
  try { CA.extrude(root); } catch (e) { }
  requestAnimationFrame(function () {
    var dpr = window.devicePixelRatio || 1;
    (root || document).querySelectorAll('.chart-box svg').forEach(function (sv) {
      sv.style.transform = '';
      var r = sv.getBoundingClientRect(), dx = Math.round(r.left * dpr) / dpr - r.left, dy = Math.round(r.top * dpr) / dpr - r.top;
      if (Math.abs(dx) > .01 || Math.abs(dy) > .01) sv.style.transform = 'translate(' + dx.toFixed(3) + 'px,' + dy.toFixed(3) + 'px)';
    });
  });
};
/* Quadro de detalhes flutuante único (v3.9.1): todos os gráficos usam o mesmo balão, desenhado por cima da página
   (nunca é cortado pelo card), que segue o cursor, troca de conteúdo sem piscar e entra/sai com transição suave.
   v4.17.0: também é o controle único de interação de TODOS os gráficos (CA.cardGrafico.liga). Cada gráfico só
   informa em que ponto o dedo/cursor está, o conteúdo do card e como destacar o ponto; o comportamento é um só:
   - mouse (computador): o card acompanha o cursor e some ao sair do gráfico, como antes;
   - toque (celular/tablet): o toque abre o card e ele fica aberto; tocar em outro ponto só troca o conteúdo,
     no mesmo lugar; ele não some ao soltar o dedo, ao rolar a página, ao tocar fora nem com redesenhos da tela.
     Fecha pelo X (ou quando se sai da tela do gráfico). Se o toque virar rolagem, nada é selecionado. */
(function () {
  if (window.__ftip) return; window.__ftip = 1;
  var ft = document.createElement('div'); ft.id = 'ftip'; ft.setAttribute('role', 'tooltip'); ft.setAttribute('aria-hidden', 'true');
  ft.innerHTML = '<div class="ft-c"></div><button type="button" class="ft-a" hidden>Ver detalhes</button>'
    + '<button type="button" class="ft-x" aria-label="Fechar detalhes"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>';
  document.body.appendChild(ft);
  var ftc = ft.querySelector('.ft-c'), fta = ft.querySelector('.ft-a'), ftx = ft.querySelector('.ft-x');
  var px = 0, py = 0, dedo = false, cur = null, hideT = 0, raf = 0, lado = 0, lastT = '';
  /* C = estado do card fixo (toque): b = gráfico dono do card, g = toque em andamento, pend = gráfico sendo redesenhado */
  var C = { b: null, g: null, gT: 0, pend: null, pendT: 0, tipo: '', novo: false, pos: null, rel: 0, bx: 0, by: 0 };
  /* Balão parado e sem tremor: ele NÃO persegue o cursor. Fica fixo enquanto você está sobre o mesmo ponto do
     gráfico e só muda de lugar quando o ponto muda (ou quando o cursor vai cobri-lo ou se afasta muito).
     A troca de lugar é um deslize suave feito pela própria placa de vídeo (transição CSS de transform). */
  var gx = null, gy = null, ax = 0, ay = 0, novo = true, minW = 0, minH = 0;
  function mover(x, y) { gx = x; gy = y; var t = 'translate3d(' + x + 'px,' + y + 'px,0)'; if (t !== lastT) { ft.style.transform = t; lastT = t; } }
  function place() {
    raf = 0; if (!ft.classList.contains('on')) return;
    if (ft.classList.contains('fixo')) return;
    var w = ft.offsetWidth, h = ft.offsetHeight, vw = document.documentElement.clientWidth, vh = innerHeight;
    if (!novo && gx !== null) {
      var cobre = px > gx - 10 && px < gx + w + 10 && py > gy - 10 && py < gy + h + 10;
      if (!cobre && Math.abs(px - ax) < 150 && Math.abs(py - ay) < 120) return;
    }
    novo = false;
    var cabeDir = px + 20 + w <= vw - 8, cabeEsq = px - 20 - w >= 8;
    if (!lado || (lado > 0 && !cabeDir) || (lado < 0 && !cabeEsq)) lado = cabeDir ? 1 : cabeEsq ? -1 : 1;
    var x = lado > 0 ? px + 20 : px - 20 - w, y;
    if (dedo) { y = py - h - 28; if (y < 8) y = py + 36; }
    else { y = py - h / 2; if (gy !== null && Math.abs(y - gy) < 28) y = gy; } // pequenas variações de altura não o movem
    mover(Math.round(Math.max(8, Math.min(vw - w - 8, x))), Math.round(Math.max(8, Math.min(vh - h - 8, y)))); ax = px; ay = py;
  }
  /* O que flutua sobre a página (cabeçalho, barra inferior, aviso de pendências, painel e convite do ponto):
     o card fixo procura um lugar que não fique atrás de nada disso. */
  function flutuantes() {
    var vh = innerHeight, t0 = 0, b0 = vh, R = [], els = document.querySelectorAll('body > *, #app > *, #app > * > *, #app .subbar');
    for (var i = 0; i < els.length; i++) {
      var el = els[i]; if (el === ft || el.hidden) continue;
      var cs = getComputedStyle(el); if ((cs.position !== 'fixed' && cs.position !== 'sticky') || cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      var r = el.getBoundingClientRect(); if (!r.width || !r.height || r.height > vh * .9 || r.bottom <= 0 || r.top >= vh) continue;
      if (el.classList.contains('topbar') || el.classList.contains('subbar')) t0 = Math.max(t0, r.bottom); // barras do alto: o card fica abaixo delas
      else if (el.id === 'bottomnav') b0 = Math.min(b0, r.top);
      else R.push(r);
    }
    return { t: t0 + 8, b: b0 - 8, R: R };
  }
  function sobrepoe(x, y, w, h, R) {
    var a = 0; R.forEach(function (r) { var dx = Math.min(x + w, r.right) - Math.max(x, r.left), dy = Math.min(y + h, r.bottom) - Math.max(y, r.top); if (dx > 0 && dy > 0) a += dx * dy; });
    return a;
  }
  /* Card fixo: posição na PÁGINA (não na tela), então ele rola junto com o gráfico, sem nenhum cálculo durante a rolagem.
     Ordem de preferência: logo acima do gráfico, logo abaixo, acima do dedo, abaixo do dedo; em cada uma, centrado no
     gráfico, junto da borda esquerda ou da direita. Fica com o primeiro lugar livre dentro da área útil (entre o
     cabeçalho e a barra inferior). Se nenhum estiver livre, fica no que menos cobre e passa por cima dos painéis
     flutuantes (nunca das janelas). Trocar o ponto não o move: só a primeira abertura escolhe o lugar. */
  function placeFixo(recalc) {
    var b = C.b; if (!b || !ft.classList.contains('on')) return;
    var w = ft.offsetWidth, h = ft.offsetHeight, vw = document.documentElement.clientWidth, r = b.box.getBoundingClientRect(), x, y;
    var cx = function (v) { return Math.round(Math.max(8, Math.min(vw - w - 8, v))); };
    if (recalc || !C.pos) {
      var F = flutuantes();
      // tela baixa demais para o card inteiro (celular deitado): o conteúdo rola dentro dele, sem invadir as barras
      ftc.style.maxHeight = '';
      if (h > F.b - F.t) { ftc.style.maxHeight = Math.max(80, F.b - F.t - (h - ftc.offsetHeight)) + 'px'; ft.style.minHeight = ''; minH = 0; h = ft.offsetHeight; }
      var xs = [cx(r.left + (r.width - w) / 2), cx(8), cx(vw - w - 8)], melhor = null;
      var ys = [['acima', r.top - h - 10], ['abaixo', r.bottom + 10], ['junto', py - h - 28], ['junto', py + 36]];
      for (var i = 0; i < ys.length && !(melhor && !melhor.a); i++) {
        var yy = Math.round(ys[i][1]); if (yy < F.t || yy + h > F.b) continue;
        for (var k = 0; k < xs.length; k++) {
          var a = sobrepoe(xs[k], yy, w, h, F.R);
          if (!melhor || a < melhor.a) melhor = { m: ys[i][0], x: xs[k], y: yy, a: a };
          if (!a) break;
        }
      }
      if (!melhor) { var y0 = Math.max(F.t, Math.min(F.b - h, py + 36)); melhor = { m: 'junto', x: xs[0], y: y0, a: sobrepoe(xs[0], y0, w, h, F.R) }; }
      C.pos = melhor.m; C.rel = melhor.y - r.top; C.x = melhor.x + scrollX;
      ft.classList.toggle('sobre', melhor.a > 0);
    }
    // ao trocar de ponto o card não anda: mantém o lugar e só recua se ficou largo demais para a tela
    x = cx(C.x - scrollX);
    y = r.top + C.rel; // conteúdo novo mais alto cresce para baixo; o topo do card não se move
    C.bx = r.left + scrollX; C.by = r.top + scrollY; C.x = x + scrollX;
    mover(Math.round(x + scrollX), Math.round(y + scrollY));
  }
  function sched() { if (!raf) raf = requestAnimationFrame(place); }
  /* o balão não muda de tamanho para menos enquanto está aberto: trocar de coluna não faz a caixa pulsar */
  function travarTamanho(primeiro) {
    if (primeiro) { ft.style.minWidth = ''; ft.style.minHeight = ''; minW = 0; minH = 0; }
    var w = ft.offsetWidth, h = ft.offsetHeight, mudou = false;
    if (w > minW) { minW = w; ft.style.minWidth = w + 'px'; mudou = true; }
    if (h > minH) { minH = h; ft.style.minHeight = h + 'px'; mudou = true; }
    return mudou;
  }
  function onde(e) { px = e.clientX; py = e.clientY; dedo = e.pointerType === 'touch'; if (!ft.classList.contains('fixo')) sched(); }
  // na captura: a posição é atualizada antes de o gráfico trocar o conteúdo do balão
  document.addEventListener('pointermove', onde, { passive: true, capture: true });
  document.addEventListener('pointerdown', onde, { passive: true, capture: true });
  function sync(tip) {
    var fixo = !!(C.b && C.b.tip === tip);
    if (!tip.hidden && tip.innerHTML.trim()) {
      if ((C.b || C.pend) && !fixo) return; // há um card fixo: passar o mouse em outro gráfico não o disputa
      clearTimeout(hideT);
      var first = !ft.classList.contains('on'), trocou = cur !== tip; cur = tip;
      // leitor de tela: balão do mouse é "dica"; o card fixo do toque, com botões, é um quadro de detalhes
      if (ft.getAttribute('aria-hidden')) ft.removeAttribute('aria-hidden');
      if (ft.getAttribute('role') !== (fixo ? 'dialog' : 'tooltip')) { ft.setAttribute('role', fixo ? 'dialog' : 'tooltip'); if (fixo) ft.setAttribute('aria-label', 'Detalhes do gráfico'); else ft.removeAttribute('aria-label'); }
      var era = ft.classList.contains('fixo');
      ft.classList.toggle('fixo', fixo);
      if (fixo) { var ok = !!(C.b.o.pick && (!C.b.o.temPick || C.b.o.temPick(C.b.k))); if (fta.hidden === ok) fta.hidden = !ok; }
      else if (!fta.hidden) fta.hidden = true;
      var mudou = false;
      if (ft._src !== tip.innerHTML) {
        ft._src = tip.innerHTML; ftc.innerHTML = tip.innerHTML;
        var a = tip.querySelectorAll('.sw'), z = ftc.querySelectorAll('.sw');
        a.forEach(function (sw, i) { if (z[i]) z[i].style.background = getComputedStyle(sw).backgroundColor; });
        mudou = travarTamanho(first || (fixo && (C.novo || !era))); novo = true;
      } else if (first) { travarTamanho(true); novo = true; }
      if (fixo) {
        if (first || C.novo || !era) { clearTimeout(parkT); ft.classList.add('nomove', 'on'); placeFixo(true); C.novo = false; }
        else if (C.reb) { // o gráfico foi redesenhado: o card só acompanha se o gráfico mudou de lugar
          var r = C.b.box.getBoundingClientRect();
          if (Math.abs(r.left + scrollX - C.bx) > 3 || Math.abs(r.top + scrollY - C.by) > 3 || mudou) placeFixo(false);
        } else if (mudou) placeFixo(false);
        C.reb = false;
      } else if (first) { // aparece já no lugar certo (sem deslizar do canto), só esmaecendo
        clearTimeout(parkT); lado = 0; gx = null; gy = null; novo = true;
        ft.classList.add('nomove', 'on'); place(); void ft.offsetWidth; ft.classList.remove('nomove');
      } else if (trocou || mudou || novo) sched();
    } else if (tip === cur) {
      if (fixo || C.pend) return; // o card fixo só fecha pelo X
      clearTimeout(hideT); hideT = setTimeout(function () { if (cur === tip && tip.hidden && !C.b) { ft.classList.remove('on'); cur = null; estacionar(); } }, 90);
    }
  }
  /* Depois de sumir, o balão volta para o canto da tela: parado fora da área visível, o iPhone passava a
     deixar a página rolar para o lado. */
  var parkT = 0;
  function estacionar() { clearTimeout(parkT); parkT = setTimeout(function () { if (!ft.classList.contains('on')) { ft.setAttribute('aria-hidden', 'true'); ft.classList.remove('fixo'); ft.classList.add('nomove'); ft.style.transform = 'translate3d(0,0,0)'; lastT = ''; gx = null; gy = null; ft.style.minWidth = ''; ft.style.minHeight = ''; fta.hidden = true; } }, 220); }
  function esconder() { clearTimeout(hideT); if (cur || ft.classList.contains('on')) { ft.classList.remove('on'); cur = null; } estacionar(); }
  /* fecha o card de vez: limpa o destaque do gráfico e esquece o toque */
  function fechar() {
    var b = C.b; C.b = null; C.g = null; C.pend = null; C.pos = null; C.x = null; ft.classList.remove('sobre'); ftc.style.maxHeight = ''; C.novo = false; clearTimeout(C.gT); clearTimeout(C.pendT);
    if (b) b.limpar();
    esconder();
  }
  /* redesenho da tela: preservar=true mantém o card fixo e o religa ao gráfico redesenhado (mesmo id) */
  CA.hideTip = function (preservar) {
    if (preservar && C.b && C.b.id) { segurar(); return; }
    fechar();
  };
  function segurar() { // o gráfico do card saiu da página para ser redesenhado: o card espera por ele, sem piscar
    if (!C.b) return;
    C.pend = { id: C.b.id, k: C.b.k }; C.b = null; cur = null;
    clearTimeout(C.pendT); C.pendT = setTimeout(function () { if (C.pend) fechar(); }, 1500);
  }
  ftx.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); fechar(); });
  fta.addEventListener('click', function (e) {
    e.preventDefault(); e.stopPropagation();
    var b = C.b, k = b && b.k; fechar(); if (b && b.o.pick && k != null) b.o.pick(k);
  });
  /* ===== Liga um gráfico ao card. o = { chave(evento) -> ponto|null, html(ponto, toque) -> conteúdo,
     marca(ponto|null) destaca o ponto, n = quantidade de pontos, pick(ponto) e temPick(ponto) = "Ver detalhes" } */
  function confirmar(g) {
    g.ok = true; g.prevB = C.b; g.prevK = C.b ? C.b.k : null;
    if (C.b && C.b !== g.b) C.b.limpar();
    C.novo = C.b !== g.b; C.b = g.b; C.pend = null; clearTimeout(C.pendT);
    g.b.aplicar(g.k);
  }
  function desfazer(g) { // o toque virou rolagem depois de selecionar: volta exatamente ao que estava
    if (g.prevB === g.b) { if (g.prevK != null) g.b.aplicar(g.prevK); return; }
    if (g.prevB && g.prevB.box.isConnected) { g.b.limpar(); C.novo = true; C.b = g.prevB; g.prevB.aplicar(g.prevK); }
    else fechar();
  }
  CA.cardGrafico = {
    fechar: fechar,
    aberto: function () { return !!(C.b || C.pend); },
    liga: function (box, o) {
      var tip = box.querySelector(':scope > .tip'); if (!tip || !o || !o.html) return null;
      var alvo = o.alvo || box, b = { box: box, tip: tip, o: o, k: null, id: box.getAttribute('data-chart') || o.id || null };
      var ultRaw = null;
      b.aplicar = function (k) {
        if (k == null) { b.limpar(); return; }
        var toque = C.b === b;
        if (k !== b.k || ultRaw !== toque) { b.k = k; ultRaw = toque; if (o.marca) o.marca(k); tip.innerHTML = o.html(k, toque); }
        tip.hidden = false;
      };
      b.limpar = function () { b.k = null; if (o.marca) o.marca(null); tip.hidden = true; };
      box._card = b;
      alvo.addEventListener('pointermove', function (e) {
        if (e.pointerType === 'mouse') { if (!C.b && !C.pend) b.aplicar(o.chave(e)); return; }
        var g = C.g; if (!g || g.b !== b) return;
        if (!g.ok) { if (Math.abs(e.clientX - g.x) < 8) return; clearTimeout(C.gT); confirmar(g); }
        var k = o.chave(e); if (k != null && k !== b.k) b.aplicar(k); // deslizar o dedo de lado percorre os pontos
      });
      alvo.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && C.b !== b) b.limpar(); });
      alvo.addEventListener('pointerdown', function (e) {
        C.tipo = e.pointerType;
        if (e.pointerType === 'mouse' || !e.isPrimary) return;
        var k = o.chave(e); if (k == null) return;
        clearTimeout(C.gT); var g = C.g = { b: b, k: k, x: e.clientX, y: e.clientY, ok: false };
        // tocou e segurou: já mostra; tocou e soltou: mostra ao soltar; tocou e arrastou para rolar: não seleciona
        C.gT = setTimeout(function () { if (C.g === g && !g.ok) confirmar(g); }, 130);
      });
      alvo.addEventListener('pointerup', function (e) {
        var g = C.g; if (!g || g.b !== b || e.pointerType === 'mouse') return;
        clearTimeout(C.gT); if (!g.ok) confirmar(g); C.g = null;
      });
      alvo.addEventListener('pointercancel', function () {
        var g = C.g; if (!g || g.b !== b) return;
        C.g = null; clearTimeout(C.gT); if (g.ok) desfazer(g);
      });
      // no toque, o clique sintético que vem depois não dispara o detalhamento: isso fica no botão do card
      alvo.addEventListener('click', function (e) { if (C.tipo && C.tipo !== 'mouse') e.stopImmediatePropagation(); }, true);
      // gráfico redesenhado enquanto o card estava aberto nele: retoma o mesmo ponto, com os dados novos
      if (C.pend && b.id && C.pend.id === b.id) {
        var k0 = C.pend.k; C.pend = null; clearTimeout(C.pendT);
        if (k0 != null && (o.n == null || k0 < o.n)) { C.b = b; C.reb = true; b.aplicar(k0); }
        else fechar();
      }
      return b;
    }
  };
  /* Só olha para os balões dos gráficos: antes cada mudança em qualquer parte da página (listas, menus,
     sincronização) subia a árvore inteira à procura de um balão, o que pesava a cada redesenho. */
  new MutationObserver(function (ms) {
    var vistos = [];
    for (var i = 0; i < ms.length; i++) {
      var n = ms[i].target, t = n.nodeType === 1 ? n : n.parentElement;
      // o balão é o próprio alvo (hidden/innerHTML) ou está a no máximo 3 níveis acima do texto alterado
      for (var k = 0; t && k < 4 && !(t.classList && t.classList.contains('tip')); k++) t = t.parentElement;
      if (!t || !t.classList || !t.classList.contains('tip') || vistos.indexOf(t) >= 0) continue;
      vistos.push(t);
      if (t.closest('.chart-box, .rt2')) sync(t);
    }
    // o gráfico que mostrava o balão foi redesenhado ou saiu da tela: o card fixo espera o gráfico voltar;
    // o balão do mouse não fica preso na página
    if (C.b && !C.b.box.isConnected) { if (C.b.id) segurar(); else fechar(); }
    else if (cur && !cur.isConnected && !C.b && !C.pend) esconder();
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
  /* Durante a rolagem os gráficos ignoram o mouse: nada de destaque nem balão sendo recalculado enquanto a página corre.
     O card fixo (toque) não é afetado: ele está preso à página e rola junto. */
  var scT = 0, html = document.documentElement;
  addEventListener('scroll', function () {
    if (cur && !C.b && !C.pend) { ft.classList.remove('on'); cur = null; estacionar(); }
    if (!scT) html.classList.add('rolando'); clearTimeout(scT);
    scT = setTimeout(function () { scT = 0; html.classList.remove('rolando'); }, 160);
  }, { passive: true, capture: true });
  addEventListener('hashchange', fechar);
  addEventListener('blur', function () { if (!C.b && !C.pend) esconder(); });
  // girar a tela ou mudar o tamanho da janela: o card fixo se reposiciona junto do gráfico
  addEventListener('resize', function () { if (C.b && ft.classList.contains('on')) requestAnimationFrame(function () { placeFixo(false); }); });
})();
