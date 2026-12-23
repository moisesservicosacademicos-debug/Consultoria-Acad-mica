/* Logomarca animada: o livro fechado abre, as páginas são folheadas e o lápis escreve.
   Roda num Worker (linha de execução própria): carregar a base não trava as páginas. Sem suporte a isso, roda na página.
   desenhar(ctx, t) depende só do tempo, então qualquer quadro pode ser conferido isoladamente (tests/sistema/livro.py).
   Medidas em unidades do desenho original (240 × 200); a moldura interna vai de 44 a 196 e de 22 a 140. */
'use strict';
(function (G) {
  var PI = Math.PI, CX = 120, CY = 84, L = 67.5, MH = 47.5; // lombada, centro, largura da página e meia altura
  var AREA = { x: -24, y: -50, w: 290, h: 256 };              // área desenhada (o lápis passa da moldura, como no original)
  var LINHAS = [[57, 57], [71.5, 57], [86, 57], [100.5, 39]], LX = 127.5; // [altura, comprimento] do texto
  // roteiro, em segundos (POUSO: o monograma da página acabou de chegar à capa, que passa a trazê-lo impresso)
  var POUSO = .6, ABRE = .74, ABRE_D = .82, FOLHAS = [1.2, 1.34, 1.47, 1.6, 1.74, 1.9, 2.1], FOLHA_D = .66, LAPIS = 2.62, ESCREVE = 2.86, FIM = 4.36, PAUSA = .5, CICLO = 2.5;

  var lim = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var suave = function (p) { p = lim(p, 0, 1); return p * p * p * (p * (p * 6 - 15) + 10); };
  var seno = function (p) { return .5 - .5 * Math.cos(PI * lim(p, 0, 1)); };
  var mix = function (a, b, p) { return a + (b - a) * p; };
  var cor = function (a, b, p) { return 'rgb(' + Math.round(mix(a[0], b[0], p)) + ',' + Math.round(mix(a[1], b[1], p)) + ',' + Math.round(mix(a[2], b[2], p)) + ')'; };
  var DIR = [233, 239, 249], ESQ = [247, 249, 253], SOMBRA = [176, 192, 222]; // #E9EFF9 e #F7F9FD, as páginas originais

  /* ondulação da página em repouso: a mesma curva do original, da lombada (u = 0) à borda (u = 1) */
  function repouso(u) { var v = 1 - u; return 36.5 - (u * u * 32 + 2 * u * v * 27.5 + v * v * 36.5); }
  /* luz do papel conforme a inclinação: deitado à direita, em pé, deitado à esquerda */
  function luz(f) { var c = Math.cos(f), s = Math.abs(Math.sin(f)); return cor(c > 0 ? DIR : ESQ, SOMBRA, Math.pow(s, 1.6) * .8); }

  /* perfil da folha: comprimento constante (papel não estica), ângulo variando da lombada à borda (papel flexiona) */
  var N = 26;
  function perfil(ang, dobra, curva) {
    var p = [], x = 0, z = 0, w = Math.pow(Math.abs(Math.cos(ang)), .8) * curva;
    for (var i = 0; i <= N; i++) {
      var u = i / N, f = lim(ang + dobra * Math.pow(u, 1.35), 0, PI);
      if (i) { x += Math.cos(f) * L / N; z += Math.sin(f) * L / N; }
      var s = 720 / (720 - z), d = repouso(u) * w + z * .06;
      p.push({ x: CX + x * s, a: CY - MH * s - d, b: CY + MH * s - d, f: f });
    }
    return p;
  }
  function contorno(c, p, i, j) { var k; c.beginPath(); c.moveTo(p[i].x, p[i].a); for (k = i + 1; k <= j; k++) c.lineTo(p[k].x, p[k].a); for (k = j; k >= i; k--) c.lineTo(p[k].x, p[k].b); c.closePath(); }
  function trecho(c, p, i, j) {
    if (j <= i) return;
    var x0 = p[i].x, x1 = p[j].x; contorno(c, p, i, j);
    if (Math.abs(x1 - x0) < .6) c.fillStyle = luz(p[i].f);
    else { var g = c.createLinearGradient(x0, 0, x1, 0); for (var k = i; k <= j; k++) g.addColorStop(lim((p[k].x - x0) / (x1 - x0), 0, 1), luz(p[k].f)); c.fillStyle = g; }
    c.fill(); c.strokeStyle = 'rgba(143,160,194,.5)'; c.lineWidth = .35; c.stroke();
  }
  /* imagem (capa, monograma) acompanhando a curvatura, em tiras verticais */
  function vestir(c, p, tex, i, j) {
    var e = tex.width / N, sob = tex.sob; // sobreposição de um ponto da tela entre as tiras: sem emendas
    for (var k = i; k < j; k++) {
      // no verso a lombada fica à direita: a tira vai da borda para a lombada
      var a = tex.esp ? p[k + 1] : p[k], b = tex.esp ? p[k] : p[k + 1], dx = b.x - a.x; if (dx < .02) continue;
      var o = tex.esp ? tex.width - (k + 1) * e : k * e, w = Math.min(e + sob, tex.width - o);
      c.save(); c.transform(dx / e, (b.a - a.a) / e, 0, (a.b - a.a) / tex.height, a.x, a.a); c.drawImage(tex, o, 0, w, tex.height, 0, 0, w, tex.height); c.restore();
    }
  }
  /* onde a folha vira (fica de pé): antes disso se vê a frente; depois, o verso */
  function virada(p) { for (var i = 0; i < N; i++) if ((p[i + 1].f > PI / 2) !== (p[1].f > PI / 2)) return i; return N; }

  G.Livro = function (d, criar, escala) {
    var mono = new Path2D(d);
    function marca(c, x, y, larg, tinta) { var e = larg / 2472; c.save(); c.translate(x - larg / 2, y - 2177 * e / 2); c.scale(e, e); c.translate(-24, -24); c.fillStyle = tinta; c.fill(mono, 'evenodd'); c.restore(); }
    function textura(esp, fn) { var k = Math.max(4, escala * 1.5), t = criar(Math.ceil(L * k), Math.ceil(2 * MH * k)), c = t.getContext('2d'); c.scale(t.width / L, t.height / (2 * MH)); fn(c); t.esp = esp; t.sob = 1.6 * t.width / (L * escala); return t; }
    var capas = [false, true].map(function (com) { return textura(false, function (c) {
      c.beginPath(); c.moveTo(0, 0); c.lineTo(L - 3, 0); c.quadraticCurveTo(L, 0, L, 3); c.lineTo(L, 2 * MH - 3); c.quadraticCurveTo(L, 2 * MH, L - 3, 2 * MH); c.lineTo(0, 2 * MH); c.closePath();
      var g = c.createLinearGradient(0, 0, L, 0); g.addColorStop(0, '#0B2350'); g.addColorStop(.07, '#17407F'); g.addColorStop(.11, '#0F2E66'); g.addColorStop(.16, '#1B4990'); g.addColorStop(1, '#1F4E9E'); c.fillStyle = g; c.fill();
      c.strokeStyle = 'rgba(217,184,118,.75)'; c.lineWidth = .7; c.strokeRect(10.5, 5, L - 15.5, 2 * MH - 10);
      if (com) marca(c, L / 2 + 2.75, MH, 42, '#D9B876');
    }); });
    // verso da última folha: é a página esquerda da logomarca, com o monograma (medido da borda para a lombada)
    var folhaMono = textura(true, function (c) { marca(c, L / 2, MH, 50, '#B88A3E'); });

    function pagina(c, lado, curva, tinta) { // página deitada, com a mesma forma do original
      var p = perfil(lado > 0 ? 0 : PI, 0, curva); contorno(c, p, 0, N); c.fillStyle = tinta; c.fill();
      lombada(c, lado, 1); return p;
    }
    function lombada(c, lado, forca) { // sombra leve junto à lombada, sobre o contorno já traçado
      var g = c.createLinearGradient(CX, 0, CX + lado * 15, 0); g.addColorStop(0, 'rgba(60,86,140,' + .11 * forca + ')'); g.addColorStop(1, 'rgba(60,86,140,0)'); c.fillStyle = g; c.fill();
    }
    /* sombra que a folha no ar projeta na página de baixo */
    function projetar(c, p, ang, curva) {
      var lado = Math.cos(ang) > 0 ? 1 : -1, alc = 0, k; for (k = 0; k <= N; k++) alc = Math.max(alc, (p[k].x - CX) * lado);
      var f = Math.sin(ang); if (f < .03 || alc < 2) return;
      c.save(); contorno(c, perfil(lado > 0 ? 0 : PI, 0, curva), 0, N); c.clip();
      var fim = Math.min(L, alc + 5 + 12 * f), g = c.createLinearGradient(CX, 0, CX + lado * fim, 0);
      g.addColorStop(0, 'rgba(24,44,92,' + .2 * f + ')'); g.addColorStop(lim(alc / fim, .05, .95), 'rgba(24,44,92,' + .15 * f + ')'); g.addColorStop(1, 'rgba(24,44,92,0)');
      c.fillStyle = g; c.fillRect(CX - L - 2, 20, 2 * L + 4, 120); c.restore();
    }
    /* o monograma gira com a folha, mas não acompanha a ondulação do papel: pousado, é idêntico à marca original */
    function vestirMarca(c, a, dobra, i, j) { c.save(); c.translate(0, -4.8); vestir(c, perfil(a, dobra, 0), folhaMono, i, j); c.restore(); }
    function folha(c, p, ultima, a) {
      var v = virada(p), frente = p[1].f <= PI / 2;
      trecho(c, p, 0, v); if (ultima && !frente) vestirMarca(c, ultima.a, ultima.b, 0, v);
      if (v < N) { trecho(c, p, v, N); if (ultima && frente) vestirMarca(c, ultima.a, ultima.b, v, N); }
      contorno(c, p, 0, v); lombada(c, Math.cos(a) > 0 ? 1 : -1, Math.pow(Math.abs(Math.cos(a)), 6)); // nasce com o pouso, sem aparecer de repente
    }

    function livro(c, t) {
      var ab = suave((t - ABRE) / ABRE_D), curva = suave((t - ABRE - .18) / (ABRE_D - .1)), fora = (1 - ab) * L / 2, i, p;
      c.save(); c.translate(-fora, 0); // fechado, o livro fica no centro; ao abrir, a lombada vai para o meio
      // sombra de apoio na moldura
      var esq = ab > .5 ? (ab - .5) * 2 * L : 0; c.fillStyle = 'rgba(6,20,54,.2)'; c.beginPath(); c.ellipse(CX + (L - esq) / 2, CY + MH + .6, (L + esq) / 2 - 1, 2.6, 0, 0, 2 * PI); c.fill();
      // miolo: a espessura some conforme o livro abre e as folhas se dividem
      var esp = 1 - ab, bloco = perfil(0, 0, curva);
      if (esp > .01) for (i = 4; i > 0; i--) { c.save(); c.translate((i * .6 - .4) * esp, i * .4 * esp); contorno(c, bloco, 1, N); c.fillStyle = i % 2 ? '#C9D5EC' : '#F7F9FD'; c.fill(); c.restore(); }
      if (ab > 0) pagina(c, 1, curva, 'rgb(233,239,249)');
      var ar = [], pousadas = 0;
      for (i = 0; i < FOLHAS.length; i++) {
        var q = (t - FOLHAS[i]) / (FOLHA_D * (1 + (i % 3 - 1) * .05 + (i === FOLHAS.length - 1 ? .12 : 0)));
        if (q >= 1) pousadas = i + 1; else if (q > 0) { var a = PI * suave(Math.pow(q, .94)); var b = Math.sin(2 * a) * (a < PI / 2 ? .66 : .92) * (.92 + (i * 7 % 5) * .05); ar.push({ a: a, b: b, ultima: i === FOLHAS.length - 1, p: perfil(a, b, curva) }); }
      }
      // capa: rígida, cede só um pouco
      if (ab < 1) {
        p = perfil(PI * ab, Math.sin(2 * PI * ab) * .1, curva); projetar(c, p, PI * ab, curva);
        if (ab < .5) vestir(c, p, capas[t < POUSO ? 0 : 1], 0, N); else { contorno(c, p, 0, N); c.fillStyle = cor([198, 211, 236], [226, 234, 248], (ab - .5) * 2); c.fill(); }
      } else {
        var u = pousadas === FOLHAS.length;
        p = pagina(c, -1, curva, pousadas ? 'rgb(247,249,253)' : 'rgb(226,234,248)'); if (u) vestirMarca(c, PI, 0, 0, N);
      }
      for (i = 0; i < ar.length; i++) projetar(c, ar[i].p, ar[i].a, curva);
      for (i = ar.length - 1; i >= 0; i--) if (ar[i].a <= PI / 2) folha(c, ar[i].p, ar[i].ultima && ar[i], ar[i].a);
      for (i = 0; i < ar.length; i++) if (ar[i].a > PI / 2) folha(c, ar[i].p, ar[i].ultima && ar[i], ar[i].a);
      if (ab > .5) { c.globalAlpha = (ab - .5) * 2; c.strokeStyle = '#C9D5EC'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(CX, CY - MH + .4); c.lineTo(CX, CY + MH - .4); c.stroke(); }
      c.restore();
    }

    /* escrita: estado do lápis e das linhas no instante p (0 a 1) de uma passada */
    var total = LINHAS.reduce(function (s, l) { return s + l[1]; }, 0), VOLTA = 17, soma = total + VOLTA * 3;
    function escrita(p) {
      var d = lim(p, 0, 1) * soma, i, l;
      for (i = 0; i < 4; i++) {
        l = LINHAS[i];
        if (d <= l[1] || i === 3) { var q = lim(d / l[1], 0, 1); q = mix(q, seno(q), .55); return { i: i, x: LX + l[1] * q, y: l[0], alto: 0, q: q }; }
        d -= l[1];
        if (d < VOLTA) { var r = seno(d / VOLTA), n = LINHAS[i + 1]; return { i: i, x: mix(LX + l[1], LX, r), y: mix(l[0], n[0], r), alto: Math.sin(PI * d / VOLTA) * 3.4, q: 1, volta: r }; }
        d -= VOLTA;
      }
    }
    function linhas(c, e, alfa) {
      c.save(); c.strokeStyle = 'rgba(15,44,99,' + .42 * alfa + ')'; c.lineWidth = 3; c.lineCap = 'round';
      for (var i = 0; i <= e.i; i++) { var f = i < e.i ? LINHAS[i][1] : LINHAS[i][1] * e.q; if (f < .4) continue; c.beginPath(); c.moveTo(LX + 1.5, LINHAS[i][0]); c.lineTo(Math.max(LX + 1.6, LX + f - 1.5), LINHAS[i][0]); c.stroke(); }
      c.restore();
    }
    function lapis(c, x, y, ang, alto, alfa) {
      if (alfa <= 0) return;
      // sombra sobre o papel: afasta-se e clareia quando a ponta sobe
      c.save(); contorno(c, perfil(0, 0, 1), 0, N); c.clip(); c.translate(x + .6 + alto * .5, y + .8 + alto * .4); c.rotate((ang + 15) * PI / 180); c.globalAlpha = alfa * (.13 - alto * .012); c.fillStyle = '#182C5C';
      c.beginPath(); c.moveTo(0, 0); c.lineTo(-6.5, -18); c.lineTo(-6.5, -93); c.lineTo(6.5, -93); c.lineTo(6.5, -18); c.closePath(); c.fill(); c.restore();
      c.save(); c.globalAlpha = alfa; c.translate(x, y - alto); c.rotate(ang * PI / 180);
      var r = function (a, b, w, h, k, o) { c.fillStyle = k; if (o) { c.beginPath(); c.roundRect ? c.roundRect(a, b, w, h, o) : c.rect(a, b, w, h); c.fill(); } else c.fillRect(a, b, w, h); };
      // contorno claro, como na moldura
      c.beginPath(); c.moveTo(0, 0); c.lineTo(-7, -18); c.lineTo(-7, -79); c.lineTo(-7.5, -79); c.lineTo(-7.5, -86); c.lineTo(-7, -86); c.lineTo(-7, -91); c.quadraticCurveTo(-7, -94, -4, -94); c.lineTo(4, -94); c.quadraticCurveTo(7, -94, 7, -91); c.lineTo(7, -86); c.lineTo(7.5, -86); c.lineTo(7.5, -79); c.lineTo(7, -79); c.lineTo(7, -18); c.closePath();
      c.strokeStyle = '#E6ECF6'; c.lineWidth = 2; c.lineJoin = 'round'; c.stroke();
      r(-7, -94, 14, 9, '#EAA899', 3); r(-7, -79.2, 14, 61.4, '#D9B876'); r(1, -79.2, 6, 61.4, '#B98C3F'); r(-5, -79.2, 2.4, 61.4, 'rgba(255,255,255,.38)');
      c.fillStyle = '#F3E6C8'; c.beginPath(); c.moveTo(-7, -18); c.lineTo(7, -18); c.lineTo(2.9, -6.8); c.lineTo(-2.9, -6.8); c.closePath(); c.fill();
      c.fillStyle = '#0F2C63'; c.beginPath(); c.moveTo(-3, -7); c.lineTo(3, -7); c.lineTo(0, 0); c.closePath(); c.fill();
      r(-7.5, -86, 15, 7.5, '#C3CDE0', 1); c.strokeStyle = '#8FA0C2'; c.lineWidth = 1; c.beginPath(); c.moveTo(-7.5, -82.5); c.lineTo(7.5, -82.5); c.stroke();
      c.restore();
    }
    function mao(c, t) {
      if (t < LAPIS) return;
      var n = null, p, alfa = 1, e, y0 = LINHAS[0][0], fim = escrita(1);
      if (t < FIM) p = (t - ESCREVE) / (FIM - ESCREVE);
      else {
        var r = (t - FIM) % (PAUSA + CICLO); // enquanto a base não chega: pausa e nova passada
        if (r < PAUSA) p = 1; else { r -= PAUSA; if (r < .55) n = r / .55; else p = (r - .55) / (CICLO - .55); }
      }
      if (n !== null) { linhas(c, fim, 1 - suave(n * 1.25)); var s = suave(n); return lapis(c, mix(fim.x, LX, s), mix(fim.y, y0, s), mix(37, 33, s), Math.sin(PI * n) * 5, 1); }
      e = escrita(p); if (p > 0) linhas(c, e, 1);
      var ent = lim((t - LAPIS) / (ESCREVE - LAPIS), 0, 1), k = 1 - suave(ent); alfa = seno(ent * 2.6);
      // o punho acompanha a linha e oscila de leve com os traços; para junto com a ponta
      var bal = p > 0 && p < 1 && !e.alto ? Math.sin(e.x * .95) * .9 * Math.sin(PI * e.q) : 0;
      lapis(c, e.x + 20 * k, e.y - 20 * k, mix(33, 37, e.volta != null ? 1 - e.volta : e.q) + bal + 7 * k, e.alto + 5 * k, alfa);
    }
    return {
      desenhar: function (c, t, so) { // so = 'livro' desenha sem o lápis (usado nos testes)
        c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height);
        c.setTransform(escala, 0, 0, escala, -AREA.x * escala, -AREA.y * escala);
        livro(c, t); if (so !== 'livro') mao(c, t);
      },
      /* em repouso: livro aberto, texto completo e lápis parado. É quando a abertura pode sair. */
      descanso: function (t) { return t >= FIM && (t - FIM) % (PAUSA + CICLO) < PAUSA; }
    };
  };
  G.Livro.AREA = AREA; G.Livro.FIM = FIM; G.Livro.MAIOR_ESPERA = CICLO;

  /* laço de quadros, igual no Worker e na página */
  G.Livro.rodar = function (canvas, d, escala, avisar) {
    var criar = typeof document === 'undefined' ? function (w, h) { return new OffscreenCanvas(w, h); } : function (w, h) { var x = document.createElement('canvas'); x.width = w; x.height = h; return x; };
    var c = canvas.getContext('2d'), l = G.Livro(d, criar, escala), zero = null, sair = false, vivo = true;
    var prox = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : function (f) { return setTimeout(f, 16); };
    var agora = function () { return performance.timeOrigin + performance.now(); };
    function passo() {
      if (!vivo) return; var t = (agora() - zero) / 1000; l.desenhar(c, Math.max(0, t));
      if (sair && l.descanso(t)) { vivo = false; return avisar('fim'); }
      prox(passo);
    }
    l.desenhar(c, 0); avisar('pronto');
    return { iniciar: function (z) { zero = z; prox(passo); }, encerrar: function () { sair = true; }, parar: function () { vivo = false; } };
  };
  if (typeof document === 'undefined' && typeof WorkerGlobalScope !== 'undefined') {
    var r = null;
    G.onmessage = function (e) {
      var m = e.data;
      if (m.canvas) { try { r = G.Livro.rodar(m.canvas, m.d, m.escala, function (x) { G.postMessage(x); }); } catch (x) { G.postMessage('falha'); } }
      else if (r && m.iniciar) r.iniciar(m.iniciar); else if (r && m.encerrar) r.encerrar();
    };
  }
})(self);
