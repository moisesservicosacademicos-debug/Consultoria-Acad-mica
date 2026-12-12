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
    if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true) document.documentElement.classList.add('app');
    document.documentElement.classList.add('abrindo'); // fundo azul desde o primeiro desenho, até a abertura sair
  } catch (e) {}
})();
