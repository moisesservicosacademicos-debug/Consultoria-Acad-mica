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
    document.documentElement.classList.add('abrindo'); // fundo azul desde o primeiro desenho, até a abertura sair
  } catch (e) {}
})();
