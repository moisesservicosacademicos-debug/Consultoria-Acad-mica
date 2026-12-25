/* Inicialização, login, conta e sincronização */
'use strict';
(function (CA) {
  var $ = CA.$, S = CA.S, ic = CA.icon, esc = CA.esc;
  var pollT = null;

  /* ---------- Tela de acesso: etapas ----------
     Uma tela só, com uma marca só. Cada assunto tem o seu estado e nenhum deles liga a apresentação da marca:
       apresentação ........ window.Abertura (boot.js), uma vez por inicialização
       etapa da tela ....... #login[data-etapa]: abertura | acesso | saida
       sessão e segundo fator  enter() e js/acesso.js; o conteúdo do cartão troca, a tela fica
       processando ......... botões do próprio formulário
       carga da base ....... #splash (aviso para leitor de tela) e, se demorar, o esqueleto do sistema
       navegação interna ... CA.render, sem relação com esta tela */
  var Ab = window.Abertura || { ativa: function () { return false; }, encerrar: function () {}, aoFim: function (f) { f(); }, medir: function () {} };
  var vez = 0, esqT = null; // vez: identifica a última mudança de tela; as anteriores, se ainda estiverem no meio, desistem
  function calmo() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function depois(ms, f) { var v = vez; setTimeout(function () { if (v === vez) f(); }, calmo() ? 0 : ms); }
  /* chama f quando os movimentos em andamento nesses elementos terminarem de fato (temporizador fixo erra em aparelho ocupado); limite: garantia */
  function aoParar(els, limite, f) {
    var v = vez, feito = false, fim = function () { if (feito) return; feito = true; if (v === vez) f(); };
    setTimeout(fim, limite);
    els.forEach(function (el) { void getComputedStyle(el).opacity; }); // assume o estado novo já, para os movimentos existirem
    try { Promise.all([].concat.apply([], els.map(function (el) { return el.getAnimations().map(function (a) { return a.finished; }); }))).then(fim, fim); } catch (e) {}
  }
  function carregando(on) { $('splash').hidden = !on; }
  /* mostra o formulário: a marca desliza do centro para o lugar dela e o cartão entra junto */
  function paraAcesso() {
    var lg = $('login'), novo = lg.hidden || lg.getAttribute('data-etapa') === 'saida', v = ++vez;
    clearTimeout(esqT); tirarEsqueleto(); $('app').hidden = true; lg.hidden = false; lg.classList.remove('saindo', 'revela', 'centro');
    if (novo) { // vindo do sistema (Sair, inatividade) ou de uma carga que falhou: a tela volta pronta, só acendendo
      document.documentElement.classList.add('direto'); lg.setAttribute('data-etapa', 'abertura'); void lg.offsetWidth;
    }
    Ab.aoFim(function () {
      if (v !== vez) return;
      lg.setAttribute('data-etapa', 'acesso'); carregando(false); corBarra();
      // no celular o teclado não sobe sozinho: a pessoa toca no campo quando quiser
      if (matchMedia('(pointer: fine)').matches) depois(document.documentElement.classList.contains('direto') ? 60 : 720, function () {
        var a = document.activeElement; if ($('loginForm').hidden || (a && a.tagName === 'INPUT')) return;
        try { ($('lgEmail').value ? $('lgPass') : $('lgEmail')).focus({ preventScroll: true }); } catch (x) {}
      });
    });
  }
  /* Monta o que vem depois por trás da tela de acesso (que segue inteira e opaca); com tudo pronto, recolhe marca e cartão
     e só quando eles sumiram revela o fundo. Montar antes deixa o processador livre: os gráficos não disputam com o movimento. */
  function sairDoAcesso(montar, fim) {
    var lg = $('login'); if (lg.hidden) { montar(); return fim && fim(); }
    vez++; lg.classList.add('saindo'); montar();
    var quadros = function (f) { var v = vez; requestAnimationFrame(function () { requestAnimationFrame(function () { if (v === vez) f(); }); }); };
    quadros(function () {
      if (lg.getAttribute('data-etapa') === 'abertura') lg.classList.add('centro');
      lg.setAttribute('data-etapa', 'saida');
      aoParar([$('lgMarca'), $('lgCartao')], 600, function () { quadros(function () {
        if (CA.acesso) CA.acesso.fechar(); // código, QR Code e chave saem da página antes de o sistema aparecer
        lg.classList.add('revela'); corBarra();
        aoParar([lg], 800, function () { lg.hidden = true; lg.classList.remove('saindo', 'revela', 'centro'); if (fim) fim(); corBarra(); });
      }); });
    });
  }
  function esqueleto() {
    var d = document.createElement('div'); d.className = 'esq'; d.id = 'esqueleto'; d.setAttribute('aria-hidden', 'true');
    d.innerHTML = '<div class="topbar"></div><div class="shell"><div class="sidebar">' + '<b></b>'.repeat(10) + '</div><div class="content"><div class="esq-g">' + '<b></b>'.repeat(4) + '<b class="g"></b><b class="m"></b><b class="m"></b><b class="m"></b></div></div></div>';
    document.body.appendChild(d);
  }
  function tirarEsqueleto(suave) {
    var d = $('esqueleto'); if (!d) return;
    if (!suave || calmo()) return d.remove();
    d.removeAttribute('id'); d.classList.add('sai'); setTimeout(function () { d.remove(); }, 240);
  }

  /* Cor da barra de status do aparelho: sempre a cor do que está logo abaixo dela.
     Abertura e login: o azul-marinho do papel de parede. Sistema: a cor do meio do cabeçalho (degradê translúcido sobre o fundo),
     lida do próprio CSS, para acompanhar o tema claro/escuro e qualquer ajuste futuro de estilo. */
  var MARCA = '#081D3C'; // azul-marinho da tela de acesso, o mesmo do manifesto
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
    var lg = $('login'), noApp = lg.hidden || lg.classList.contains('revela'); // tela de acesso saindo: a barra já assume a cor do sistema
    var cor = (noApp && corDoCabecalho()) || MARCA;
    if (meta.getAttribute('content') !== cor) meta.setAttribute('content', cor);
  }
  CA.corBarra = corBarra;

  function showLogin(msg) {
    if (CA.acesso) CA.acesso.fechar();
    var lb = $('lgBtn'); if (lb) { lb.disabled = false; lb.textContent = 'Entrar'; }
    var e = $('lgErr'); if (msg) { e.textContent = msg; e.hidden = false; } else e.hidden = true;
    paraAcesso();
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
    carregando(true); // só o aviso de carga: a tela em que a pessoa está não muda
    try {
      /* Sessão que já passou pelo segundo fator: a base é pedida junto com a conferência do acesso, e não depois dela
         (cada ida ao servidor leva cerca de 0,6 s). Quem decide continua sendo o banco, que recusa o pedido se o segundo fator
         não valer; e a resposta só é usada depois de "liberado". Se não for liberada, é descartada sem ser guardada. */
      var cedo = CA.acesso && CA.acesso.completa(session) ? CA.api.pull(null) : null;
      if (cedo) cedo.catch(function () {}); // o erro é tratado abaixo, em CA.pull; aqui só evita aviso duplicado
      // segundo fator: sem ele a base nem é pedida (e o banco recusaria)
      if (CA.acesso && !(await CA.acesso.liberado(session))) { entrando = false; religar.parar(); S.user = null; return CA.acesso.abrir(enter); }
      // a base demora? depois da identidade confirmada, o esqueleto do sistema ocupa o lugar da tela de acesso (sem nenhum dado)
      if (!silencioso) Ab.aoFim(function () { clearTimeout(esqT); esqT = setTimeout(function () { if (entrando && !S.data) sairDoAcesso(esqueleto); }, 450); });
      await CA.pull(true, cedo);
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
    entrando = false; clearTimeout(esqT);
    if (!S.user || !S.data) return showLogin(); // a sessão foi encerrada enquanto a base carregava
    if (CA.idle) CA.idle.iniciar();
    startPoll();
    await new Promise(function (ok) { Ab.aoFim(ok); });
    if (!S.data) return; // saiu enquanto a apresentação terminava
    // monta o sistema por baixo e só então a tela de acesso se recolhe: nada aparece pela metade nem com a marca por cima
    await new Promise(function (pronto) { sairDoAcesso(function () {
      $('app').hidden = false; CA.parseRoute(); CA.render(true); tirarEsqueleto(true);
    }, function () { carregando(false); if (CA.acesso) CA.acesso.fechar(); pronto(); }); });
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
  $('lgShow').addEventListener('click', function () { var p = $('lgPass'), ver = p.type === 'password'; p.type = ver ? 'text' : 'password'; this.setAttribute('aria-pressed', String(ver)); this.setAttribute('aria-label', ver ? 'Ocultar senha' : 'Mostrar senha'); });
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

  /* o cartão muda de altura junto com o conteúdo (senha → código → QR Code, avisos), sem salto, seja qual for o motivo da mudança */
  (function () {
    var c = $('lgCartao'), mostrada = 0, an = null; if (!window.ResizeObserver || !c.animate) return;
    var ro = new ResizeObserver(function () {
      var a = an ? c.offsetHeight : mostrada; if (an) { an.oncancel = an.onfinish = null; an.cancel(); an = null; c.style.overflow = ''; }
      var d = c.offsetHeight; mostrada = d;
      if (!a || !d || Math.abs(a - d) < 2 || calmo() || $('login').getAttribute('data-etapa') !== 'acesso' || larg !== c.offsetWidth) { larg = c.offsetWidth; return; }
      c.style.overflow = 'hidden'; an = c.animate([{ height: a + 'px' }, { height: d + 'px' }], { duration: 260, easing: 'cubic-bezier(.3, 0, .2, 1)' });
      an.onfinish = an.oncancel = function () { an = null; c.style.overflow = ''; };
    }), larg = c.offsetWidth;
    ro.observe($('loginForm')); ro.observe($('mfaForm'));
  })();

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
      + '<a href="#/agenda" class="m-only">' + ic('cal') + 'Agenda</a><a href="#/ponto/hoje" class="m-only">' + ic('clock') + 'Ponto e horas</a><a href="#/produtividade" class="m-only">' + ic('gauge') + 'Produtividade</a><a href="#/crm" class="m-only">' + ic('target') + 'CRM</a><a href="#/estrategia" class="m-only">' + ic('rota') + 'Planejamento estratégico</a><a href="#/recursos" class="m-only">' + ic('grid') + 'Central de Recursos</a>'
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
