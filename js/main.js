/* Inicialização, login, conta e sincronização */
'use strict';
(function (CA) {
  var $ = CA.$, S = CA.S, ic = CA.icon, esc = CA.esc;
  var pollT = null;

  /* Tela de abertura: mesma cor, logo, tamanho e posição da abertura do Android. O logo nasce parado e
     a abertura sai assim que a tela está pronta (sem tempo mínimo). */
  var splashT = null;
  /* Logomarca animada (js/abertura-livro.js): o livro fechado abre, as páginas são folheadas e o lápis escreve.
     Só aparece quando o sistema está de fato carregando a base e sem movimento reduzido. Começa depois que a tela de
     abertura do Android saiu e com o motor já pronto; uma vez iniciada, a abertura só sai com o livro aberto e o texto
     completo: nada aparece pela metade. O desenho roda num Worker, então carregar a base não trava as páginas. */
  var cena = { timer: null, ativa: false, saida: null, limite: null, motor: null };
  var CENA_INICIO = 280; // ms depois do primeiro quadro da página: a tela do Android termina de sair antes
  function cenaPossivel() {
    try { return !matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }
  function cenaParar() {
    clearTimeout(cena.timer); clearTimeout(cena.limite); cena.timer = cena.limite = null; cena.ativa = false; cena.saida = null;
    if (cena.motor) { cena.motor.parar(); cena.motor = null; }
  }
  /* prepara o motor: no Worker quando o aparelho permite; senão, o mesmo código na própria página */
  function motorCriar(aviso) {
    var el = $('splash'), cx = el.querySelector('.sp-cn'), velho = cx.querySelector('canvas'), cv = document.createElement('canvas');
    var d = el.querySelector('.sp-logo path').getAttribute('d'), url = 'js/abertura-livro.js?v=' + CA.CFG.version;
    var escala = (parseFloat(getComputedStyle(el).getPropertyValue('--k')) || 1) * Math.min(3, window.devicePixelRatio || 1);
    cv.width = Math.round(290 * escala); cv.height = Math.round(256 * escala);
    if (velho) velho.remove(); cx.appendChild(cv);
    var w = null, l = null, vivo = true, zero = 0;
    var av = function (m) { if (!vivo) return; if (m === 'falha') return naPagina(true); aviso(m); };
    function naPagina(novo) {
      if (w) { w.terminate(); w = null; }
      if (novo) { var c2 = cv.cloneNode(); cv.replaceWith(c2); cv = c2; } // o anterior já foi entregue ao Worker
      var usar = function () { if (vivo && window.Livro) { l = window.Livro.rodar(cv, d, escala, av); if (zero) l.iniciar(zero); } };
      if (window.Livro) return usar();
      var s = document.createElement('script'); s.src = url; s.onload = usar; document.head.appendChild(s);
    }
    try {
      if (!cv.transferControlToOffscreen || !window.Worker) throw 0;
      w = new Worker(url); w.onmessage = function (e) { av(e.data); }; w.onerror = function () { av('falha'); };
      var off = cv.transferControlToOffscreen(); w.postMessage({ canvas: off, d: d, escala: escala }, [off]);
    } catch (e) { naPagina(!!w); }
    return {
      iniciar: function () { zero = performance.timeOrigin + performance.now(); if (w) w.postMessage({ iniciar: zero }); else if (l) l.iniciar(zero); },
      encerrar: function () { if (w) w.postMessage({ encerrar: 1 }); else if (l) l.encerrar(); },
      parar: function () { vivo = false; if (w) w.terminate(); if (l) l.parar(); }
    };
  }
  function cenaAgendar() {
    var el = $('splash'); cenaParar(); el.classList.remove('cena');
    if (!cenaPossivel() || document.visibilityState === 'hidden') return;
    var t0 = (performance && performance.now) ? performance.now() : 0, quando = Math.max(0, CENA_INICIO - t0), hora = false, pronto = false;
    var comecar = function () {
      if (!hora || !pronto || cena.ativa || el.hidden || el.classList.contains('sai')) return;
      cena.ativa = true; el.classList.add('cena'); cena.motor.iniciar();
    };
    // dois quadros garantem que o monograma grande já foi pintado antes de a cena começar
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      if (el.hidden || el.classList.contains('sai')) return;
      cena.motor = motorCriar(function (m) { if (m === 'pronto') { pronto = true; comecar(); } else if (m === 'fim') cenaFim(); });
      cena.timer = setTimeout(function () { cena.timer = null; hora = true; comecar(); }, quando);
    }); });
  }
  function cenaFim() { clearTimeout(cena.limite); var f = cena.saida; cena.ativa = false; cena.saida = null; if (f) f(); }
  /* espera o livro aberto com o texto completo; se a página estiver em segundo plano, sai na hora */
  function cenaAoFim(fn) {
    if (!cena.ativa || document.visibilityState === 'hidden') return fn();
    cena.saida = fn; cena.motor.encerrar();
    cena.limite = setTimeout(cenaFim, 5200); // garantia: nunca segura mais que uma apresentação, mesmo se o motor falhar
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && cena.saida) cenaFim(); });
  function splash(on) {
    var el = $('splash'); clearTimeout(splashT);
    if (on) { el.classList.remove('sai'); el.hidden = false; corBarra(); cenaAgendar(); return; }
    if (el.hidden) return;
    clearTimeout(cena.timer); cena.timer = null; if (!cena.ativa && cena.motor) { cena.motor.parar(); cena.motor = null; } // ficou pronto antes de a cena começar: ela não aparece
    if (cena.ativa) return cenaAoFim(function () { sair(el); });
    sair(el);
  }
  function sair(el) {
    if (el.hidden || el.classList.contains('sai')) return;
    // indo para o login: o monograma viaja até o logo do login (continuidade, como nos apps das grandes marcas)
    var lg = $('login'), im = lg && !lg.hidden && lg.querySelector('.login-brand img'), m = el.querySelector('.sp-m');
    el.classList.remove('p-login');
    if (im && m && !el.classList.contains('cena')) { // depois do livro, a abertura só esmaece
      var a = im.getBoundingClientRect(), b = m.getBoundingClientRect();
      if (a.width && b.width) {
        // deslocamento atual do monograma (no celular ele fica na página do livro; no computador, no centro):
        // a viagem parte do lugar de layout dele, então desconta-se o translate em vigor
        var tx = 0, ty = parseFloat(getComputedStyle(el).getPropertyValue('--y0')) || 0;
        try { var tf = getComputedStyle(m).transform; if (tf && tf !== 'none') { var mt = new DOMMatrixReadOnly(tf); tx = mt.e; ty = mt.f; } } catch (e) {}
        // o logo do login ainda está 14 px abaixo (a entrada dele vem subindo); o monograma ocupa ~62% da largura e 1/3 da altura do logo
        var alvoX = a.left + a.width / 2, alvoY = a.top + a.height * .3326, alvoW = a.width * .6286; // posição medida do monograma dentro do logo do login
        lg.classList.add('de-abertura'); // fica até o login ser mostrado de novo (tirar antes reiniciaria a animação do logo)
        el.style.setProperty('--dx', (alvoX - (b.left + b.width / 2) + tx) + 'px');
        el.style.setProperty('--dy', (alvoY - (b.top + b.height / 2) + ty) + 'px');
        el.style.setProperty('--s', (alvoW / (m.offsetWidth || b.width)).toFixed(3));
        el.classList.add('p-login');
      }
    }
    el.classList.add('sai'); corBarra();
    splashT = setTimeout(function () { el.hidden = true; el.classList.remove('sai', 'intro', 'p-login', 'cena'); cenaParar(); }, el.classList.contains('p-login') ? 1000 : 760);
  }
  CA.splash = splash;

  /* Cor da barra de status do aparelho: sempre a cor do que está logo abaixo dela.
     Abertura e login: o azul da marca. Sistema: a cor do meio do cabeçalho (degradê translúcido sobre o fundo),
     lida do próprio CSS, para acompanhar o tema claro/escuro e qualquer ajuste futuro de estilo. */
  var MARCA = '#1F4E9E';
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
    $('login').classList.remove('de-abertura');
    splash(false); $('app').hidden = true; $('login').hidden = false; corBarra();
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
    $('login').hidden = true; $('app').hidden = false; if (CA.acesso) CA.acesso.fechar(); // QR Code e chave não ficam na página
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
