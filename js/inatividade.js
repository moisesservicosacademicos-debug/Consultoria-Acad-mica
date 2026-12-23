/* Encerramento automático da sessão por inatividade.
   - Limite padrão: 2 horas. Atualizações automáticas da base (a cada 30 s) e renovação do acesso não contam.
   - Conta como uso: clique, toque, tecla, rolagem e movimento real do mouse (tremidas pequenas não contam).
   - Um minuto antes do limite aparece um aviso com contagem regressiva e o botão "Continuar conectado".
   - Vale para todas as abas abertas no mesmo navegador: usar uma mantém as outras ativas, e sair de uma
     encerra todas.
   - Computador hibernado, aba esquecida em segundo plano ou navegador reaberto no dia seguinte: a conta é
     feita pela hora real do último uso, guardada no aparelho, então a sessão é encerrada assim que a tela volta,
     antes de qualquer dado aparecer. */
'use strict';
(function (CA) {
  var K_LAST = 'ca2_idle_last', K_LOCK = 'ca2_idle_lock', K_MIN = 'ca2_idle_min2'; // chave nova: o limite de 60 min escolhido antes não segura os 120 de agora
  var OPCOES = [15, 30, 60, 120], PADRAO = 120, AVISO_MS = 60 * 1000, GRAVA_MS = 5000;
  var ativo = false, last = 0, gravadoEm = 0, tick = null, aviso = null, mov = 0, mx = null, my = null;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function rotulo(m) { m = m || minutos(); return m === 120 ? '2 horas' : m === 60 ? '1 hora' : m + ' minutos'; }
  function minutos() { var m = parseInt(lsGet(K_MIN), 10); return OPCOES.indexOf(m) >= 0 ? m : PADRAO; }
  function limiteMs() { return minutos() * 60 * 1000; }
  function ultimoGravado() { var v = Number(lsGet(K_LAST)); return isFinite(v) && v > 0 ? v : 0; }
  function ultimoUso() { return Math.max(last, ultimoGravado()); }
  function gravar(agora) { gravadoEm = agora; lsSet(K_LAST, String(agora)); }

  /* Sessão guardada no aparelho já passou do limite? (usado ao abrir o sistema, antes de carregar a base) */
  function expirada() { var u = ultimoGravado(); return !u || Date.now() - u >= limiteMs(); }

  function encerrar(motivo) {
    if (!ativo) return;
    // nunca no meio de uma gravação: espera o banco confirmar e encerra logo em seguida
    if (CA.S && CA.S.busy) { setTimeout(function () { encerrar(motivo); }, 800); return; }
    parar();
    if (motivo !== 'outra-aba') lsSet(K_LOCK, Date.now() + ':' + motivo);
    var msg = motivo === 'outra-aba' ? 'A sessão foi encerrada em outra aba deste navegador. Entre novamente para continuar.'
      : 'Por segurança, a sessão foi encerrada depois de ' + rotulo() + ' sem uso. Entre novamente para continuar.';
    if (CA.encerrarSessao) CA.encerrarSessao(msg);
  }

  function uso(e) {
    if (!ativo || (e && e.isTrusted === false)) return; // evento criado por código não é uso
    if (aviso && !aviso.hidden && e && e.target && e.target.nodeType === 1 && aviso.contains(e.target)) return; // os botões do aviso decidem
    var agora = Date.now();
    if (e && e.type === 'pointermove') {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      if (mx !== null) mov += Math.abs(e.clientX - mx) + Math.abs(e.clientY - my);
      mx = e.clientX; my = e.clientY;
      if (mov < 24) return; // tremida do mouse ou da mesa não mantém a sessão aberta
      mov = 0;
    }
    // voltou depois do limite (computador acordando, aba reaberta): encerra em vez de renovar
    if (agora - ultimoUso() >= limiteMs()) { encerrar('inatividade'); return; }
    if (aviso && !aviso.hidden && e && e.type === 'pointermove') return; // com o aviso na tela, só clique ou tecla confirmam
    last = agora;
    if (aviso && !aviso.hidden) fecharAviso();
    if (agora - gravadoEm >= GRAVA_MS) gravar(agora);
  }

  function conferir() {
    if (!ativo) return;
    var resta = limiteMs() - (Date.now() - ultimoUso());
    if (resta <= 0) { encerrar('inatividade'); return; }
    if (resta <= AVISO_MS) mostrarAviso(resta); else if (aviso && !aviso.hidden) fecharAviso();
  }

  /* ---------- Aviso com contagem regressiva ---------- */
  function montarAviso() {
    if (aviso) return aviso;
    aviso = document.createElement('div');
    aviso.id = 'idleWarn'; aviso.className = 'idle-warn'; aviso.hidden = true;
    aviso.setAttribute('role', 'alertdialog'); aviso.setAttribute('aria-live', 'assertive'); aviso.setAttribute('aria-labelledby', 'idleT');
    aviso.innerHTML = '<div class="iw-c"><span class="iw-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span>'
      + '<div class="iw-t"><b id="idleT">Você ainda está aí?</b><span>Por segurança, a sessão será encerrada em <b class="num" id="idleS">1:00</b> por falta de uso.</span></div>'
      + '<div class="iw-a"><button type="button" class="btn sm" data-iw="sair">Sair agora</button><button type="button" class="btn primary sm" data-iw="ficar">Continuar conectado</button></div></div>';
    aviso.addEventListener('click', function (e) {
      var b = e.target.closest('[data-iw]'); if (!b) return;
      e.stopPropagation();
      if (b.getAttribute('data-iw') === 'sair') { if (CA.sairDaConta) CA.sairDaConta(); return; }
      continuar();
    });
    document.body.appendChild(aviso);
    return aviso;
  }
  function mostrarAviso(resta) {
    var a = montarAviso(), s = Math.max(0, Math.ceil(resta / 1000)), txt = Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
    var el = a.querySelector('#idleS'); if (el.textContent !== txt) el.textContent = txt;
    if (a.hidden) { a.hidden = false; try { a.querySelector('[data-iw="ficar"]').focus({ preventScroll: true }); } catch (e) {} }
  }
  function fecharAviso() { if (aviso && !aviso.hidden) aviso.hidden = true; }
  function continuar() {
    if (!ativo) return;
    var agora = Date.now();
    if (agora - ultimoUso() >= limiteMs()) { encerrar('inatividade'); return; }
    last = agora; gravar(agora); fecharAviso();
  }

  /* ---------- Ligar / desligar ---------- */
  function iniciar() {
    var agora = Date.now();
    ativo = true; last = agora; mov = 0; mx = my = null; gravar(agora);
    clearInterval(tick); tick = setInterval(conferir, 1000);
  }
  function parar() { ativo = false; clearInterval(tick); tick = null; fecharAviso(); }

  // Esc com o aviso na tela = "continuar"; não chega a fechar o formulário que estiver aberto por baixo
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && aviso && !aviso.hidden) { e.stopImmediatePropagation(); e.preventDefault(); continuar(); } }, true);
  // rolagem não entra na conta: a tela também rola sozinha ao redesenhar; roda do mouse, toque e teclas sim
  ['pointerdown', 'keydown', 'wheel', 'touchstart', 'pointermove'].forEach(function (t) {
    window.addEventListener(t, uso, { passive: true, capture: true });
  });
  // tela voltou (computador acordou, aba reaberta): confere a hora real antes de qualquer outra coisa
  var voltar = function () { if (document.visibilityState !== 'hidden') conferir(); };
  document.addEventListener('visibilitychange', voltar, true);
  window.addEventListener('focus', voltar, true);
  window.addEventListener('pageshow', voltar, true);
  // outras abas do mesmo navegador
  window.addEventListener('storage', function (e) {
    if (e.key === K_LAST) { var v = Number(e.newValue); if (v > last) { last = v; if (aviso && !aviso.hidden) fecharAviso(); } }
    else if (e.key === K_LOCK && e.newValue && ativo) encerrar('outra-aba');
  });

  CA.idle = {
    iniciar: iniciar, parar: parar, marcar: function () { gravar(Date.now()); }, // senha aceita: conta como uso já na tela do segundo fator
    expirada: expirada, minutos: minutos, rotulo: rotulo, opcoes: OPCOES,
    avisarSaida: function () { lsSet(K_LOCK, Date.now() + ':sair'); },
    definirMinutos: function (m) { if (OPCOES.indexOf(m) >= 0) { lsSet(K_MIN, String(m)); if (ativo) { last = Date.now(); gravar(last); fecharAviso(); } } }
  };
})(window.CA);
