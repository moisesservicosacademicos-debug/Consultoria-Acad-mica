/* Central de notificações: reúne prazos de serviços, agenda, retornos do CRM, recebimentos e portais
   (regra de cada um em CA.fontesNotif) enquanto não forem resolvidos.
   O número vermelho do sino conta as notificações não lidas (v4.30); o alerta automático continua só com os atrasados. */
'use strict';
(function (CA) {
  var esc = CA.esc, $ = CA.$;
  var JANELA = 2;                 // dias de antecedência (retorno do CRM e conferência de portal: só no dia)
  CA.JANELA_NOTIF = JANELA;
  var REAVISO_MS = 60 * 60 * 1000; // reaviso enquanto o sistema fica aberto
  var fechadoAssin = null, fechadoEm = 0, ultimaAssin = '';

  /* v4.27: a lista só muda quando a base muda (CA.M é recalculado) ou o dia vira; antes era refeita a cada troca
     de tela. Os chamadores só leem a lista. */
  var memoItens = { m: null, v: null };
  function itens() {
    if (!CA.S || !CA.S.data) return [];
    // v4.28: também refaz quando o dia de Brasília vira (os portais contam os dias por ele, não pelo relógio do aparelho)
    var M0 = CA.M(), dia = CA.hojeBA ? CA.hojeBA() : ''; if (memoItens.m === M0 && memoItens.dia === dia && memoItens.v) return memoItens.v;
    var v = calcItens(M0); memoItens.m = M0; memoItens.dia = dia; memoItens.v = v; return v;
  }
  /* ---------- Fontes da central (v4.40) ----------
     Cada módulo entrega os próprios avisos, lidos da base já carregada (nenhuma consulta nova). Para ligar um módulo novo:
     CA.fontesNotif.push({ mod: 'id', nome: 'Nome no filtro', itens: function (M, hoje) { return [avisos]; } }) antes do primeiro uso.
     Aviso: { k (chave única), tipo, titulo, nome, data, dias, abrir: [ação, uid], resolver: [ação, uid] } e, se preciso, hora, cod,
     det (detalhe em uma linha), linhas, cid/comp (ações de mensalidade), mais: [[ação, rótulo]], rotulo e acao (nome do botão principal).
     Fonte com erro não derruba as outras. O aviso nunca é gravado: nasce do registro e some quando ele é resolvido. */
  CA.fontesNotif = [
    { mod: 'sv', nome: 'Serviços', itens: function (M, hoje) {
      return M.prazos.filter(function (p) { return noPrazo(hoje, p.prazo, JANELA); }).map(function (p) {
        var ref = p.kind === 'sv' ? p.s.uid : p.x.uid;
        return { k: p.kind + ':' + ref, tipo: 'entrega', titulo: p.titulo || 'Entrega', nome: p.nome || '', data: p.prazo,
          abrir: [p.kind, ref], resolver: p.kind === 'sv' ? ['finish', ref] : ['dl', ref], cod: p.sid || '' };
      });
    } },
    { mod: 'ag', nome: 'Agenda', itens: function (M, hoje) {
      return M.schedules.filter(function (s) { return s.open && noPrazo(hoje, s.data, JANELA); }).map(function (s) {
        return { k: 'sch:' + s.uid, tipo: /prova|avalia|exame/i.test(s.tipo + ' ' + s.desc) ? 'prova' : 'agenda', titulo: s.desc || s.tipo || 'Compromisso', nome: s.nome || '', data: s.data, hora: s.hora,
          abrir: ['sch', s.uid], resolver: ['sch', s.uid], cod: s.tipo || '' };
      });
    } },
    // retorno do CRM: aparece no próprio dia combinado e fica até ser concluído ou reagendado; negociação fechada ou perdida não avisa
    { mod: 'crm', nome: 'CRM', itens: function (M, hoje) {
      return M.crm.filter(function (c) { return !/^(Convertido\/Fechado|Perdido)$/.test(c.status) && noPrazo(hoje, c.follow, 0); }).map(function (c) {
        return { k: 'crm:' + c.uid + ':' + c.follow, tipo: 'crm', titulo: c.motivo || (c.servico ? 'Retornar contato sobre ' + c.servico : 'Retornar contato'), nome: c.nome || 'Sem nome', data: c.follow,
          det: [c.status].concat(c.nivel ? ['interesse ' + c.nivel.toLowerCase()] : []).concat(c.motivo && c.servico ? [c.servico] : []).join(' · ') + (!c.motivo && c.obs ? ' · ' + c.obs.replace(/\s+/g, ' ').slice(0, 140) : ''),
          abrir: ['lead', c.uid], mais: [['leadRe', 'Reagendar']], resolver: ['leadOk', c.uid], acao: 'Concluir' };
      });
    } },
    // financeiro: mensalidade em aberto de quem está ativo e pagamento de serviço com data combinada
    { mod: 'fin', nome: 'Financeiro', itens: function (M, hoje) {
      return M.rcl.filter(function (x) { return x.status === 'Ativo' && x.cid && noPrazo(hoje, x.prox, JANELA); }).map(function (x) {
        return { k: 'mn:' + x.uid + ':' + x.compAberta, tipo: 'fin', rotulo: x.taxaAberta ? 'Taxa de manutenção' : 'Mensalidade', titulo: (x.taxaAberta ? 'Taxa de manutenção' : 'Mensalidade') + ' de ' + CA.ymLabel(x.compAberta), nome: x.nome, data: x.prox,
          det: CA.brl(x.cobrar) + ' a receber', cid: x.cid, comp: x.compAberta, abrir: ['cli', x.uid], resolver: ['payMens', x.uid], acao: 'Receber' };
      }).concat(M.services.filter(function (s) { return s.saldo > 0 && s.ent !== 'Cancelado' && noPrazo(hoje, s.proxPgto, JANELA); }).map(function (s) {
        return { k: 'pg:' + s.uid + ':' + s.proxPgto, tipo: 'fin', rotulo: 'Pagamento de serviço', titulo: s.servico, nome: s.nome, data: s.proxPgto,
          det: CA.brl(s.saldo) + ' a receber', cod: s.sid, abrir: ['sv', s.uid], resolver: ['paySv', s.uid], acao: 'Receber' };
      }));
    } },
    { mod: 'pt', nome: 'Portais', itens: function () { return CA.portalNotifs ? CA.portalNotifs() : []; } }
  ];
  function noPrazo(hoje, data, janela) { if (!CA.isISO(data)) return false; var d = CA.days(hoje, data); return d != null && d <= janela; }
  function calcItens(M) {
    var hoje = CA.hojeBA ? CA.hojeBA() : CA.today(), out = [], visto = {}; // o dia que vale é o de Brasília
    CA.fontesNotif.forEach(function (f) {
      var L; try { L = f.itens(M, hoje) || []; } catch (e) { if (window.console) console.error('central: ' + f.mod, e); return; }
      L.forEach(function (n) {
        if (visto[n.k]) return; visto[n.k] = 1;
        n.mod = f.mod; if (n.dias == null) n.dias = CA.days(hoje, n.data); out.push(n);
      });
    });
    out.sort(function (a, b) { return a.dias - b.dias || (a.tipo === 'prova' ? 0 : 1) - (b.tipo === 'prova' ? 0 : 1) || a.data.localeCompare(b.data) || (a.hora || '99').localeCompare(b.hora || '99'); });
    return out;
  }
  CA.notificacoes = itens;

  // compromisso de hoje cujo horário já passou: continua como de hoje e só fica atrasado amanhã
  function passou(n) { return n.dias === 0 && /^\d{2}:\d{2}/.test(n.hora || '') && CA.agoraBA && n.hora.slice(0, 5) < CA.agoraBA().slice(11); }
  function quando(n) {
    if (n.tipo === 'portal') return n.semProg ? 'sem data programada' : CA.ptFalta(n.dias).toLowerCase();
    if (n.dias < 0) return 'atrasado há ' + (-n.dias) + (n.dias === -1 ? ' dia' : ' dias');
    if (n.tipo === 'crm') return 'é hoje';
    if (passou(n)) return 'era hoje às ' + esc(n.hora);
    if (n.dias === 0) return 'vence hoje' + (n.hora ? ' às ' + esc(n.hora) : '');
    if (n.dias === 1) return 'vence amanhã' + (n.hora ? ' às ' + esc(n.hora) : '');
    return 'vence em ' + n.dias + ' dias';
  }
  /* Entregas, provas e agendamentos (e eventos acadêmicos dos portais): aparecem a partir de 2 dias antes em amarelo
     (no dia, amarelo forte); a conferência de portal aparece só no dia marcado (v4.28).
     Depois que o dia passa sem resolver, ficam vermelhos. Portais seguem a escala própria de portais.js. */
  function sev(n) {
    if (n.semProg) return 'late';
    return n.dias < 0 ? 'late' : n.dias === 0 ? 'dhoje' : 'mid';
  }
  function rotulo(n) { return n.tipo === 'crm' ? 'CRM · Retorno' : n.tipo === 'fin' ? 'Financeiro · ' + n.rotulo : n.tipo === 'portal' ? 'Portal acadêmico' : n.tipo === 'prova' ? 'Prova' : n.tipo === 'agenda' ? 'Agendamento' : 'Entrega'; }
  var ICO = {
    entrega: '<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>',
    prova: '<svg viewBox="0 0 24 24"><path d="M9 11l2 2 4-4"/><rect x="4" y="3" width="16" height="18" rx="2"/></svg>',
    agenda: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    portal: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4M7 9h6M7 12h10"/></svg>',
    crm: '<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
    fin: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M15 8.5c-.6-1-1.7-1.5-3-1.5-1.7 0-3 .9-3 2.3 0 3.2 6 1.7 6 5 0 1.5-1.400 2.5-3 2.5-1.5 0-2.700-.6-3.2-1.7M12 5.5V7M12 17v1.5"/></svg>'
  };
  function quandoCurto(n) {
    if (n.tipo === 'portal') return n.semProg ? 'Sem data' : CA.ptFalta(n.dias);
    if (n.dias < 0) return 'Atrasado há ' + (-n.dias) + (n.dias === -1 ? ' dia' : ' dias');
    if (n.tipo === 'crm') return 'Hoje';
    if (passou(n)) return 'Era hoje às ' + esc(n.hora);
    if (n.dias === 0) return 'Vence hoje' + (n.hora ? ' · ' + esc(n.hora) : '');
    if (n.dias === 1) return 'Vence amanhã' + (n.hora ? ' · ' + esc(n.hora) : '');
    return 'Vence em ' + n.dias + ' dias';
  }
  function linha(n, compacta, lidas) {
    if (compacta) {
      return '<div class="nt-i ' + sev(n) + '"><span class="nt-ic">' + ICO[n.tipo] + '</span><div class="nt-t">'
        + '<span class="nt-k">' + rotulo(n) + ' · <b>' + quando(n) + '</b></span>'
        + '<b class="nt-n">' + esc(n.titulo) + '</b><small>' + esc(n.nome) + (n.data ? ' · ' + CA.dbr(n.data) : '') + (n.cod ? ' · ' + esc(n.cod) : '') + '</small></div></div>';
    }
    var acao = n.acao ? n.acao : n.tipo === 'entrega' && n.abrir[0] === 'sv' ? 'Concluir' : 'Resolver';
    var ini = (String(n.nome || '?').trim().charAt(0) || '?').toUpperCase();
    var ch = chaveLida(n), nova = !(lidas || lidasSet())[ch];
    var bt = function (a, r, cls) { return '<button type="button" class="btn sm ' + cls + '" data-nact="' + a + '" data-uid="' + esc(n.abrir[1]) + '"' + (n.cid ? ' data-cid="' + esc(n.cid) + '"' + (n.comp ? ' data-comp="' + esc(n.comp) + '"' : '') : '') + '>' + r + '</button>'; };
    return '<article class="nc ' + sev(n) + (nova ? ' nova' : '') + '" data-nkey="' + esc(ch) + '">'
      + '<div class="nc-top"><span class="nc-type"><span class="nc-ic">' + ICO[n.tipo] + '</span>' + rotulo(n) + '</span>'
      + (nova ? '<button type="button" class="nc-lida" data-nlida="' + esc(ch) + '" aria-label="Marcar como lida" title="Marcar como lida"><i aria-hidden="true"></i></button>' : '')
      + '<span class="nc-badge">' + quandoCurto(n) + '</span></div>'
      + '<b class="nc-title">' + esc(n.titulo) + '</b>'
      + '<div class="nc-meta"><span class="nc-av">' + esc(ini) + '</span><span class="nc-who" title="' + esc(n.nome || '') + '">' + esc(n.nome || 'Sem cliente') + '</span></div>'
      + (n.det ? '<div class="nc-det">' + esc(n.det) + '</div>' : '')
      + '<div class="nc-foot">' + (n.data ? '<span class="nc-date">' + CA.dbr(n.data) + '</span>' : '<span></span>') + (n.cod && n.cod.toLowerCase() !== rotulo(n).toLowerCase() ? '<span class="nc-code">' + esc(n.cod) + '</span>' : '')
      + '<span class="nc-act">' + bt(n.abrir[0], 'Abrir', 'ghost') + (n.mais || []).map(function (x) { return bt(x[0], x[1], 'ghost'); }).join('') + bt(n.resolver[0], acao, 'primary') + '</span></div>'
      + (n.linhas && n.linhas.length ? '<ul class="nc-items">' + n.linhas.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '')
      + '</article>';
  }



  /* ---------- Notificações do aparelho (Web Push): celular e computador ---------- */
  var VAPID = 'BLpGy8MXTFSiiZUAyJIRj5o6wVvl0-hjojvHI7QwCS_UQDrGFcu7a_Yq3hugYZtnocaXryf-5jk48i60v5wp1i8';
  var OFF_KEY = 'ca2_push_off';
  var P = CA.push = { sub: null, busy: false, synced: false, diag: null };
  P.suportado = function () { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; };
  P.ios = function () { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); };
  P.movel = function () { return P.ios() || /android|mobile/i.test(navigator.userAgent); };
  P.mac = function () { return !P.ios() && /mac/i.test(navigator.platform || navigator.userAgent); };
  P.standalone = function () { return (window.matchMedia && (matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches)) || navigator.standalone === true; };
  function b64(u) { var p = '='.repeat((4 - u.length % 4) % 4), s = atob((u + p).replace(/-/g, '+').replace(/_/g, '/')), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  function aparelho() { var u = navigator.userAgent; return (/iphone/i.test(u) ? 'iPhone' : /ipad/i.test(u) ? 'iPad' : /android/i.test(u) ? 'Android' : /windows/i.test(u) ? 'Windows' : /mac/i.test(u) ? 'Mac' : 'Navegador') + (P.standalone() ? ' (app)' : ''); }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
  var ondeTxt = function () { return P.movel() ? 'celular' : 'computador'; };

  var swReg = null, esperaTeste = null;
  /* Nenhuma etapa pode travar o botão: tudo tem tempo-limite e mensagem clara. */
  function limite(pr, ms, msg) {
    return new Promise(function (res, rej) {
      var t = setTimeout(function () { rej(new Error(msg)); }, ms);
      Promise.resolve(pr).then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); });
    });
  }
  function registrarSW() {
    // caminho relativo: funciona no endereço principal e em cópias publicadas numa subpasta
    return navigator.serviceWorker.register(new URL('sw.js', location.href).href, { scope: './', updateViaCache: 'none' }).then(function (r) {
      swReg = r; try { r.update(); } catch (e) {} return r;
    });
  }
  if ('serviceWorker' in navigator) {
    registrarSW().then(function (r) { return r.pushManager && r.pushManager.getSubscription(); })
      .then(function (s) { P.sub = s || null; refreshPainel(); }).catch(function () {});
    // Mensagem do service worker a cada aviso recebido por este navegador
    try { navigator.serviceWorker.startMessages(); } catch (e) {}
    navigator.serviceWorker.addEventListener('message', function (e) {
      var d = e.data || {};
      if (d.type === 'ca-pushsub') { P.synced = false; P.sub = null; if (CA.push && CA.push.sync) CA.push.sync(); return; }
      if (d.type !== 'ca-push') return;
      if (d.tag === 'teste') { if (esperaTeste) esperaTeste(true); return; }
      try { CA.atualizarNotificacoes(); } catch (x) {}
      if (document.visibilityState === 'visible') CA.toast('🔔 ' + d.title);
    });
  }
  async function registro() {
    if (swReg && swReg.active) return swReg;
    var r = swReg || await limite(registrarSW(), 15000, 'O navegador não carregou o serviço de avisos. Recarregue a página (Ctrl+F5) e tente de novo.');
    if (r.active) return r;
    await limite(new Promise(function (ok) {
      var w = r.installing || r.waiting; if (!w) return ok();
      w.addEventListener('statechange', function () { if (w.state === 'activated') ok(); });
    }), 15000, 'O serviço de avisos não terminou de iniciar. Recarregue a página (Ctrl+F5) e tente de novo.');
    return r;
  }
  async function salvar(sub) {
    var j = sub.toJSON(), sb = CA.api && CA.api.sb; if (!sb) throw new Error('Entre no sistema antes de ativar.');
    var r = await sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device: aparelho() }, { onConflict: 'endpoint' });
    if (r.error) throw new Error(r.error.message);
  }
  async function inscrever(nova) {
    var reg = await registro(), s = await reg.pushManager.getSubscription();
    if (s && nova) { try { await s.unsubscribe(); } catch (e) {} s = null; }
    if (!s) s = await limite(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID) }), 20000, 'O navegador não conseguiu se registrar no serviço de avisos. Confira a internet e tente de novo.');
    await limite(salvar(s), 15000, 'Sem resposta da base ao salvar este aparelho. Confira a internet e tente de novo.'); P.sub = s; return s;
  }
  /* Ao entrar no sistema: se a permissão já foi dada neste aparelho, os avisos ficam
     ativos sozinhos (inscreve de novo se a inscrição tiver se perdido), sem clicar em nada. */
  P.sync = async function () {
    if (P.synced || !P.suportado() || Notification.permission !== 'granted' || !CA.api || lsGet(OFF_KEY) === '1') return;
    P.synced = true;
    try { await inscrever(false); refreshPainel(); } catch (e) { P.synced = false; }
  };
  P.ativar = async function () {
    if (!P.suportado()) throw new Error(P.ios() && !P.standalone() ? 'No iPhone, abra o sistema pelo ícone da tela de início e ative por lá.' : 'Este navegador não recebe notificações.');
    var perm = Notification.permission === 'granted' ? 'granted' : await limite(Notification.requestPermission(), 60000,
      P.movel() ? 'O pedido de permissão não foi respondido. Toque em Ativar de novo e escolha Permitir.' : 'O Chrome escondeu o pedido de permissão. Clique no sino riscado (ou no cadeado) na barra de endereço › Notificações › Permitir, e clique em Ativar de novo.');
    if (perm !== 'granted') throw new Error(P.movel() ? 'Permissão negada. Libere as notificações do sistema nos ajustes do celular e tente de novo.' : 'Permissão negada. Clique no cadeado ao lado do endereço do site › Notificações › Permitir e tente de novo.');
    lsSet(OFF_KEY, null);
    await inscrever(false); P.synced = true;
    return P.testar();
  };
  /* Envia o aviso de teste e devolve o que o servidor respondeu, sem confundir os casos:
     sem internet, sessão vencida, aparelho que não está na base, serviço de push que recusou a entrega. */
  async function enviarTeste() {
    var r;
    try { r = await limite(CA.api.sb.functions.invoke('push-notify', { body: { mode: 'test', endpoint: P.sub.endpoint } }), 20000, 'O servidor de avisos não respondeu em 20 segundos. Tente de novo.'); }
    catch (e) { throw e; }
    if (r.error) {
      var res = r.error.context, st = res && typeof res.status === 'number' ? res.status : 0;
      if (!st) throw new Error(navigator.onLine === false ? 'Sem internet neste ' + ondeTxt() + '. Confira a conexão e tente de novo.' : 'Não foi possível falar com o servidor de avisos. Tente de novo em instantes.');
      if (st === 401) { var e1 = new Error('Sua sessão expirou. Entre de novo no sistema e repita o teste.'); e1.code = 'SESSION'; throw e1; }
      if (st === 404) return { naoInscrito: true };
      throw new Error('O servidor de avisos teve um problema (código ' + st + '). Tente de novo em instantes.');
    }
    var d = r.data || {};
    if (d.ok === 0 || (d.fail && !d.ok)) return { falhou: true, gone: d.gone > 0, codigo: d.erros && d.erros[0] && d.erros[0].code };
    return { ok: true };
  }
  // cada espera só limpa a si mesma: uma espera antiga que vence o prazo não apaga a da tentativa seguinte
  function aguardarChegada(ms) {
    return new Promise(function (res) {
      var f, t = setTimeout(function () { if (esperaTeste === f) esperaTeste = null; res(false); }, ms);
      f = function (v) { clearTimeout(t); if (esperaTeste === f) esperaTeste = null; res(v); };
      esperaTeste = f;
    });
  }
  /* Envia o teste e confere se ele chegou de fato a este aparelho, consertando sozinho o que der:
     - o aparelho saiu da base (inscrição removida): grava de novo a inscrição e repete;
     - o serviço de push disse que a inscrição expirou: cria uma inscrição nova e repete;
     - enviado mas não apareceu: refaz a inscrição uma vez e repete.
     Só então mostra a causa real, sem atribuir à internet o que não é da internet. */
  P.testar = async function () {
    var reg = await registro();
    var atual = await reg.pushManager.getSubscription();
    if (!atual) { await inscrever(false); } else if (!P.sub || P.sub.endpoint !== atual.endpoint) { P.sub = atual; await limite(salvar(atual), 15000, 'Sem resposta da base ao salvar este aparelho. Tente de novo.'); }
    var r, chegou, refeito = false;
    for (var tent = 0; tent < 3; tent++) {
      chegou = aguardarChegada(12000);
      r = await enviarTeste();
      if (r.naoInscrito) { await limite(salvar(P.sub), 15000, 'Sem resposta da base ao salvar este aparelho. Tente de novo.'); continue; }
      if (r.falhou) { if (refeito) break; refeito = true; await inscrever(true); continue; }
      if (await chegou) { P.diag = 'ok'; return 'ok'; }
      if (refeito) break;
      refeito = true; await inscrever(true);
    }
    if (esperaTeste) esperaTeste(false);
    P.diag = 'falhou';
    if (r && r.falhou) throw new Error('O serviço de notificações do ' + (/apple/.test((P.sub && P.sub.endpoint) || '') ? 'iPhone' : 'Google') + ' recusou este aparelho' + (r.codigo ? ' (código ' + r.codigo + ')' : '') + ', mesmo com uma inscrição nova. Confira se as notificações do aplicativo estão permitidas nos ajustes do ' + (P.movel() ? 'celular' : 'computador') + ' e tente de novo.');
    if (r && r.naoInscrito) throw new Error('Este aparelho não ficou registrado na base. Toque em Desativar e depois em Ativar.');
    throw new Error('O aviso foi enviado, mas não apareceu neste aparelho. Confira se as notificações do aplicativo estão permitidas nos ajustes e se o modo Não perturbe está desligado.');
  };
  P.desativar = async function () {
    lsSet(OFF_KEY, '1'); P.diag = null;
    if (!P.sub) return;
    var ep = P.sub.endpoint;
    try { await P.sub.unsubscribe(); } catch (e) {}
    if (CA.api) await CA.api.sb.from('push_subscriptions').delete().eq('endpoint', ep);
    P.sub = null;
  };

  function pushBox() {
    var onde = ondeTxt();
    if (!P.suportado()) return '<div class="np np-off"><span class="np-st"><i></i>' + (P.ios() && !P.standalone() ? 'Abra pelo ícone da tela de início para ativar os avisos' : 'Este navegador não recebe avisos') + '</span></div>';
    if (Notification.permission === 'denied') return '<div class="np np-off"><span class="np-st" title="' + (P.movel() ? 'Libere nos ajustes do celular' : 'Cadeado na barra de endereço › Notificações › Permitir') + '"><i></i>Avisos bloqueados neste ' + onde + '</span><div class="np-b"><button type="button" class="btn sm" data-np="on">Tentar de novo</button></div></div>';
    if (P.sub) return '<div class="np np-on"><span class="np-st"><i></i>Avisos ativados neste ' + onde + '</span><div class="np-b"><button type="button" class="btn sm" data-np="test">Enviar teste</button><button type="button" class="btn sm ghost" data-np="off">Desativar</button></div></div>';
    return '<div class="np"><span class="np-st"><i></i>Avisos desativados neste ' + onde + '</span><div class="np-b"><button type="button" class="btn sm primary" data-np="on">Ativar</button></div></div>';
  }

  function atrasados(L) { return L.filter(function (n) { return n.dias < 0; }); }
  CA.notificacoesAtrasadas = function () { return atrasados(itens()); };

  /* ---------- Lidas e não lidas (v4.30) ----------
     Cada notificação é lida por etapa: "a vencer", "vence hoje" e "em atraso". Ler um aviso de prazo próximo não
     esconde o aviso de quando ele vencer hoje ou atrasar: cada etapa volta como não lida. Abrir a central não marca
     nada; marca o botão de cada cartão, o "Marcar todas como lidas" e o Abrir/Resolver do próprio cartão.
     As marcações ficam na base (conjunto notificationReads) e valem em todos os aparelhos; enquanto a gravação não
     é confirmada, ficam guardadas neste aparelho e já contam no sino. */
  var DS_LIDAS = 'notificationReads', LS_LIDAS = 'ca_notif_lidas_pend';
  function fase(n) { return n.dias < 0 ? 'atraso' : n.dias === 0 ? 'hoje' : 'prox'; }
  function chaveLida(n) { return n.k + '@' + fase(n); }
  CA.chaveNotificacao = chaveLida;
  var pend = (function () { try { var o = JSON.parse(localStorage.getItem(LS_LIDAS) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } })();
  function salvarPend() { try { localStorage.setItem(LS_LIDAS, JSON.stringify(pend)); } catch (e) {} }
  function regsLidas() { var d = CA.S && CA.S.data; return d && Array.isArray(d[DS_LIDAS]) ? d[DS_LIDAS] : []; }
  function lidasSet() {
    var s = {}; regsLidas().forEach(function (r) { if (r && r.chave) s[r.chave] = 1; });
    Object.keys(pend).forEach(function (k) { s[k] = 1; });
    return s;
  }
  function naoLidas(L) { var s = lidasSet(); return L.filter(function (n) { return !s[chaveLida(n)]; }); }
  CA.notificacoesNaoLidas = function () { return naoLidas(itens()); };
  function uidLida(k) { var h = 5381; for (var i = 0; i < k.length; i++) h = ((h * 33) ^ k.charCodeAt(i)) >>> 0; return 'nr_' + h.toString(36) + '_' + k.length; }
  var gravando = false, tentar = null;
  function marcarLidas(chaves) {
    var s = lidasSet(), novo = false;
    chaves.forEach(function (k) { if (!s[k]) { pend[k] = 1; novo = true; } });
    if (!novo) return;
    salvarPend(); CA.atualizarNotificacoes(); gravarLidas();
  }
  /* grava as marcações pendentes; se outra gravação estiver em andamento ou a conexão cair, tenta de novo depois */
  async function gravarLidas() {
    clearTimeout(tentar); tentar = null;
    if (gravando || !CA.S || !CA.S.data || !Object.keys(pend).length) return;
    // com formulário aberto, espera: a marca de leitura não pode disputar a gravação com o que a pessoa está salvando
    if (CA.S.busy || CA.layerOpen()) { tentar = setTimeout(gravarLidas, 1200); return; }
    gravando = true;
    try {
      await CA.fresh();
      var srv = {}; regsLidas().forEach(function (r) { if (r && r.chave) srv[r.chave] = r; });
      var atuais = {}; itens().forEach(function (n) { atuais[chaveLida(n)] = 1; });
      var ts = CA.ts(), ops = [];
      Object.keys(pend).forEach(function (k) { if (!atuais[k]) delete pend[k]; }); // aviso que já saiu da central: nada a gravar
      Object.keys(pend).forEach(function (k) {
        if (srv[k]) return;
        ops.push({ type: 'upsert', dataset: DS_LIDAS, uid: uidLida(k), record: Object.assign({ _uid: uidLida(k), chave: k, lidaEm: ts }, CA.editor(ts)) });
      });
      // limpeza: marcações de avisos que já saíram da central (resolvidos ou que mudaram de etapa)
      regsLidas().forEach(function (r) { if (r && r._uid && r.chave && !atuais[r.chave]) ops.push({ type: 'delete', dataset: DS_LIDAS, uid: r._uid }); });
      if (ops.length) {
        if (CA.S.busy) { gravando = false; tentar = setTimeout(gravarLidas, 700); return; }
        await CA.commit(ops, 'notificacao-lida');
      }
      var s2 = {}; regsLidas().forEach(function (r) { if (r && r.chave) s2[r.chave] = 1; });
      Object.keys(pend).forEach(function (k) { if (s2[k]) delete pend[k]; });
      salvarPend();
    } catch (e) {
      tentar = setTimeout(gravarLidas, 30000); // continua valendo neste aparelho; grava quando der
    } finally { gravando = false; CA.atualizarNotificacoes(); }
  }
  CA.gravarNotificacoesLidas = gravarLidas;

  function contar(L) {
    var b = $('btnNotif'), c = $('notifCount'); if (!b || !c) return;
    var n = naoLidas(L).length, atr = atrasados(L).length;
    var tx = n > 99 ? '99+' : String(n); if (c.textContent !== tx) c.textContent = tx; if (c.hidden !== !n) c.hidden = !n;
    c.classList.toggle('mx', n > 99); c.classList.toggle('dd', n > 9 && n <= 99);
    b.classList.toggle('has', !!n);
    var bt = (n ? n + (n === 1 ? ' notificação não lida' : ' notificações não lidas') : 'Nenhuma notificação não lida')
      + (atr ? ' · ' + atr + (atr === 1 ? ' em atraso' : ' em atraso') : '');
    if (b.title !== bt) b.title = bt;
    // o nome lido pelo leitor de tela contém o número que aparece no sino
    // começa pelo texto visível ("22 Notificações"), como pede a regra de acessibilidade, e diz o que o número é
    var al = n ? tx + ' Notificações ' + (n === 1 ? 'não lida' : 'não lidas') : 'Notificações'; if (b.getAttribute('aria-label') !== al) b.setAttribute('aria-label', al);
    var dt = (n ? '(' + tx + ') ' : '') + document.title.replace(/^\(\d+\+?\)\s*/, '');
    if (document.title !== dt) document.title = dt;
  }
  /* redesenha o painel sem perder a posição da rolagem (e não redesenha se nada mudou) */
  function pintar(p, html) {
    if (!p || p.hidden) return;
    if (p._html === html && p.firstElementChild) return; // conteúdo igual e já na tela: não redesenha
    var l = p.querySelector('.nt-l'), top = l ? l.scrollTop : 0;
    p._html = html; p.innerHTML = html;
    var l2 = p.querySelector('.nt-l'); if (l2 && top) l2.scrollTop = top;
  }
  function sincronizar() {
    if (!CA.S || !CA.S.data) return;
    var L = itens(); contar(L);
    var p = $('notifPanel'); pintar(p, painelHTML(L));
  }
  CA.sincronizarSino = sincronizar;
  function refreshPainel() { var p = $('notifPanel'); if (p && !p.hidden) { var L = itens(); contar(L); pintar(p, painelHTML(L)); } }
  document.addEventListener('click', async function (e) {
    var b = e.target.closest('[data-np]'); if (!b || P.busy) return;
    e.stopPropagation();
    var k = b.getAttribute('data-np'); P.busy = true; b.disabled = true; var t0 = b.textContent; b.textContent = k === 'off' ? 'Aguarde…' : k === 'on' ? 'Ativando…' : 'Testando…';
    try {
      if (k === 'on' || k === 'test') {
        if (k === 'on') await P.ativar(); else await P.testar();
        CA.toast(k === 'on' ? 'Avisos ativados neste ' + ondeTxt() + '.' : 'Aviso de teste recebido.');
      }
      else if (k === 'off') { await P.desativar(); CA.toast('Avisos desativados neste ' + ondeTxt() + '.'); }
    } catch (err) { CA.toast(err.message || String(err), 'err'); }
    P.busy = false; b.disabled = false; b.textContent = t0; refreshPainel();
  }, true);

  /* ---------- Sino no cabeçalho + painel ---------- */
  var filtro = '', POR_VEZ = 100, limiteLista = POR_VEZ; // módulo escolhido no painel e quantos cartões ele mostra de cada vez
  function doFiltro(L) { return filtro ? L.filter(function (n) { return n.mod === filtro; }) : L; }
  function filtros(L) {
    var c = {}; L.forEach(function (n) { c[n.mod] = (c[n.mod] || 0) + 1; });
    if (filtro && !c[filtro]) filtro = ''; // o módulo filtrado ficou sem avisos: volta para todos
    var F = CA.fontesNotif.filter(function (f) { return c[f.mod]; }); if (F.length < 2) return '';
    var b = function (id, nome, n) { return '<button type="button" data-nfil="' + id + '" aria-pressed="' + (filtro === id) + '">' + nome + ' <em>' + n + '</em></button>'; };
    return '<div class="nt-fil" role="group" aria-label="Filtrar por módulo">' + b('', 'Todos', L.length) + F.map(function (f) { return b(f.mod, esc(f.nome), c[f.mod]); }).join('') + '</div>';
  }
  function painelHTML(T) {
    var fil = filtros(T), L = doFiltro(T), lidas = lidasSet(), nl = L.filter(function (n) { return !lidas[chaveLida(n)]; }).length;
    var A = atrasados(T).length, H = T.filter(function (n) { return n.dias === 0; }).length, V = T.length - A - H;
    var pills = (A ? '<span class="nt-pill late">' + A + ' em atraso</span>' : '<span class="nt-pill ok">Nada em atraso</span>')
      + (H ? '<span class="nt-pill hj">' + H + ' hoje</span>' : '') + (V ? '<span class="nt-pill">' + V + ' a vencer</span>' : '');
    var resta = limiteLista;
    var sec = function (t, lista) {
      if (!lista.length || resta <= 0) return '';
      var ver = lista.slice(0, resta); resta -= ver.length;
      return '<div class="nt-sec"><span>' + t + '</span><em>' + lista.length + '</em></div>' + ver.map(function (n) { return linha(n, false, lidas); }).join('');
    };
    var corpo = sec('Em atraso', atrasados(L)) + sec('Hoje', L.filter(function (n) { return n.dias === 0; })) + sec('Próximos', L.filter(function (n) { return n.dias > 0; }));
    return '<div class="nt-h"><div><b>Notificações</b><small>' + (T.length ? T.length + (T.length === 1 ? ' pendência' : ' pendências') : 'Tudo em dia') + '</small></div><span class="nt-pills">' + pills + '</span></div>'
      + fil
      + (nl ? '<div class="nt-rd"><span>' + nl + (nl === 1 ? ' não lida' : ' não lidas') + '</span><button type="button" class="nt-rd-b" data-nlidas>Marcar todas como lidas</button></div>' : '')
      + pushBox()
      + (L.length ? '<div class="nt-l">' + corpo + (L.length > limiteLista ? '<button type="button" class="btn sm ghost nt-mais" data-nmais>Mostrar mais ' + Math.min(POR_VEZ, L.length - limiteLista) + '</button>' : '') + '</div>'
        : '<div class="nt-e"><svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg><b>Nenhuma notificação no momento</b><span>Entregas, provas, agendamentos e recebimentos aparecem 2 dias antes. Retornos do CRM e conferências de portal, no próprio dia.</span></div>')
      + '<div class="nt-f"><span>O número no sino mostra as não lidas</span><a href="#/agenda/prazos" data-nclose>Ver agenda <svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a></div>';
  }
  function abrirPainel() {
    var p = $('notifPanel'), b = $('btnNotif');
    filtro = ''; limiteLista = POR_VEZ;
    var L = itens(); contar(L);
    p._html = painelHTML(L); p.innerHTML = p._html; p.hidden = false; b.setAttribute('aria-expanded', 'true');
    fecharAlerta(true);
  }
  function fecharPainel() { var p = $('notifPanel'); if (!p || p.hidden) return; p.hidden = true; $('btnNotif').setAttribute('aria-expanded', 'false'); }
  CA.abrirNotificacoes = abrirPainel;

  /* ---------- Alerta automático ---------- */
  function fecharAlerta(lembrar) {
    var a = $('notifAlert'); if (!a || a.hidden) return;
    a.hidden = true; if (lembrar) { fechadoAssin = ultimaAssin; fechadoEm = Date.now(); }
  }
  /* Recebe só os itens em atraso: o alerta automático não dispara para o que ainda vai vencer */
  function mostrarAlerta(L) {
    var a = $('notifAlert'), atr = L.length;
    var tit = atr === 1 ? '1 item em atraso' : atr + ' itens em atraso';
    var html = '<div class="na-h"><span class="na-ic"><svg viewBox="0 0 24 24"><path d="M12 4.5 21 19.5H3Z"/><path d="M12 10.2v4.1"/><circle cx="12" cy="16.9" r=".4"/></svg></span><div><b>' + tit + '</b><span>O aviso volta até cada item ser resolvido.</span></div>'
      + '<button type="button" class="na-x" data-nx aria-label="Fechar aviso"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>'
      + '<div class="na-l">' + L.slice(0, 3).map(function (n) { return linha(n, true); }).join('') + '</div>'
      + '<div class="na-f">' + (L.length > 3 ? '<span>+ ' + (L.length - 3) + (L.length - 3 === 1 ? ' item' : ' itens') + ' na central</span>' : '<span></span>') + '<button type="button" class="btn sm ghost" data-nx>Depois</button><button type="button" class="btn sm primary" data-nall>Ver notificações</button></div>';
    if (a.className !== 'nt-alert late') a.className = 'nt-alert late';
    // mesmo conteúdo já na tela: não redesenha (sem piscar). Caixa vazia sempre é redesenhada, para nunca mostrar só a borda.
    if (a._html !== html || !a.firstElementChild) { a.innerHTML = html; a._html = html; }
    if (a.hidden) a.hidden = false;
  }

  CA.atualizarNotificacoes = function () {
    var b = $('btnNotif'); if (!b || !CA.S.data) return;
    if (!gravando && !tentar && Object.keys(pend).length) tentar = setTimeout(gravarLidas, 1500); // marcações que ficaram só neste aparelho
    if (CA.push && !CA.push.synced) CA.push.sync();
    var T = itens(); contar(T);
    var p = $('notifPanel'); if (p && !p.hidden) pintar(p, painelHTML(T)); // painel fechado: não monta o HTML à toa
    // o alerta automático só aparece para o que já venceu; prazos a vencer ficam apenas na central
    var L = atrasados(T);
    ultimaAssin = L.map(function (n) { return n.k + '@' + n.dias; }).join('|');
    if (!L.length) { fecharAlerta(false); return; }
    // reaparece em cada entrada no sistema, quando surge pendência nova ou a cada hora
    var mudou = fechadoAssin !== null && L.some(function (n) { return fechadoAssin.indexOf(n.k + '@' + n.dias) < 0; });
    if (fechadoAssin === null || mudou || Date.now() - fechadoEm > REAVISO_MS) { if (p && !p.hidden) return; mostrarAlerta(L); }
    else { var a = $('notifAlert'); if (a && !a.hidden) mostrarAlerta(L); }
  };
  CA.resetNotificacoes = function () { fechadoAssin = null; fechadoEm = 0; fecharAlerta(false); fecharPainel(); };

  /* Chama a atualização a cada render da tela */
  var render0 = CA.render;
  CA.render = function () { var r = render0.apply(this, arguments); try { CA.atualizarNotificacoes(); } catch (e) { if (window.console) console.error(e); } return r; };
  setInterval(function () { try { CA.atualizarNotificacoes(); } catch (e) {} }, 5 * 60 * 1000);
  // O sino também acompanha dados que chegam sem redesenhar a tela (sincronização com formulário aberto,
  // lançamentos feitos pelo artefato ou outro aparelho) e a virada do dia.
  var pull0 = CA.pull;
  CA.pull = function () { return pull0.apply(this, arguments).then(function (v) { try { sincronizar(); } catch (e) {} return v; }); };
  setInterval(function () { try { sincronizar(); } catch (e) {} }, 60 * 1000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { try { sincronizar(); } catch (e) {} } });

  /* Eventos */
  function acao(el) {
    var act = el.getAttribute('data-nact'); if (!act) return;
    var card = el.closest('[data-nkey]'), k = card && card.getAttribute('data-nkey');
    fecharPainel(); fecharAlerta(true);
    CA.action(act, el);
    if (k) marcarLidas([k]); // abrir ou resolver conta como lida (grava depois que o formulário fechar)
  }
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t.closest('#btnNotif')) { var p = $('notifPanel'); p.hidden ? abrirPainel() : fecharPainel(); return; }
    var inP = t.closest('#notifPanel'), inA = t.closest('#notifAlert');
    if (inP || inA) {
      var el = t.closest('[data-nact]'); if (el) return acao(el);
      var lb = t.closest('[data-nlida]'); if (lb) return marcarLidas([lb.getAttribute('data-nlida')]);
      if (t.closest('[data-nlidas]')) return marcarLidas(doFiltro(itens()).map(chaveLida));
      var fb = t.closest('[data-nfil]'); if (fb) { filtro = fb.getAttribute('data-nfil'); limiteLista = POR_VEZ; refreshPainel(); var ls = document.querySelector('#notifPanel .nt-l'); if (ls) ls.scrollTop = 0; var fo = document.querySelector('#notifPanel [data-nfil="' + filtro + '"]'); if (fo) fo.focus({ preventScroll: true }); return; }
      if (t.closest('[data-nmais]')) { limiteLista += POR_VEZ; return refreshPainel(); }
      if (t.closest('[data-nx]')) return fecharAlerta(true);
      if (t.closest('[data-nall]')) return abrirPainel();
      if (t.closest('[data-nclose]')) return fecharPainel();
      return;
    }
    fecharPainel();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { fecharPainel(); } });
})(window.CA);
