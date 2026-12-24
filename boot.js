// Aplica o tema antes da pintura para evitar piscar.
(function () {
  try {
    var t = localStorage.getItem('ca2_theme');
    if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t);
  } catch (e) {}
})();
// Aplicativo instalado (tela cheia): marca o documento antes da pintura, para a abertura começar idêntica à do aparelho.
(function () {
  try {
    var mm = function (q) { return window.matchMedia('(display-mode: ' + q + ')').matches; }, h = document.documentElement;
    if (mm('fullscreen')) h.classList.add('app', 'cheia'); // tela cheia: sem barra de status, as duas aberturas do Android no mesmo centro
    else if (mm('standalone') || window.navigator.standalone === true) h.classList.add('app');
  } catch (e) {}
})();
// Android (v4.17.2): manifesto próprio, sem o monograma na abertura nativa. O Android abre a janela do app
// crescendo a partir do ícone; com o monograma desenhado nela, ele crescia e deslizava junto (~3 px) até a janela parar.
// Assim a janela abre só azul e o monograma aparece já parado, pela abertura do sistema. O ícone na tela inicial
// (maskable) é o monograma em relevo, que o Android 12+ mostra na abertura; computador e iPhone continuam com o manifesto de sempre.
(function () {
  try {
    if (!/Android/i.test(navigator.userAgent)) return;
    var l = document.querySelector('link[rel="manifest"]'); if (l) l.setAttribute('href', '/manifest-android.webmanifest');
  } catch (e) {}
})();
// Se o monograma em relevo não carregar, entra o vetor original; se nem ele vier, ficam as letras (nunca o ícone de imagem quebrada).
document.addEventListener('error', function (e) {
  var t = e.target; if (!t || t.tagName !== 'IMG' || !/monograma-(3d|ms)/.test(t.src)) return;
  if (/3d/.test(t.src) && t.classList.contains('mk-ms')) { t.classList.add('mk-vet'); t.src = '/assets/marca/monograma-ms.svg'; if (window.Abertura) window.Abertura.encerrar(); } else t.remove();
}, true);
/* Apresentação da marca (v4.39.0). Acontece uma única vez, na inicialização real do aplicativo. Aqui se decide SÓ isso:
   se ela acontece, quando começa e quando termina. Sessão, senha, segundo fator, carga da base e navegação não passam por
   aqui (js/main.js) e não têm como reapresentá-la: depois de encerrada, ela não tem função que a ligue de novo.
   Recarga da página e volta de outro aplicativo (o Android pode descartar e recriar a tela) valem como a mesma sessão:
   a marca do sessionStorage dispensa a apresentação. O movimento é todo do CSS; sem as classes, a tela já está pronta. */
window.Abertura = (function () {
  var h = document.documentElement, D = 620, ESPERA = 500, fila = [], ativa = false, t = null, sinais = ['pointerdown', 'keydown'], CHAVE = 'ca2_apresentada';
  function encerrar() {
    if (!ativa) return; ativa = false; clearTimeout(t); h.classList.remove('abre', 'vai');
    sinais.forEach(function (s) { document.removeEventListener(s, encerrar, true); });
    document.removeEventListener('visibilitychange', oculta);
    var f = fila; fila = []; f.forEach(function (x) { x(); });
  }
  function oculta() { if (document.visibilityState === 'hidden') encerrar(); }
  function comecar() { if (ativa && !h.classList.contains('vai')) { clearTimeout(t); h.classList.add('vai'); t = setTimeout(encerrar, D); } }
  /* Altura de referência da tela de acesso: não muda quando o teclado abre (só com rotação ou janela nova), para a marca não encolher nem pular. */
  var larg = 0, alt = 0;
  function altura() {
    var w = window.innerWidth, a = window.innerHeight, f = document.activeElement, digitando = f && /^(INPUT|TEXTAREA)$/.test(f.tagName) && window.matchMedia('(pointer: coarse)').matches;
    if (w !== larg || a > alt || !digitando) { larg = w; alt = a; h.style.setProperty('--tela', a + 'px'); }
  }
  /* Quanto a marca precisa se deslocar do lugar definitivo até o centro; no app do Android, também de onde sai o monograma. */
  function medir() {
    var lg = document.getElementById('login'), m = document.getElementById('lgMarca'); if (!lg || !m || lg.hidden) return !!m;
    altura(); lg.classList.add('medindo', 'parada');
    var r = m.getBoundingClientRect(), L = window.innerWidth, A = window.innerHeight, s = parseFloat(getComputedStyle(m).getPropertyValue('--s')) || 1, dy = A / 2 - (r.top + r.height / 2);
    m.style.setProperty('--dx', (L / 2 - (r.left + r.width / 2)) + 'px'); m.style.setProperty('--dy', dy + 'px');
    if (h.classList.contains('app') && h.classList.contains('android')) {
      var e = r.width / 1050, ic = 150 / (663 * e * s); // 150 px: tamanho do monograma na tela do aparelho; 663 × 585: monograma na marca, com centro em (523,5; 299,5) de 1050 × 900
      m.style.setProperty('--as', ic); m.style.setProperty('--ax', (1050 / 2 - 523.5) * e + 'px'); m.style.setProperty('--ay', ((900 / 2 - 299.5) * e + (h.classList.contains('cheia') ? 0 : -12 / s)) + 'px');
    }
    lg.classList.remove('medindo'); void m.offsetWidth; lg.classList.remove('parada'); // assume o centro sem transição
    return true;
  }
  var api = { ativa: function () { return ativa; }, encerrar: encerrar, aoFim: function (f) { if (ativa) fila.push(f); else f(); }, medir: medir };
  window.addEventListener('resize', function () { var lg = document.getElementById('login'); if (lg && !lg.hidden) { if (lg.getAttribute('data-etapa') === 'abertura') medir(); else altura(); } });
  try {
    if (/Android/i.test(navigator.userAgent)) h.classList.add('android');
    var vista = false; try { vista = sessionStorage.getItem(CHAVE) === '1'; sessionStorage.setItem(CHAVE, '1'); } catch (e) {}
    if (vista || document.visibilityState === 'hidden' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) h.classList.add('direto');
    else {
      var n = navigator; if ((n.deviceMemory && n.deviceMemory <= 2) || (n.hardwareConcurrency && n.hardwareConcurrency <= 2) || (n.connection || {}).saveData) h.classList.add('leve');
      ativa = true; h.classList.add('abre');
      sinais.forEach(function (s) { document.addEventListener(s, encerrar, true); }); document.addEventListener('visibilitychange', oculta);
      var im = new Image(); im.onload = im.onerror = function () { (im.decode ? im.decode() : Promise.resolve()).catch(function () {}).then(comecar); }; im.src = '/assets/marca/monograma-3d.webp';
      t = setTimeout(comecar, ESPERA);
    }
    // mede no mesmo quadro em que a marca entra na página, antes da primeira pintura
    (function espera() { if (!medir()) requestAnimationFrame(espera); })();
  } catch (e) { ativa = false; h.classList.remove('abre', 'vai'); h.classList.add('direto'); }
  return api;
})();
