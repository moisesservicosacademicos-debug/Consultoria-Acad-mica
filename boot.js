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
// Se o monograma em relevo da abertura não carregar, ele sai e fica o vetor que está embaixo (sem ícone de imagem quebrada).
document.addEventListener('error', function (e) { if (e.target && e.target.className === 'sp-3d') e.target.remove(); }, true);
