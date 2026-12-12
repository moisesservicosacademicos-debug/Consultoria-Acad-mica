/* Aplicativo instalado (PWA): botão "Instalar aplicativo", orientação por plataforma
   e aviso de versão nova para quem deixa o app aberto por muito tempo. */
'use strict';
(function (CA) {
  var PRODUCAO = 'consultoria-acad-mica.vercel.app';
  var ua = navigator.userAgent || '';
  var IOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var ANDROID = /android/i.test(ua);
  var evento = null; // pedido nativo de instalação guardado (Chrome, Edge, Samsung Internet)

  function instalado() {
    try {
      return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches
        || matchMedia('(display-mode: minimal-ui)').matches || matchMedia('(display-mode: window-controls-overlay)').matches;
    } catch (e) { return false; }
  }
  // endereço de teste da Vercel (prévia): o Android não instala por ele, só pelo endereço oficial
  function enderecoDeTeste() { return /\.vercel\.app$/i.test(location.hostname) && location.hostname !== PRODUCAO; }

  function atualizarBotoes() {
    var b = document.getElementById('lgInstalar');
    // na tela de entrada o convite só aparece quando dá para instalar de verdade (ou no iPhone, que é manual)
    if (b) b.hidden = instalado() || !(evento || IOS || ANDROID);
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); // sem faixa automática do navegador: a instalação fica no botão discreto do sistema
    evento = e; atualizarBotoes();
  });
  window.addEventListener('appinstalled', function () {
    evento = null; atualizarBotoes();
    try { CA.toast('Aplicativo instalado. O ícone da Consultoria já está na sua tela inicial.'); } catch (e) {}
  });

  function passos() {
    var t = '';
    if (enderecoDeTeste()) {
      t += '<p class="inst-aviso">Este é um endereço de teste. Para instalar, abra o endereço oficial: <b>' + PRODUCAO + '</b></p>';
    }
    if (IOS) {
      t += '<ol class="inst-passos"><li>Abra o sistema no <b>Safari</b>.</li><li>Toque em <b>Compartilhar</b> (o quadrado com a seta para cima).</li>'
        + '<li>Escolha <b>Adicionar à Tela de Início</b> e confirme em <b>Adicionar</b>.</li></ol>';
    } else if (ANDROID) {
      t += '<ol class="inst-passos"><li>Abra o sistema no <b>Google Chrome</b>.</li><li>Toque no menu <b>⋮</b>, no canto superior direito.</li>'
        + '<li>Escolha <b>Instalar app</b> e confirme em <b>Instalar</b>.</li></ol>'
        + '<p class="muted">Use "Instalar app", e não "Criar atalho": só a instalação abre o sistema em tela própria, sem a barra do navegador.</p>';
    } else {
      t += '<ol class="inst-passos"><li>Use o <b>Google Chrome</b> ou o <b>Microsoft Edge</b>.</li>'
        + '<li>Clique no ícone de instalar, na ponta direita da barra de endereço, ou no menu <b>⋮</b> › <b>Transmitir, salvar e compartilhar</b> › <b>Instalar página como app</b>.</li>'
        + '<li>Confirme em <b>Instalar</b>.</li></ol>';
    }
    return t;
  }
  function orientar() {
    CA.modal({
      title: 'Instalar o aplicativo', sub: 'O sistema abre em tela própria, com o ícone da Consultoria, sem a barra do navegador.',
      body: passos(),
      foot: [{ label: 'Entendi', cls: 'primary', id: 'instOk' }],
      mount: function (m) { m.querySelector('#instOk').onclick = CA.closeModal; }
    });
  }
  function instalar() {
    if (evento && !enderecoDeTeste()) {
      var e = evento; evento = null;
      e.prompt();
      e.userChoice.then(function () { atualizarBotoes(); }, function () { atualizarBotoes(); });
      return;
    }
    orientar();
  }
  CA.instalacao = { disponivel: function () { return !instalado(); }, instalar: instalar, instalado: instalado };

  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('lgInstalar');
    if (b) b.addEventListener('click', instalar);
    atualizarBotoes();
    if (instalado()) document.documentElement.classList.add('app-instalado');
  });

  /* Versão nova publicada com o app aberto: avisa e deixa a pessoa escolher a hora de atualizar
     (recarregar sozinho poderia apagar um formulário em preenchimento). */
  var ultimaConferencia = Date.now(), avisado = false;
  function conferirVersao() {
    if (avisado || Date.now() - ultimaConferencia < 10 * 60 * 1000) return;
    ultimaConferencia = Date.now();
    try { navigator.serviceWorker && navigator.serviceWorker.getRegistration().then(function (r) { if (r) r.update().catch(function () {}); }); } catch (e) {}
    fetch('/index.html', { cache: 'no-store', credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
      var m = /styles\.css\?v=([\d.]+)/.exec(t || '');
      if (m && CA.CFG && m[1] !== CA.CFG.version) mostrarAviso();
    }).catch(function () {});
  }
  function mostrarAviso() {
    if (avisado) return; avisado = true;
    var d = document.createElement('div');
    d.className = 'nova-versao'; d.setAttribute('role', 'status');
    d.innerHTML = '<span>Há uma versão nova do sistema.</span><button type="button" class="btn sm primary">Atualizar agora</button><button type="button" class="nv-x" aria-label="Depois">' + CA.icon('x') + '</button>';
    d.querySelector('.btn').onclick = function () { location.reload(); };
    d.querySelector('.nv-x').onclick = function () { d.remove(); };
    document.body.appendChild(d);
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') conferirVersao(); });
  setInterval(function () { if (document.visibilityState === 'visible') conferirVersao(); }, 15 * 60 * 1000);
  CA._conferirVersao = function () { ultimaConferencia = 0; conferirVersao(); }; // usado nos testes
})(window.CA);
