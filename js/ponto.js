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
  if (!CA.AREAS.some(function (a) { return a.id === 'ponto'; })) CA.AREAS.splice((ip >= 0 ? ip : ia) + 1, 0, { id: 'ponto', label: 'Ponto e horas', icon: 'clock', subs: [['hoje', 'Ponto de hoje'], ['registros', 'Registros'], ['fechamento', 'Fechamento do mês']] });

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
    var p = $('ptPill'); if (p) { p.hidden = true; p.innerHTML = ''; }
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
    if (!CA.api || !CA.api.rpc || !CA.S.user || PT.carregando) return Promise.resolve();
    if (!forcar && PT.dados && Date.now() - PT.em < 20000) return Promise.resolve();
    PT.carregando = true;
    var quem = uid();
    return CA.api.rpc('ponto_dados', {}).then(function (r) {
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
      + bt('trocarServ', grande ? 'Trocar serviço' : 'Serviço', 'swap', '', pausa ? ' disabled title="Retome antes de trocar"' : '')
      + bt('trocarAtv', grande ? 'Trocar atividade' : 'Atividade', 'tag', '', pausa ? ' disabled title="Retome antes de trocar"' : '')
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
    if (j) return '<div class="pnt-card sess">' + pend + statusSessao(j) + controles(j) + '<a class="pnt-more" href="#/ponto/hoje">Ver o ponto de hoje' + ic('chev') + '</a></div>';
    if (pend) return '<div class="pnt-card">' + pend + '</div>';
    if (painel && !dispensadoHoje()) return '<div class="pnt-card ask" role="dialog" aria-label="Bater ponto"><div class="pnt-ask"><span class="pnt-ask-i">' + ic('clock') + '</span><b>Vai começar a trabalhar agora?</b></div>'
      + '<div class="pnt-ask-a"><button type="button" class="btn primary" data-pt="bater">' + ic('play') + 'Bater ponto</button><button type="button" class="btn-ghost" data-pt="dispensar">Agora não</button></div></div>';
    if (PT.aberto) return '<div class="pnt-card"><div class="pnt-ask"><span class="pnt-ask-i">' + ic('clock') + '</span><b>Nenhum ponto aberto</b></div><div class="pnt-ask-a"><button type="button" class="btn primary" data-pt="bater">' + ic('play') + 'Bater ponto</button><a class="btn-ghost" href="#/ponto/hoje">Ponto de hoje</a></div></div>';
    if (painel) return '<button type="button" class="pnt-fab" data-pt="bater" aria-label="Bater ponto">' + ic('clock') + '<span>Bater ponto</span></button>';
    return '';
  }
  function htmlPill() {
    if (!PT.dados) return '';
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
    var naTela = CA.S.route && CA.S.route.area === 'ponto';
    // computador: o quadro só aparece com a pergunta do dia (painel), um comando pendente ou quando aberto pelo botão do topo
    var j = aberta(), painel = CA.S.route && CA.S.route.area === 'painel';
    var desk = !mq.matches, mostrar = on && !naTela && (mq.matches ? true : (PT.aberto || (!j && painel && !dispensadoHoje()) || (PT.pend && (PT.falhou || PT.enviando))));
    var h = mostrar ? htmlDock() : '';
    if (dock._h !== h) { dock.innerHTML = h; dock._h = h; }
    dock.hidden = !h;
    dock.classList.toggle('desk', desk);
    dock.classList.toggle('so-fab', /^<button[^>]*class="pnt-fab"/.test(h)); // só o botão redondo: a área fixa encolhe junto
    document.body.classList.toggle('pnt-on', !!h && mq.matches);
    if (pill) {
      var ph = on ? htmlPill() : '';
      if (pill._h !== ph) { pill.innerHTML = ph; pill._h = ph; }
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

  /* ---------- Seleção de serviço e atividade ---------- */
  function opcoesServico() {
    var M = CA.M(), it = [];
    M.services.forEach(function (s) {
      it.push({ k: 's:' + s.uid, v: { vinculo: 'servico', ref_uid: s.uid }, grupo: s.done ? 'entregue' : 'andamento', nome: s.servico, sub: [s.nome, s.sid, s.done ? (s.ent === 'Cancelado' ? 'cancelado' : 'entregue' + (s.entregue ? ' em ' + CA.dshort(s.entregue).replace(' ', '/') : '')) : (s.prazo ? 'prazo ' + CA.dshort(s.prazo).replace(' ', '/') : 'em produção')].filter(Boolean).join(' · ') });
    });
    M.catalog.filter(function (c) { return c.status === 'Ativo' && c.nome; }).forEach(function (c) {
      it.push({ k: 'c:' + c.uid, v: { vinculo: 'tipo', ref_uid: c.uid }, grupo: 'tipo', nome: c.nome, sub: 'tipo de serviço' + (c.cat ? ' · ' + c.cat : '') });
    });
    return it;
  }
  function chaveDe(b) { return !b || !b.vinculo ? '' : b.vinculo === 'servico' ? 's:' + b.ref_uid : b.vinculo === 'tipo' ? 'c:' + b.ref_uid : b.vinculo; }
  /* Formulário de classificação.
     o: { titulo, sub, atual (bloco), foco: 'servico'|'atividade', botoes: [{id,label,cls}], aoConfirmar(id, escolha, mudou) }
     escolha: { servico: {...}|null, atividade: {...}|null }; mudou: {servico: bool, atividade: bool} */
  function formClassif(o) {
    var atual = o.atual || {}, OPS = opcoesServico();
    var selDe = function (b) { b = b || {}; return { k: chaveDe(b), outro: b.vinculo === 'outro' ? (b.outro_desc || '') : '', a: b.atividade || '', ad: b.atividade_desc || '' }; };
    var sel = selDe(atual), q = '';
    var ini = JSON.stringify(selDe('base' in o ? o.base : atual)); // "mudou" é sempre em relação ao que está gravado
    // trabalho escolhido que não está mais na base (apagado no portal): continua aparecendo com o nome guardado
    if (atual.vinculo === 'servico' || atual.vinculo === 'tipo') { if (!OPS.some(function (x) { return x.k === sel.k; })) OPS.unshift({ k: sel.k, v: null, grupo: 'antigo', nome: atual.ref_nome || 'Item anterior', sub: 'registrado assim no ponto (não está mais na base)' }); }
    function listaServ() {
      var nq = CA.normS(q).trim(), match = function (x) { return !nq || CA.normS(x.nome + ' ' + x.sub).indexOf(nq) >= 0; };
      var item = function (x) { return '<button type="button" class="pnt-opt' + (sel.k === x.k ? ' on' : '') + '" data-k="' + esc(x.k) + '" role="radio" aria-checked="' + (sel.k === x.k) + '"><b>' + esc(x.nome) + '</b><small>' + esc(x.sub) + '</small></button>'; };
      var g = function (nome, xs) { return xs.length ? '<div class="pnt-og">' + nome + '</div>' + xs.map(item).join('') : ''; };
      var cur = OPS.filter(function (x) { return x.k === sel.k; });
      var and = OPS.filter(function (x) { return x.grupo === 'andamento' && match(x); }), tip = OPS.filter(function (x) { return x.grupo === 'tipo' && match(x); });
      var ent = nq ? OPS.filter(function (x) { return (x.grupo === 'entregue' || x.grupo === 'antigo') && match(x); }).slice(0, 30) : cur.filter(function (x) { return x.grupo === 'entregue' || x.grupo === 'antigo'; });
      var fixo = [{ k: 'sem', nome: 'Sem vínculo', sub: 'tempo que não é de um serviço' }, { k: 'outro', nome: 'Outro…', sub: 'descrever livremente, sem cadastrar no catálogo' }].filter(match);
      var html = g('Trabalhos em andamento', and) + g('Tipos de serviço do catálogo', tip) + g(nq ? 'Trabalhos entregues' : 'Escolhido', ent) + g('Outras opções', fixo);
      return (html || '<p class="pnt-vazio">Nada encontrado para “' + esc(q) + '”.</p>') + (!nq ? '<p class="pnt-dica">Para registrar ajustes em um trabalho já entregue, pesquise pelo nome do aluno ou do serviço.</p>' : '');
    }
    function chips() {
      return P.ATIVIDADES.map(function (a) { return '<button type="button" class="pnt-chip' + (sel.a === a[0] ? ' on' : '') + '" data-a="' + a[0] + '" role="radio" aria-checked="' + (sel.a === a[0]) + '">' + esc(a[1]) + '</button>'; }).join('');
    }
    var body = '<div class="pnt-f">'
      + '<div class="pnt-fs' + (o.foco === 'atividade' ? ' dim' : '') + '"><label for="ptQ">Serviço <small>(a que o tempo se refere)</small></label>'
      + '<input id="ptQ" type="search" placeholder="Pesquisar aluno, serviço ou código…" autocomplete="off">'
      + '<div class="pnt-ol" id="ptOl" role="radiogroup" aria-label="Serviço">' + listaServ() + '</div>'
      + '<div class="field" id="ptOutroW"' + (sel.k === 'outro' ? '' : ' hidden') + '><label for="ptOutro">Descreva o “Outro”</label><input id="ptOutro" type="text" maxlength="200" value="' + esc(sel.outro) + '"></div></div>'
      + '<div class="pnt-fs"><label>Atividade <small>(o que você está fazendo)</small></label><div class="pnt-chips" id="ptCh" role="radiogroup" aria-label="Atividade">' + chips() + '</div>'
      + '<div class="field" id="ptAtvW"' + (sel.a === 'outro' ? '' : ' hidden') + '><label for="ptAtv">Descreva a atividade</label><input id="ptAtv" type="text" maxlength="200" value="' + esc(sel.ad) + '"></div>'
      + '<p class="pnt-dica">WhatsApp conta só o tempo ativo de atendimento, não o tempo esperando resposta.</p></div>'
      + '<p class="form-err" role="alert" hidden></p></div>';
    CA.modal({
      title: o.titulo, sub: o.sub, body: body, foot: o.botoes, onClose: o.onClose,
      mount: function (m) {
        var ol = m.querySelector('#ptOl');
        var qi = m.querySelector('#ptQ');
        if (o.foco === 'atividade') { try { m.querySelector('#ptCh .pnt-chip.on, #ptCh .pnt-chip').focus({ preventScroll: true }); } catch (e) {} }
        var t; qi.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { q = qi.value; ol.innerHTML = listaServ(); }, 120); });
        ol.addEventListener('click', function (e) {
          var b = e.target.closest('.pnt-opt'); if (!b) return;
          var k = b.getAttribute('data-k'); sel.k = sel.k === k ? '' : k;
          ol.innerHTML = listaServ();
          m.querySelector('#ptOutroW').hidden = sel.k !== 'outro';
          if (sel.k === 'outro') m.querySelector('#ptOutro').focus();
        });
        m.querySelector('#ptCh').addEventListener('click', function (e) {
          var b = e.target.closest('.pnt-chip'); if (!b) return;
          var a = b.getAttribute('data-a'); sel.a = sel.a === a ? '' : a;
          m.querySelector('#ptCh').innerHTML = chips();
          m.querySelector('#ptAtvW').hidden = sel.a !== 'outro';
          if (sel.a === 'outro') m.querySelector('#ptAtv').focus();
        });
        o.botoes.forEach(function (bt) {
          m.querySelector('#' + bt.id).onclick = function () {
            if (bt.cancelar) { CA.closeModal(); return; }
            var er = m.querySelector('.form-err'); er.hidden = true;
            sel.outro = m.querySelector('#ptOutro').value.trim(); sel.ad = m.querySelector('#ptAtv').value.trim();
            if (!bt.ignorar) {
              if (sel.k === 'outro' && !sel.outro) { er.textContent = 'Descreva o que é o “Outro”, ou escolha outra opção.'; er.hidden = false; return; }
              if (sel.a === 'outro' && !sel.ad) { er.textContent = 'Descreva a atividade “Outro”, ou escolha outra.'; er.hidden = false; return; }
            }
            var x0 = JSON.parse(ini), servico = null;
            if (sel.k === 'sem') servico = { vinculo: 'sem' };
            else if (sel.k === 'outro') servico = { vinculo: 'outro', desc: sel.outro };
            else if (sel.k) { var op = OPS.filter(function (x) { return x.k === sel.k; })[0]; servico = op && op.v; }
            var escolha = { servico: servico, atividade: sel.a ? { codigo: sel.a, desc: sel.a === 'outro' ? sel.ad : '' } : null };
            var mudou = { servico: sel.k !== x0.k || (sel.k === 'outro' && sel.outro !== x0.outro), atividade: sel.a !== x0.a || (sel.a === 'outro' && sel.ad !== x0.ad) };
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
    if (aberta()) { CA.toast('Já existe um ponto aberto.'); return; }
    var instante = null;
    formClassif({
      titulo: 'Bater ponto', sub: 'O início é registrado quando você tocar em Começar. Classificar agora é opcional.', atual: pre || null,
      botoes: [{ id: 'ptSem', label: 'Começar sem classificar', ignorar: true }, { id: 'ptOk', label: 'Começar', cls: 'primary' }],
      aoConfirmar: function (id, esc_, mudou) {
        instante = agoraISO();
        CA.closeModal();
        var d = { em: instante };
        if (id === 'ptOk') { if (esc_.servico) d.servico = esc_.servico; if (esc_.atividade) d.atividade = esc_.atividade; }
        cmd('iniciar', d);
      }
    });
  }
  function trocar(foco, pre) {
    var j = aberta(); if (!j) return;
    var b = P.blocoAtual(j); if (!b || b.tipo !== 'trabalho') { CA.toast('Retome o ponto antes de trocar.', true); return; }
    formClassif({
      titulo: foco === 'atividade' ? 'Trocar atividade' : 'Trocar serviço', sub: 'O trecho atual termina e o próximo começa no mesmo instante, sem encerrar o ponto.',
      atual: Object.assign({}, b, pre || {}), base: b, foco: foco,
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
      titulo: 'Classificar trecho', sub: P.horaBR(b.inicio) + (b.fim ? '–' + P.horaBR(b.fim) : ' (em andamento)') + ' de ' + dataCurta(b.inicio), atual: b,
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
    CA.confirm('Encerrar o ponto?', 'Hoje até agora: <b>' + P.dur(tot.trabalho) + '</b> trabalhadas' + (tot.pausa ? ' e ' + P.dur(tot.pausa) + ' de pausa' : '') + '.<br>O ponto será encerrado às <b>' + P.horaBR(em) + '</b>.', 'Encerrar').then(function (ok) {
      if (!ok) return;
      cmd('encerrar', { em: em }, { jid: j.id });
    });
  }
  /* ponto esquecido aberto (virou o dia): pede o horário real */
  function encerrarReal() {
    var j = aberta(); if (!j) return;
    var b = P.blocoAtual(j);
    CA.modal({
      title: 'Quando você parou de trabalhar?', sub: 'Ponto aberto desde ' + dataCurta(j.inicio) + ' às ' + P.horaBR(j.inicio) + '.',
      body: '<div class="review">O período só entra no fechamento depois que você confirmar o horário real. A madrugada não é contada sozinha.</div>'
        + '<div class="form-grid" style="margin-top:14px"><div class="field full"><label for="ptFimR">Parei de trabalhar em</label><input id="ptFimR" type="datetime-local" value="' + esc(P.paraLocal(b.inicio).slice(0, 11)) + '18:00" min="' + esc(P.paraLocal(b.inicio)) + '" max="' + esc(P.paraLocal(agora())) + '"><small>O último trecho começou em ' + dataCurta(b.inicio) + ' às ' + P.horaBR(b.inicio) + '. Para ajustar trechos anteriores, use a correção do ponto.</small></div></div><p class="form-err" role="alert" hidden></p>',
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
              titulo: 'Classificar trecho ' + (i + 1), atual: estado,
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

  /* ---------- Clique em qualquer botão do ponto ---------- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-pt]'); if (!el || el.disabled) return;
    var k = el.getAttribute('data-pt');
    if (!PT.dados && k !== 'tentarCarregar') return;
    e.preventDefault();
    switch (k) {
      case 'bater': PT.aberto = false; bater(); break;
      case 'dispensar': lsSet(K_DISP, hojeBR()); PT.aberto = false; atualizar(); break;
      case 'pausar': cmd('pausar'); break;
      case 'retomar': cmd('retomar'); break;
      case 'trocarServ': trocar('servico'); break;
      case 'trocarAtv': trocar('atividade'); break;
      case 'encerrar': encerrar(); break;
      case 'encerrarReal': encerrarReal(); break;
      case 'classificar': classificar(el.getAttribute('data-bloco')); break;
      case 'retry': if (!PT.enviando) enviar(); break;
      case 'descartar': CA.confirm('Descartar o comando?', 'O comando não confirmado será esquecido neste aparelho. Confira depois se o ponto está como você espera.', 'Descartar').then(function (ok) { if (ok) descartar(); }); break;
      case 'novo': editor(null); break;
      case 'editar': editor(el.getAttribute('data-j')); break;
      case 'conferir': conferir(el.getAttribute('data-j')); break;
      case 'mes': CA.S.ui.ptMes = CA.ymAdd(CA.S.ui.ptMes || hojeBR().slice(0, 7), +el.getAttribute('data-d')); CA.render(); break;
      case 'det': CA.S.ui.ptDet = el.getAttribute('data-v'); CA.render(); break;
      case 'sv': if (CA.action) CA.action('sv', el); break;
      case 'tentarCarregar': PT.erro = ''; carregar(true); break;
      case 'noTrabalho': {
        var M = CA.M(), s = M.svByUid[el.getAttribute('data-uid')]; if (!s) return;
        var pre = { vinculo: 'servico', ref_uid: s.uid, ref_nome: s.servico, cliente_nome: s.nome, servico_codigo: s.sid, atividade: s.done ? 'ajustes' : 'execucao' };
        CA.closeLayers();
        if (aberta()) trocar('servico', pre); else bater(pre);
        break;
      }
    }
  });
  // botão do topo (computador): abre e fecha o quadro do ponto
  function montarPill() {
    var top = document.querySelector('.top-actions'); if (!top || $('ptPill')) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'ptPill'; b.className = 'pnt-pill'; b.hidden = true; b.setAttribute('aria-label', 'Ponto'); b.setAttribute('aria-haspopup', 'dialog');
    // ordem fixa do topo: status da base · Bater ponto · Notificações · Lançar · conta
    var notif = document.getElementById('btnNotif');
    if (notif && notif.parentNode === top) top.insertBefore(b, notif); else top.insertBefore(b, top.firstChild);
    b.addEventListener('click', function (e) { e.stopPropagation(); PT.aberto = !PT.aberto; atualizar(); });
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
  CA.VIEWS['ponto/hoje'] = function () { return '<div class="pnt-tela">' + telaHoje() + '</div>'; };
  function telaHoje() {
    var st = estadoTela(); if (st) return head('Ponto de hoje') + st;
    var j = aberta(), hoje = hojeBR(), ag = agora();
    var deHoje = (PT.dados.jornadas || []).filter(function (x) { return P.diaBR(x.inicio) === hoje || (x.fim == null) || (x.fim && P.diaBR(x.fim) === hoje); });
    var totHoje = 0; deHoje.forEach(function (x) { if (!pendOf(x)) totHoje += P.totalJornada(x, ag).trabalho; });
    var out = head('Ponto de hoje', CA.dbr(hoje) + ' · ' + diaSemana(hoje), '<button type="button" class="btn" data-pt="novo">' + ic('plus') + 'Lançar horário esquecido</button>');
    out += avisoPendente() ? '<div class="pnt-card inline">' + avisoPendente() + '</div>' : '';
    out += pendenciasHTML();
    if (j) {
      out += '<section class="panel pnt-big"><div class="panel-b">' + statusSessao(j, true) + controles(j, true)
        + '<div class="pnt-big-f"><button type="button" class="pnt-link" data-pt="editar" data-j="' + esc(j.id) + '">Corrigir início ou trechos deste ponto</button></div></div></section>';
    } else {
      out += '<section class="panel pnt-big"><div class="panel-b pnt-none"><span class="pnt-ask-i">' + ic('clock') + '</span><div><b>Nenhum ponto aberto</b><small>O ponto começa só quando você tocar em Bater ponto.</small></div><button type="button" class="btn primary" data-pt="bater"' + (PT.enviando ? ' disabled' : '') + '>' + ic('play') + 'Bater ponto</button></div></section>';
    }
    var linhas = [];
    deHoje.slice().reverse().forEach(function (x) {
      linhas.push('<div class="pnt-jh"><span>' + (x.fim == null ? 'Em andamento' : 'Ponto ' + P.horaBR(x.inicio) + '–' + P.horaBR(x.fim)) + (x.origem === 'manual' ? ' · lançado manualmente' : '') + (pendOf(x) ? ' · <em>pendente</em>' : '') + '</span>'
        + '<span><b class="num"' + (x.fim == null ? ' data-pt-jtot="' + esc(x.id) + '"' : '') + '>' + P.dur(P.totalJornada(x, ag).trabalho) + '</b>' + (x.fim != null ? ' <button type="button" class="pnt-link" data-pt="editar" data-j="' + esc(x.id) + '">corrigir</button>' : '') + '</span></div>');
      x.blocos.slice().reverse().forEach(function (b) { linhas.push(trechoRow(b, x)); });
    });
    out += '<section class="panel"><div class="panel-h"><h2>Trechos de hoje</h2><span class="muted"><b class="num">' + P.dur(totHoje) + '</b> líquidas</span></div><div class="panel-b"><div class="rows pnt-rows-l">'
      + (linhas.length ? linhas.join('') : '<div class="empty">Nenhum trecho registrado hoje.</div>') + '</div></div></section>';
    return out;
  };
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
    var st = estadoTela(); if (st) return head('Fechamento do mês') + st;
    var ym = mesUI(), rec = M.monthOf(ym).rec, F = P.fechamento(PT.dados, ym, rec, agora());
    var diasCom = {}; (PT.dados.jornadas || []).forEach(function (j) { if (!pendOf(j)) j.blocos.forEach(function (b) { if (b.tipo === 'trabalho' && P.diaBR(b.inicio).slice(0, 7) === ym) diasCom[P.diaBR(b.inicio)] = 1; }); });
    var nd = Object.keys(diasCom).length;
    var out = head('Fechamento do mês', 'Horas líquidas (sem pausas), no fuso de Brasília. Cada trecho conta no mês em que foi trabalhado.', navMes(ym));
    var top = F.porAtividade.slice(0, 4);
    out += '<div class="pnt-kpis">'
      + '<div class="panel pnt-k"><span class="pnt-k-l">Horas líquidas trabalhadas</span><b class="num pnt-k-v">' + (F.ms ? P.dur(F.ms) : 'sem dados') + '</b><small>' + (F.ms ? 'em ' + nd + (nd === 1 ? ' dia' : ' dias') + ' com ponto' : 'nenhuma hora registrada no mês') + '</small></div>'
      + '<div class="panel pnt-k"><span class="pnt-k-l">Onde o tempo foi gasto</span>' + (top.length ? '<div class="pnt-bars">' + top.map(function (a) {
        return '<div class="pnt-bar-r"><span class="pnt-bar-n">' + esc(a.nome) + '</span><span class="pnt-bar-t"><i style="width:' + Math.max(3, Math.round(a.pct * 100)) + '%"></i></span><span class="num">' + P.dur(a.ms) + '</span></div>';
      }).join('') + '</div>' : '<b class="pnt-k-v">sem dados</b>') + '</div>'
      + '<div class="panel pnt-k"><span class="pnt-k-l">Recebimentos por hora trabalhada</span><b class="num pnt-k-v pv">' + (F.porHora == null ? 'sem dados' : CA.brl(F.porHora) + '<small>/h</small>') + '</b><small>' + (F.porHora == null ? 'sem horas registradas no mês' : '<span class="pv">' + CA.brl(rec) + '</span> recebidos no financeiro ÷ ' + P.dur(F.ms)) + ' · indicador de recebimento, não de lucro</small></div>'
      + '</div>';
    var alertas = [];
    if (F.nPendentes) alertas.push(F.nPendentes + (F.nPendentes === 1 ? ' ponto pendente fora do total' : ' pontos pendentes fora do total') + ' (' + P.dur(F.pendentes.reduce(function (t, p) { return t + p.ms; }, 0)) + ') · <a href="#/ponto/registros">confirmar ou corrigir</a>');
    if (F.semClassificacaoMs) alertas.push(P.dur(F.semClassificacaoMs) + ' sem classificação completa · <a href="#/ponto/registros">classificar</a>');
    if (alertas.length) out += '<div class="note pnt-al">' + alertas.join('<br>') + '</div>';
    var det = CA.S.ui.ptDet || 'atividade', lista = det === 'tipo' ? F.porTipo : det === 'trabalho' ? F.porTrabalho : F.porAtividade;
    out += '<details class="grp pnt-det" data-k="pnt-det"' + (CA.S.ui.ptDetAberto ? ' open' : '') + '><summary><span class="tone info"></span>' + ic('chev').replace('<svg', '<svg class="chev"') + '<span class="t">Detalhamento<small>as mesmas horas por atividade, tipo de serviço ou trabalho</small></span></summary><div class="panel-b">'
      + '<div class="seg" role="group" aria-label="Ver por">' + [['atividade', 'Atividade'], ['tipo', 'Tipo de serviço'], ['trabalho', 'Trabalho específico']].map(function (x) { return '<button type="button" data-pt="det" data-v="' + x[0] + '" aria-pressed="' + (det === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>'
      + '<p class="pnt-dica">Cada visão reparte o mesmo total de ' + P.dur(F.ms) + '. Não some uma visão com a outra.</p>'
      + (lista.length ? '<div class="rows">' + lista.map(function (x) {
        var link = x.ref_uid && CA.M().svByUid[x.ref_uid];
        return '<' + (link ? 'button type="button" data-pt="sv" data-uid="' + esc(x.ref_uid) + '"' : 'div') + ' class="row pnt-dr"><div class="main"><b>' + esc(x.nome) + '</b><span class="pnt-bar-t"><i style="width:' + Math.max(2, Math.round(x.pct * 100)) + '%"></i></span></div><div class="val num">' + P.dur(x.ms) + '<small>' + Math.round(x.pct * 100) + '%</small></div></' + (link ? 'button' : 'div') + '>';
      }).join('') + '</div>' : '<div class="empty">Nenhuma hora no mês.</div>')
      + '</div></details>';
    return out;
  };
  document.addEventListener('toggle', function (e) { if (e.target && e.target.matches && e.target.matches('details.pnt-det')) CA.S.ui.ptDetAberto = e.target.open; }, true);

  /* ---------- Ficha do trabalho (horas acumuladas desde o início) ---------- */
  CA.pontoFicha = function (s) {
    if (PT.semModulo) return '';
    var titulo = '<div class="panel-h"><h2>Horas trabalhadas</h2>';
    if (!PT.dados) { if (!PT.carregando) carregar(true); return '<section class="panel pnt-ficha">' + titulo + '</div><div class="panel-b"><p class="muted">Carregando as horas do ponto…</p></div></section>'; }
    var M = CA.M(), recebido = M.paysOf(s).reduce(function (t, p) { return t + p.valor; }, 0);
    var T = P.trabalho(PT.dados, s.uid, recebido, agora(), s.done && s.entregue ? s.entregue : null);
    var out = '<section class="panel pnt-ficha">' + titulo + '<button type="button" class="btn sm" data-pt="noTrabalho" data-uid="' + esc(s.uid) + '">' + ic('clock') + (aberta() ? 'Trocar o ponto para este trabalho' : 'Bater ponto neste trabalho') + '</button></div><div class="panel-b">';
    out += '<dl class="facts"><div><dt>Total acumulado</dt><dd class="num">' + (T.ms ? P.dur(T.ms) : '—') + '</dd></div>'
      + '<div><dt>Recebido por hora neste trabalho</dt><dd class="num pv">' + (T.porHora == null ? (T.ms ? 'sem recebimento' : '—') : CA.brl(T.porHora) + '/h') + '</dd></div>'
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
