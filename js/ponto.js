/* Ponto e Horas: bater ponto, pausar, trocar serviço/atividade, encerrar, corrigir e lançar horários esquecidos,
   fechamento do mês e horas na ficha de cada trabalho.
   - O ponto vive no servidor (esquema "ponto"), separado do login: o bloqueio por inatividade fecha a tela,
     mas não encerra o ponto. Ao entrar de novo, em qualquer aparelho, a mesma sessão aparece.
   - A tela só mostra um comando como salvo depois que o servidor confirma. Sem conexão, o comando fica
     pendente e pode ser repetido com o mesmo identificador (o servidor nunca grava duas vezes).
   - Serviços e tipos vêm da base oficial (CA.M()): o que for lançado no portal aparece aqui sozinho.
   - Cálculos: js/ponto-motor.js (o mesmo usado nos testes). */
'use strict';
(function (CA) {
  var esc = CA.esc, ic = CA.icon, $ = CA.$, P = window.PONTO;

  CA.ICONS.clock = '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>';
  CA.ICONS.swap = '<path d="M4 8h13l-3-3M20 16H7l3 3"/>';
  CA.ICONS.stop = '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>';
  CA.ICONS.tag = '<path d="M3 12V4h8l9 9-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>';
  var ip = CA.AREAS.map(function (a) { return a.id; }).indexOf('produtividade'), ia = CA.AREAS.map(function (a) { return a.id; }).indexOf('agenda');
  if (!CA.AREAS.some(function (a) { return a.id === 'ponto'; })) CA.AREAS.splice((ip >= 0 ? ip : ia) + 1, 0, { id: 'ponto', label: 'Ponto e horas', icon: 'clock', subs: [['hoje', 'Ponto de hoje'], ['registros', 'Registros'], ['fechamento', 'Horas e valores']] });

  /* ---------- Estado ---------- */
  var K_PEND = 'ca2_ponto_pend', K_DISP = 'ca2_ponto_dispensa';
  var PT = CA.PontoEstado = { dados: null, carregando: false, erro: '', semModulo: false, offset: 0, em: 0, pend: null, enviando: false, falhou: false, aberto: false };
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function agora() { return new Date(Date.now() + PT.offset); }
  function agoraISO() { return agora().toISOString(); }
  function uid() { return CA.S.user && CA.S.user.id; }
  function hojeBR() { return P.diaBR(agora()); }

  PT.limpar = function () { // sessão encerrada (Sair ou inatividade): nada do ponto fica na tela; o ponto segue no servidor
    PT.dados = null; PT.erro = ''; PT.em = 0; PT.pend = null; PT.enviando = false; PT.falhou = false; PT.aberto = false; PT.carregando = false;
    var d = $('ptDock'); if (d) { d.hidden = true; d.innerHTML = ''; d._h = null; }
    var p = $('ptPill'); if (p) { p.hidden = true; p.innerHTML = ''; p._h = null; } // esquece o último texto: ao entrar de novo o botão é reescrito
    document.body.classList.remove('pnt-on');
  };

  /* ---------- Servidor ---------- */
  function semFuncao(e) { return e && (e.code === 'PGRST202' || /could not find the function|ponto_dados|schema cache/i.test(e.message || '')); }
  function falhaRede(e) { return !e || e.code === 'SESSION' || (!e.code && /fetch|network|load failed|abort|timeout|conex|internet/i.test(String(e.message || ''))); }
  function aplicar(r) {
    if (!r || !r.jornadas) return;
    PT.dados = r; PT.em = Date.now(); PT.erro = ''; PT.semModulo = false;
    var srv = Date.parse(r.agora); if (isFinite(srv)) PT.offset = srv - Date.now();
  }
  function carregar(forcar) {
    if (PT.carregando) return PT.p || Promise.resolve();
    if (!CA.api || !CA.api.rpc || !CA.S.user) return Promise.resolve();
    if (!forcar && PT.dados && Date.now() - PT.em < 20000) return Promise.resolve();
    PT.carregando = true;
    var quem = uid();
    return PT.p = CA.api.rpc('ponto_dados', {}).then(function (r) {
      if (quem !== uid()) return; // a sessão mudou enquanto o pedido estava no ar
      aplicar(r);
      if (!PT.pend) { // comando que não foi confirmado antes de a tela fechar (bloqueio, aba fechada)
        try { var p = JSON.parse(lsGet(K_PEND) || 'null'); if (p && p.user === quem) { PT.pend = p; PT.falhou = true; } } catch (e) {}
      }
    }, function (e) {
      if (semFuncao(e)) PT.semModulo = true; else PT.erro = CA.errMsg(e);
    }).then(function () { PT.carregando = false; atualizarTudo(); });
  }
  CA.carregarPonto = carregar;

  var OKMSG = { iniciar: 'Ponto iniciado às ', pausar: 'Pausa iniciada às ', retomar: 'Trabalho retomado às ', trocar: 'Troca registrada às ', encerrar: 'Ponto encerrado às ', classificar: 'Classificação salva.', conferir: 'Horário confirmado. O ponto entra no fechamento.' };
  function cmd(acao, dados, extra) {
    if (PT.enviando) { CA.toast('Aguarde a confirmação do comando anterior.', true); return Promise.resolve(false); }
    if (PT.pend && PT.falhou) { CA.toast('Há um comando ainda não confirmado. Toque em "Tentar de novo" antes de continuar.', true); atualizar(); return Promise.resolve(false); }
    PT.pend = Object.assign({ id: 'pnt-' + Date.now().toString(36) + '-' + CA.rnd(10), acao: acao, dados: Object.assign({ em: agoraISO() }, dados || {}), user: uid() }, extra || {});
    lsSet(K_PEND, JSON.stringify(PT.pend));
    return enviar();
  }
  function enviar() {
    var c = PT.pend; if (!c) return Promise.resolve(false);
    PT.enviando = true; PT.falhou = false; atualizarTudo();
    var fn = c.fn || 'ponto_comando', args = c.fn ? c.args : { p_id: c.id, p_acao: c.acao, p_dados: c.dados };
    return CA.api.rpc(fn, args).then(function (r) {
      lsSet(K_PEND, null);
      if (c.user !== uid()) return true; // a sessão foi bloqueada enquanto o pedido estava no ar: o servidor já gravou; nada vai para a tela
      PT.pend = null; aplicar(r);
      if (r && r.aviso === 'ja_aberta') CA.toast('Já havia um ponto aberto (em outra aba ou aparelho). Esta é a sessão em andamento.');
      else if (r && r.aviso === 'ja_pausado') CA.toast('O ponto já estava em pausa.');
      else if (r && r.aviso === 'ja_trabalhando') CA.toast('O ponto já estava em andamento.');
      else if (c.msg) CA.toast(c.msg);
      else if (OKMSG[c.acao]) {
        var h = c.dados && (c.dados.fim || c.dados.em);
        var extra = c.acao === 'encerrar' && r && r.jornadas ? (function () { var j = r.jornadas.filter(function (x) { return x.id === c.jid; })[0]; return j ? ' · ' + P.dur(P.totalJornada(j, agora()).trabalho) + ' líquidas' : ''; })() : '';
        CA.toast(OKMSG[c.acao] + (/às $/.test(OKMSG[c.acao]) && h ? P.horaBR(h) + '.' : '') + extra);
      }
      return true;
    }, function (e) {
      if (c.user !== uid()) return false;
      if (falhaRede(e)) { PT.falhou = true; return false; }
      PT.pend = null; lsSet(K_PEND, null);
      CA.toast(CA.errMsg(e), true);
      carregar(true);
      return false;
    }).then(function (ok) { PT.enviando = false; atualizarTudo(); return ok; });
  }
  function descartar() { PT.pend = null; PT.falhou = false; lsSet(K_PEND, null); carregar(true); }

  /* ---------- Leituras ---------- */
  function aberta() { return PT.dados && PT.dados.aberta || null; }
  function pendOf(j) { return P.pendencia(j, agora()); }
  function classTxt(b) {
    if (!b) return '';
    var s = b.vinculo ? P.nomeTrabalho(b) : '', a = b.atividade ? P.nomeAtividade(b) : '';
    if (!s && !a) return 'Sem classificação';
    return [s || 'Serviço a definir', a || 'atividade a definir'].join(' · ');
  }
  function dataCurta(t) { return CA.dshort(P.diaBR(t)).replace(' ', '/'); }
  var DSEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  function diaSemana(dia) { return DSEM[new Date(Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8, 10))).getUTCDay()]; }

  /* ---------- Controles (barra do celular, quadro do computador e tela "Ponto de hoje") ---------- */
  function controles(j, grande) {
    var b = P.blocoAtual(j), pausa = b && b.tipo === 'pausa', pend = pendOf(j);
    var bt = function (k, label, icon, cls, extra) { return '<button type="button" class="pnt-b ' + (cls || '') + '" data-pt="' + k + '"' + (extra || '') + (PT.enviando ? ' disabled' : '') + '>' + ic(icon) + '<span>' + label + '</span></button>'; };
    if (pend) return '<div class="pnt-acts">' + bt('encerrarReal', 'Informar quando parei', 'stop', 'warn') + '</div>';
    return '<div class="pnt-acts' + (grande ? ' lg' : '') + '">' + (pausa ? bt('retomar', 'Retomar', 'play', 'go') : bt('pausar', 'Pausar', 'pause'))
      + bt('trocarServ', 'Trocar', 'swap', '', pausa ? ' disabled title="Retome antes de trocar"' : '')
      + bt('encerrar', 'Encerrar', 'stop', 'end') + '</div>';
  }
  function statusSessao(j, grande) {
    var b = P.blocoAtual(j), pausa = b && b.tipo === 'pausa', tot = P.totalJornada(j, agora()), pend = pendOf(j), ult = P.ultimoTrabalho(j);
    var desde = P.diaBR(j.inicio) === hojeBR() ? 'desde ' + P.horaBR(j.inicio) : 'desde ' + dataCurta(j.inicio) + ' às ' + P.horaBR(j.inicio);
    var cls = pend ? 'alerta' : pausa ? 'pausa' : 'on';
    var linha2 = pend ? 'Ponto aberto ' + desde + '. Confirme o horário real: a madrugada não entra sozinha no fechamento.'
      : pausa ? 'Em pausa há <b class="pnt-live" data-pt-desde="' + esc(b.inicio) + '">' + P.dur(agora() - new Date(b.inicio)) + '</b> · ' + esc(classTxt(ult))
      : esc(classTxt(ult));
    var semCl = !pend && ult && P.semClass(ult);
    return '<div class="pnt-st ' + cls + (grande ? ' lg' : '') + '"><span class="pnt-dot" aria-hidden="true"></span><div class="pnt-st-t">'
      + '<div class="pnt-st-l"><b class="pnt-live num" data-pt-total="1">' + P.dur(tot.trabalho) + '</b><span>' + (pend ? 'pendente' : pausa ? 'trabalhadas · em pausa' : 'trabalhadas ' + desde) + '</span></div>'
      + '<small>' + linha2 + (semCl ? ' <button type="button" class="pnt-link" data-pt="classificar" data-bloco="' + esc(ult.id) + '">Classificar</button>' : '') + '</small></div></div>';
  }
  function avisoPendente() {
    var c = PT.pend; if (!c) return '';
    var nome = { iniciar: 'Bater ponto', pausar: 'Pausar', retomar: 'Retomar', trocar: 'Trocar', encerrar: 'Encerrar', classificar: 'Classificar', conferir: 'Confirmar horário', salvar: 'Salvar correção', excluir: 'Excluir ponto' }[c.acao] || 'Comando';
    if (PT.enviando) return '<div class="pnt-pend busy"><span class="pnt-spin" aria-hidden="true"></span><span>Salvando “' + nome + '”… aguardando a confirmação do servidor.</span></div>';
    if (!PT.falhou) return '';
    return '<div class="pnt-pend" role="alert"><span><b>“' + nome + '” ainda não foi confirmado' + (c.dados && c.dados.em ? ' (tocado às ' + P.horaBR(c.dados.em) + ')' : '') + '.</b> Confira a internet e tente de novo; não há risco de gravar duas vezes.</span>'
      + '<span class="pnt-pend-a"><button type="button" class="btn sm primary" data-pt="retry">Tentar de novo</button><button type="button" class="btn-ghost sm" data-pt="descartar">Descartar</button></span></div>';
  }

  /* Barra (celular) / quadro (computador) */
  function dispensadoHoje() { return lsGet(K_DISP) === hojeBR(); }
  function htmlDock() {
    var R = CA.S.route, j = aberta(), painel = R.area === 'painel';
    if (!PT.dados) return '';
    var pend = avisoPendente();
    /* Celular (v4.18.1): registrado o ponto, nada dele fica num cartão na tela principal. A confirmação é o aviso breve
       (some sozinho) e o andamento fica no botão compacto do topo, que abre o "Ponto de hoje" com todos os controles.
       Aqui embaixo só aparece o que pede ação: um comando que o servidor não confirmou, um ponto esquecido aberto
       desde outro dia, a pergunta do dia ou o botão de bater ponto. "Salvando…" não vira cartão: aparecer e sumir em meio segundo só mexeria na tela. */
    if (mq.matches) {
      if (PT.pend && PT.falhou) return '<div class="pnt-card">' + pend + '</div>';
      // ponto esquecido aberto desde outro dia: pede o horário real, então continua aqui até ser resolvido
      if (j && pendOf(j)) return '<div class="pnt-card sess">' + statusSessao(j) + controles(j) + '</div>';
      if (j) return '';
      pend = '';
      // a pergunta "Vai começar a trabalhar agora?" é para o começo do dia: com um ponto já feito hoje, não volta
      if (painel && !dispensadoHoje() && (PT.dados.jornadas || []).some(function (x) { return P.diaBR(x.inicio) === hojeBR(); }))
        return '<button type="button" class="pnt-fab" data-pt="bater" aria-label="Bater ponto">' + ic('clock') + '<span>Bater ponto</span></button>';
    }
    if (j) return '<div class="pnt-card sess">' + pend + statusSessao(j) + controles(j) + '<a class="pnt-more" href="#/ponto/hoje">Ver o ponto de hoje' + ic('chev') + '</a></div>';
    if (pend) return '<div class="pnt-card">' + pend + '</div>';
    if (painel && !dispensadoHoje()) return '<div class="pnt-card ask" role="dialog" aria-label="Bater ponto"><div class="pnt-ask"><span class="pnt-ask-i">' + ic('clock') + '</span><b>Vai começar a trabalhar agora?</b></div>'
      + '<div class="pnt-ask-a"><button type="button" class="btn primary" data-pt="bater">' + ic('play') + 'Bater ponto</button><button type="button" class="btn-ghost" data-pt="dispensar">Agora não</button></div></div>';
    if (PT.aberto) return '<div class="pnt-card"><div class="pnt-ask"><span class="pnt-ask-i">' + ic('clock') + '</span><b>Nenhum ponto aberto</b></div><div class="pnt-ask-a"><button type="button" class="btn primary" data-pt="bater">' + ic('play') + 'Bater ponto</button><a class="btn-ghost" href="#/ponto/hoje">Ponto de hoje</a></div></div>';
    return mq.matches ? '<button type="button" class="pnt-fab" data-pt="bater" aria-label="Bater ponto">' + ic('clock') + '<span>Bater ponto</span></button>' : '';
  }
  function htmlPill() {
    var j = aberta();
    if (!j) return ic('clock') + '<span>Bater ponto</span>';
    var b = P.blocoAtual(j), pausa = b && b.tipo === 'pausa', pend = pendOf(j);
    return '<span class="pnt-dot ' + (pend ? 'alerta' : pausa ? 'pausa' : 'on') + '"></span><b class="pnt-live num" data-pt-total="1">' + P.dur(P.totalJornada(j, agora()).trabalho) + '</b><span>' + (pend ? 'pendente' : pausa ? 'em pausa' : 'trabalhando') + '</span>';
  }
  var mq = window.matchMedia ? window.matchMedia('(max-width: 1000px)') : { matches: false }; // até 1000 px: barra fixa no canto inferior
  function atualizar() {
    var dock = $('ptDock'), pill = $('ptPill');
    if (!dock) return;
    var on = !!(CA.S.data && CA.S.user && PT.dados && !PT.semModulo);
    var naTela = CA.S.route && CA.S.route.area === 'ponto' && (!CA.S.route.sub || CA.S.route.sub === 'hoje'); // só a tela de hoje já tem o botão grande
    // computador: o quadro só aparece com a pergunta do dia (painel), um comando pendente ou quando aberto pelo botão do topo
    var j = aberta(), painel = CA.S.route && CA.S.route.area === 'painel';
    var desk = !mq.matches, mostrar = on && !naTela && (mq.matches ? true : (PT.aberto || (!j && painel && !dispensadoHoje()) || (PT.pend && (PT.falhou || PT.enviando))));
    var h = mostrar ? htmlDock() : '';
    if (dock._h !== h || (h && !dock.firstChild)) { dock.innerHTML = h; dock._h = h; }
    dock.hidden = !h;
    dock.classList.toggle('desk', desk);
    dock.classList.toggle('so-fab', /^<button[^>]*class="pnt-fab"/.test(h)); // só o botão redondo: a área fixa encolhe junto
    document.body.classList.toggle('pnt-on', !!h && mq.matches);
    if (pill) {
      var ph = CA.S.data && CA.S.user && !PT.semModulo ? htmlPill() : '';
      if (pill._h !== ph || (ph && !pill.firstChild)) { pill.innerHTML = ph; pill._h = ph; }
      pill.hidden = !ph;
      pill.setAttribute('aria-expanded', String(!!PT.aberto && !!h));
      var rot = !j ? 'Bater ponto' : 'Ponto ' + (pendOf(j) ? 'pendente' : (P.blocoAtual(j) || {}).tipo === 'pausa' ? 'em pausa' : 'em andamento') + ' · ' + P.dur(P.totalJornada(j, agora()).trabalho) + ' trabalhadas';
      if (pill.title !== rot) { pill.title = rot; pill.setAttribute('aria-label', rot); }
      pill.classList.toggle('on', !!j);
    }
  }
  /* dados do ponto mudaram: barra + tela do ponto (a tela nunca é redesenhada por baixo de um formulário aberto) */
  function atualizarTudo() {
    atualizar();
    if (CA.S.data && CA.S.route && CA.S.route.area === 'ponto') (CA.renderQuiet || CA.render)();
  }
  CA.pontoAtualizar = atualizarTudo;
  if (mq.addEventListener) mq.addEventListener('change', atualizar);

  /* relógio: só troca os números (sem redesenhar a tela) */
  setInterval(function () {
    if (!PT.dados || document.visibilityState === 'hidden') return;
    var j = aberta(), tot = j ? P.dur(P.totalJornada(j, agora()).trabalho) : null;
    document.querySelectorAll('[data-pt-total]').forEach(function (el) { if (tot && el.textContent !== tot) el.textContent = tot; });
    document.querySelectorAll('[data-pt-desde]').forEach(function (el) { var v = P.dur(agora() - new Date(el.getAttribute('data-pt-desde'))); if (el.textContent !== v) el.textContent = v; });
    document.querySelectorAll('[data-pt-jtot]').forEach(function (el) {
      var jj = (PT.dados.jornadas || []).filter(function (x) { return x.id === el.getAttribute('data-pt-jtot'); })[0];
      if (jj) { var v = P.dur(P.totalJornada(jj, agora()).trabalho); if (el.textContent !== v) el.textContent = v; }
    });
  }, 15000);
  // outro aparelho pode ter mudado o ponto: confere a cada minuto e ao voltar para a aba
  setInterval(function () { if (CA.S.user && document.visibilityState === 'visible' && !PT.enviando) carregar(true); }, 60000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && CA.S.user) carregar(true); });
  window.addEventListener('online', function () { if (PT.pend && PT.falhou && !PT.enviando) enviar(); });

  /* depois de cada desenho da tela: carrega o ponto (uma vez por sessão) e acerta a barra */
  var render0 = CA.render;
  CA.render = function () {
    var r = render0.apply(this, arguments);
    if (CA.S.data && CA.S.user && !PT.dados && !PT.carregando && !PT.semModulo && !PT.erro) carregar(true);
    atualizar();
    return r;
  };

  /* ---------- Escolha do trabalho ----------
     Mostra só o que está aguardando conclusão: serviços em andamento, prazos avulsos e agendamentos em aberto.
     Serviços entregues aparecem apenas quando a atividade é "Ajuste após entrega". */
  function quando(dias, d) {
    if (dias == null) return { t: 'sem prazo', c: '' };
    if (dias < 0) return { t: (-dias) + (dias === -1 ? ' dia de atraso' : ' dias de atraso'), c: 'bad' };
    if (dias === 0) return { t: 'vence hoje', c: 'warn' };
    if (dias === 1) return { t: 'vence amanhã', c: 'warn' };
    return { t: 'prazo ' + CA.dshort(d).replace(' ', '/'), c: '' };
  }
  function horasPorChave() {
    var h = {};
    (PT.dados && PT.dados.jornadas || []).forEach(function (jn) {
      if (pendOf(jn)) return;
      (jn.blocos || []).forEach(function (b) {
        if (b.tipo !== 'trabalho' || !b.vinculo) return;
        var k = b.vinculo === 'servico' ? 's:' + b.ref_uid : b.vinculo === 'outro' ? 'o:' + b.outro_desc : null;
        if (k) h[k] = (h[k] || 0) + ((b.fim ? new Date(b.fim) : agora()) - new Date(b.inicio));
      });
    });
    return h;
  }
  function opcoesServico() {
    var M = CA.M(), it = [], H = horasPorChave();
    M.prazos.forEach(function (p) {
      if (p.kind === 'sv') { var s = p.s; it.push({ k: 's:' + s.uid, v: { vinculo: 'servico', ref_uid: s.uid }, grupo: 'andamento', nome: s.servico, quem: s.nome, cod: s.sid, q: quando(s.dias, s.prazo), d: s.prazo || '', ms: H['s:' + s.uid] || 0 }); }
      else { var desc = ('Prazo: ' + p.titulo + (p.nome ? ' · ' + p.nome : '')).slice(0, 200); it.push({ k: 'g:' + p.x.uid, v: { vinculo: 'outro', desc: desc }, grupo: 'agenda', nome: p.titulo, quem: p.nome, cod: 'prazo', q: quando(p.dias, p.prazo), d: p.prazo || '', ms: H['o:' + desc] || 0 }); }
    });
    M.schedules.filter(function (x) { return x.open; }).forEach(function (x) {
      var t = x.desc || x.tipo || 'Compromisso', desc = ('Agendamento: ' + t + (x.nome ? ' · ' + x.nome : '')).slice(0, 200);
      it.push({ k: 'g:' + x.uid, v: { vinculo: 'outro', desc: desc }, grupo: 'agenda', nome: t, quem: x.nome, cod: x.tipo || 'agendamento', q: quando(x.dias, x.data), d: x.data || '', ms: H['o:' + desc] || 0 });
    });
    it.sort(function (a, b) { return (a.d || '9999').localeCompare(b.d || '9999'); });
    M.services.filter(function (s) { return s.done && s.ent !== 'Cancelado'; }).sort(function (a, b) { return String(b.entregue || '').localeCompare(String(a.entregue || '')); }).forEach(function (s) {
      it.push({ k: 's:' + s.uid, v: { vinculo: 'servico', ref_uid: s.uid }, grupo: 'entregue', nome: s.servico, quem: s.nome, cod: s.sid, q: { t: 'entregue' + (s.entregue ? ' em ' + CA.dshort(s.entregue).replace(' ', '/') : ''), c: '' }, ms: H['s:' + s.uid] || 0 });
    });
    return it;
  }
  function chaveDe(b, OPS) {
    if (!b || !b.vinculo) return '';
    if (b.vinculo === 'servico') return 's:' + b.ref_uid;
    if (b.vinculo === 'tipo') return 'c:' + b.ref_uid;
    if (b.vinculo === 'outro') { var o = (OPS || []).filter(function (x) { return x.v && x.v.vinculo === 'outro' && x.v.desc === b.outro_desc; })[0]; return o ? o.k : 'o:' + (b.outro_desc || ''); }
    return b.vinculo;
  }
  var ATV_UI = [['portais', 'Conferência de portais'], ['whatsapp', 'Atendimento pelo WhatsApp'], ['revisao', 'Revisão'], ['ajustes', 'Ajuste após entrega']];
  /* Formulário de classificação.
     o: { titulo, sub, atual (bloco), base (bloco gravado), botoes: [{id,label,cls}], rotulo(escolheu) -> texto do botão principal, aoConfirmar(id, escolha, mudou) }
     Escolher um trabalho já significa "execução"; escolher só uma atividade registra o tempo sem serviço específico. */
  function formClassif(o) {
    var atual = o.atual || {}, base = ('base' in o ? o.base : atual) || {}, OPS = opcoesServico(), q = '';
    var sel = { k: atual.vinculo && atual.vinculo !== 'sem' ? chaveDe(atual, OPS) : '', a: atual.atividade && atual.atividade !== 'execucao' ? atual.atividade : '' };
    // registro antigo (tipo do catálogo, "outro" ou item apagado): continua aparecendo como foi gravado
    if (sel.k && !OPS.some(function (x) { return x.k === sel.k; })) OPS.unshift({ k: sel.k, v: null, grupo: 'antigo', nome: atual.vinculo === 'outro' ? atual.outro_desc : atual.ref_nome || 'Item anterior', quem: atual.cliente_nome || '', cod: 'como foi registrado', q: { t: '', c: '' }, ms: 0 });
    var chipsLista = ATV_UI.concat(sel.a && !ATV_UI.some(function (a) { return a[0] === sel.a; }) ? [[sel.a, sel.a === 'outro' ? 'Outro: ' + (atual.atividade_desc || '') : P.ATV[sel.a] || sel.a]] : []);
    function efetivo() {
      var a = sel.a || (sel.k ? 'execucao' : '');
      return { a: a, k: sel.k || (a ? 'sem' : '') };
    }
    function item(x) {
      return '<button type="button" class="pnt-opt' + (sel.k === x.k ? ' on' : '') + '" data-k="' + esc(x.k) + '" role="radio" aria-checked="' + (sel.k === x.k) + '"><span class="pnt-opt-m"><b>' + esc(x.nome) + '</b><small>' + esc([x.quem, x.cod].filter(Boolean).join(' · ')) + '</small></span>'
        + '<span class="pnt-opt-d"><em class="' + x.q.c + '">' + esc(x.q.t) + '</em>' + (x.ms ? '<small>' + P.dur(x.ms) + ' já registradas</small>' : '') + '</span></button>';
    }
    function lista() {
      var nq = CA.normS(q).trim(), match = function (x) { return !nq || CA.normS(x.nome + ' ' + x.quem + ' ' + x.cod).indexOf(nq) >= 0; };
      var g = function (nome, xs) { return xs.length ? '<div class="pnt-og">' + nome + '</div>' + xs.map(item).join('') : ''; };
      var antigo = OPS.filter(function (x) { return x.grupo === 'antigo'; });
      var ent = OPS.filter(function (x) { return x.grupo === 'entregue'; });
      if (sel.a === 'ajustes') {
        var xs = ent.filter(match), vis = nq ? xs.slice(0, 30) : xs.slice(0, 8);
        ent.forEach(function (x) { if (x.k === sel.k && vis.indexOf(x) < 0) vis.unshift(x); });
        return g('Qual trabalho entregue vai ajustar?', antigo.concat(vis)) || '<p class="pnt-vazio">Nenhum trabalho entregue encontrado.</p>';
      }
      var html = g('Serviços em andamento', OPS.filter(function (x) { return x.grupo === 'andamento' && match(x); }))
        + g('Agendamentos e prazos em aberto', OPS.filter(function (x) { return x.grupo === 'agenda' && match(x); }))
        + g('Escolhido', antigo.concat(ent.filter(function (x) { return x.k === sel.k; })));
      if (o.antigas && nq) html += g('Já entregues (para horas feitas antes da entrega)', ent.filter(function (x) { return match(x) && x.k !== sel.k; }).slice(0, 20));
      return html || '<p class="pnt-vazio">' + (nq ? 'Nada encontrado para “' + esc(q) + '”.' : 'Nenhum trabalho em aberto agora. Escolha uma atividade abaixo.') + '</p>';
    }
    function chips() {
      return chipsLista.map(function (a) { return '<button type="button" class="pnt-chip' + (sel.a === a[0] ? ' on' : '') + '" data-a="' + a[0] + '" aria-pressed="' + (sel.a === a[0]) + '">' + esc(a[1]) + '</button>'; }).join('');
    }
    function resumo() {
      var e = efetivo();
      if (!e.k) return 'Nada escolhido ainda. Você pode começar assim e classificar depois.';
      var x = OPS.filter(function (y) { return y.k === sel.k; })[0], nomeA = chipsLista.concat([['execucao', 'Execução']]).filter(function (a) { return a[0] === e.a; })[0];
      return 'Vai registrar: <b>' + esc(x ? x.nome + (x.quem ? ' · ' + x.quem : '') : 'sem serviço específico') + '</b>' + (nomeA ? ' (' + esc(nomeA[1].toLowerCase()) + ')' : '');
    }
    var busca = function () { return o.antigas || sel.a === 'ajustes' || OPS.filter(function (x) { return x.grupo === 'andamento' || x.grupo === 'agenda'; }).length > 5; };
    var body = '<div class="pnt-f">'
      + '<div class="pnt-fs"><input id="ptQ" type="search" placeholder="Pesquisar aluno ou serviço…" aria-label="Pesquisar" autocomplete="off"' + (busca() ? '' : ' hidden') + '>'
      + '<div class="pnt-ol" id="ptOl" role="radiogroup" aria-label="Trabalho">' + lista() + '</div></div>'
      + '<div class="pnt-fs"><label>Outra atividade <small>(opcional)</small></label><div class="pnt-chips" id="ptCh" role="group" aria-label="Atividade">' + chips() + '</div></div>'
      + '<p class="pnt-sel" id="ptSel" aria-live="polite">' + resumo() + '</p><p class="form-err" role="alert" hidden></p></div>';
    CA.modal({
      title: o.titulo, sub: o.sub, body: body, foot: o.botoes, onClose: o.onClose,
      mount: function (m) {
        var ol = m.querySelector('#ptOl'), qi = m.querySelector('#ptQ');
        function pintar() {
          ol.innerHTML = lista(); m.querySelector('#ptCh').innerHTML = chips(); m.querySelector('#ptSel').innerHTML = resumo(); qi.hidden = !busca();
          if (o.rotulo) m.querySelector('#ptOk').textContent = o.rotulo(!!efetivo().k);
        }
        pintar();
        var t; qi.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { q = qi.value; ol.innerHTML = lista(); }, 120); });
        ol.addEventListener('click', function (e) {
          var b = e.target.closest('.pnt-opt'); if (!b) return;
          var k = b.getAttribute('data-k'), topo = ol.scrollTop; sel.k = sel.k === k ? '' : k; pintar(); ol.scrollTop = topo;
        });
        m.querySelector('#ptCh').addEventListener('click', function (e) {
          var b = e.target.closest('.pnt-chip'); if (!b) return;
          var a = b.getAttribute('data-a'), antes = sel.a; sel.a = sel.a === a ? '' : a;
          // trocar entre "em aberto" e "entregues" desfaz a escolha da outra lista
          var x = OPS.filter(function (y) { return y.k === sel.k; })[0];
          if (x && (antes === 'ajustes') !== (sel.a === 'ajustes') && x.grupo !== 'antigo') sel.k = '';
          q = ''; qi.value = ''; pintar();
        });
        o.botoes.forEach(function (bt) {
          m.querySelector('#' + bt.id).onclick = function () {
            if (bt.cancelar) { CA.closeModal(); return; }
            var e = efetivo(), op = OPS.filter(function (x) { return x.k === sel.k; })[0];
            var servico = sel.k ? (op && op.v) : e.k === 'sem' ? { vinculo: 'sem' } : null;
            var desc = e.a === 'outro' ? (atual.atividade_desc || base.atividade_desc || '') : '';
            var escolha = { servico: servico, atividade: e.a ? { codigo: e.a, desc: desc } : null };
            var mudou = { servico: e.k !== chaveDe(base, OPS), atividade: e.a !== (base.atividade || '') };
            if (sel.k && !servico) mudou.servico = false; // item antigo mantido como estava
            o.aoConfirmar(bt.id, bt.ignorar ? { servico: null, atividade: null } : escolha, mudou, m);
          };
        });
      }
    });
  }
  function soMudou(escolha, mudou) {
    var d = {};
    if (mudou.servico) d.servico = escolha.servico;
    if (mudou.atividade) d.atividade = escolha.atividade;
    return d;
  }

  /* ---------- Ações ---------- */
  function bater(pre) {
    if (aberta()) { PT.aberto = true; atualizar(); CA.toast('Já existe um ponto aberto.'); return; }
    if (PT.enviando) { CA.toast('Aguarde a confirmação do comando anterior.', true); return; }
    if (PT.pend && PT.falhou) { PT.aberto = true; atualizar(); CA.toast('Há um comando ainda não confirmado. Toque em "Tentar de novo" antes.', true); return; }
    formClassif({
      titulo: 'Bater ponto', sub: 'Escolha no que vai trabalhar e toque em começar.', atual: pre || null, base: null,
      botoes: [{ id: 'ptOk', label: 'Começar sem classificar', cls: 'primary' }],
      rotulo: function (escolheu) { return escolheu ? 'Começar' : 'Começar sem classificar'; },
      aoConfirmar: function (id, e) {
        var d = { em: agoraISO() };
        CA.closeModal();
        if (e.servico) d.servico = e.servico;
        if (e.atividade) d.atividade = e.atividade;
        cmd('iniciar', d);
      }
    });
  }
  function trocar(pre) {
    var j = aberta(); if (!j) return;
    var b = P.blocoAtual(j); if (!b || b.tipo !== 'trabalho') { CA.toast('Retome o ponto antes de trocar.', true); return; }
    formClassif({
      titulo: 'Trocar', sub: 'O trecho atual termina e o próximo começa no mesmo instante, sem encerrar o ponto.',
      atual: Object.assign({}, b, pre || {}), base: b,
      botoes: [{ id: 'ptNo', label: 'Cancelar', cancelar: true }, { id: 'ptOk', label: 'Trocar agora', cls: 'primary' }],
      aoConfirmar: function (id, e, mudou) {
        var em = agoraISO();
        var d = soMudou(e, mudou);
        if (!Object.keys(d).length) { CA.closeModal(); CA.toast('Nada mudou: o ponto segue como estava.'); return; }
        CA.closeModal(); d.em = em; cmd('trocar', d);
      }
    });
  }
  function classificar(blocoId) {
    var b = null; (PT.dados.jornadas || []).forEach(function (j) { (j.blocos || []).forEach(function (x) { if (x.id === blocoId) b = x; }); });
    if (!b) return;
    formClassif({
      antigas: true, titulo: 'Classificar trecho', sub: P.horaBR(b.inicio) + (b.fim ? '–' + P.horaBR(b.fim) : ' (em andamento)') + ' de ' + dataCurta(b.inicio), atual: b,
      botoes: [{ id: 'ptNo', label: 'Cancelar', cancelar: true }, { id: 'ptOk', label: 'Salvar', cls: 'primary' }],
      aoConfirmar: function (id, e, mudou) {
        var d = soMudou(e, mudou);
        CA.closeModal();
        if (!Object.keys(d).length) return;
        d.bloco_id = blocoId; cmd('classificar', d);
      }
    });
  }
  function encerrar() {
    var j = aberta(); if (!j) return;
    if (pendOf(j)) { encerrarReal(); return; }
    var em = agoraISO(), tot = P.totalJornada(j, agora());
    CA.confirm('Encerrar o ponto?', 'Neste ponto até agora: <b>' + P.dur(tot.trabalho) + '</b> trabalhadas' + (tot.pausa ? ' e ' + P.dur(tot.pausa) + ' de pausa' : '') + '.<br>O ponto será encerrado às <b>' + P.horaBR(em) + '</b>.', 'Encerrar').then(function (ok) {
      if (!ok) return;
      cmd('encerrar', { em: em }, { jid: j.id });
    });
  }
  /* ponto esquecido aberto (virou o dia): pede o horário real */
  function encerrarReal() {
    var j = aberta(); if (!j) return;
    var b = P.blocoAtual(j);
    var sug = new Date(P.deLocal(P.paraLocal(b.inicio).slice(0, 11) + '18:00')), ini = new Date(b.inicio);
    if (sug <= ini) sug = new Date(ini.getTime() + 3600000);
    if (sug > agora()) sug = agora();
    CA.modal({
      title: 'Quando você parou de trabalhar?', sub: 'Ponto aberto desde ' + dataCurta(j.inicio) + ' às ' + P.horaBR(j.inicio) + '.',
      body: '<div class="review">O período só entra no fechamento depois que você confirmar o horário real. A madrugada não é contada sozinha.</div>'
        + '<div class="form-grid" style="margin-top:14px"><div class="field full"><label for="ptFimR">Parei de trabalhar em</label><input id="ptFimR" type="datetime-local" value="' + esc(P.paraLocal(sug)) + '" min="' + esc(P.paraLocal(b.inicio)) + '" max="' + esc(P.paraLocal(agora())) + '"><small>O último trecho começou em ' + dataCurta(b.inicio) + ' às ' + P.horaBR(b.inicio) + '. Para ajustar trechos anteriores, use a correção do ponto.</small></div></div><p class="form-err" role="alert" hidden></p>',
      foot: [{ label: 'Corrigir trechos', id: 'ptEd' }, { label: 'Trabalhei até agora', id: 'ptAg' }, { label: 'Encerrar nesse horário', cls: 'primary', id: 'ptOk' }],
      mount: function (m) {
        m.querySelector('#ptEd').onclick = function () { CA.closeModal(); editor(j.id); };
        m.querySelector('#ptAg').onclick = function () { var f = agoraISO(); CA.closeModal(); cmd('encerrar', { em: f, fim: f }, { jid: j.id }); };
        m.querySelector('#ptOk').onclick = function () {
          var f = P.deLocal(m.querySelector('#ptFimR').value), er = m.querySelector('.form-err');
          if (!f) { er.textContent = 'Informe a data e a hora.'; er.hidden = false; return; }
          if (new Date(f) <= new Date(b.inicio)) { er.textContent = 'O horário precisa ser depois do início do último trecho (' + dataCurta(b.inicio) + ' ' + P.horaBR(b.inicio) + ').'; er.hidden = false; return; }
          if (new Date(f) > agora()) { er.textContent = 'O horário não pode ficar no futuro.'; er.hidden = false; return; }
          CA.closeModal(); cmd('encerrar', { fim: f }, { jid: j.id });
        };
      }
    });
  }
  function conferir(jid) {
    var j = (PT.dados.jornadas || []).filter(function (x) { return x.id === jid; })[0]; if (!j) return;
    CA.confirm('Confirmar o horário?', 'Ponto de ' + dataCurta(j.inicio) + ' ' + P.horaBR(j.inicio) + ' até ' + dataCurta(j.fim) + ' ' + P.horaBR(j.fim) + ': <b>' + P.dur(P.totalJornada(j, agora()).trabalho) + '</b> trabalhadas.<br>Confirme só se você trabalhou de verdade nesse período; se não, corrija os horários.', 'Está certo').then(function (ok) {
      if (ok) cmd('conferir', { jornada_id: jid });
    });
  }

  /* ---------- Correção e lançamento manual ---------- */
  function editor(jid, preset) {
    var j = jid ? (PT.dados.jornadas || []).filter(function (x) { return x.id === jid; })[0] : null;
    if (jid && !j) { CA.toast('Ponto não encontrado. Atualize a tela.', true); return; }
    var emAndamento = j && j.fim == null, pend = j && pendOf(j);
    var hoje = hojeBR(), base = P.deLocal(hoje + 'T09:00');
    var linhas = preset || (j ? j.blocos.map(function (b) { return { id: b.id, tipo: b.tipo, ini: P.paraLocal(b.inicio), fim: b.fim ? P.paraLocal(b.fim) : '', orig: b, cls: null }; })
      : [{ tipo: 'trabalho', ini: P.paraLocal(base), fim: P.paraLocal(new Date(new Date(base).getTime() + 3600000)), orig: null, cls: null }]);
    function dados() {
      return linhas.map(function (l) {
        var o = { tipo: l.tipo, inicio: P.deLocal(l.ini), fim: l.fim ? P.deLocal(l.fim) : null };
        if (l.tipo === 'trabalho') {
          if (l.orig && l.orig.tipo === 'trabalho') { o.copiar_de = l.orig.id; if (l.cls) Object.assign(o, l.cls); }
          else if (l.cls) Object.assign(o, l.cls);
        }
        return o;
      });
    }
    function rotulo(l) {
      if (l.tipo !== 'trabalho') return '';
      var b = Object.assign({}, l.orig && l.orig.tipo === 'trabalho' ? l.orig : {}, l.clsTxt || {});
      return classTxt(b);
    }
    function linhaHTML(l, i) {
      var ultima = i === linhas.length - 1;
      return '<div class="pnt-er" data-i="' + i + '"><div class="pnt-er-h"><div class="seg pnt-er-t" role="group" aria-label="Tipo do trecho"><button type="button" data-t="trabalho" aria-pressed="' + (l.tipo === 'trabalho') + '">Trabalho</button><button type="button" data-t="pausa" aria-pressed="' + (l.tipo === 'pausa') + '">Pausa</button></div>'
        + (linhas.length > 1 ? '<button type="button" class="btn-ghost sm danger" data-rm aria-label="Remover trecho">' + ic('x') + '</button>' : '') + '</div>'
        + '<div class="pnt-er-g"><div class="field"><label>Início</label><input type="datetime-local" data-f="ini" value="' + esc(l.ini) + '"></div>'
        + '<div class="field"><label>Fim</label><input type="datetime-local" data-f="fim" value="' + esc(l.fim) + '"' + (emAndamento && ultima ? ' placeholder="em andamento"' : '') + '>' + (emAndamento && ultima ? '<small>Vazio = trecho em andamento.</small>' : '') + '</div></div>'
        + (l.tipo === 'trabalho' ? '<button type="button" class="pnt-er-cl" data-cl>' + ic('tag') + '<span>' + esc(rotulo(l)) + '</span>' + ic('chev') + '</button>' : '') + '</div>';
    }
    function resumo(m) {
      var d = dados(), probs = [], tot = 0, pau = 0, ag = agora();
      d.forEach(function (b, i) {
        if (!b.inicio) { probs.push('Trecho ' + (i + 1) + ': informe o início.'); return; }
        if (!b.fim && !(emAndamento && i === d.length - 1)) { probs.push('Trecho ' + (i + 1) + ': informe o fim.'); return; }
        var a = new Date(b.inicio), f = b.fim ? new Date(b.fim) : ag;
        if (a > ag) probs.push('Trecho ' + (i + 1) + ': começa no futuro.');
        if (b.fim && f > ag) probs.push('Trecho ' + (i + 1) + ': termina no futuro.');
        if (!(f > a)) { probs.push('Trecho ' + (i + 1) + ': o fim precisa ser depois do início.'); return; }
        if (b.tipo === 'trabalho') tot += f - a; else pau += f - a;
      });
      if (!d.some(function (b) { return b.tipo === 'trabalho'; })) probs.push('Inclua pelo menos um trecho de trabalho.');
      var sob = probs.length ? [] : P.sobreposicoes(d, PT.dados.jornadas, j && j.id, ag);
      sob.forEach(function (s) {
        if (s.tipo === 'interna') probs.push('Os trechos ' + (Math.min(s.i, s.j) + 1) + ' e ' + (Math.max(s.i, s.j) + 1) + ' se sobrepõem.');
        else probs.push('Sobrepõe o ponto de ' + dataCurta(s.jornada.inicio) + ' (' + P.horaBR(s.jornada.inicio) + '–' + (s.jornada.fim ? P.horaBR(s.jornada.fim) : 'em andamento') + '). Ajuste para não contar minutos em dobro.');
      });
      m.querySelector('#ptRes').innerHTML = '<span><b class="num">' + P.dur(tot) + '</b> líquidas</span><span><b class="num">' + P.dur(pau) + '</b> de pausa</span>';
      var w = m.querySelector('#ptWarn');
      w.innerHTML = probs.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join(''); w.hidden = !probs.length;
      m.querySelector('#ptOk').disabled = !!probs.length;
      return probs;
    }
    function desenhar(m) { m.querySelector('#ptRows').innerHTML = linhas.map(linhaHTML).join(''); resumo(m); }
    var titulo = !j ? 'Lançar horário esquecido' : emAndamento ? 'Corrigir o ponto em andamento' : 'Corrigir ponto de ' + dataCurta(j.inicio);
    var foot = (j && !emAndamento ? [{ label: 'Excluir', id: 'ptDel', cls: 'danger-ghost' }] : []).concat(pend === 'encerrada_outro_dia' ? [{ label: 'O horário está certo', id: 'ptConf' }] : []).concat([{ label: 'Cancelar', id: 'ptNo' }, { label: 'Salvar', cls: 'primary', id: 'ptOk' }]);
    CA.modal({
      title: titulo, sub: j ? (j.origem === 'manual' ? 'Lançamento manual' : 'Ponto batido') + ' · horários de Brasília' : 'Informe os trechos trabalhados e as pausas. Horários de Brasília.',
      body: (pend ? '<div class="note">Este ponto passou da meia-noite e está fora do fechamento até você confirmar ou corrigir o horário real.</div>' : '')
        + '<div class="pnt-rows" id="ptRows"></div>'
        + '<div class="pnt-er-add"><button type="button" class="btn-ghost sm" data-add="trabalho">' + ic('plus') + 'Trecho de trabalho</button><button type="button" class="btn-ghost sm" data-add="pausa">' + ic('plus') + 'Pausa</button></div>'
        + '<div class="pnt-res" id="ptRes"></div><ul class="pnt-warn" id="ptWarn" role="alert" hidden></ul><p class="form-err" role="alert" hidden></p>',
      foot: foot,
      mount: function (m) {
        desenhar(m);
        var rows = m.querySelector('#ptRows');
        rows.addEventListener('input', function (e) {
          var el = e.target.closest('[data-f]'); if (!el) return;
          var i = +el.closest('.pnt-er').getAttribute('data-i'); linhas[i][el.getAttribute('data-f')] = el.value; resumo(m);
        });
        rows.addEventListener('click', function (e) {
          var er = e.target.closest('.pnt-er'); if (!er) return;
          var i = +er.getAttribute('data-i'), l = linhas[i];
          var t = e.target.closest('[data-t]');
          if (t) { l.tipo = t.getAttribute('data-t'); desenhar(m); return; }
          if (e.target.closest('[data-rm]')) { linhas.splice(i, 1); desenhar(m); return; }
          if (e.target.closest('[data-cl]')) {
            var estado = Object.assign({}, l.orig && l.orig.tipo === 'trabalho' ? l.orig : {}, l.clsTxt || {});
            var guardado = linhas, voltou = false;
            var voltar = function () { if (voltou) return; voltou = true; editor(jid, guardado); };
            // a classificação abre por cima do editor; ao voltar (Usar, Voltar, X ou Esc) o editor reabre com tudo o que foi digitado
            formClassif({
              antigas: true, titulo: 'Classificar trecho ' + (i + 1), atual: estado,
              botoes: [{ id: 'ptNo2', label: 'Voltar', ignorar: true }, { id: 'ptOk2', label: 'Usar', cls: 'primary' }],
              onClose: function () { setTimeout(voltar, 0); },
              aoConfirmar: function (id, esc_, mudou) {
                if (id === 'ptOk2') {
                  var L = guardado[i], ch = soMudou(esc_, mudou), txt = {};
                  L.cls = Object.assign({}, L.cls || {}, ch);
                  if (mudou.servico) Object.assign(txt, nomesDe(esc_.servico));
                  if (mudou.atividade) { txt.atividade = esc_.atividade ? esc_.atividade.codigo : null; txt.atividade_desc = esc_.atividade ? esc_.atividade.desc : null; }
                  L.clsTxt = Object.assign({}, L.clsTxt || {}, txt);
                }
                voltar();
              }
            });
          }
        });
        m.querySelector('.pnt-er-add').addEventListener('click', function (e) {
          var b = e.target.closest('[data-add]'); if (!b) return;
          var ult = linhas[linhas.length - 1], ini = ult && ult.fim ? ult.fim : P.paraLocal(agora());
          var fimD = new Date(new Date(P.deLocal(ini)).getTime() + (b.getAttribute('data-add') === 'pausa' ? 15 : 30) * 60000);
          if (fimD > agora()) fimD = agora();
          linhas.push({ tipo: b.getAttribute('data-add'), ini: ini, fim: P.paraLocal(fimD), orig: null, cls: null });
          desenhar(m);
        });
        m.querySelector('#ptNo').onclick = CA.closeModal;
        if (m.querySelector('#ptConf')) m.querySelector('#ptConf').onclick = function () { CA.closeModal(); cmd('conferir', { jornada_id: j.id }); };
        if (m.querySelector('#ptDel')) m.querySelector('#ptDel').onclick = function () {
          CA.confirm('Excluir este ponto?', 'O registro de ' + dataCurta(j.inicio) + ' sai dos relatórios (fica guardado no histórico de correções).', 'Excluir', true).then(function (ok) {
            if (!ok) return;
            PT.pend = { id: 'pnt-' + Date.now().toString(36) + '-' + CA.rnd(10), acao: 'excluir', fn: 'ponto_excluir', args: null, user: uid(), msg: 'Ponto excluído.' };
            PT.pend.args = { p_id: PT.pend.id, p_jornada: j.id }; lsSet(K_PEND, JSON.stringify(PT.pend)); enviar();
          });
        };
        m.querySelector('#ptOk').onclick = function () {
          var btn = this, er = m.querySelector('.form-err');
          if (resumo(m).length) return;
          var payload = { blocos: dados() }; if (j) payload.id = j.id;
          var id = 'pnt-' + Date.now().toString(36) + '-' + CA.rnd(10);
          btn.disabled = true; btn.textContent = 'Conferindo…'; er.hidden = true;
          // aviso de sobreposição conferido no servidor antes de gravar
          CA.api.rpc('ponto_salvar', { p_id: id, p_jornada: payload, p_verificar: true }).then(function (r) {
            if (r && r.conflitos && r.conflitos.length) {
              var c = r.conflitos[0];
              throw new Error('Sobrepõe o ponto de ' + dataCurta(c.inicio) + ' (' + P.horaBR(c.inicio) + '–' + (c.fim ? P.horaBR(c.fim) : 'em andamento') + '). Ajuste os horários para não contar minutos em dobro.');
            }
            btn.textContent = 'Gravando…';
            PT.pend = { id: id, acao: 'salvar', fn: 'ponto_salvar', args: { p_id: id, p_jornada: payload, p_verificar: false }, user: uid(), msg: j ? 'Correção salva.' : 'Horário lançado.' };
            lsSet(K_PEND, JSON.stringify(PT.pend));
            CA.closeModal();
            return enviar();
          }).catch(function (e) {
            if (!m.isConnected) return;
            er.textContent = CA.errMsg(e); er.hidden = false; btn.disabled = false; btn.textContent = 'Salvar';
          });
        };
      }
    });
  }
  // nomes para mostrar uma classificação recém-escolhida no editor (antes de gravar)
  function nomesDe(s) {
    if (!s) return { vinculo: null };
    if (s.vinculo === 'sem') return { vinculo: 'sem' };
    if (s.vinculo === 'outro') return { vinculo: 'outro', outro_desc: s.desc };
    var M = CA.M();
    if (s.vinculo === 'servico') { var sv = M.svByUid[s.ref_uid]; return sv ? { vinculo: 'servico', ref_uid: sv.uid, ref_nome: sv.servico, cliente_nome: sv.nome, servico_codigo: sv.sid } : { vinculo: 'servico' }; }
    var c = M.catalogAll.filter(function (x) { return x.uid === s.ref_uid; })[0];
    return { vinculo: 'tipo', ref_uid: s.ref_uid, ref_nome: c ? c.nome : 'Tipo' };
  }

  /* começa (ou troca para) um trabalho em aberto com um toque, direto da lista "Trabalhos em aberto" */
  function comecar(k) {
    var x = opcoesServico().filter(function (o) { return o.k === k; })[0]; if (!x) { CA.toast('Este trabalho não está mais em aberto.', true); CA.render(); return; }
    var d = { em: agoraISO(), servico: x.v, atividade: { codigo: 'execucao', desc: '' } };
    var j = aberta();
    if (!j) { cmd('iniciar', d); return; }
    var b = P.blocoAtual(j); if (!b || b.tipo !== 'trabalho') { CA.toast('Retome o ponto antes de trocar.', true); return; }
    if (chaveDe(b, opcoesServico()) === k && b.atividade === 'execucao') { CA.toast('O ponto já está neste trabalho.'); return; }
    cmd('trocar', d);
  }

  /* ---------- Clique em qualquer botão do ponto ---------- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-pt]'); if (!el || el.disabled) return;
    var k = el.getAttribute('data-pt');
    e.preventDefault();
    if (!PT.dados && k !== 'tentarCarregar') { // tocou antes de o ponto carregar: carrega e segue
      carregar(true).then(function () { if (!PT.dados) CA.toast('Não foi possível carregar o ponto. Confira a internet e tente de novo.', true); else if (k === 'bater') bater(); });
      return;
    }
    switch (k) {
      case 'bater': PT.aberto = false; bater(); break;
      case 'dispensar': lsSet(K_DISP, hojeBR()); PT.aberto = false; atualizar(); break;
      case 'pausar': cmd('pausar'); break;
      case 'retomar': cmd('retomar'); break;
      case 'trocarServ': trocar(); break;
      case 'comecar': comecar(el.getAttribute('data-k')); break;
      case 'encerrar': encerrar(); break;
      case 'encerrarReal': encerrarReal(); break;
      case 'classificar': classificar(el.getAttribute('data-bloco')); break;
      case 'retry': if (!PT.enviando) enviar(); break;
      case 'descartar': CA.confirm('Descartar o comando?', 'O comando não confirmado será esquecido neste aparelho. Confira depois se o ponto está como você espera.', 'Descartar').then(function (ok) { if (ok) descartar(); }); break;
      case 'novo': editor(null); break;
      case 'editar': editor(el.getAttribute('data-j')); break;
      case 'conferir': conferir(el.getAttribute('data-j')); break;
      case 'mes': CA.S.ui.ptMes = CA.ymAdd(CA.S.ui.ptMes || hojeBR().slice(0, 7), +el.getAttribute('data-d')); CA.render(); break;
      case 'sv': if (CA.action) CA.action('sv', el); break;
      case 'tentarCarregar': PT.erro = ''; carregar(true); break;
      case 'noTrabalho': {
        var M = CA.M(), s = M.svByUid[el.getAttribute('data-uid')]; if (!s) return;
        var pre = { vinculo: 'servico', ref_uid: s.uid, ref_nome: s.servico, cliente_nome: s.nome, servico_codigo: s.sid, atividade: s.done ? 'ajustes' : 'execucao' };
        CA.closeLayers();
        if (aberta()) trocar(pre); else bater(pre);
        break;
      }
    }
  });
  // botão do topo: no computador abre e fecha o quadro do ponto; no celular (só com ponto aberto) leva ao ponto de hoje
  function montarPill() {
    var top = document.querySelector('.top-actions'); if (!top || $('ptPill')) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'ptPill'; b.className = 'pnt-pill'; b.hidden = true; b.setAttribute('aria-label', 'Ponto'); b.setAttribute('aria-haspopup', 'dialog');
    // ordem fixa do topo: status da base · Bater ponto · Notificações · Lançar · conta
    var notif = document.getElementById('btnNotif');
    if (notif && notif.parentNode === top) top.insertBefore(b, notif); else top.insertBefore(b, top.firstChild);
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      if (mq.matches) { if (location.hash !== '#/ponto/hoje') location.hash = '#/ponto/hoje'; return; } // celular: o botão compacto leva ao ponto de hoje
      // sem ponto aberto, o botão já abre a escolha para bater o ponto (um toque só)
      if (!aberta() && !(PT.pend && (PT.falhou || PT.enviando))) {
        PT.aberto = false; atualizar();
        if (PT.dados) bater(); else carregar(true).then(function () { if (PT.dados) bater(); else CA.toast('Não foi possível carregar o ponto. Confira a internet e tente de novo.', true); });
        return;
      }
      PT.aberto = !PT.aberto; atualizar();
    });
    var d = document.createElement('div'); d.id = 'ptDock'; d.className = 'pnt-dock'; d.hidden = true; d.setAttribute('aria-live', 'polite');
    document.body.appendChild(d);
    document.addEventListener('click', function (e) {
      if (PT.aberto && !mq.matches && !e.target.closest('#ptDock') && !e.target.closest('#ptPill') && !e.target.closest('#modal')) { PT.aberto = false; atualizar(); }
    });
  }
  montarPill();
  window.addEventListener('hashchange', function () { if (PT.aberto) { PT.aberto = false; atualizar(); } });

  /* ---------- Telas ---------- */
  function head(t, sub, acts) { return '<div class="page-head"><div><h1>' + esc(t) + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + '</div>' + (acts ? '<div class="page-actions">' + acts + '</div>' : '') + '</div>'; }
  function estadoTela() {
    if (PT.semModulo) return '<div class="panel"><div class="empty"><b>O módulo de ponto ainda não foi instalado no banco</b>Falta aplicar a migração “Ponto e Horas” no Supabase. Nada foi alterado nos seus registros.</div></div>';
    if (PT.erro && !PT.dados) return '<div class="panel"><div class="empty"><b>Não foi possível carregar o ponto</b>' + esc(PT.erro) + '<div style="margin-top:12px"><button type="button" class="btn sm" data-pt="tentarCarregar">Tentar de novo</button></div></div></div>';
    if (!PT.dados) return '<div class="panel"><div class="empty"><b>Carregando o ponto…</b></div></div>';
    return '';
  }
  function pendenciasHTML() {
    var ps = (PT.dados.jornadas || []).filter(function (j) { return pendOf(j) === 'encerrada_outro_dia'; });
    if (!ps.length) return '';
    return '<section class="panel pnt-pends"><div class="panel-h"><h2>Pontos para confirmar</h2><span class="chip warn">' + ps.length + '</span></div><div class="panel-b"><p class="muted pnt-ps">Estes pontos passaram da meia-noite e estão fora do fechamento até você confirmar ou corrigir o horário real.</p><div class="rows">'
      + ps.map(function (j) {
        return '<div class="row"><div class="main"><b>' + dataCurta(j.inicio) + ' ' + P.horaBR(j.inicio) + ' → ' + dataCurta(j.fim) + ' ' + P.horaBR(j.fim) + '</b><span>' + P.dur(P.totalJornada(j, agora()).trabalho) + ' registradas</span></div>'
          + '<button type="button" class="btn sm" data-pt="editar" data-j="' + esc(j.id) + '">Corrigir</button><button type="button" class="btn sm primary" data-pt="conferir" data-j="' + esc(j.id) + '">Está certo</button></div>';
      }).join('') + '</div></div></section>';
  }
  function trechoRow(b, j) {
    var pausa = b.tipo === 'pausa', fim = b.fim ? P.horaBR(b.fim) : 'agora', m = (b.fim ? new Date(b.fim) : agora()) - new Date(b.inicio);
    return '<div class="row pnt-tr' + (pausa ? ' pausa' : '') + '"><span class="pnt-h num">' + P.horaBR(b.inicio) + '–' + fim + '</span><div class="main"><b>' + (pausa ? 'Pausa' : esc(classTxt(b))) + '</b>'
      + (!pausa && P.semClass(b) ? '<span><button type="button" class="pnt-link" data-pt="classificar" data-bloco="' + esc(b.id) + '">Classificar</button></span>' : (!pausa ? '<span><button type="button" class="pnt-link mute" data-pt="classificar" data-bloco="' + esc(b.id) + '">alterar classificação</button></span>' : ''))
      + '</div><div class="val num' + (pausa ? ' mute' : '') + '"' + (b.fim ? '' : ' data-pt-desde="' + esc(b.inicio) + '"') + '>' + P.dur(m) + '</div></div>';
  }
  function kpi(rot, val, sub, cls) { return '<div class="panel pnt-k' + (cls ? ' ' + cls : '') + '"><span class="pnt-k-l">' + rot + '</span><b class="num pnt-k-v">' + val + '</b><small>' + sub + '</small></div>'; }
  function valorHora(F) { return F.porHora == null ? '—' : '<span class="pv">' + CA.brl(F.porHora) + '</span><small>/h</small>'; }
  CA.VIEWS['ponto/hoje'] = function (M) { return '<div class="pnt-tela">' + telaHoje(M) + '</div>'; };
  function telaHoje(M) {
    var st = estadoTela(); if (st) return head('Ponto de hoje') + st;
    var j = aberta(), hoje = hojeBR(), ag = agora();
    var deHoje = (PT.dados.jornadas || []).filter(function (x) { return P.diaBR(x.inicio) === hoje || (x.fim == null) || (x.fim && P.diaBR(x.fim) === hoje); });
    var ini = P.inicioDiaBR(hoje), dsem = new Date(Date.UTC(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1, +hoje.slice(8, 10))).getUTCDay();
    var seg = ini - ((dsem + 6) % 7) * 86400000;
    var totHoje = P.entre(PT.dados, ini, ini + 86400000, ag), totSem = P.entre(PT.dados, seg, ini + 86400000, ag);
    var ym = hoje.slice(0, 7), F = P.fechamento(PT.dados, ym, M.monthOf(ym).rec, ag);
    var out = head('Ponto de hoje', CA.dbr(hoje) + ' · ' + diaSemana(hoje), '<button type="button" class="btn" data-pt="novo">' + ic('plus') + 'Lançar horário esquecido</button>');
    out += avisoPendente() ? '<div class="pnt-card inline">' + avisoPendente() + '</div>' : '';
    out += pendenciasHTML();
    if (j) {
      out += '<section class="panel pnt-big"><div class="panel-b">' + statusSessao(j, true) + controles(j, true)
        + '<div class="pnt-big-f"><button type="button" class="pnt-link" data-pt="editar" data-j="' + esc(j.id) + '">Corrigir início ou trechos deste ponto</button></div></div></section>';
    } else {
      out += '<section class="panel pnt-big"><div class="panel-b pnt-none"><span class="pnt-ask-i">' + ic('clock') + '</span><div><b>Nenhum ponto aberto</b><small>A contagem começa quando você escolher o trabalho e tocar em começar.</small></div><button type="button" class="btn primary" data-pt="bater"' + (PT.enviando ? ' disabled' : '') + '>' + ic('play') + 'Bater ponto</button></div></section>';
    }
    out += '<div class="pnt-kpis q">' + kpi('Hoje', P.dur(totHoje), 'horas líquidas, sem pausas') + kpi('Esta semana', P.dur(totSem), 'de segunda até hoje')
      + kpi('Este mês', P.dur(F.ms), CA.ymLabel(ym).toLowerCase()) + kpi('Recebido por hora no mês', valorHora(F), F.porHora == null ? 'aparece a partir de 1h registrada no mês' : '<span class="pv">' + CA.brl(F.recebido) + '</span> ÷ ' + P.dur(F.ms)) + '</div>';
    var ops = opcoesServico().filter(function (x) { return x.grupo === 'andamento' || x.grupo === 'agenda'; });
    var atualK = j ? chaveDe(P.ultimoTrabalho(j), ops) : '';
    var trab = ops.length ? '<div class="rows pnt-ab">' + ops.map(function (x) {
      return '<div class="row' + (x.k === atualK ? ' agora' : '') + '"><div class="main"><b>' + esc(x.nome) + '</b><span>' + esc(x.quem) + (x.quem ? ' · ' : '') + '<em class="' + x.q.c + '">' + esc(x.q.t) + '</em></span></div>'
        + '<div class="val num">' + (x.ms ? P.dur(x.ms) : '0min') + '<small>registradas</small></div>'
        + (x.k === atualK ? '<span class="chip info">no ponto</span>' : '<button type="button" class="btn sm" data-pt="comecar" data-k="' + esc(x.k) + '" aria-label="' + (j ? 'Trocar para ' : 'Começar ') + esc(x.nome) + '"' + (PT.enviando ? ' disabled' : '') + '>' + ic('play') + (j ? 'Trocar' : 'Começar') + '</button>') + '</div>';
    }).join('') + '</div>' : '<div class="empty">Nenhum serviço, prazo ou agendamento em aberto.</div>';
    var linhas = [];
    deHoje.slice().reverse().forEach(function (x) {
      linhas.push('<div class="pnt-jh"><span>' + (x.fim == null ? 'Em andamento' : 'Ponto ' + P.horaBR(x.inicio) + '–' + P.horaBR(x.fim)) + (x.origem === 'manual' ? ' · lançado manualmente' : '') + (pendOf(x) ? ' · <em>pendente</em>' : '') + '</span>'
        + '<span><b class="num"' + (x.fim == null ? ' data-pt-jtot="' + esc(x.id) + '"' : '') + '>' + P.dur(P.totalJornada(x, ag).trabalho) + '</b>' + (x.fim != null ? ' <button type="button" class="pnt-link" data-pt="editar" data-j="' + esc(x.id) + '">corrigir</button>' : '') + '</span></div>');
      x.blocos.slice().reverse().forEach(function (b) { linhas.push(trechoRow(b, x)); });
    });
    out += '<div class="pnt-2col"><section class="panel"><div class="panel-h"><h2>Trabalhos em aberto</h2><span class="muted">' + ops.length + '</span></div><div class="panel-b">' + trab + '</div></section>'
      + '<section class="panel"><div class="panel-h"><h2>Trechos de hoje</h2><span class="muted"><b class="num">' + P.dur(totHoje) + '</b> líquidas</span></div><div class="panel-b"><div class="rows pnt-rows-l">'
      + (linhas.length ? linhas.join('') : '<div class="empty">Nenhum trecho registrado hoje.</div>') + '</div></div></section></div>';
    return out;
  }
  function mesUI() { return CA.S.ui.ptMes || hojeBR().slice(0, 7); }
  function navMes(ym) {
    var hoje = hojeBR().slice(0, 7);
    return '<div class="month-nav"><button type="button" data-pt="mes" data-d="-1" aria-label="Mês anterior">' + ic('left') + '</button><span>' + esc(CA.ymLabel(ym)) + '</span><button type="button" data-pt="mes" data-d="1" aria-label="Próximo mês"' + (ym >= hoje ? ' disabled' : '') + '>' + ic('chev') + '</button></div>';
  }
  CA.VIEWS['ponto/registros'] = function () { return '<div class="pnt-tela">' + telaRegistros() + '</div>'; };
  function telaRegistros() {
    var st = estadoTela(); if (st) return head('Registros do ponto') + st;
    var ym = mesUI(), L = P.limitesMes(ym), ag = agora();
    var js = (PT.dados.jornadas || []).filter(function (j) { var a = new Date(j.inicio).getTime(), f = j.fim ? new Date(j.fim).getTime() : ag.getTime(); return a < L.b && f > L.a; })
      .sort(function (a, b) { return String(b.inicio).localeCompare(String(a.inicio)); });
    var F = P.fechamento(PT.dados, ym, 0, ag);
    var out = head('Registros do ponto', 'Toque em um ponto para corrigir horários, pausas ou classificação.', navMes(ym) + '<button type="button" class="btn" data-pt="novo">' + ic('plus') + 'Lançar horário esquecido</button>');
    out += avisoPendente() ? '<div class="pnt-card inline">' + avisoPendente() + '</div>' : '';
    out += pendenciasHTML();
    var porDia = {};
    js.forEach(function (j) { var d = P.diaBR(j.inicio); (porDia[d] || (porDia[d] = [])).push(j); });
    var dias = Object.keys(porDia).sort().reverse();
    out += '<section class="panel"><div class="panel-h"><h2>' + esc(CA.ymLabel(ym)) + '</h2><span class="muted"><b class="num">' + P.dur(F.ms) + '</b> líquidas no fechamento</span></div><div class="panel-b">'
      + (dias.length ? dias.map(function (d) {
        var tot = 0; porDia[d].forEach(function (j) { if (!pendOf(j)) tot += P.totalJornada(j, ag).trabalho; });
        return '<div class="pnt-dia"><div class="pnt-dia-h"><b>' + CA.dshort(d) + '</b><span>' + diaSemana(d) + '</span><span class="num">' + P.dur(tot) + '</span></div><div class="rows">'
          + porDia[d].map(function (j) {
            var t = P.totalJornada(j, ag), pd = pendOf(j), semCl = j.blocos.some(function (b) { return b.tipo === 'trabalho' && P.semClass(b); });
            var resumoCls = []; j.blocos.forEach(function (b) { if (b.tipo === 'trabalho') { var n = classTxt(b); if (resumoCls.indexOf(n) < 0) resumoCls.push(n); } });
            return '<button type="button" class="row pnt-reg" data-pt="editar" data-j="' + esc(j.id) + '"><span class="pnt-h num">' + P.horaBR(j.inicio) + '–' + (j.fim ? (P.diaBR(j.fim) !== P.diaBR(j.inicio) ? dataCurta(j.fim) + ' ' : '') + P.horaBR(j.fim) : 'agora') + '</span>'
              + '<div class="main"><b>' + esc(resumoCls.slice(0, 2).join(' / ') + (resumoCls.length > 2 ? ' +' + (resumoCls.length - 2) : '')) + '</b><span>'
              + (t.pausa ? P.dur(t.pausa) + ' de pausa' : 'sem pausas') + (j.origem === 'manual' ? ' · manual' : '') + (j.atualizada_em && j.origem !== 'manual' && j.conferida_em ? ' · conferido' : '') + '</span></div>'
              + (j.fim == null || pd || semCl ? '<span class="pnt-tags">' + (j.fim == null ? '<span class="chip info">em andamento</span>' : '') + (pd ? '<span class="chip warn">pendente</span>' : '') + (semCl ? '<span class="chip mute">sem classificação</span>' : '') + '</span>' : '')
              + '<span class="val num"' + (j.fim == null ? ' data-pt-jtot="' + esc(j.id) + '"' : '') + '>' + P.dur(t.trabalho) + '</span></button>';
          }).join('') + '</div></div>';
      }).join('') : '<div class="empty"><b>Nenhum ponto neste mês</b>Use “Lançar horário esquecido” para registrar um período trabalhado.</div>')
      + '</div></section>';
    return out;
  };
  CA.VIEWS['ponto/fechamento'] = function (M) { return '<div class="pnt-tela">' + telaFechamento(M) + '</div>'; };
  function telaFechamento(M) {
    var st = estadoTela(); if (st) return head('Horas e valores') + st;
    var ym = mesUI(), ag = agora(), rec = M.monthOf(ym).rec, F = P.fechamento(PT.dados, ym, rec, ag);
    var diasCom = {}; (PT.dados.jornadas || []).forEach(function (j) { if (!pendOf(j)) j.blocos.forEach(function (b) { if (b.tipo === 'trabalho' && P.diaBR(b.inicio).slice(0, 7) === ym) diasCom[P.diaBR(b.inicio)] = 1; }); });
    var nd = Object.keys(diasCom).length;
    var out = head('Horas e valores', 'Fechamento do mês: quanto você trabalhou, em quê e quanto rendeu cada hora.', navMes(ym));
    out += '<div class="pnt-kpis q">' + kpi('Horas líquidas', F.ms ? P.dur(F.ms) : 'sem dados', F.ms ? 'em ' + nd + (nd === 1 ? ' dia' : ' dias') + ' com ponto · média de ' + P.dur(F.ms / nd) + ' por dia' : 'nenhuma hora registrada no mês')
      + kpi('Pausas', P.dur(F.pausasMs), 'não entram nas horas')
      + kpi('Recebido no mês', '<span class="pv">' + CA.brl(rec) + '</span>', 'total do financeiro')
      + kpi('Recebido por hora', valorHora(F), F.porHora == null ? 'aparece a partir de 1h registrada no mês' : 'não é lucro: despesas não são descontadas' + (F.horas < 20 ? '. Com menos de 20h registradas, o valor ainda não é representativo' : ''), 'destaque') + '</div>';
    var alertas = [];
    if (F.nPendentes) alertas.push(F.nPendentes + (F.nPendentes === 1 ? ' ponto pendente fora do total' : ' pontos pendentes fora do total') + ' (' + P.dur(F.pendentes.reduce(function (t, p) { return t + p.ms; }, 0)) + ') · <a href="#/ponto/registros">confirmar ou corrigir</a>');
    if (F.semClassificacaoMs) alertas.push(P.dur(F.semClassificacaoMs) + ' sem classificação completa · <a href="#/ponto/registros">classificar</a>');
    if (alertas.length) out += '<div class="note pnt-al">' + alertas.join('<br>') + '</div>';

    /* uma linha por trabalho: horas do mês, horas desde o início e quanto cada hora rendeu */
    var Mx = CA.M(), cel = function (rot, v) { return '<td data-l="' + rot + '">' + v + '</td>'; };
    var linhas = F.porTrabalho.map(function (x) {
      var sv = x.ref_uid && Mx.svByUid[x.ref_uid], nome = x.chave === '_sem' ? 'Atividades sem serviço específico' : x.nome;
      var recSv = sv ? Mx.paysOf(sv).reduce(function (t, p) { return t + p.valor; }, 0) : 0, T = sv ? P.trabalho(PT.dados, sv.uid, recSv, ag, null) : null;
      return '<tr><th scope="row">' + (sv ? '<button type="button" class="pnt-link" data-pt="sv" data-uid="' + esc(sv.uid) + '">' + esc(sv.servico) + '</button><small>' + esc(sv.nome + ' · ' + sv.sid + (sv.done ? ' · entregue' : ' · em andamento')) + '</small>' : '<span class="pnt-sem">' + esc(nome) + '</span>') + '</th>'
        + cel('No mês', '<b>' + P.dur(x.ms) + '</b>') + cel('Desde o início', T ? P.dur(T.ms) : '—')
        + cel('Contratado', sv ? '<span class="pv">' + CA.brl(sv.total) + '</span>' : '—') + cel('Recebido', sv ? '<span class="pv">' + CA.brl(recSv) + '</span>' : '—')
        + cel('Recebido por hora', T && T.porHora != null ? '<b class="pv">' + CA.brl(T.porHora) + '</b>' : sv ? (recSv > 0 ? 'após 1h' : 'sem recebimento') : '—') + '</tr>';
    }).join('');
    out += '<section class="panel"><div class="panel-h"><h2>Horas e valor por serviço</h2><span class="muted"><b class="num">' + P.dur(F.ms) + '</b> no mês</span></div><div class="panel-b">'
      + (linhas ? '<table class="pnt-tab"><thead><tr><th>Trabalho</th><th>No mês</th><th>Desde o início</th><th>Contratado</th><th>Recebido</th><th>Recebido por hora</th></tr></thead><tbody>' + linhas + '</tbody></table>' : '<div class="empty">Nenhuma hora no mês.</div>') + '</div></section>';

    var barras = function (titulo, L) {
      return '<section class="panel"><div class="panel-h"><h2>' + titulo + '</h2></div><div class="panel-b">' + (L.length ? '<div class="mix-g">' + L.map(function (x) {
        return '<div><span>' + esc(x.nome) + '</span><span class="v num">' + P.dur(x.ms) + ' · ' + Math.round(x.pct * 100) + '%</span><span class="mix"><i style="width:' + Math.max(2, Math.round(x.pct * 100)) + '%;background:var(--pnt)"></i></span></div>';
      }).join('') + '</div>' : '<div class="empty">Nenhuma hora no mês.</div>') + '</div></section>';
    };
    out += '<div class="pnt-2col">' + barras('Por atividade', F.porAtividade) + barras('Por tipo de serviço', F.porTipo) + '</div>';

    out += '<section class="panel"><div class="panel-h"><h2>Como as horas são contadas</h2></div><div class="panel-b"><dl class="pnt-regras">'
      + [['Horas líquidas', 'Só os trechos de trabalho. As pausas ficam registradas, mas não somam.'],
        ['Mês e fuso', 'Cada trecho conta no mês em que foi trabalhado, no horário de Brasília.'],
        ['Passou da meia-noite', 'O ponto fica fora dos totais até você confirmar ou corrigir o horário real.'],
        ['Recebido por hora no mês', 'Tudo o que entrou no financeiro no mês, dividido por todas as horas do mês.'],
        ['Recebido por hora no serviço', 'Tudo o que o serviço já recebeu, dividido por todas as horas dele, de qualquer mês.'],
        ['Valor por hora', 'Só aparece a partir de 1h registrada, para não mostrar números distorcidos.'],
        ['Visões', 'Por serviço, atividade e tipo repartem as mesmas horas. Não some uma com a outra.']]
        .map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>'; }).join('') + '</dl></div></section>';
    return out;
  }

  /* ---------- Ficha do trabalho (horas acumuladas desde o início) ---------- */
  CA.pontoFicha = function (s) {
    if (PT.semModulo) return '';
    var titulo = '<div class="panel-h"><h2>Horas trabalhadas</h2>';
    if (!PT.dados) { if (!PT.carregando) carregar(true); return '<section class="panel pnt-ficha">' + titulo + '</div><div class="panel-b"><p class="muted">Carregando as horas do ponto…</p></div></section>'; }
    var M = CA.M(), recebido = M.paysOf(s).reduce(function (t, p) { return t + p.valor; }, 0);
    var T = P.trabalho(PT.dados, s.uid, recebido, agora(), s.done && s.entregue ? s.entregue : null);
    var out = '<section class="panel pnt-ficha">' + titulo + '<button type="button" class="btn sm" data-pt="noTrabalho" data-uid="' + esc(s.uid) + '">' + ic('clock') + (aberta() ? 'Trocar o ponto para este trabalho' : 'Bater ponto neste trabalho') + '</button></div><div class="panel-b">';
    out += '<dl class="facts"><div><dt>Total acumulado</dt><dd class="num">' + (T.ms ? P.dur(T.ms) : '—') + '</dd></div>'
      + '<div><dt>Recebido por hora neste trabalho</dt><dd class="num pv">' + (T.porHora == null ? (!T.ms ? '—' : recebido > 0 ? 'aparece após 1h' : 'sem recebimento') : CA.brl(T.porHora) + '/h') + '</dd></div>'
      + (T.antesEntregaMs != null && T.depoisEntregaMs ? '<div><dt>Até a entrega</dt><dd class="num">' + P.dur(T.antesEntregaMs) + '</dd></div><div><dt>Ajustes depois da entrega</dt><dd class="num">' + P.dur(T.depoisEntregaMs) + '</dd></div>' : '')
      + '</dl>';
    if (T.pendenteMs) out += '<p class="pnt-dica">+ ' + P.dur(T.pendenteMs) + ' em ponto pendente de confirmação (fora do total).</p>';
    if (T.porHora != null) out += '<p class="pnt-dica">' + CA.brl(recebido) + ' recebidos ÷ ' + P.dur(T.ms) + ' (todas as horas do trabalho, em qualquer mês).</p>';
    out += T.etapas.length ? '<div class="rows">' + T.etapas.map(function (e) {
      return '<div class="row"><span class="pnt-h num">' + CA.dshort(e.dia).replace(' ', '/') + '</span><div class="main"><b>' + esc(e.nome) + '</b></div><div class="val num">' + P.dur(e.ms) + '</div></div>';
    }).join('') + '</div>' : '<div class="empty">Nenhuma hora registrada neste trabalho ainda.</div>';
    return out + '</div></section>';
  };
})(window.CA);
