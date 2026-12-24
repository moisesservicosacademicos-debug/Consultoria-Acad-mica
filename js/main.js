/* Inicialização, login, conta e sincronização */
'use strict';
(function (CA) {
  var $ = CA.$, S = CA.S, ic = CA.icon, esc = CA.esc;
  var pollT = null;

  /* Tela de abertura (animação: boot.js e styles.css). Aqui só a entrada e a saída: ela cobre o carregamento da base,
     termina a apresentação (ou é dispensada com um toque) e dá lugar ao sistema ou ao login. No caminho do login, o papel
     de parede é o mesmo, então só a marca viaja de um lugar ao outro, na ida e na volta. */
  var splashT = null, esperaT = null, Ab = window.Abertura || { ativa: function () { return false; }, encerrar: function () {}, aoFim: function (f) { f(); } };
  (function () { var f = document.querySelector('#spMarca .mk-f'); if (f) $('lgMarca').appendChild(f.cloneNode(true)); })();
  /* deslocamento e escala que levam a marca do centro da abertura até o lugar dela no login */
  function rota(el) {
    var a = $('lgMarca').getBoundingClientRect(), m = $('spMarca'); if (!a.width || !m.offsetWidth) return false;
    el.style.setProperty('--dx', (a.left + a.width / 2 - el.clientWidth / 2) + 'px');
    el.style.setProperty('--dy', (a.top + a.height / 2 - el.clientHeight / 2) + 'px');
    el.style.setProperty('--s', a.width / m.offsetWidth);
    return true;
  }
  function splash(on) {
    var el = $('splash'), lg = $('login'); clearTimeout(splashT); clearTimeout(esperaT);
    if (on) {
      if (el.hidden && !lg.hidden && rota(el)) { // entrando com a senha: a marca volta do login para o centro
        el.classList.add('sai', 'p-login', 'parado'); el.hidden = false; lg.classList.remove('pousou'); lg.classList.add('de-abertura', 'indo');
        void el.offsetWidth; el.classList.remove('parado', 'sai'); el.classList.add('volta');
        splashT = setTimeout(cobrir, 720);
      } else if (el.hidden || el.classList.contains('sai')) { el.classList.remove('sai', 'p-login'); el.hidden = false; }
      Ab.aoFim(function () { clearTimeout(esperaT); esperaT = setTimeout(function () { if (!el.hidden && !el.classList.contains('sai')) el.classList.add('espera'); }, 1200); });
      corBarra(); return;
    }
    if (el.hidden) return;
    if (document.visibilityState === 'hidden') Ab.encerrar();
    if (!lg.hidden) lg.classList.add('coberto');
    Ab.aoFim(function () { sair(el, lg); });
  }
  /* abertura volta a cobrir tudo (antes de o sistema aparecer por baixo) */
  function cobrir() { var el = $('splash'); clearTimeout(splashT); el.classList.remove('p-login', 'volta'); $('login').classList.remove('indo', 'de-abertura'); }
  function sair(el, lg) {
    if (el.hidden || el.classList.contains('sai')) return;
    clearTimeout(esperaT); clearTimeout(splashT); el.classList.remove('espera', 'volta', 'p-login'); lg.classList.remove('indo', 'pousou');
    var login = !lg.hidden && rota(el);
    if (login) { lg.classList.add('de-abertura'); el.classList.add('p-login'); }
    lg.classList.remove('coberto');
    el.classList.add('sai'); corBarra();
    var calmo = false; try { calmo = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    splashT = setTimeout(function () {
      if (login) lg.classList.add('pousou'); // a marca do login assume no mesmo lugar e no mesmo quadro
      el.hidden = true; el.classList.remove('sai', 'p-login');
    }, calmo ? 0 : login ? 760 : 520);
  }
  CA.splash = splash;

  /* Cor da barra de status do aparelho: sempre a cor do que está logo abaixo dela.
     Abertura e login: o azul-marinho do papel de parede. Sistema: a cor do meio do cabeçalho (degradê translúcido sobre o fundo),
     lida do próprio CSS, para acompanhar o tema claro/escuro e qualquer ajuste futuro de estilo. */
  var MARCA = '#000F27'; // topo do papel de parede
  function corDoCabecalho() {
    try {
      var tb = document.querySelector('.topbar'); if (!tb) return null;
      var cs = getComputedStyle(tb), st = (cs.backgroundImage.match(/rgba?\([^)]+\)/g) || []), m = st[Math.floor(st.length / 2)] || cs.backgroundColor;
      var c = (m.match(/[\d.]+/g) || []).map(Number); if (c.length < 3) return null;
      var a = c.length > 3 ? c[3] : 1, f = (getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) || [255, 255, 255]).map(Number);
      var mix = [0, 1, 2].map(function (i) { return Math.round(c[i] * a + f[i] * (1 - a)); });
      return '#' + mix.map(function (v) { return ('0' + v.toString(16)).slice(-2); }).join('');
    } catch (e) { return null; }
  }
  function corBarra() {
    var meta = document.querySelector('meta[name="theme-color"]'); if (!meta) return;
    var sp = $('splash'), noApp = !$('app').hidden && (sp.hidden || sp.classList.contains('sai')); // abertura saindo: a barra já assume a cor do sistema
    var cor = (noApp && corDoCabecalho()) || MARCA;
    if (meta.getAttribute('content') !== cor) meta.setAttribute('content', cor);
  }
  CA.corBarra = corBarra;

  function showLogin(msg) {
    if (CA.acesso) CA.acesso.fechar();
    $('login').classList.remove('de-abertura', 'pousou', 'indo');
    $('app').hidden = true; $('login').hidden = false; splash(false); corBarra();
    var lb = $('lgBtn'); if (lb) { lb.disabled = false; lb.textContent = 'Entrar'; }
    var e = $('lgErr'); if (msg) { e.textContent = msg; e.hidden = false; } else e.hidden = true;
    // no celular o teclado não sobe sozinho: a pessoa toca no campo quando quiser
    if (matchMedia('(pointer: fine)').matches) setTimeout(function () { try { ($('lgEmail').value ? $('lgPass') : $('lgEmail')).focus(); } catch (x) {} }, 50);
  }
  CA.mostrarLogin = showLogin;
  var religar = (function () {
    var ses = null, t = null, espera = 4000;
    function tentar() {
      clearTimeout(t); t = null;
      if (!ses || entrando || S.data || !$('app').hidden) return;
      if (navigator.onLine === false) return; // o evento "online" chama de novo
      var lgErr = $('lgErr'); if (lgErr && !lgErr.hidden) lgErr.textContent = 'Reconectando…';
      if (typeof ses === 'function') ses(); else enter(ses, true);
    }
    return {
      agendar: function (s) { ses = s; clearTimeout(t); t = setTimeout(tentar, espera); espera = Math.min(30000, espera * 2); },
      parar: function () { ses = null; clearTimeout(t); t = null; espera = 4000; },
      agora: function () { if (ses) { espera = 4000; tentar(); } }
    };
  })();
  window.addEventListener('online', function () { religar.agora(); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') religar.agora(); });
  var entrando = false, SEM_REDE = 'Sem conexão com a internet. O sistema entra sozinho assim que a conexão voltar.';
  async function enter(session, silencioso) {
    if (entrando) return; // login e sessão restaurada ao mesmo tempo: entra uma vez só
    entrando = true;
    S.user = session && session.user ? { id: session.user.id, email: session.user.email } : null;
    // nova tentativa automática depois de cair a conexão: fica no login com "Reconectando…", sem abrir a abertura
    // a cada tentativa (antes ela aparecia e sumia de novo se a rede ainda não tivesse voltado)
    if (!silencioso) splash(true);
    try {
      // segundo fator: sem ele a base nem é pedida (e o banco recusaria)
      if (CA.acesso && !(await CA.acesso.liberado(session))) { entrando = false; religar.parar(); S.user = null; return CA.acesso.abrir(enter); }
      await CA.pull(true);
    } catch (e) {
      entrando = false;
      var m = CA.errMsg(e);
      if (/administrativo|não autorizado|42501/i.test(m + (e.code || ''))) { await CA.api.signOut(); S.user = null; return showLogin('Este usuário não tem acesso de administrador ao sistema.'); }
      if (/sessão|expirou/i.test(m)) { await CA.api.signOut(); S.user = null; return showLogin('Sua sessão expirou. Entre novamente.'); }
      S.user = null;
      /* Sem rede na abertura: a sessão continua salva no aparelho e o sistema entra sozinho quando a internet voltar
         (evento "online" e novas tentativas espaçadas). Antes ficava parado no login até a pessoa recarregar. */
      if (/Sem conexão|demorou demais/i.test(m)) { religar.agendar(session); return showLogin(SEM_REDE); }
      return showLogin('Não consegui carregar a base: ' + m);
    }
    religar.parar();
    entrando = false;
    if (!S.user || !S.data) return showLogin(); // a sessão foi encerrada enquanto a base carregava
    if (CA.idle) CA.idle.iniciar();
    cobrir(); $('login').hidden = true; $('app').hidden = false; if (CA.acesso) CA.acesso.fechar(); // QR Code e chave não ficam na página
    // monta a tela por baixo da abertura e só depois a esmaece: o esmaecer não disputa o processador com os gráficos
    CA.parseRoute(); CA.render(true);
    requestAnimationFrame(function () { requestAnimationFrame(function () { splash(false); }); });
    startPoll();
  }
  function startPoll() {
    clearInterval(pollT);
    pollT = setInterval(function () { if (document.visibilityState === 'visible' && !S.busy) refreshQuiet(); }, CA.CFG.poll);
  }
  var puxando = false;
  function refreshQuiet() {
    if (puxando || !S.data || S.busy) return; // nunca duas conferências ao mesmo tempo
    puxando = true;
    CA.pull(false).then(function (changed) {
      // redesenha só quando a tela estiver livre (sem formulário, ficha, digitação ou balão aberto)
      if (changed && S.data) CA.renderQuiet();
    }).catch(function () {}).then(function () { puxando = false; });
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && S.data) refreshQuiet(); });
  window.addEventListener('online', function () { if (S.data) refreshQuiet(); });

  /* ---------- Encerrar a sessão (Sair, inatividade, sessão expirada) ----------
     Fecha tudo o que estiver aberto, apaga da tela todos os dados da base e volta ao login. */
  function encerrarSessao(msg) {
    clearInterval(pollT); pollT = null; religar.parar();
    if (CA.idle) CA.idle.parar();
    var tinha = !!(S.data || S.user);
    S.data = null; S.revision = null; S.updatedAt = null; S.user = null; S.busy = false;
    try { CA.invalidate(); } catch (e) {}
    // a trava de 30 s e um pedido em andamento são da sessão que terminou: ao entrar de novo, a Produtividade carrega na hora
    if (CA.PRD) { CA.PRD.pacote = null; CA.PRD.M = null; CA.PRD.rev = null; CA.PRD.em = 0; CA.PRD.tent = 0; CA.PRD.erro = ''; CA.PRD.carregando = false; CA.PRD.ger = (CA.PRD.ger || 0) + 1; }
    if (CA.PontoEstado && CA.PontoEstado.limpar) CA.PontoEstado.limpar(); // a tela do ponto fecha; o ponto em si continua aberto no servidor
    try { if (CA.resetNotificacoes) CA.resetNotificacoes(); } catch (e) {}
    try { CA.closeLayers(); } catch (e) {}
    try { if (CA.hideTip) CA.hideTip(); } catch (e) {}
    closeMenu();
    ['view', 'areas', 'subtabs', 'bottomnav', 'sideTasks', 'menu'].forEach(function (id) { var el = $(id); if (el) { el.innerHTML = ''; el._h = null; } });
    document.body.classList.remove('tem-erp');
    // Ao entrar de novo, até um aviso idêntico precisa ser montado na tela vazia.
    ['notifPanel', 'notifAlert'].forEach(function (id) {
      var el = $(id);
      el.hidden = true;
      el.innerHTML = '';
      el._html = null;
    });
    var nc = $('notifCount'); if (nc) { nc.hidden = true; nc.textContent = '0'; }
    CA._rk = null;
    if (tinha && CA.api) CA.api.signOut();
    showLogin(msg);
  }
  CA.encerrarSessao = encerrarSessao;
  CA.sairDaConta = function () { if (CA.idle) CA.idle.avisarSaida(); encerrarSessao(); };

  /* ---------- Login ---------- */
  $('lgShow').addEventListener('click', function () { var p = $('lgPass'); var show = p.type === 'password'; p.type = show ? 'text' : 'password'; this.textContent = show ? 'Ocultar' : 'Mostrar'; this.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha'); });
  $('loginForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var email = $('lgEmail').value.trim(), pass = $('lgPass').value, b = $('lgBtn'), er = $('lgErr');
    er.hidden = true;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { er.textContent = 'Informe um e-mail válido.'; er.hidden = false; return; }
    if (pass.length < 6) { er.textContent = 'Informe a senha.'; er.hidden = false; return; }
    if (b.disabled) return;
    b.disabled = true; b.textContent = 'Entrando…';
    try {
      var s = await CA.api.signIn(email, pass);
      $('lgPass').value = '';
      if (CA.idle) CA.idle.marcar();
      await enter(s);
    } catch (x) {
      var m = (x && x.message) || '';
      er.textContent = /invalid login|credentials/i.test(m) ? 'E-mail ou senha incorretos.' : /rate|too many/i.test(m) ? 'Muitas tentativas. Aguarde um minuto e tente de novo.' : CA.errMsg(x);
      er.hidden = false;
    } finally { b.disabled = false; b.textContent = 'Entrar'; }
  });

  /* ---------- Conta / tema / privacidade ---------- */
  // troca de tema de uma vez só: as transições de cor ficam desligadas no quadro da troca, para nada mudar defasado
  function setTheme(t) {
    var h = document.documentElement; h.classList.add('troca-tema');
    h.setAttribute('data-theme', t); try { localStorage.setItem('ca2_theme', t); } catch (e) {}
    void h.offsetWidth; corBarra(); requestAnimationFrame(function () { requestAnimationFrame(function () { h.classList.remove('troca-tema'); }); });
  }
  function setPriv(on) { document.documentElement.toggleAttribute('data-private', on); try { localStorage.setItem('ca2_priv', on ? '1' : '0'); } catch (e) {} }
  try { if (localStorage.getItem('ca2_priv') === '1') setPriv(true); } catch (e) {}
  function openMenu() {
    var mn = $('menu'), dark = document.documentElement.getAttribute('data-theme') === 'dark', priv = document.documentElement.hasAttribute('data-private');
    mn.innerHTML = '<div class="who"><b>' + esc((S.user && S.user.email) || 'Administrador') + '</b>Revisão da base ' + esc(S.revision == null ? '—' : S.revision) + ' · versão ' + CA.CFG.version + '</div>'
      + '<a href="#/agenda" class="m-only">' + ic('cal') + 'Agenda</a><a href="#/ponto/hoje" class="m-only">' + ic('clock') + 'Ponto e horas</a><a href="#/produtividade" class="m-only">' + ic('gauge') + 'Produtividade</a><a href="#/crm" class="m-only">' + ic('target') + 'CRM</a><a href="#/recursos" class="m-only">' + ic('grid') + 'Central de Recursos</a>'
      + '<button data-m="theme">' + ic(dark ? 'sun' : 'moon') + (dark ? 'Modo claro' : 'Modo escuro') + '</button>'
      + '<button data-m="priv">' + ic('eye') + (priv ? 'Mostrar valores' : 'Ocultar valores') + '</button>'
      + '<button data-m="refresh">' + ic('refresh') + 'Atualizar a base</button>'
      + (CA.idle ? '<button data-m="idle">' + ic('lock') + 'Encerrar após ' + CA.idle.rotulo() + ' sem uso</button>' : '')
      + '<button data-m="backup">' + ic('down') + 'Baixar cópia da base (JSON)</button>'
      + (CA.instalacao && CA.instalacao.disponivel() ? '<button data-m="instalar">' + ic('app') + 'Instalar aplicativo</button>' : '')
      + '<button data-m="out">' + ic('out') + 'Sair</button>';
    mn.hidden = false; $('btnMenu').setAttribute('aria-expanded', 'true');
    var f = mn.querySelector('button,a'); if (f) f.focus();
  }
  function closeMenu() { $('menu').hidden = true; $('btnMenu').setAttribute('aria-expanded', 'false'); }
  $('btnMenu').addEventListener('click', function (e) { e.stopPropagation(); if ($('menu').hidden) openMenu(); else closeMenu(); });
  document.addEventListener('click', function (e) { if (!$('menu').hidden && !e.target.closest('#menu') && !e.target.closest('#btnMenu')) closeMenu(); });
  $('menu').addEventListener('click', async function (e) {
    var b = e.target.closest('[data-m],a'); if (!b) return;
    var k = b.getAttribute('data-m'); closeMenu();
    if (k === 'theme') { setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); }
    if (k === 'priv') { setPriv(!document.documentElement.hasAttribute('data-private')); }
    if (k === 'refresh') { CA.action('refresh'); }
    if (k === 'backup') { backup(); }
    if (k === 'instalar' && CA.instalacao) { CA.instalacao.instalar(); }
    if (k === 'idle' && CA.idle) {
      var op = CA.idle.opcoes, nx = op[(op.indexOf(CA.idle.minutos()) + 1) % op.length];
      CA.idle.definirMinutos(nx);
      CA.toast('A sessão será encerrada após ' + CA.idle.rotulo(nx) + ' sem uso.');
    }
    if (k === 'out') CA.sairDaConta();
  });
  function backup() {
    if (!S.data) return;
    var blob = new Blob([JSON.stringify({ workspace: CA.CFG.ws, revision: S.revision, exportedAt: new Date().toISOString(), data: S.data }, null, 1)], { type: 'application/json' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'consultoria-base-rev' + S.revision + '-' + CA.today() + '.json';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    CA.toast('Cópia da base baixada.');
  }

  // Lançar e Buscar não substituem um formulário já aberto (o que estava digitado se perdia)
  $('btnLaunch').addEventListener('click', function () { if (S.data && $('modal').hidden) CA.launch(); });
  $('btnSearch').addEventListener('click', function () { if (S.data && $('modal').hidden) CA.search(); });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key && e.key.toLowerCase() === 'k' && S.data) { e.preventDefault(); if ($('modal').hidden) CA.search(); }
  });

  /* ---------- Início ---------- */
  async function boot() {
    try { CA.initApi(); } catch (e) { showLogin('Não foi possível iniciar a conexão com o banco.'); return; }
    CA.api.onAuth && CA.api.onAuth(function (ev) {
      if (ev === 'SIGNED_OUT' && S.data) setTimeout(function () { if (S.data) encerrarSessao('Sua sessão foi encerrada.'); }, 0);
    });
    CA.sessaoExpirada = function () { if (!S.data) return; encerrarSessao('Sua sessão expirou. Entre novamente para continuar.'); };
    retomar(false);
  }
  /* Entra com a sessão guardada no aparelho. Se ela precisa ser renovada e não há rede, tenta de novo quando a conexão voltar. */
  async function retomar(silencioso) {
    var s = null;
    try { s = await CA.api.getSession(); } catch (e) {
      if (S.data || entrando) return;
      if (/Failed to fetch/.test((e && e.message) || '')) { religar.agendar(function () { retomar(true); }); return showLogin(SEM_REDE); }
    }
    if (S.data || entrando) return; // a pessoa entrou com a senha enquanto isso
    // sessão guardada de um uso antigo (navegador reaberto depois do limite de inatividade): pede o login de novo
    if (s && CA.idle && CA.idle.expirada()) {
      try { await CA.api.signOut(); } catch (e) {}
      return showLogin('Por segurança, entre novamente: o sistema ficou mais de ' + CA.idle.rotulo() + ' sem uso.');
    }
    if (s) enter(s, silencioso); else { religar.parar(); showLogin(); }
  }
  boot();
})(window.CA);
/* Prazos da barra lateral */
document.getElementById('sideTasks').addEventListener('click', function (e) {
  var el = e.target.closest('[data-sact]');
  if (el && window.CA && CA.action) CA.action(el.getAttribute('data-sact'), el);
});
