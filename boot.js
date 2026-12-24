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
/* Abertura institucional (v4.38.0). Toca uma única vez, quando a página é aberta: nunca ao navegar, renovar a sessão ou
   entrar de novo. A animação é toda do CSS (html.abre + html.vai); aqui só se decide se ela acontece, quando começa e
   quando acaba. Sem as classes, a tela já é a marca pronta: qualquer falha cai nesse estado.
   Toque, clique ou tecla encerra na hora. */
window.Abertura = (function () {
  var h = document.documentElement, D = 3600, ESPERA_IMG = 900, fila = [], ativa = false, t = null;
  var sinais = ['pointerdown', 'keydown'];
  function encerrar() {
    if (!ativa) return; ativa = false; clearTimeout(t);
    h.classList.remove('abre', 'vai');
    sinais.forEach(function (s) { document.removeEventListener(s, encerrar, true); });
    document.removeEventListener('visibilitychange', oculta);
    var f = fila; fila = []; f.forEach(function (x) { x(); });
  }
  function oculta() { if (document.visibilityState === 'hidden') encerrar(); }
  function comecar() { if (ativa && !h.classList.contains('vai')) { clearTimeout(t); h.classList.add('vai'); t = setTimeout(encerrar, D); } }
  var api = { ativa: function () { return ativa; }, encerrar: encerrar, aoFim: function (f) { if (ativa) fila.push(f); else f(); } };
  try {
    if (/Android/i.test(navigator.userAgent)) h.classList.add('android');
    var pular = false; try { pular = sessionStorage.getItem('ca2_sem_abertura') === '1'; sessionStorage.removeItem('ca2_sem_abertura'); } catch (e) {} // recarga automática de versão nova
    if (pular || document.visibilityState === 'hidden' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return api;
    var n = navigator, c = n.connection || {};
    if ((n.deviceMemory && n.deviceMemory <= 2) || (n.hardwareConcurrency && n.hardwareConcurrency <= 2) || c.saveData) h.classList.add('leve');
    ativa = true; h.classList.add('abre');
    sinais.forEach(function (s) { document.addEventListener(s, encerrar, true); });
    document.addEventListener('visibilitychange', oculta);
    // espera as imagens das camadas para nenhuma aparecer no meio do movimento; rede lenta não segura mais que ESPERA_IMG
    var o = window.matchMedia('(orientation: portrait), (max-width: 500px)').matches ? 'v' : 'h', A = '/assets/abertura/', falta = 0;
    [A + 'fundo-' + o + '.webp', A + 'painel-' + o + '-sd.webp', A + 'painel-' + o + '-ie.webp', A + 'linhas-' + o + '-sd.svg', A + 'linhas-' + o + '-ie.svg', A + 'ms-m.webp', A + 'ms-s.webp', A + 'ms-livro.webp', A + 'orbita-a.svg', A + 'orbita-b.svg', '/assets/marca/monograma-3d.webp'].forEach(function (u) {
      var im = new Image(); falta++; im.onload = im.onerror = function () { if (!--falta) comecar(); }; im.src = u;
    });
    t = setTimeout(comecar, ESPERA_IMG);
  } catch (e) { ativa = false; h.classList.remove('abre', 'vai'); }
  return api;
})();
