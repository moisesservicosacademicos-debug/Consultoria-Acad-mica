/* Tela "Sem conexão" (servida pelo service worker quando a abertura do sistema falha por falta de rede).
   Causa do defeito antigo: o botão era um link para "/#/painel". Como esta tela já está no endereço "/",
   o navegador tratava o clique como troca de âncora na mesma página e não pedia nada à rede: a tela ficava parada.
   Agora o botão confere a rede de verdade e, só com resposta do servidor, recarrega o endereço atual.
   O retorno da internet também é detectado sozinho (evento "online", volta para a tela e novas tentativas espaçadas). */
(function () {
  'use strict';
  var btn = document.getElementById('tentar'), rot = document.getElementById('rot'), gira = btn.querySelector('.gira'), st = document.getElementById('st');
  var testando = false, recarregando = false, timer = null, espera = 4000;
  var MAX_ESPERA = 30000, LIMITE_MS = 8000;
  /* trava contra laço: se a página já recarregou 3 vezes no último minuto e caiu aqui de novo
     (servidor responde mas a abertura falha), as tentativas automáticas passam a ser de 30 em 30 s */
  var RL = 'ca_offline_recargas', recargas = [];
  try { recargas = JSON.parse(sessionStorage.getItem(RL) || '[]').filter(function (t) { return Date.now() - t < 60000; }); } catch (e) {}
  if (recargas.length >= 3) espera = MAX_ESPERA;

  function estado(ocupado, msg) {
    btn.setAttribute('aria-busy', ocupado ? 'true' : 'false');
    btn.disabled = ocupado;
    gira.hidden = !ocupado;
    rot.textContent = ocupado ? 'Verificando conexão…' : 'Tentar de novo';
    if (msg != null) st.textContent = msg;
  }

  /* Pede ao servidor um arquivo pequeno que o service worker nunca guarda (passa direto para a rede).
     "navigator.onLine" sozinho não basta: o aparelho pode estar num Wi-Fi sem internet. */
  function servidorResponde() {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, LIMITE_MS) : null;
    return fetch('/manifest.webmanifest?conexao=' + Date.now(), { cache: 'no-store', credentials: 'same-origin', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(t); return r.ok; }, function () { clearTimeout(t); return false; });
  }

  function agendar() {
    clearTimeout(timer);
    if (recarregando || document.visibilityState === 'hidden') return; // em segundo plano não gasta bateria; volta ao abrir
    timer = setTimeout(function () { verificar(false); }, espera);
    espera = Math.min(MAX_ESPERA, espera * 2);
  }

  function verificar(peloBotao) {
    if (testando || recarregando) return;
    clearTimeout(timer);
    testando = true;
    estado(true, peloBotao ? '' : null);
    servidorResponde().then(function (ok) {
      testando = false;
      if (ok) {
        // conexão de volta: abre o sistema de novo no mesmo endereço (a sessão fica salva no aparelho)
        recarregando = true;
        try { recargas.push(Date.now()); sessionStorage.setItem(RL, JSON.stringify(recargas.slice(-5))); } catch (e) {}
        estado(true, 'Conexão restabelecida. Abrindo o sistema…');
        location.reload();
        return;
      }
      estado(false, peloBotao ? 'Ainda sem conexão. Vamos tentar de novo sozinhos assim que a internet voltar.' : null);
      agendar();
    });
  }

  btn.addEventListener('click', function () { verificar(true); }); // o clique sempre confere na hora, mesmo com a trava
  window.addEventListener('online', function () { espera = 4000; verificar(false); });
  window.addEventListener('offline', function () { clearTimeout(timer); if (!recarregando) estado(false, ''); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') verificar(false); else clearTimeout(timer); });
  // voltar para esta tela pelo histórico (página guardada na memória) também confere a rede
  window.addEventListener('pageshow', function (e) { if (e.persisted) { recarregando = false; verificar(false); } });

  agendar();
})();
