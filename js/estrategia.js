/* Planejamento Estratégico: telas e gravações. As contas ficam em js/estrategia-motor.js.
   Nenhum cadastro é repetido aqui: clientes, financeiro, serviços, catálogo, CRM e ponto são lidos de onde já estão (CA.M e ponto).
   No conjunto "strategy" da base ficam só os registros próprios da seção, um por item, separados por "tipo":
     meta · config (premissas) · campanha · grupo (medição do grupo do WhatsApp) · plano (estratégia aprovada de um mês) ·
     estrategia (ação aceita, em execução, avaliada ou recusada)
   Sugestões são calculadas na hora e só viram registro quando o gestor decide. Decisão registrada nunca é trocada pelo sistema:
   se os dados mudarem, a tela avisa e quem revê é o gestor. */
'use strict';
(function (CA) {
  var esc = CA.esc, brl = CA.brl, dbr = CA.dbr, ic = CA.icon, $ = CA.$, E = window.ESTRATEGIA, DS = 'strategy', V = CA.VIEWS;
  CA.ICONS.rota = '<path d="M4 20 9 9l4 5 7-10"/><path d="M15 4h5v5"/>';
  if (!CA.AREAS.some(function (a) { return a.id === 'estrategia'; })) {
    var pos = CA.AREAS.map(function (a) { return a.id; }).indexOf('crm') + 1;
    CA.AREAS.splice(pos, 0, { id: 'estrategia', label: 'Planejamento', icon: 'rota', subs: [['visao', 'Decisões do mês'], ['metas', 'Metas e projeções'], ['analises', 'Análises'], ['historico', 'Histórico']] });
  }

  /* ---------- Retrato da base para o motor (refeito só quando a base ou o ponto mudam) ---------- */
  var cache = null;
  function reg(d) { return d && Array.isArray(d[DS]) ? d[DS] : []; }
  function horas() {
    var P = window.PONTO, dados = CA.PontoEstado && CA.PontoEstado.dados; if (!P || !dados || !dados.jornadas || !dados.jornadas.length) return null;
    var o = { porMes: {}, porServico: {} }, ag = new Date(), ini = dados.jornadas.map(function (j) { return P.diaBR(j.inicio).slice(0, 7); }).sort()[0], fim = CA.today().slice(0, 7), min = CA.ymAdd(fim, -11); if (ini < min) ini = min;
    for (var m = ini; m <= fim; m = CA.ymAdd(m, 1)) { var f = P.fechamento(dados, m, 0, ag); o.porMes[m] = f.horas; f.porTrabalho.forEach(function (t) { if (t.ref_uid) o.porServico[t.ref_uid] = (o.porServico[t.ref_uid] || 0) + P.horasDec(t.ms); }); }
    return o;
  }
  function D() {
    var M = CA.M(), em = CA.PontoEstado ? CA.PontoEstado.em : 0; if (cache && cache.M === M && cache.em === em) return cache.D;
    var p1 = {}, ult = {}; M.rpay.forEach(function (p) { if (p.valor > 0 && CA.isISO(p.data) && (!p1[p.cid] || p.data < p1[p.cid])) p1[p.cid] = p.data; });
    M.spay.forEach(function (p) { var k = p.sid + '|' + p.cid; if (!ult[k] || p.data > ult[k]) ult[k] = p.data; });
    var dt = function (v) { v = CA.normDate(v); return CA.isISO(v) ? v : ''; };
    var o = {
      hoje: M.hoje, reg: reg(CA.S.data), horas: horas(),
      fin: M.fin.map(function (f) { return { data: f.data, ym: f.ym, rec: f.rec, desp: f.desp, tipo: f.tipo, cid: f.r._clientId || '', nome: f.tipo === 'desp' ? f.desc : '', auto: f.r._autoRecorrente === '1', conf: !!f.r['Pagamento conferido em'] }; }),
      recs: recorrentes(M.hoje),
      mens: M.rcl.filter(function (x) { return x.valor > 0 || x.status === 'Ativo'; }).map(function (x) {
        var c = M.cById[x.cid], ini = [x.inicio, p1[x.cid]].filter(CA.isISO).sort()[0] || dt(c && c.desde) || dt(x.r._createdAt);
        return { uid: x.uid, cid: x.cid, nome: x.nome, status: x.status, valor: x.valor, inicio: ini, pausa: dt(x.r['Data Pausa']), arquivo: dt(x.r['Data Arquivamento']), reativ: dt(x.r['Data Reativação']), ult: x.ult, prox: x.prox, dias: x.dias, aberto: x.cobrar, taxas: CA.taxaMeses(x.r) };
      }),
      serv: M.services.map(function (s) { return { uid: s.uid, sid: s.sid, cid: s.cid, nome: s.nome, servico: s.servico, total: s.total, rec: s.rec, saldo: s.saldo, dc: s.dc || '', entregue: s.entregue || '', done: s.done, cancel: s.ent === 'Cancelado', extra: s.extra, prazo: s.prazo, proxPgto: s.proxPgto || '', ultPgto: ult[s.sid + '|' + s.cid] || '' }; }),
      spay: M.spay.map(function (p) { return { sid: p.sid, cid: p.cid, data: p.data, valor: p.valor, servico: p.servico }; }),
      rpay: M.rpay.map(function (p) { return { cid: p.cid, comp: p.comp, data: p.data, valor: p.valor }; }),
      crm: M.crm.map(function (c) { return { uid: c.uid, nome: c.nome, status: c.status, nivel: c.nivel, valor: c.valor, follow: c.follow, contato: c.contato || '', fechamento: dt(c.r['Data de fechamento']), origem: c.origem, campanha: c.campanha, cid: c.r._clientId || c.r['ID Cliente'] || '', servico: c.servico }; }),
      cat: M.catalog.map(function (c) { return { uid: c.uid, nome: c.nome, cat: c.cat, valor: c.valor, promo: c.promo, status: c.status }; })
    };
    cache = { M: M, em: em, D: o }; return o;
  }
  CA.estrategiaDados = D;
  /* recorrentes ativas e os meses em que ainda falta lançar, pelas mesmas regras da rotina do banco (js/recorrentes.js) */
  function recorrentes(hoje) {
    var d = CA.S.data, R = CA._rec; return (Array.isArray(d.recurringExpenses) ? d.recurringExpenses : []).filter(function (r) { return r && r.situacao === 'ativa' && CA.num(r.valor) > 0; }).map(function (r) {
      var o = { nome: r.nome, valor: CA.num(r.valor), pend: {} }, ini = R.desde(r); for (var i = 0, m = hoje.slice(0, 7); i <= 12; i++, m = CA.ymAdd(m, 1)) { var v = CA.dueIn(m, +r.dia); if (v >= ini && !(CA.isISO(r.fim) && v > r.fim) && !R.situacao(d, r, m).t) o.pend[m] = 1; } return o;
    });
  }
  function ponto() { // tempo de execução vem do módulo de ponto; sem ele, a seção funciona e diz o que falta
    var P = CA.PontoEstado; if (!P || P.dados || P.carregando || P.semModulo || P.erro || !CA.carregarPonto) return;
    var p = CA.carregarPonto(); if (p && p.then) p.then(function () { if (P.dados && CA.S.data && CA.S.route.area === 'estrategia') CA.renderQuiet(); });
  }
  CA.campanhasAbertas = function (atual) { return reg(CA.S.data).filter(function (r) { return r.tipo === 'campanha' && r.situacao !== 'arquivada' && (r._uid === atual || (r.situacao !== 'encerrada' && !(CA.isISO(r.fim) && r.fim < CA.today()))); }).map(function (r) { return [r._uid, r.nome]; }); };

  /* ---------- Peças ---------- */
  function T(s) { return esc(s).replace(/-?R\$[ \u00a0][\d.]+,\d{2}/g, function (v) { return '<span class="pv">' + v.replace(/[ \u00a0]/, '&nbsp;') + '</span>'; }); } // valores em textos respeitam "Ocultar valores"
  function n1(v) { return String(Math.round(v * 10) / 10).replace('.', ','); }
  function pc(v) { return v == null ? '—' : Math.round(v * 100) + '%'; }
  function F(ind, v) { return v == null ? '—' : E.IND[ind].dinheiro ? '<span class="pv">' + brl(v) + '</span>' : String(Math.round(v)); }
  function head(t, s, a) { return '<div class="page-head"><div><h1>' + t + '</h1><p>' + s + '</p></div>' + (a ? '<div class="page-actions">' + a + '</div>' : '') + '</div>'; }
  function btn(l, a, c, x) { return '<button type="button" class="btn ' + (c || '') + '" data-act="' + a + '"' + (x || '') + '>' + l + '</button>'; }
  function lb(l, a, i, x, c) { return CA.views.lbtn(ic(i) + l, a, x || '', c); }
  function painel(cls, t, sub, corpo, ac) { return '<section class="panel ' + cls + '"><div class="panel-h"><div><h2>' + t + '</h2>' + (sub ? '<p class="muted">' + sub + '</p>' : '') + '</div>' + (ac || '') + '</div><div class="panel-b">' + corpo + '</div></section>'; }
  function grp(k, t, s, n, tom, corpo, ab) { return '<details class="grp" data-k="' + k + '"' + (ab ? ' open' : '') + '><summary><span class="tone ' + tom + '"></span>' + ic('chev').replace('<svg', '<svg class="chev"') + '<span class="t">' + t + (s ? '<small>' + s + '</small>' : '') + '</span><span class="count">' + n + '</span></summary>' + corpo + '</details>'; }
  function lista(l) { return '<ul class="es-li">' + l.map(function (x) { return '<li>' + T(x) + '</li>'; }).join('') + '</ul>'; }
  var TOM = { adiantada: 'in', cumprida: 'in', dentro: 'info', atrasada: 'out', nao: 'out', futura: 'mute', sem: 'warn' }, COR = { adiantada: 'var(--c-green)', cumprida: 'var(--c-green)', dentro: 'var(--c-blue)', atrasada: 'var(--c-red)', nao: 'var(--c-red)', futura: 'var(--c-sky)', sem: 'var(--muted)' };
  function barra(a) { var p = Math.max(0, Math.min(100, (a.pct || 0) * 100)), e = a.esperado != null && !a.futura && !a.encerrada ? Math.max(0, Math.min(100, a.esperado / a.planejado * 100)) : null; return '<div class="pr-bar" role="img" aria-label="' + Math.round(p) + '% da meta"><i style="width:' + p + '%;background:' + COR[a.sit] + '"></i>' + (e != null ? '<em style="left:' + e + '%" title="Onde deveria estar hoje"></em>' : '') + '</div>'; }

  function ano(d) {
    var y = d.hoje.slice(0, 4), l = E.metas(d).map(function (m) { return m.periodo.slice(0, 4); }), u = CA.S.ui.esAno;
    var ys = l.concat([y]).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort();
    return { y: ys.indexOf(u) >= 0 ? u : l.indexOf(y) >= 0 ? y : ys.filter(function (v) { return v > y && l.indexOf(v) >= 0; })[0] || y, ys: ys };
  }
  function selAno(a) { return a.ys.length < 2 ? '' : '<div class="seg" role="group" aria-label="Ano">' + a.ys.map(function (y) { return '<button type="button" data-act="esAno" data-v="' + y + '" aria-pressed="' + (y === a.y) + '">' + y + '</button>'; }).join('') + '</div>'; }

  /* gráfico: colunas = realizado, linha cheia = planejado, linha tracejada = projeção */
  function grafico(id, d, ind, y, alt) {
    var s = E.serie(d, ind, y), m = ind === 'mensalistas', fv = function (v) { return v == null ? '—' : m ? n1(v) : '<span class="pv">' + brl(v) + '</span>'; };
    var ymH = d.hoje.slice(0, 7), temR = s.real.some(function (v) { return v != null; });
    var leg = '<div class="hero-leg">' + (temR ? '<span><i class="sq" style="background:var(--c-blue)"></i>Realizado</span>' : '') + '<span><i class="ln-c" style="background:var(--c-green)"></i>Planejado</span><span><i class="ln-c es-dash"></i>Projeção (estimativa)</span></div>';
    return leg + CA.chart(id, { height: alt || 240, labels: s.meses, ticks: function (i, ev) { return i % Math.min(2, ev) ? '' : CA.MES3[i]; }, yfmt: m ? function (v) { return String(Math.round(v * 10) / 10).replace('.', ','); } : undefined, aria: (m ? 'Mensalistas ativos' : 'Receita acumulada') + ' em ' + y + ': planejado, realizado e projeção',
      series: [{ type: 'bar', color: 'var(--c-blue)', values: s.real }, { type: 'line', color: 'var(--c-green)', values: s.plano, endDot: false }, { type: 'dash', color: 'var(--c-orange)', values: s.proj }],
      tip: function (i) { return CA.tipMonth(CA.ymLabel(s.meses[i]) + (s.meses[i] === ymH ? ' · em andamento' : ''), [['Planejado', fv(s.plano[i]), 'var(--c-green)'], ['Realizado', fv(s.real[i]), 'var(--c-blue)'], ['Projeção', fv(s.proj[i]), 'var(--c-orange)']], s.proj[i] != null ? 'Estimativa entre ' + fv(s.con[i]) + ' (conservador) e ' + fv(s.oti[i]) + ' (otimista)' : m ? 'Meses passados são reconstruídos pelas datas de início, pausa e saída' : ''); } });
  }
  function vazioMetas() { return '<div class="panel">' + CA.views.empty('Nenhuma meta cadastrada', 'Cadastre a primeira meta para acompanhar planejado, realizado e projeção.') + '<p class="es-ctr">' + btn(ic('plus') + 'Nova meta', 'esMeta', 'primary') + '</p></div>'; }

  /* ================= PEÇAS DA CENTRAL ================= */
  /* de onde vem cada número: registrado · meta · projeção · estimativa · premissa */
  var ORI = { reg: 'Registrado', meta: 'Meta', proj: 'Projeção', est: 'Estimativa', pre: 'Premissa' };
  function ori(k) { return '<i class="pe-or ' + k + '">' + ORI[k] + '</i>'; }
  function bloco(n, t, sub, corpo, ac, cls) { return '<section class="panel pe-bl ' + (cls || '') + '" aria-label="' + t + '"><header class="pe-bh"><div><h2>' + t + '</h2>' + (sub ? '<p>' + sub + '</p>' : '') + '</div>' + (ac || '') + '</header>' + corpo + '</section>'; }
  function aberto(k) { return !!(CA.S.ui.esAb || {})[k]; }
  /* linha que abre: cabeçalho sempre visível, detalhe sob demanda */
  function linha(k, cab, det, botao, cls) { var on = aberto(k), id = 'pex-' + k.replace(/[^\w-]/g, '_'); return '<li class="pe-ln' + (cls ? ' ' + cls : '') + '"><div class="pe-lt"><button type="button" class="pe-lb" data-act="esAbre" data-k="' + esc(k) + '" aria-expanded="' + on + '" aria-controls="' + id + '">' + cab + ic('chev').replace('<svg', '<svg class="chev"') + '</button>' + (botao ? '<div class="pe-lx">' + botao + '</div>' : '') + '</div><div class="pe-ld" id="' + id + '"' + (on ? '' : ' hidden') + '>' + det + '</div></li>'; }
  function dl(l) { return '<dl class="es-dl">' + l.filter(Boolean).map(function (x) { return '<div><dt>' + x[0] + '</dt><dd class="num">' + x[1] + '</dd></div>'; }).join('') + '</dl>'; }
  function R$(v) { return '<span class="pv">' + brl(v) + '</span>'; }
  function medidaTxt(M, v) { return v == null ? '—' : M.dinheiro ? R$(v) : String(v); }
  function mesNome(ym) { return CA.MES[+ym.slice(5, 7) - 1].toLowerCase(); }
  function mesDe(e) { return String(e.chave || '').slice(-7) || String(e.inicio || '').slice(0, 7); }
  function acoesReg() { return reg(CA.S.data).filter(function (r) { return r.tipo === 'estrategia'; }); }
  function viva(e) { return /^(aceita|em_execucao|concluida)$/.test(e.situacao); }

  function mesSel(d) {
    var h = d.hoje.slice(0, 7), y = CA.S.ui.esYm || h, max = CA.ymAdd(h, 12), min = CA.ymAdd(h, -24); y = y > max ? max : y < min ? min : y; CA.S.ui.esYm = y === h ? '' : y; return y;
  }
  function navMes(ym, h) { return (ym !== h ? '<button type="button" class="btn-ghost sm" data-act="esMes" data-v="">Mês atual</button>' : '') + '<div class="month-nav"><button type="button" data-act="esMes" data-v="' + CA.ymAdd(ym, -1) + '" aria-label="Mês anterior">' + ic('left') + '</button><span>' + CA.ymLabel(ym) + '</span><button type="button" data-act="esMes" data-v="' + CA.ymAdd(ym, 1) + '" aria-label="Próximo mês">' + ic('chev') + '</button></div>'; }

  /* ================= DECISÕES DO MÊS ================= */
  V['estrategia/visao'] = function () {
    ponto(); var d = D(), h = d.hoje.slice(0, 7), ym = mesSel(d), G = E.diagnostico(d, ym), dias = CA.days(d.hoje, CA.monthEnd(h)), px = CA.ymAdd(h, 1);
    var sub = { passado: 'Mês encerrado: resultados registrados.', atual: 'Mês em andamento, até ' + dbr(d.hoje).slice(0, 5) + '.', futuro: 'Mês futuro: os números são projeções.' }[G.tempo];
    var out = head('Planejamento estratégico', sub, navMes(ym, h));
    if (ym === h && dias <= 10 && !E.planoDe(d, px)) out += '<button type="button" class="pe-dica" data-act="esMes" data-v="' + px + '">' + ic('cal') + '<span>' + (dias === 0 ? CA.MES[+h.slice(5) - 1] + ' termina hoje' : (dias === 1 ? 'Falta 1 dia' : 'Faltam ' + dias + ' dias') + ' para ' + mesNome(h) + ' acabar') + '. <b>Definir a estratégia de ' + mesNome(px) + '</b></span>' + ic('chev') + '</button>';
    return '<div class="pe">' + out + blDiag(d, G) + blEstr(d, G) + blPlano(d, G) + blAcomp(d, G) + blConf(d) + '</div>';
  };

  /* 1. Diagnóstico */
  function varia(v, ref, inverso) { if (v == null || !(ref > 0)) return ''; var p = Math.round((v - ref) / ref * 100); if (!p) return '<em class="pe-v">igual ao habitual</em>'; return '<em class="pe-v ' + ((p > 0) !== !!inverso ? 'in' : 'out') + '">' + (p > 0 ? '▲ ' : '▼ ') + Math.abs(p) + '%</em>'; }
  function blDiag(d, G) {
    var t = G.tempo, fut = t === 'futuro', n = G.ref.n, base = n >= 2 && !fut, I = function (l, v, f, x) { return '<div class="pe-in"><span class="pe-il">' + l + (x ? ' ' + x : '') + '</span><b class="num">' + v + '</b><small>' + f + '</small></div>'; };
    var cmp = base ? (t === 'atual' ? 'vs. mesmo dia, média de ' : 'vs. média de ') + n + ' meses' : fut ? 'em ' + mesNome(G.ym) : 'sem meses para comparar', mv = G.mov;
    var metas = [G.metaRec, G.metaMens].filter(Boolean), mt = metas.length ? metas.map(function (a) { return '<span class="pe-mt"><span>' + (a.ind === 'receita' ? 'Receita' : 'Mensalistas') + '</span>' + barra(a) + '<b>' + pc(a.pct) + '</b></span>'; }).join('') : G.metaAno ? '<span class="pe-mt"><span>Receita do ano</span>' + barra(G.metaAno) + '<b>' + pc(G.metaAno.pct) + '</b></span>' : '';
    // a origem comum fica no título do bloco; no número, só o que foge dela
    var out = '<div class="pe-sit ' + G.nivel + '"><span class="pe-luz" aria-hidden="true"></span><p>' + esc(G.frase) + '.</p></div><div class="pe-ins">'
      + I('Receita', R$(G.rec), varia(G.rec, base ? G.ref.rec : null) + ' ' + cmp + (t === 'atual' ? '<br>fim do mês: ' + R$(G.fimRec) + ' ' + ori('proj') : ''))
      + I('Despesas', R$(G.desp), (fut ? 'recorrentes e média das avulsas' : varia(G.desp, base ? G.ref.desp : null, true) + ' ' + cmp) + (t === 'atual' ? '<br>fim do mês: ' + R$(G.fimDesp) + ' ' + ori('est') : ''), fut ? ori('est') : '')
      + I('Lucro', '<span class="' + (G.lucro < 0 ? 'out' : '') + '">' + R$(G.lucro) + '</span>', (G.margem == null ? 'sem receita no mês' : 'margem de ' + pc(G.margem)) + (t === 'atual' ? '<br>fim do mês: ' + R$(G.fimLucro) + ' ' + ori('proj') : ''))
      + I('Mensalistas', String(Math.round(G.ativos)), fut ? 'hoje são ' + G.ativosAntes + ', no ritmo recente' : mv.liquido ? '<em class="pe-v ' + (mv.liquido > 0 ? 'in' : 'out') + '">' + (mv.liquido > 0 ? '+' : '−') + Math.abs(mv.liquido) + ' no mês</em> ' + (mv.entradas + mv.reativacoes) + ' entraram, ' + mv.saidas + ' saíram' : mv.saidas ? 'estável: ' + mv.saidas + (mv.saidas === 1 ? ' entrou e 1 saiu' : ' entraram e ' + mv.saidas + ' saíram') : 'sem entradas nem saídas')
      + '<div class="pe-in pe-im"><span class="pe-il">Metas</span>' + (mt || '<small>Nenhuma meta para este período.</small><a href="#/estrategia/metas">Cadastrar meta</a>') + '</div></div>';
    if (G.pontos.length) out += '<div class="pe-mel"><h3>O que precisa melhorar</h3><ul>' + G.pontos.slice(0, 3).map(function (x) { return '<li class="g' + x.g + '"><b>' + T(x.t) + '</b><span>' + T(x.d) + '</span></li>'; }).join('') + '</ul>' + (G.pontos.length > 3 ? '<details class="es-pre"><summary>Mais ' + (G.pontos.length - 3) + '</summary>' + lista(G.pontos.slice(3).map(function (x) { return x.t + '. ' + x.d; })) + '</details>' : '') + '</div>';
    return bloco(1, 'Diagnóstico', '', out, ori(fut ? 'proj' : 'reg'));
  }

  /* 2. Estratégia do mês */
  function blEstr(d, G) {
    var ym = G.ym, p = E.planoDe(d, ym), L = E.estrategias(d, ym), top = L[0], pas = G.tempo === 'passado', nome = 'Estratégia de ' + mesNome(ym);
    if (!p && pas) return bloco(2, nome, '', '<p class="pe-vz">Nenhuma estratégia foi aprovada para este mês.</p>');
    if (!p && !top) return '';
    var x = p || top, ot = L.filter(function (e) { return e.foco !== x.foco; }).slice(0, 2), porque = (p ? p.porque : top.porque) || [], r = p ? E.avaliarPlano(d, p) : null, corpo = '<div class="pe-es"><div class="pe-e1"><h3>' + esc(x.nome) + '</h3><p class="pe-ob">' + T(x.objetivo) + '</p>'
      + '<p class="pe-ep">Época: ' + E.EPOCA[+ym.slice(5) - 1] + ' ' + ori('pre') + '</p></div><div class="pe-e2"><h3 class="pe-h4">Por que esta estratégia</h3>' + lista(porque.slice(0, 4)) + '</div></div>';
    if (r && r.M && r.comecou) { var RS = { atingiu: ['Objetivo atingido', 'in'], parcial: ['Resultado parcial', 'warn'], nao: ['Objetivo não atingido', 'out'] }[r.resultado]; corpo += '<div class="pe-re"><span>' + r.M.nome.charAt(0).toUpperCase() + r.M.nome.slice(1) + ': <b>' + medidaTxt(r.M, r.atual) + '</b> ' + ori('reg') + (+p.alvo || r.M.menor ? ', ' + (r.M.limite ? 'limite de ' : 'objetivo de ') + medidaTxt(r.M, +p.alvo) + ' ' + ori('meta') : '') + '</span>' + (r.fechado && RS ? '<span class="chip ' + RS[1] + '">' + RS[0] + '</span>' : '') + '</div>'; }
    if (p && !pas && top && top.foco !== p.foco && top.pontos > 30) corpo += '<p class="note info">Os dados de hoje apontam para <b>' + esc(top.nome) + '</b>. Sua decisão continua valendo até você trocar.</p>';
    if (!pas) corpo += '<div class="pe-eb">' + (p ? '' : btn('Aprovar estratégia', 'esAprovar', 'primary', ' data-k="' + x.foco + '"')) + (ot.length ? '<button type="button" class="btn-ghost sm" data-act="esAbre" data-k="outras" aria-expanded="' + aberto('outras') + '" aria-controls="pex-outras">' + (p ? 'Trocar estratégia' : 'Ver outras opções') + '</button>' : '') + '</div>'
      + '<div id="pex-outras" class="pe-ot"' + (aberto('outras') ? '' : ' hidden') + '>' + ot.map(function (e) { return '<div class="es-cb"><b>' + esc(e.nome) + '</b><p class="es-s">' + T(e.objetivo) + '</p>' + lista(e.porque.slice(0, 2)) + '<div class="es-ac">' + btn('Escolher esta', 'esAprovar', 'sm', ' data-k="' + e.foco + '"') + '</div></div>'; }).join('') + '</div>';
    return bloco(2, nome, '', corpo, p ? '<span class="chip in">Aprovada em ' + dbr(p.em).slice(0, 5) + '</span>' : '<span class="chip info">Sugestão do sistema</span>', 'pe-dest');
  }

  /* 3. Plano de ação */
  var CH = { sugerida: ['Sugerida', 'info'], aceita: ['Aceita', 'act'], em_execucao: ['Em execução', 'act'], concluida: ['A avaliar', 'warn'], avaliada: ['Avaliada', 'in'], nao_executada: ['Recusada', 'mute'] }, RES = { atingiu: ['Atingiu o objetivo', 'in'], parcial: ['Resultado parcial', 'warn'], nao: ['Não atingiu', 'out'] };
  function linhaAcao(d, x, i, sug) {
    var M = E.MEDIDAS[x.medida], S = sug ? 'sugerida' : x.situacao, k = sug ? 's:' + x.chave : x._uid, a = sug ? null : E.acompanhar(d, x), u = sug ? ' data-k="' + esc(x.regra) + '"' : ' data-uid="' + esc(x._uid) + '"', fim = sug ? x.ate : x.fim, atual = sug ? E.medir(d, x.medida, x.inicio, fim) : S === 'avaliada' ? x.obtido : a.a.atual;
    var ch = S === 'avaliada' ? RES[x.resultado] || RES.nao : a && a.st === 'atrasada' ? ['Atrasada', 'out'] : CH[S], C = function (l, v) { return '<span class="pe-c"><i>' + l + '</i><span>' + v + '</span></span>'; };
    var cab = '<span class="pe-n">' + (i || '') + '</span><span class="pe-m"><b>' + T(x.titulo) + '</b><span>' + T(x.acao) + '</span></span>' + C('Prazo', dbr(fim).slice(0, 5)) + C('Meta esperada', T(x.objetivo || '')) + C('Indicador', M ? M.nome.charAt(0).toUpperCase() + M.nome.slice(1) + '<b>' + medidaTxt(M, atual) + ' <small>' + (M.limite ? 'limite ' : M.menor ? 'objetivo ' : 'de ') + medidaTxt(M, +x.alvo) + '</small></b>' : '—') + '<span class="pe-c pe-ch"><span class="chip ' + ch[1] + '">' + ch[0] + '</span></span>';
    var b1 = S === 'sugerida' ? btn('Aceitar', 'esAceitar', 'sm', u) : S === 'aceita' ? btn('Começar', 'esSit', 'sm', u + ' data-v="em_execucao"') : S === 'em_execucao' ? (a.a.pode ? btn('Concluir', 'esSit', 'sm', u + ' data-v="concluida"') : btn('Registrar', 'esFeito', 'sm', u)) : S === 'concluida' ? (a.a.pode ? btn('Avaliar', 'esAvaliar', 'sm', u) : '') : '';
    var b2 = S === 'sugerida' ? lb('Rejeitar', 'esRecusar', 'x', u) : S === 'aceita' ? lb('Desistir', 'esSit', 'x', u + ' data-v="nao_executada"') : S === 'em_execucao' ? (a.a.pode ? lb('Registrar andamento', 'esFeito', 'edit', u) : lb('Concluir execução', 'esSit', 'check', u + ' data-v="concluida"')) + lb('Desistir', 'esSit', 'x', u + ' data-v="nao_executada"') : S === 'concluida' ? lb('Corrigir andamento', 'esFeito', 'edit', u) : '';
    var ps = x.passos0 || (sug ? x.passos : x.como) || [], diag = sug ? x.diag : x.diagnostico, dados = (x.dados || []).concat(x.premissa ? [x.premissa] : []);
    var det = '<div class="pe-dt"><div><h3 class="pe-h4">Como executar</h3>' + (ps.length ? '<ol class="es-li">' + ps.map(function (q) { return '<li>' + T(q) + '</li>'; }).join('') + '</ol>' : '<p class="es-s">' + T(x.acao) + '</p>') + '<p class="es-s">Volume: ' + T(x.quantidade || '') + '</p></div><div><h3 class="pe-h4">Por que</h3><p class="es-s">' + T(diag || '') + '</p>' + (x.continuidade ? '<p class="note info">' + T(x.continuidade) + '</p>' : '') + (dados.length ? lista(dados) : '') + '</div></div>'
      + (S === 'nao_executada' && x.motivo ? '<p class="es-s">Motivo: ' + esc(x.motivo) + '</p>' : '') + (S === 'avaliada' && ((x.causas || []).length || x.nota) ? '<h3 class="pe-h4">Avaliação</h3>' + lista((x.causas || []).concat(x.nota ? [x.nota] : [])) : '') + (a && a.ajuste && viva(x) ? '<p class="pe-aj">' + T(a.ajuste) + '</p>' : '') + (b2 ? '<div class="es-ac">' + b2 + '</div>' : '');
    return linha(k, cab, det, b1, 'pe-ac ' + (x.prioridade || ''));
  }
  function blPlano(d, G) {
    var ym = G.ym, h = d.hoje.slice(0, 7), P = E.planoDe(d, ym), foco = P ? E.FOCOS[P.foco] : null, sg = E.estrategias(d, ym)[0], rg = foco ? foco.regras : sg ? E.FOCOS[sg.foco].regras : [], ORD = { alta: 0, media: 1, baixa: 2 }, pf = function (x) { var i = rg.indexOf(x.regra); return i < 0 ? 5 : i; }, od = function (a, b) { return pf(a) - pf(b) || ORD[a.prioridade] - ORD[b.prioridade]; };
    var A = acoesReg(), at = A.filter(function (e) { return viva(e) && (mesDe(e) === ym || (ym === h && mesDe(e) < h)); }).sort(od), fe = A.filter(function (e) { return !viva(e) && mesDe(e) === ym; }), su = E.recomendar(d, ym).sort(od);
    var cab = '<div class="pe-cb" aria-hidden="true"><span></span><span>O que fazer</span><span>Prazo</span><span>Meta esperada</span><span>Indicador</span><span>Situação</span></div>', n = 0, todas = at.map(function (e) { return [e, false]; }).concat(su.map(function (r) { return [r, true]; })), cr = function (l) { return l.map(function (x) { return linhaAcao(d, x[0], ++n, x[1]); }).join(''); }, topo = Math.max(3, Math.min(5, at.length));
    if (!todas.length && !fe.length) return G.tempo === 'passado' ? '' : bloco(3, 'Plano de ação', '', '<p class="pe-vz">Os dados atuais não sustentam uma ação específica para este mês.</p>');
    var corpo = (todas.length ? cab + '<ol class="pe-ls">' + cr(todas.slice(0, topo)) + '</ol>' : '<p class="pe-vz">Nenhuma ação em aberto.</p>');
    if (todas.length > topo) corpo += '<details class="pe-mais grp0" data-pe="mais"' + (aberto('mais') ? ' open' : '') + '><summary>Mais ' + (todas.length - topo) + (todas.length - topo === 1 ? ' ação' : ' ações') + ' de menor prioridade</summary><ol class="pe-ls">' + cr(todas.slice(topo)) + '</ol></details>';
    if (fe.length) { n = 0; corpo += '<details class="pe-mais grp0" data-pe="fech"' + (aberto('fech') || !todas.length ? ' open' : '') + '><summary>' + fe.length + (fe.length === 1 ? ' decisão encerrada' : ' decisões encerradas') + '</summary><ol class="pe-ls">' + fe.map(function (e) { return linhaAcao(d, e, 0, false); }).join('') + '</ol></details>'; }
    return bloco(3, 'Plano de ação', at.length ? at.length + (at.length === 1 ? ' ação em andamento' : ' ações em andamento') + (su.length ? ', ' + su.length + (su.length === 1 ? ' sugerida' : ' sugeridas') : '') : 'Toque em uma ação para ver como executar', corpo);
  }

  /* 4. Acompanhamento */
  function blAcomp(d, G) {
    var y = G.ym.slice(0, 4), ms = E.metas(d).filter(function (m) { return m.periodo.slice(0, 4) === y; }), temM = ms.some(function (m) { return m.indicador === 'mensalistas'; }), temR = ms.some(function (m) { return m.indicador === 'receita' && m.periodo === y; }), g = CA.S.ui.esGr || (temR ? 'receita' : 'mensalistas'); if (g === 'receita' && !temR && temM) g = 'mensalistas'; if (g === 'mensalistas' && !temM && temR) g = 'receita';
    var graf = temM || temR ? '<div class="pe-gr"><div class="pe-gh"><h3>Evolução das metas em ' + y + '</h3>' + (temM && temR ? '<div class="seg es" role="group" aria-label="Indicador">' + [['receita', 'Receita'], ['mensalistas', 'Mensalistas']].map(function (q) { return '<button type="button" data-act="esGr" data-v="' + q[0] + '" aria-pressed="' + (g === q[0]) + '">' + q[1] + '</button>'; }).join('') + '</div>' : '') + '</div>' + grafico('esEvo', d, g, y, 230) + '</div>' : '';
    var av = [G.metaRec, G.metaMens, G.metaAno].filter(function (a) { return a && !a.futura && a.esperado != null; }), dv = av.length ? '<h3>Desvio em relação ao plano</h3><div class="tbl-wrap"><table class="tbl pe-dv"><thead><tr><th>Meta</th><th class="r">Esperado</th><th class="r">Registrado</th><th class="r">Desvio</th></tr></thead><tbody>' + av.map(function (a) { var s = a.I.dinheiro ? function (v) { return R$(v); } : function (v) { return n1(v); }, q = a.desvio; return '<tr><td>' + (a.ind === 'receita' ? 'Receita' : 'Mensalistas') + (a.P.tipo === 'ano' ? ' do ano' : ' do mês') + '</td><td class="r num">' + s(a.esperado) + '</td><td class="r num">' + s(a.realizado) + '</td><td class="r num strong ' + (a.sit === 'atrasada' || a.sit === 'nao' ? 'out' : q > 0 ? 'in' : '') + '">' + (q > 0 ? '+' : '') + s(q) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '';
    var A = acoesReg().filter(function (e) { return e.situacao !== 'nao_executada' && (mesDe(e) === G.ym || (G.tempo === 'atual' && viva(e) && mesDe(e) < G.ym)); });
    var ex = '<h3>Execução das ações</h3>' + (A.length ? '<ul class="pe-ex">' + A.map(function (e) { var a = E.acompanhar(d, e), q = Math.round(a.exec * 100), M = a.a.M, cor = a.st === 'atrasada' ? 'var(--c-red)' : a.st === 'semResultado' ? 'var(--c-yellow)' : 'var(--c-blue)'; return '<li><div><b>' + T(e.titulo) + '</b><span>' + a.fez + ' de ' + a.planejado + '</span></div><div class="pr-bar" role="img" aria-label="' + q + '% executado"><i style="width:' + q + '%;background:' + cor + '"></i>' + (viva(e) && a.tempo > 0 && a.tempo < 1 ? '<em style="left:' + a.tempo * 100 + '%" title="Onde deveria estar hoje"></em>' : '') + '</div><small>' + (M ? 'Resultado: ' + medidaTxt(M, e.situacao === 'avaliada' ? e.obtido : a.a.atual) + (M.limite ? ', limite ' : M.menor ? ', objetivo ' : ' de ') + medidaTxt(M, +e.alvo) + '. ' : '') + (e.situacao === 'avaliada' ? (RES[e.resultado] || RES.nao)[0] + '.' : T(a.ajuste)) + '</small></li>'; }).join('') + '</ul>' : '<p class="pe-vz">' + (G.tempo === 'passado' ? 'Nenhuma ação foi acompanhada neste mês.' : 'Aprove a estratégia ou aceite uma ação para acompanhar a execução aqui.') + '</p>');
    return bloco(4, 'Acompanhamento dos resultados', '', '<div class="pe-2">' + graf + '<div>' + dv + ex + '</div></div>');
  }

  /* Confiabilidade */
  function blConf(d) {
    var K = E.conferencia(d), B = E.base(d), c = B.cfg, pr = []; if (c.mensalidadeNova != null) pr.push('mensalidade para novos clientes de ' + brl(c.mensalidadeNova)); if (c.conversao != null) pr.push('conversão de ' + c.conversao + '%'); if (c.capacidadeHoras) pr.push(c.capacidadeHoras + ' horas por mês');
    return '<details class="panel pe-cf" data-pe="conf"' + (aberto('conf') || K.duplicadas.length ? ' open' : '') + '><summary>' + ic('chev').replace('<svg', '<svg class="chev"') + '<span><b>Confiabilidade dos dados</b>' + (K.duplicadas.length ? '<em class="out"> Possível despesa em dobro</em>' : '<em> Nenhuma despesa em dobro</em>') + '</span></summary><div class="pe-dt"><div><h3 class="pe-h4">O que cada marca quer dizer</h3><dl class="pe-lg"><div><dt>' + ori('reg') + '</dt><dd>está lançado na base, despesas automáticas incluídas</dd></div><div><dt>' + ori('meta') + '</dt><dd>valor definido por você</dd></div><div><dt>' + ori('proj') + '</dt><dd>cálculo a partir do ritmo recente e da época do ano</dd></div><div><dt>' + ori('est') + '</dt><dd>soma de recorrentes a vencer e média das avulsas</dd></div><div><dt>' + ori('pre') + '</dt><dd>suposição que não vem da base' + (pr.length ? ': ' + T(pr.join(', ')) : '') + '</dd></div></dl></div><div><h3 class="pe-h4">Limitações de hoje</h3>' + lista(K.limites) + '<div class="es-ac">' + lb('Ajustar premissas', 'esPrem', 'edit') + '</div></div></div></details>';
  }

  /* ================= METAS E PROJEÇÕES ================= */
  function previsaoTxt(a) {
    if (!a.previsao) return a.encerrada ? '' : 'Sem base para prever';
    var p = a.previsao, f = function (v) { return F(a.ind, v); };
    return f(p.ref) + (p.con != null ? ' <small>(de ' + f(p.con) + ' a ' + f(p.oti) + ')</small>' : '');
  }
  function ritmoTxt(a) {
    var r = a.ritmo; if (!r) return a.resta > 0 ? '—' : 'Meta alcançada';
    if (a.I.fluxo) return F(a.ind, a.I.dinheiro ? r.valor : Math.ceil(r.valor)) + (r.por === 'mes' ? ' por mês' : ' em ' + r.dias + (r.dias === 1 ? ' dia' : ' dias'));
    return n1(r.valor) + (a.ind === 'grupo' ? ' membros por mês' : ' líquidos por mês') + (r.brutos != null && r.brutos > r.liquido ? ' <small>(cerca de ' + r.brutos + ' entradas até o fim, repondo saídas)</small>' : '');
  }
  function linhaMeta(a) {
    var m = a.meta, u = ' data-uid="' + esc(m._uid) + '"', rev = Array.isArray(m.revisoes) ? m.revisoes : [];
    var cab = '<span class="pe-m"><b>' + esc(a.I.nome) + '</b><span>' + esc(a.P.nome) + '</span></span><span class="pe-pg">' + (a.pct == null ? '' : barra(a)) + '</span><span class="pe-c pe-vl"><b class="num">' + F(a.ind, a.realizado) + '</b><small>de ' + F(a.ind, a.planejado) + ' · ' + pc(a.pct) + '</small></span><span class="pe-c pe-ch"><span class="chip ' + TOM[a.sit] + '">' + a.sitNome + '</span></span>';
    var det = (a.falta ? '<p class="note">' + esc(a.falta) + '</p>' : dl([[a.excede > 0 ? 'Acima da meta' : 'Falta', F(a.ind, a.excede > 0 ? a.excede : a.resta)], a.futura || a.encerrada ? null : ['Esperado até hoje', a.I.dinheiro ? F(a.ind, a.esperado) : n1(a.esperado)], a.encerrada ? null : ['Ritmo necessário', ritmoTxt(a)], a.encerrada ? null : ['Previsão no fim', previsaoTxt(a)]])) + (m.obs ? '<p class="es-s">' + T(m.obs) + '</p>' : '') + (rev.length ? '<p class="es-s">Revisada ' + rev.length + (rev.length === 1 ? ' vez' : ' vezes') + '. Plano original: ' + F(a.ind, m.original && m.original.valor) + '.</p>' : '') + '<div class="es-ac">' + lb('Revisar', 'esMeta', 'edit', u) + lb('Arquivar', 'esMetaArq', 'archive', u) + '</div>';
    return linha(m._uid, cab, det, '', 'pe-me');
  }
  V['estrategia/metas'] = function () {
    ponto(); var d = D(), a = ano(d), out = head('Metas e projeções', 'Toque em uma meta para ver o ritmo necessário e a previsão.', selAno(a) + btn(ic('edit') + 'Premissas', 'esPrem') + btn(ic('plus') + 'Nova meta', 'esMeta', 'primary'));
    var L = E.metas(d).filter(function (m) { return m.periodo.slice(0, 4) === a.y; }).map(function (m) { return E.avaliarMeta(d, m); }); if (!L.length) return out + vazioMetas();
    var ord = { ano: 0, semestre: 1, trimestre: 2, mes: 3 }, od = function (x, y) { return ord[x.P.tipo] - ord[y.P.tipo] || (x.P.a < y.P.a ? -1 : x.P.a > y.P.a ? 1 : x.ind < y.ind ? 1 : -1); }, ls = function (l) { return '<ul class="pe-ls">' + l.sort(od).map(linhaMeta).join('') + '</ul>'; };
    var pri = L.filter(function (x) { return !x.encerrada && (x.P.tipo !== 'mes' || !x.futura); }), fut = L.filter(function (x) { return x.futura && x.P.tipo === 'mes'; }), fim = L.filter(function (x) { return x.encerrada; });
    out += '<div class="pe">'; if (pri.length) out += bloco(0, 'Metas de ' + a.y, '', ls(pri)); out += '<div class="groups">' + (fut.length ? grp('es-fut', 'Próximos meses', '', fut.length, 'info', ls(fut), !pri.length) : '') + (fim.length ? grp('es-fim', 'Encerradas', '', fim.length, 'mute', ls(fim), !pri.length && !fut.length) : '') + '</div>';
    return out + '<div class="grid">' + cenarios(d, a.y) + composicao(d, a.y) + '</div></div>';
  };
  function cenarios(d, y) {
    var ate = y + '-12', B = E.base(d), c = B.cfg.cen, ks = ['con', 'ref', 'oti'], ps = ks.map(function (k) { return E.projetar(d, k, ate).filter(function (p) { return p.ym.slice(0, 4) === y; }); });
    if (!ps[0].length) return '';
    var ct = B.cart, pr = ['Mensalistas: ' + (ct.novos == null ? 'ainda não há dois meses completos com pagamentos individualizados, então a carteira atual é mantida.' : 'média de ' + n1(ct.novos) + ' entradas e ' + n1(ct.txSaida * 100) + '% de saídas por mês, nos últimos ' + ct.n + ' meses completos' + (ct.conf !== 'boa' ? ' (histórico curto)' : '') + '.'),
      'Serviços: ' + (B.serv.media == null ? 'sem histórico suficiente; só entram valores contratados com data de pagamento.' : 'média de ' + brl(B.serv.media) + ' por mês, ajustada pela época do ano.'),
      'Recebimento das mensalidades: ' + (B.rec.taxa == null ? 'ainda sem medição; considerado integral.' : pc(B.rec.taxa) + ' do valor devido, medido nas últimas ' + B.rec.n + ' competências.'),
      'Época do ano: ' + (B.S.meses ? 'índice calculado para ' + B.S.meses + ' dos 12 meses, com peso reduzido porque há poucos anos de histórico.' : 'ainda sem histórico suficiente.'),
      'Conservador usa ' + c.con.novos + '% das entradas, ' + c.con.saidas + '% das saídas e ' + c.con.serv + '% dos serviços da referência; otimista usa ' + c.oti.novos + '%, ' + c.oti.saidas + '% e ' + c.oti.serv + '%.'];
    var mes = ps[1].map(function (p, i) { return '<tr><td class="strong"><span class="es-g">' + CA.MES[+p.ym.slice(5, 7) - 1] + '</span><span class="es-p">' + CA.MES3[+p.ym.slice(5, 7) - 1] + '</span></td>' + [0, 1, 2].map(function (k) { var q = ps[k][i]; return '<td class="r num"><span class="pv">' + brl(q.receita) + '</span><span class="sub">' + n1(q.ativos) + ' ativos</span></td>'; }).join('') + '</tr>'; }).join('');
    var cab = '<thead><tr><th>Período</th><th class="r">Conservador</th><th class="r">Referência</th><th class="r">Otimista</th></tr></thead>', linhas = mes, tri = ps[0].length > 4;
    if (tri) { linhas = ''; [0, 3, 6, 9].forEach(function (q) { var l = ps.map(function (z) { return z.filter(function (p) { var m = +p.ym.slice(5, 7) - 1; return m >= q && m < q + 3; }); }); if (l[0].length) linhas += '<tr><td class="strong">' + (q / 3 + 1) + 'º tri</td>' + l.map(function (z) { return '<td class="r num"><span class="pv">' + brl(z.reduce(function (t, p) { return t + p.receita; }, 0)) + '</span><span class="sub">' + n1(z[z.length - 1].ativos) + ' ativos</span></td>'; }).join('') + '</tr>'; }); }
    var tot = ps.map(function (l) { return l.reduce(function (t, p) { return t + p.receita; }, 0); });
    return painel('c7', 'Cenários para ' + y, 'Estimativas de recebimento e de mensalistas no fim de cada período', '<div class="tbl-wrap"><table class="tbl es-cen">' + cab + '<tbody>' + linhas + '<tr><td class="strong">Soma</td>' + tot.map(function (t) { return '<td class="r num strong"><span class="pv">' + brl(t) + '</span></td>'; }).join('') + '</tr></tbody></table></div>' + (tri ? '<details class="es-pre"><summary>Mês a mês</summary><div class="tbl-wrap"><table class="tbl es-cen">' + cab + '<tbody>' + mes + '</tbody></table></div></details>' : '') + '<details class="es-pre"><summary>De onde saem estes números</summary>' + lista(pr) + '</details>', lb('Ajustar premissas', 'esPrem', 'edit'));
  }
  function composicao(d, y) {
    var c = E.composicao(d, y); if (!c) return painel('c5', 'De onde vem a receita', '', CA.views.empty('Falta uma meta anual de receita e metas mensais de mensalistas', 'Com as duas, o sistema mostra quanto precisa vir de serviços.'));
    var p = Math.min(100, c.mens / c.meta * 100);
    return painel('c5', 'De onde vem a receita', 'Se o plano de mensalistas se cumprir em ' + y, '<div class="es-comp"><div class="mix"><i style="width:' + p + '%;background:var(--in)"></i><i style="width:' + (100 - p) + '%;background:var(--c-orange)"></i></div><dl class="es-dl"><div><dt>Mensalidades</dt><dd class="num pv">' + brl(c.mens) + '</dd></div><div><dt>Precisa vir de serviços</dt><dd class="num pv">' + brl(c.serv) + '</dd></div><div><dt>Serviços, por mês</dt><dd class="num pv">' + brl(c.servMes) + '</dd></div><div><dt>Média recente de serviços</dt><dd class="num pv">' + (c.servHoje == null ? 'sem histórico' : brl(c.servHoje)) + '</dd></div></dl></div>'
      + '<p class="es-s">Conta de planejamento, não promessa: usa as metas de mensalistas, o valor atual de cada contrato, a mensalidade para novos clientes e ' + (c.recMedida ? pc(c.taxaRec) + ' de recebimento.' : 'recebimento integral, ainda não medido.') + '</p>');
  }

  /* ================= ANÁLISES ================= */
  function sec(k, t, sub, corpo) { return '<details class="grp pe-an" data-k="' + k + '"><summary><span class="tone act"></span>' + ic('chev').replace('<svg', '<svg class="chev"') + '<span class="t">' + t + '<small>' + sub + '</small></span></summary><div class="pe-anb">' + corpo + '</div></details>'; }
  V['estrategia/analises'] = function () {
    ponto(); var d = D(), a = ano(d), n = E.necessidade(d), P = E.precos(d), K = E.marketing(d), g = K.geral, R = E.riscos(d, a.y), at = K.campanhas.filter(function (c) { return c.sit === 'ativa'; }).length;
    var out = head('Análises', 'Os estudos por trás das decisões. Abra o que precisar consultar.', btn(ic('users') + 'Medir grupo', 'esGrupo') + btn(ic('plus') + 'Nova campanha', 'esCamp', 'primary'));
    return out + '<div class="groups pe">' + sec('es-a-sv', 'Quanto vender para fechar o mês', n.alvo == null ? 'Simule um valor pelo catálogo' : n.faltaNovo > 0 ? 'Faltam <span class="pv">' + brl(n.faltaNovo) + '</span> em contratos novos' : 'O mês já está coberto pelo que foi contratado', calculadora(d))
      + sec('es-a-mk', 'Canais, campanhas e grupo', (g.conf === 'ok' ? 'Conversão de ' + pc(g.taxa) : 'Conversão ainda não confiável') + ' · ' + at + (at === 1 ? ' campanha ativa' : ' campanhas ativas'), marketing(d, K))
      + sec('es-a-pr', 'Preços e promoções', P.faltam.length ? 'Faltam premissas para sugerir' : P.sugestoes.length ? P.sugestoes.length + (P.sugestoes.length === 1 ? ' sugestão' : ' sugestões') : 'Nenhuma mudança se justifica agora', precosTela(d, P))
      + sec('es-a-ri', 'Dificuldades previsíveis em ' + a.y, R.length ? R.length + (R.length === 1 ? ' ponto de atenção' : ' pontos de atenção') : 'Nenhum sinal nos dados atuais', R.length ? '<div class="es-ris">' + R.map(function (r) { return '<div class="es-ri ' + r.nivel + '"><b>' + esc(r.t) + '</b><p>' + T(r.d) + '</p></div>'; }).join('') + '</div>' : '<p class="pe-vz">Os números de hoje não mostram dificuldade à frente.</p>') + '</div>';
  };
  /* catálogo: quantos serviços pagos cobrem o que falta */
  function calculadora(d) {
    var n = E.necessidade(d), sim = CA.numOrNaN(CA.S.ui.esSim), usa = sim > 0 ? sim : n.faltaNovo || 0, C = E.catalogo(d), cap = E.capacidade(d), out = '';
    var nome = CA.MES[+n.ym.slice(5, 7) - 1].toLowerCase(), P = function (l, v) { return '<div><dt>' + l + '</dt><dd class="num pv">' + v + '</dd></div>'; };
    if (n.alvo == null) out += '<p class="note">Não há meta de receita que inclua ' + nome + '. Cadastre uma meta mensal ou digite um valor abaixo para simular.</p>';
    else out += '<dl class="es-dl w">' + P(n.origem === 'definida' ? 'Meta de ' + nome : 'Referência calculada', brl(n.alvo)) + P('Já recebido', brl(n.recebido)) + P('Mensalidades esperadas', brl(n.mensEsperado)) + P('Serviços contratados a receber', brl(n.contratado)) + P('Falta em contratos novos', brl(n.faltaNovo)) + '</dl>' + (n.origem === 'calculada' ? '<p class="es-s">Você não definiu meta para ' + nome + '. A referência divide o que falta da meta de ' + esc(n.de.toLowerCase()) + ' pelos meses restantes, conforme a época do ano.</p>' : '');
    out += '<div class="es-sim"><label for="esSim">Simular outro valor</label><input id="esSim" type="text" inputmode="decimal" autocomplete="off" placeholder="' + (n.faltaNovo > 0 ? n.faltaNovo.toFixed(2).replace('.', ',') : 'Ex.: 1.000,00') + '" value="' + esc(CA.S.ui.esSim || '') + '"></div>';
    var it = C.filter(function (c) { return c.preco > 0; }).sort(function (a, b) { return b.n6 - a.n6 || b.preco - a.preco; }), semP = C.length - it.length;
    if (usa > 0) {
      var cb = E.combinacoes(d, usa); if (cb.length) out += '<h2 class="es-t">Combinações que cobrem ' + '<span class="pv">' + brl(usa) + '</span></h2><div class="es-cards dentro">' + cb.map(function (c) {
        var av = c.vezes > 2 ? 'Isso é ' + n1(c.vezes) + ' vezes o ritmo mensal recente. Difícil de sustentar em um mês.' : '', hh = c.horas != null ? c.horas > (cap.ok ? cap.livres : Infinity) ? 'Exige ' + n1(c.horas) + ' h e há ' + n1(cap.livres) + ' h livres.' : n1(c.horas) + ' h de trabalho.' : '';
        return '<div class="es-cb"><b>' + esc(c.nome) + '</b><ul>' + c.itens.map(function (x) { return '<li><span>' + x.n + ' × ' + esc(x.c.nome) + '</span><span class="num pv">' + brl(x.total) + '</span></li>'; }).join('') + '</ul><p><span>' + c.n + (c.n === 1 ? ' contratação paga' : ' contratações pagas') + '</span><b class="num pv">' + brl(c.total) + '</b></p>' + (hh ? '<small>' + hh + '</small>' : '') + (av ? '<small class="out">' + av + '</small>' : '') + '</div>';
      }).join('') + '</div>';
    } else if (n.alvo != null) out += '<p class="note info">O que já entrou somado ao contratado cobre o mês. Falta receber, não vender.</p>';
    out += grp('es-cat', 'Serviço por serviço', usa > 0 ? 'Quantos de cada um, sozinho, cobririam o valor' : 'Preços e andamento do mês', it.length, 'act', '<div class="tbl-wrap"><table class="tbl stack es-svt"><thead><tr><th>Serviço</th><th class="r">Preço usado</th><th class="r">Necessários</th><th class="r">Contratados no mês</th><th class="r">Concluídos</th><th class="r">Pagos</th><th class="r">Recebido no mês</th></tr></thead><tbody>'
      + it.map(function (c) { var q = usa > 0 ? E.quantos(usa, c.preco) : null; return '<tr><td><span class="strong">' + esc(c.nome) + '</span><span class="sub">' + (c.n6 ? c.n6 + (c.n6 === 1 ? ' contratação' : ' contratações') + ' em 6 meses' : 'sem contratações em 6 meses') + (c.horas ? ' · ' + n1(c.horas.h) + ' h cada' : '') + (c.porHora ? ' · <span class="pv">' + brl(c.porHora) + '</span>/h' : '') + '</span></td><td class="r num"><span class="pv">' + brl(c.preco) + '</span><span class="sub">' + esc(c.fonte) + '</span></td><td class="r num strong">' + (q == null ? '—' : q + ' <span class="sub">' + (q === 1 ? 'paga' : 'pagas') + '</span>') + '</td><td class="r num hide-m">' + c.mes.contratados + '</td><td class="r num hide-m">' + c.mes.concluidos + '</td><td class="r num hide-m">' + c.mes.pagos + (c.mes.parciais ? '<span class="sub">' + c.mes.parciais + ' em aberto</span>' : '') + '</td><td class="r num hide-m"><span class="pv">' + brl(c.mes.recebido) + '</span></td></tr>'; }).join('') + '</tbody></table></div>', !!CA.S.ui.esSim);
    return '<p class="es-s">Serviço concluído não é dinheiro recebido: a conta só considera contratações pagas por inteiro. <a href="#/servicos/catalogo">Abrir o catálogo</a></p>' + out + (semP ? '<p class="es-s">' + semP + (semP === 1 ? ' serviço do catálogo está' : ' serviços do catálogo estão') + ' sem preço e sem contratos recentes, e ' + (semP === 1 ? 'ficou' : 'ficaram') + ' fora da conta.</p>' : '');
  }

  function confTxt(c) { return c.conf === 'pouca' ? 'poucos dados' : c.conf === 'vies' ? 'quase só fechados registrados' : c.fechados + ' de ' + c.n; }
  function marketing(d, K) {
    var g = K.geral, G = K.grupo.medicoes, u = G[G.length - 1], p = G[G.length - 2], d30 = CA.addDays(d.hoje, -30), nv = d.crm.filter(function (c) { return c.contato >= d30; }), out = '<dl class="es-dl w">' + [['Contatos em 30 dias', nv.length + ' <small>(' + nv.filter(E.qualificado).length + ' qualificados)</small>'], ['Conversão', g.conf === 'ok' ? pc(g.taxa) + ' <small>(' + g.fechados + ' de ' + g.n + ')</small>' : 'não confiável'], ['Grupo do WhatsApp', u ? u.membros + (p ? ' <small>(' + (u.membros >= p.membros ? '+' : '−') + Math.abs(u.membros - p.membros) + ' desde ' + dbr(p.data).slice(0, 5) + ')</small>' : '') : 'sem medição'], ['Contatos sem origem', K.semOrigem + ' <small>de ' + d.crm.length + '</small>']].map(function (x) { return '<div><dt>' + x[0] + '</dt><dd class="num">' + x[1] + '</dd></div>'; }).join('') + '</dl>';
    if (g.conf === 'vies') out += '<p class="note es-gap">O CRM registra ' + g.fechados + ' fechados e só ' + (g.n - g.fechados) + ' que não fecharam. Isso indica que quem desiste não é lançado, então a conversão real é menor do que os ' + pc(g.taxa) + ' calculados. O sistema não usa esse número nas recomendações.</p>';
    out += '<div class="grid">' + painel('c7', 'Resultado por canal', 'Conversão: fechados sobre fechados, perdidos e abertos há mais de 30 dias', '<div class="tbl-wrap"><table class="tbl stack"><thead><tr><th>Canal</th><th class="r">Contatos</th><th class="r">Qualificados</th><th class="r">Fechados</th><th class="r">Conversão</th><th class="r">Recebido</th></tr></thead><tbody>' + K.canais.map(function (c) { var v = c.conv; return '<tr><td><span class="strong">' + esc(c.canal) + '</span></td><td class="r num">' + v.total + '<span class="sub m-lb">contatos</span></td><td class="r num hide-m">' + v.qualificados + '</td><td class="r num hide-m">' + v.fechados + '</td><td class="r num">' + (v.conf === 'ok' ? pc(v.taxa) : '—') + '<span class="sub">' + (v.total ? confTxt(v) : 'sem registros') + '</span></td><td class="r num"><span class="pv">' + brl(c.recebido) + '</span></td></tr>'; }).join('') + '</tbody></table></div><p class="es-s">Qualificado: interesse Quente ou Muito quente, ou que já entrou em negociação. A origem é escolhida na ficha do contato, no CRM.</p>', '<a class="btn-ghost sm" href="#/crm/contatos">Abrir o CRM</a>');
    var r = K.grupo.ritmo, mg = E.metas(d).filter(function (m) { return m.indicador === 'grupo' && E.periodo(m.periodo).b >= d.hoje; })[0], am = mg && E.avaliarMeta(d, mg);
    out += painel('c5', 'Crescimento do grupo', r ? 'Ritmo recente: ' + n1(r.porDia * 30.4) + ' membros por mês' : 'Registre a contagem de tempos em tempos', G.length >= 2 ? CA.chart('esGrupo', { height: 190, labels: G.slice(-24).map(function (x) { return x.data; }), ticks: function (i, ev) { return i % ev ? '' : dbr(G.slice(-24)[i].data).slice(0, 5); }, yfmt: function (v) { return String(Math.round(v)); }, series: [{ type: 'area', color: 'var(--c-green)', values: G.slice(-24).map(function (x) { return x.membros; }) }], aria: 'Membros do grupo em cada medição', tip: function (i) { var x = G.slice(-24)[i]; return CA.tipMonth(dbr(x.data), [['Membros', '<b>' + x.membros + '</b>', 'var(--c-green)']], esc(x.obs || '')); } }) : CA.views.empty(u ? 'Uma medição registrada' : 'Nenhuma medição', 'O sistema não acessa o WhatsApp. Informe a contagem e ele calcula o crescimento.'))
      .replace('</div></section>', (am ? '<p class="es-s">Meta de ' + esc(am.P.nome.toLowerCase()) + ': ' + am.planejado + ' membros · ' + am.sitNome.toLowerCase() + '</p>' : '') + '</div></section>');
    var SC = { ativa: ['Ativa', 'in'], programada: ['Programada', 'info'], encerrada: ['Encerrada', 'mute'] };
    out += painel('c12', 'Campanhas e promoções', 'Contatos entram na campanha pela ficha do CRM. Contratos e recebimentos contam até 60 dias depois do fim.', K.campanhas.length ? '<div class="es-cards dentro">' + K.campanhas.map(function (x) {
      var k = x.k, q = ' data-uid="' + esc(k.uid) + '"', L = function (l, v) { return '<div><dt>' + l + '</dt><dd class="num">' + v + '</dd></div>'; };
      return '<div class="es-cb"><div class="es-h"><b>' + esc(k.nome) + '</b><span class="chip ' + SC[x.sit][1] + '">' + SC[x.sit][0] + '</span></div><p class="es-s">' + esc(k.canal) + ' · ' + dbr(k.inicio) + (k.fim ? ' a ' + dbr(k.fim) : '') + (k.oferta ? '<br>' + T(k.oferta) : '') + '</p><dl class="es-dl">' + L('Contatos', x.contatos + ' <small>(' + x.qualificados + ' qualificados)</small>') + L('Fechados', x.fechados) + L('Contratado', '<span class="pv">' + brl(x.contratado) + '</span>') + L('Recebido', '<span class="pv">' + brl(x.recebido) + '</span>') + (x.investimento ? L('Investido', '<span class="pv">' + brl(x.investimento) + '</span>') + L('Retorno', x.retorno == null ? '—' : pc(x.retorno)) : '') + '</dl><div class="es-ac">' + lb('Editar', 'esCamp', 'edit', q) + (x.sit !== 'encerrada' ? lb('Encerrar', 'esCampFim', 'check', q) : '') + '</div></div>';
    }).join('') + '</div>' : CA.views.empty('Nenhuma campanha registrada', 'Registre a divulgação que você fizer no Status, no grupo ou no Telegram para medir o que ela traz.'));
    return out + '</div>';
  };

  function precosTela(d, P) {
    var corpo = '';
    if (P.faltam.length) corpo = '<p class="note">Sem ' + esc(P.faltam.join(', ').replace(/, ([^,]*)$/, ' e $1')) + ', qualquer preço promocional seria arbitrário. Preencha as premissas para receber sugestões.</p><p>' + btn(ic('edit') + 'Preencher premissas', 'esPrem') + '</p>';
    else {
      corpo = P.sugestoes.length ? '<div class="es-cards dentro">' + P.sugestoes.map(function (s) {
        var L = function (l, v) { return '<div><dt>' + l + '</dt><dd class="num">' + v + '</dd></div>'; }, B = function (v) { return '<span class="pv">' + brl(v) + '</span>'; }, N = { promo: ['Promoção relâmpago', 'warn'], elevar: ['Elevar preço', 'in'], corrigir: ['Preço abaixo da margem', 'out'] }[s.tipo];
        return '<div class="es-cb"><div class="es-h"><b>' + esc(s.c.nome) + '</b><span class="chip ' + N[1] + '">' + N[0] + '</span></div><p class="es-s">' + T(s.motivo) + '</p><dl class="es-dl">' + L('Preço normal', B(s.normal)) + L(s.tipo === 'promo' ? 'Preço promocional' : 'Preço sugerido', B(s.novo))
          + (s.tipo === 'promo' ? L('Desconto', pc(s.desc)) + L('Duração', s.dias + (s.dias === 1 ? ' dia' : ' dias')) + L('Vagas', s.vagas) + L('Receita potencial', B(s.receita)) + L('Margem', 'de ' + pc(s.margemDe) + ' para ' + pc(s.margemPara)) + L('Horas necessárias', n1(s.horas) + ' de ' + n1(P.cap.livres) + ' livres') : L('Margem', 'de ' + pc(s.margemDe) + (s.margemPara != null ? ' para ' + pc(s.margemPara) : ' para o mínimo definido'))) + '</dl>'
          + (s.tipo === 'promo' ? '<small>Para ganhar o mesmo que no preço normal, precisa vender ' + n1(s.equilibrio) + ' vezes a quantidade. Preço mínimo possível: ' + B(s.piso) + '.</small>' : '') + '</div>';
      }).join('') + '</div>' : CA.views.empty('Nenhuma mudança de preço se justifica agora', 'Não há queda de procura, receita faltando com horas livres, nem agenda cheia que peçam isso.');
      if (P.semServico.length) corpo += '<p class="es-s">Fora da análise por falta de dados: ' + esc(P.semServico.map(function (s) { return s.nome + ' (' + s.falta.join(' e ') + ')'; }).join(', ')) + '. ' + lb('Informar custo e tempo', 'esCustos', 'edit') + '</p>';
    }
    return '<p class="es-s">São sugestões: o catálogo só muda se você mudar.</p>' + corpo;
  }


  /* ================= HISTÓRICO ================= */
  V['estrategia/historico'] = function () {
    var d = D(), h = d.hoje.slice(0, 7), L = acoesReg(), Ps = reg(CA.S.data).filter(function (r) { return r.tipo === 'plano'; }), ms = {}, av = L.filter(function (e) { return e.situacao === 'avaliada'; }), ok = av.filter(function (e) { return e.resultado === 'atingiu'; }).length, rev = [];
    L.forEach(function (e) { ms[mesDe(e)] = 1; }); Ps.forEach(function (p) { ms[p.ym] = 1; }); reg(CA.S.data).forEach(function (m) { if (m.tipo === 'meta') (m.revisoes || []).forEach(function (r) { rev.push({ m: m, r: r }); }); }); rev.sort(function (a, b) { return a.r.em < b.r.em ? 1 : -1; });
    var out = head('Histórico', 'O que foi decidido em cada mês e no que deu. O resultado no período não prova que a ação foi a causa.'); if (!L.length && !Ps.length && !rev.length) return out + '<div class="panel">' + CA.views.empty('Nada registrado ainda', 'Aprove a estratégia do mês para começar a formar o histórico.') + '</div>';
    if (av.length) out += '<p class="pe-rs"><b>' + ok + ' de ' + av.length + '</b> ' + (av.length === 1 ? 'ação avaliada atingiu' : 'ações avaliadas atingiram') + ' o objetivo. Esses resultados pesam na escolha das próximas estratégias.</p>';
    out += '<div class="groups pe">' + Object.keys(ms).sort().reverse().map(function (ym) {
      var p = Ps.filter(function (x) { return x.ym === ym; })[0], r = p && E.avaliarPlano(d, p), l = L.filter(function (e) { return mesDe(e) === ym; }), RS = r && r.fechado && r.resultado ? { atingiu: 'objetivo atingido', parcial: 'resultado parcial', nao: 'objetivo não atingido' }[r.resultado] : p ? (ym > h ? 'aprovada' : 'em andamento') : '', tom = r && r.fechado ? { atingiu: 'in', parcial: 'warn', nao: 'out' }[r.resultado] || 'mute' : p ? 'act' : 'mute';
      var c = (p ? '<div class="pe-hp"><b>' + esc(p.nome) + '</b><p class="es-s">' + T(p.objetivo) + '</p>' + (r.M && r.comecou ? '<p class="es-s">' + r.M.nome.charAt(0).toUpperCase() + r.M.nome.slice(1) + ': <b>' + medidaTxt(r.M, r.atual) + '</b>' + (+p.alvo || r.M.menor ? (r.M.limite ? ', limite de ' : ', objetivo de ') + medidaTxt(r.M, +p.alvo) : '') + '.</p>' : '') + (p.trocas || []).map(function (t) { return '<p class="es-s">Trocada em ' + dbr(t.em) + ': antes era ' + esc(t.de) + (t.motivo ? '. Motivo: ' + esc(t.motivo) : '') + '.</p>'; }).join('') + '</div>' : '') + (l.length ? '<ol class="pe-ls">' + l.map(function (e) { return linhaAcao(d, e, 0, false); }).join('') + '</ol>' : '');
      return grp('es-m-' + ym, CA.ymLabel(ym), p ? esc(p.nome) + ' · ' + RS : 'Sem estratégia aprovada', l.length, tom, '<div class="pe-anb">' + c + '</div>', ym === h);
    }).join('');
    if (rev.length) out += grp('es-h-rev', 'Revisões de metas', '', rev.length, 'mute', '<div class="tbl-wrap"><table class="tbl stack"><thead><tr><th>Data</th><th>Meta</th><th class="r">De</th><th class="r">Para</th><th>Motivo</th></tr></thead><tbody>' + rev.map(function (x) { var P = E.periodo(x.m.periodo), I = E.IND[x.m.indicador]; return '<tr><td class="num">' + dbr(x.r.em) + '</td><td><span class="strong">' + esc(I.nome) + '</span><span class="sub">' + esc(P ? P.nome : '') + '</span></td><td class="r num">' + F(x.m.indicador, x.r.de) + '</td><td class="r num strong">' + F(x.m.indicador, x.r.para) + '</td><td>' + esc(x.r.motivo || '') + '</td></tr>'; }).join('') + '</tbody></table></div>');
    return out + '</div>';
  };

  /* ================= FORMULÁRIOS E GRAVAÇÃO ================= */
  var ERR = '<p class="form-err" role="alert" hidden></p>', falha = function (m) { throw new Error(m); };
  function achar(d, uid) { var r = reg(d).filter(function (x) { return x && x._uid === uid; })[0]; return r ? JSON.parse(JSON.stringify(r)) : null; }
  /* grava um registro; se outro aparelho mexeu nele depois que a tela foi aberta, avisa em vez de sobrepor */
  async function gravar(uid, lido, fn, rot, msg, novo) {
    var d = await CA.fresh(), r = achar(d, uid);
    if (lido != null && (!r || String(r._editedAt || '') !== lido)) falha('Este registro foi alterado em outro aparelho. Feche e abra de novo para ver os dados atuais.');
    if (lido === null && r && novo && novo.tipo === 'config') falha('As premissas foram preenchidas em outro aparelho. Feche e abra de novo.');
    if (!r) { if (!novo) falha('Este registro não existe mais na base.'); r = Object.assign({ _uid: uid, _createdAt: CA.ts() }, novo, CA.creator()); }
    fn(r, d); Object.assign(r, CA.editor(CA.ts())); await CA.commit([{ type: 'upsert', dataset: DS, uid: uid, record: r }], rot, msg);
  }
  function campo(id, l, i, c, x) { return '<div class="field ' + (c || '') + '"><label for="' + id + '">' + l + '</label>' + i + (x ? '<small>' + x + '</small>' : '') + '</div>'; }
  function inp(id, t, v, x) { return '<input id="' + id + '" type="' + t + '" value="' + esc(v == null ? '' : v) + '"' + (x || '') + '>'; }
  function din(id, v) { return inp(id, 'text', v == null || v === '' ? '' : CA.num(v).toFixed(2).replace('.', ','), ' inputmode="decimal" placeholder="0,00"'); }
  function dec(id, v, ph) { return inp(id, 'text', v == null ? '' : String(v).replace('.', ','), ' inputmode="decimal" placeholder="' + (ph || '') + '"'); }
  function ops(l, s) { return l.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(s) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); }
  function abrir(o, salvar, pronto) {
    CA.modal({ title: o.t, sub: o.s || '', body: '<div class="form-grid">' + o.b + '</div>' + ERR, foot: [{ label: 'Cancelar', id: 'bNo' }, { label: o.ok || 'Salvar', cls: 'primary', id: 'bOk' }],
      mount: function (m) {
        var v = function (i) { var e = m.querySelector('#' + i); return e ? e.value.trim() : ''; }, b = m.querySelector('#bOk'); m.querySelector('#bNo').onclick = CA.closeModal;
        if (pronto) pronto(m, v);
        b.onclick = function () { CA.run(b, m.querySelector('.form-err'), async function () { if (await salvar(v, m, b) !== false) CA.closeLayers(); }); };
      } });
  }
  function numero(v, nome, min, max) { if (v === '') return null; var n = CA.numOrNaN(v); if (!isFinite(n) || n < min || n > max) falha(nome + ': use um número de ' + String(min).replace('.', ',') + ' a ' + max + '.'); return n; }

  function formMeta(uid) {
    var m0 = uid ? achar(CA.S.data, uid) : null, lido = m0 ? String(m0._editedAt || '') : null, P0 = m0 && E.periodo(m0.periodo), y = ano(D()).y;
    var inds = Object.keys(E.IND).map(function (k) { return [k, E.IND[k].nome]; });
    if (m0) return abrir({ t: 'Revisar meta', s: E.IND[m0.indicador].nome + ', ' + P0.nome.toLowerCase(), b: campo('mtV', 'Nova meta', m0.indicador === 'receita' ? din('mtV', m0.valor) : inp('mtV', 'number', m0.valor, ' min="1" inputmode="numeric"')) + (E.IND[m0.indicador].fluxo ? '' : campo('mtR', 'Ponto de partida (opcional)', inp('mtR', 'number', m0.referencia, ' min="0" inputmode="numeric"'))) + campo('mtM', 'Motivo da revisão', inp('mtM', 'text', '', ' maxlength="200" placeholder="O que mudou"'), 'full', 'O valor original e cada revisão ficam no histórico.') + campo('mtO', 'Observação', inp('mtO', 'text', m0.obs, ' maxlength="240"'), 'full') }, async function (v) {
      var n = CA.numOrNaN(v('mtV')); if (!(n > 0)) falha('Informe a meta.'); if (n !== +m0.valor && v('mtM').length < 3) falha('Diga o motivo da revisão.');
      await gravar(uid, lido, function (r) { if (+r.valor !== n) { r.revisoes = (r.revisoes || []).concat([{ em: CA.today(), de: +r.valor, para: n, motivo: v('mtM') }]); r.valor = n; } if (v('mtR') !== '') r.referencia = +v('mtR'); else delete r.referencia; r.obs = v('mtO'); }, 'meta', 'Meta revisada.');
    });
    abrir({ t: 'Nova meta', s: 'O valor cadastrado agora fica guardado como plano original.', ok: 'Cadastrar', b: campo('mtI', 'Indicador', '<select id="mtI">' + ops(inds, 'receita') + '</select>', 'full') + campo('mtT', 'Período', '<select id="mtT">' + ops([['mes', 'Mensal'], ['trimestre', 'Trimestral'], ['semestre', 'Semestral'], ['ano', 'Anual']], 'mes') + '</select>') + campo('mtY', 'Ano', inp('mtY', 'number', y, ' min="2024" max="2050" inputmode="numeric"')) + '<div id="mtQb">' + campo('mtQ', 'Qual', '<select id="mtQ"></select>') + '</div>' + campo('mtV', 'Meta', inp('mtV', 'text', '', ' inputmode="decimal"')) + '<div id="mtRb">' + campo('mtR', 'Ponto de partida (opcional)', inp('mtR', 'number', '', ' min="0" inputmode="numeric"')) + '</div>' + campo('mtO', 'Observação (opcional)', inp('mtO', 'text', '', ' maxlength="240"'), 'full') }, async function (v) {
      var i = v('mtI'), t = v('mtT'), yy = v('mtY'), per = t === 'ano' ? yy : yy + '-' + v('mtQ'), n = CA.numOrNaN(v('mtV')), P = E.periodo(per);
      if (!P || +yy < 2024 || +yy > 2050) falha('Confira o período.'); if (!(n > 0)) falha('Informe a meta.'); if (i !== 'receita' && n % 1) falha('Use um número inteiro.');
      var u = 'strategy_meta_' + i + '_' + per, d = await CA.fresh(), ex = achar(d, u); if (ex && ex.situacao !== 'arquivada') falha('Já existe meta de ' + E.IND[i].nome.toLowerCase() + ' para ' + P.nome.toLowerCase() + '. Use Revisar.');
      await gravar(u, null, function (r) { if (ex) r.revisoes = (r.revisoes || []).concat([{ em: CA.today(), de: +r.valor, para: n, motivo: 'Meta reaberta' }]); r.valor = n; r.situacao = 'ativa'; r.obs = v('mtO'); if (v('mtR') !== '' && !E.IND[i].fluxo) r.referencia = +v('mtR'); }, 'meta', 'Meta cadastrada.', { tipo: 'meta', indicador: i, periodo: per, original: { valor: n, em: CA.today() }, revisoes: [] });
    }, function (m, v) {
      var q = function () { var t = v('mtT'), l = t === 'mes' ? CA.MES.map(function (x, i) { return [(i < 9 ? '0' : '') + (i + 1), x]; }) : t === 'trimestre' ? [1, 2, 3, 4].map(function (i) { return ['T' + i, i + 'º trimestre']; }) : [['S1', '1º semestre'], ['S2', '2º semestre']]; m.querySelector('#mtQb').hidden = t === 'ano'; m.querySelector('#mtQ').innerHTML = ops(l, ''); }, f = function () { m.querySelector('#mtRb').hidden = !!E.IND[v('mtI')].fluxo; };
      m.querySelector('#mtT').onchange = q; m.querySelector('#mtI').onchange = f; q(); f();
    });
  }
  async function arquivarMeta(uid) {
    var m = achar(CA.S.data, uid); if (!m) return; if (!(await CA.confirm('Arquivar meta', 'A meta sai do acompanhamento e das contas. O registro continua guardado e pode ser reaberto cadastrando o mesmo período.', 'Arquivar'))) return;
    try { await gravar(uid, String(m._editedAt || ''), function (r) { r.situacao = 'arquivada'; }, 'meta-arquivada', 'Meta arquivada.'); } catch (e) { CA.toast(CA.errMsg(e), true); }
  }

  function novaCfg() { return { tipo: 'config', servicos: {}, cenarios: {} }; }
  function formPremissas() {
    var r = achar(CA.S.data, 'strategy_config'), lido = r ? String(r._editedAt || '') : null, c = E.config(reg(CA.S.data)), q = function (k, x) { return dec('cn' + k + x, c.cen[k][x]); };
    abrir({ t: 'Premissas do planejamento', s: 'O que o sistema não tem como medir sozinho. Deixe em branco o que não souber.', b: campo('pM', 'Mensalidade para novos clientes', din('pM', c.mensalidadeNova), '', 'Os contratos atuais mantêm o próprio valor.') + campo('pH', 'Horas por mês para a consultoria', dec('pH', c.capacidadeHoras, 'Ex.: 60')) + campo('pC', 'Valor mínimo da sua hora', din('pC', c.custoHora), '', 'Quanto a hora precisa render para valer a pena.') + campo('pG', 'Margem mínima (%)', dec('pG', c.margemMin, 'Ex.: 20')) + campo('pD', 'Desconto máximo (%)', dec('pD', c.descontoMax, 'Ex.: 15')) + campo('pA', 'Aumento máximo de uma vez (%)', dec('pA', c.reajusteMax, 'Ex.: 10')) + campo('pV', 'Conversão estimada (%)', dec('pV', c.conversao, 'Opcional'), 'full', 'Só é usada enquanto o CRM não tiver dados confiáveis, e aparece como premissa.')
      + '<div class="full es-cnf"><b>Cenários, em % da média recente</b><div class="es-cng"><span></span><span>Entradas</span><span>Saídas</span><span>Serviços</span>' + [['con', 'Conservador'], ['oti', 'Otimista']].map(function (k) { return '<span>' + k[1] + '</span>' + ['novos', 'saidas', 'serv'].map(function (x) { return q(k[0], x).replace('<input', '<input aria-label="' + k[1] + ': ' + x + '"'); }).join(''); }).join('') + '</div></div>' }, async function (v) {
      var o = { mensalidadeNova: numero(v('pM'), 'Mensalidade', 1, 100000), capacidadeHoras: numero(v('pH'), 'Horas por mês', 1, 400), custoHora: numero(v('pC'), 'Valor da hora', 0, 10000), margemMin: numero(v('pG'), 'Margem mínima', 0, 90), descontoMax: numero(v('pD'), 'Desconto máximo', 0, 60), reajusteMax: numero(v('pA'), 'Aumento máximo', 0, 100), conversao: numero(v('pV'), 'Conversão', 1, 100) }, cen = {};
      ['con', 'oti'].forEach(function (k) { cen[k] = {}; ['novos', 'saidas', 'serv'].forEach(function (x) { var n = numero(v('cn' + k + x), 'Cenários', 0, 300); if (n != null) cen[k][x] = n; }); });
      await gravar('strategy_config', lido, function (g) { Object.assign(g, o); g.cenarios = cen; }, 'premissas', 'Premissas salvas.', novaCfg());
    });
  }
  function formCustos() {
    var r = achar(CA.S.data, 'strategy_config'), lido = r ? String(r._editedAt || '') : null, S = r && r.servicos || {}, C = E.catalogo(D()).filter(function (c) { return c.n6 > 0 || S[c.uid]; }).sort(function (a, b) { return b.n6 - a.n6; });
    if (!C.length) return CA.toast('Nenhum serviço do catálogo foi contratado nos últimos 6 meses.');
    abrir({ t: 'Custo e tempo por serviço', s: 'Custo direto é o que você paga para fazer cada um (ferramenta, impressão, terceiros). Se não houver, use 0.', b: '<div class="full es-cst"><span></span><span>Horas</span><span>Custo direto</span>' + C.map(function (c, i) { var s = S[c.uid] || {}, md = !s.horas && c.horas; return '<span><b>' + esc(c.nome) + '</b>' + (md ? '<small>média do ponto: ' + n1(c.horas.h) + ' h</small>' : '') + '</span>' + dec('ch' + i, s.horas == null ? '' : s.horas, md ? n1(c.horas.h) : 'h').replace('<input', '<input aria-label="Horas de ' + esc(c.nome) + '"') + din('cc' + i, s.custo).replace('<input', '<input aria-label="Custo de ' + esc(c.nome) + '"'); }).join('') + '</div>' }, async function (v) {
      var o = {}; C.forEach(function (c, i) { var hh = numero(v('ch' + i), c.nome + ', horas', 0.1, 500), cc = numero(v('cc' + i), c.nome + ', custo', 0, 100000), x = {}; if (hh != null) x.horas = hh; if (cc != null) x.custo = cc; o[c.uid] = x; });
      await gravar('strategy_config', lido, function (g) { g.servicos = Object.assign({}, g.servicos, o); }, 'custos', 'Custos e tempos salvos.', novaCfg());
    });
  }
  function formGrupo() {
    var l = E.marketing(D()).grupo.medicoes, u = l[l.length - 1];
    abrir({ t: 'Medir o grupo do WhatsApp', s: u ? 'Última medição: ' + u.membros + ' membros em ' + dbr(u.data) + '.' : 'Informe quantas pessoas estão no grupo.', b: campo('gN', 'Membros', inp('gN', 'number', '', ' min="0" inputmode="numeric"')) + campo('gD', 'Data', inp('gD', 'date', CA.today(), ' max="' + CA.today() + '"')) + campo('gO', 'Observação (opcional)', inp('gO', 'text', '', ' maxlength="120"'), 'full') }, async function (v) {
      var n = CA.numOrNaN(v('gN')), dt = v('gD'); if (!(n >= 0) || n % 1) falha('Informe a quantidade de membros.'); if (!CA.isISO(dt) || dt > CA.today()) falha('Confira a data.');
      await gravar('strategy_grupo_' + dt, null, function (r) { r.membros = n; r.obs = v('gO'); }, 'grupo', 'Medição registrada.', { tipo: 'grupo', data: dt }); // uma por dia: medir de novo corrige a do dia
    });
  }
  function formCampanha(uid) {
    var k = uid ? achar(CA.S.data, uid) : null, lido = k ? String(k._editedAt || '') : null;
    abrir({ t: k ? 'Editar campanha' : 'Nova campanha', s: 'Registro do que você divulgou. O sistema não envia mensagens.', ok: k ? 'Salvar' : 'Cadastrar', b: campo('kN', 'Nome', inp('kN', 'text', k && k.nome, ' maxlength="70"'), 'full') + campo('kC', 'Canal', '<select id="kC">' + ops(E.CANAIS.map(function (c) { return [c, c]; }), k ? k.canal : E.CANAIS[0]) + '</select>') + campo('kI', 'Investimento (opcional)', din('kI', k && k.investimento)) + campo('kA', 'Início', inp('kA', 'date', k ? k.inicio : CA.today())) + campo('kB', 'Fim', inp('kB', 'date', k && k.fim)) + campo('kO', 'Oferta ou mensagem', inp('kO', 'text', k && k.oferta, ' maxlength="200"'), 'full') }, async function (v) {
      var o = { nome: v('kN').replace(/\s+/g, ' '), canal: v('kC'), inicio: v('kA'), fim: v('kB'), oferta: v('kO'), investimento: numero(v('kI'), 'Investimento', 0, 1000000) }; if (o.nome.length < 3) falha('Informe o nome.'); if (!CA.isISO(o.inicio)) falha('Informe o início.'); if (o.fim && o.fim < o.inicio) falha('O fim é anterior ao início.');
      await gravar(uid || 'strategy_camp_' + CA.slug(o.nome) + '_' + CA.rnd(5), lido, function (r) { Object.assign(r, o); if (!o.fim || o.fim >= CA.today()) r.situacao = 'ativa'; }, 'campanha', k ? 'Campanha atualizada.' : 'Campanha cadastrada.', k ? null : { tipo: 'campanha', situacao: 'ativa' });
    });
  }
  async function encerrarCampanha(uid) { var k = achar(CA.S.data, uid); if (!k) return; try { await gravar(uid, String(k._editedAt || ''), function (r) { r.situacao = 'encerrada'; if (!r.fim || r.fim > CA.today()) r.fim = CA.today() < r.inicio ? r.inicio : CA.today(); }, 'campanha-fim', 'Campanha encerrada.'); } catch (e) { CA.toast(CA.errMsg(e), true); } }

  /* ---------- Ciclo da estratégia ---------- */
  function acaoReg(r, situacao, motivo) {
    var ts = CA.ts(); return Object.assign({ _uid: 'strategy_est_' + CA.slug(r.regra) + '_' + r.chave.slice(-7), _createdAt: ts, _editedAt: ts, tipo: 'estrategia', regra: r.regra, chave: r.chave, area: r.area, titulo: r.titulo, diagnostico: r.diag, dados: r.dados, acao: r.acao, como: r.passos || [], alternativa: r.alternativa, quantidade: r.quantidade, objetivo: r.objetivo, criterio: r.criterio, prioridade: r.prioridade, medida: r.medida, alvo: r.alvo, base: r.base, planejado: r.planejado, inicio: r.inicio, fim: r.ate, situacao: situacao, motivo: motivo || '', feito: 0, passos: [{ em: CA.today(), para: situacao }] }, CA.creator());
  }
  async function decidir(regra, situacao, motivo) {
    var ym = mesSel(D()); await CA.fresh(); var r = E.recomendar(D(), ym).filter(function (x) { return x.regra === regra; })[0]; if (!r) throw new Error('Os dados mudaram ou esta sugestão já foi decidida em outro aparelho.');
    var n = acaoReg(r, situacao, motivo); if (achar(CA.S.data, n._uid)) throw new Error('Esta sugestão já foi decidida em outro aparelho.');
    await CA.commit([{ type: 'upsert', dataset: DS, uid: n._uid, record: n }], 'estrategia', situacao === 'aceita' ? 'Ação aceita. Ela já aparece no acompanhamento.' : 'Decisão registrada.');
  }
  function recusar(k) { abrir({ t: 'Rejeitar ação', s: 'A sugestão não volta neste mês.', ok: 'Rejeitar', b: campo('nM', 'Motivo (opcional)', inp('nM', 'text', '', ' maxlength="160"'), 'full') }, async function (v) { await decidir(k, 'nao_executada', v('nM')); }); }
  /* aprova a estratégia do mês e, junto, as ações marcadas; trocar guarda a anterior no histórico do plano */
  function formAprovar(foco) {
    var d = D(), ym = mesSel(d), x = E.estrategias(d, ym).filter(function (e) { return e.foco === foco; })[0]; if (!x) return CA.toast('Os dados mudaram e esta opção não se aplica mais.', true);
    var p0 = E.planoDe(d, ym), lido = p0 ? String(p0._editedAt || '') : null, R = E.recomendar(d, ym).sort(function (a, b) { var i = x.regras.indexOf(a.regra), j = x.regras.indexOf(b.regra); return (i < 0 ? 9 : i) - (j < 0 ? 9 : j); }).slice(0, 5);
    abrir({ t: (p0 ? 'Trocar para: ' : 'Aprovar: ') + x.nome, s: CA.ymLabel(ym), ok: p0 ? 'Trocar estratégia' : 'Aprovar', b: '<p class="full es-s">' + T(x.objetivo) + '</p>' + (p0 ? campo('apM', 'Motivo da troca', inp('apM', 'text', '', ' maxlength="160"'), 'full', 'A estratégia anterior e as ações já aceitas continuam no histórico.') : '') + (R.length ? '<fieldset class="full pe-fs"><legend>Aceitar junto estas ações</legend>' + R.map(function (r) { return '<label><input type="checkbox" value="' + esc(r.regra) + '"' + (x.regras.indexOf(r.regra) >= 0 ? ' checked' : '') + '><span><b>' + T(r.titulo) + '</b><small>até ' + dbr(r.ate).slice(0, 5) + ' · ' + T(r.objetivo) + '</small></span></label>'; }).join('') + '</fieldset>' : '') }, async function (v, m) {
      var mk = [].slice.call(m.querySelectorAll('.pe-fs input:checked')).map(function (i) { return i.value; }); if (p0 && v('apM').length < 3) falha('Diga o motivo da troca.');
      var dd = await CA.fresh(), uid = 'strategy_plano_' + ym, at = achar(dd, uid), ts = CA.ts(); if ((at ? String(at._editedAt || '') : null) !== lido) falha('A estratégia deste mês foi alterada em outro aparelho. Feche e veja a decisão atual.');
      var p = at || Object.assign({ _uid: uid, _createdAt: ts, tipo: 'plano', ym: ym, trocas: [] }, CA.creator()); if (at) p.trocas = (p.trocas || []).concat([{ em: CA.today(), de: at.nome, foco: at.foco, motivo: v('apM') }]).slice(-12);
      Object.assign(p, { foco: x.foco, nome: x.nome, objetivo: x.objetivo, medida: x.medida, alvo: x.alvo, porque: x.porque, em: CA.today() }, CA.editor(ts));
      var ops = [{ type: 'upsert', dataset: DS, uid: uid, record: p }]; E.recomendar(D(), ym).forEach(function (r) { if (mk.indexOf(r.regra) < 0) return; var n = acaoReg(r, 'aceita'); if (!achar(dd, n._uid)) ops.push({ type: 'upsert', dataset: DS, uid: n._uid, record: n }); });
      await CA.commit(ops, 'plano-mes', at ? 'Estratégia trocada.' : 'Estratégia de ' + mesNome(ym) + ' aprovada.'); CA.S.ui.esAb = Object.assign({}, CA.S.ui.esAb, { outras: false });
    });
  }
  async function mudarSit(uid, para) { var e = achar(CA.S.data, uid); if (!e) return; if (para === 'concluida' && !(+e.feito > 0)) { CA.toast('Antes de concluir, registre quanto da ação foi feito.', true); return formFeito(uid); } try { await gravar(uid, String(e._editedAt || ''), function (r) { r.situacao = para; r.passos = (r.passos || []).concat([{ em: CA.today(), para: para }]); }, 'estrategia-' + para, para === 'em_execucao' ? 'Execução iniciada.' : para === 'concluida' ? 'Execução concluída. Falta avaliar o resultado.' : 'Ação encerrada sem execução.'); } catch (x) { CA.toast(CA.errMsg(x), true); } }
  function formFeito(uid) {
    var e = achar(CA.S.data, uid); if (!e) return;
    abrir({ t: 'Registrar andamento', s: e.titulo, b: campo('fF', 'Quanto já foi feito', inp('fF', 'number', e.feito || '', ' min="0" inputmode="numeric"'), 'full', 'Planejado: ' + T(e.quantidade)) }, async function (v) { var n = CA.numOrNaN(v('fF')); if (!(n >= 0)) falha('Informe a quantidade.'); await gravar(uid, String(e._editedAt || ''), function (r) { r.feito = n; }, 'estrategia-andamento', 'Andamento registrado.'); });
  }
  function formAvaliar(uid) {
    var e = achar(CA.S.data, uid); if (!e) return; var a = E.avaliarEstrategia(D(), e); if (!a.pode) return CA.toast(a.motivo || 'Ainda não é possível avaliar.', true);
    var R = RES[a.resultado]; abrir({ t: 'Avaliar resultado', s: e.titulo, ok: 'Registrar avaliação', b: '<div class="full es-aval"><span class="chip ' + R[1] + '">' + R[0] + '</span><p>' + a.M.nome.charAt(0).toUpperCase() + a.M.nome.slice(1) + ': <b>' + medidaTxt(a.M, a.atual) + '</b>, objetivo ' + medidaTxt(a.M, +e.alvo) + '.</p>' + (a.causas.length ? '<p class="es-s">Possíveis causas:</p>' + lista(a.causas) : '') + '</div>' + campo('aN', 'O que você aprendeu (opcional)', '<textarea id="aN" maxlength="400"></textarea>', 'full') }, async function (v) {
      await gravar(uid, String(e._editedAt || ''), function (r) { r.situacao = 'avaliada'; r.resultado = a.resultado; r.obtido = a.atual; r.causas = a.causas; r.nota = v('aN'); r.fim = CA.today() < r.fim ? CA.today() : r.fim; r.passos = (r.passos || []).concat([{ em: CA.today(), para: 'avaliada' }]); }, 'estrategia-avaliada', 'Avaliação registrada.');
    });
  }

  var tS; document.addEventListener('input', function (e) { if (!e.target || e.target.id !== 'esSim') return; var v = e.target.value; clearTimeout(tS); tS = setTimeout(function () { CA.S.ui.esSim = v; if (CA.S.route.area === 'estrategia') CA.render(); }, 350); });
  // seção aberta continua aberta depois de um redesenho; gráfico dentro dela é desenhado na largura certa ao abrir
  document.addEventListener('toggle', function (e) { var t = e.target; if (!t || t.tagName !== 'DETAILS' || !$('view').contains(t) || CA.S.route.area !== 'estrategia') return; var k = t.getAttribute('data-pe'); if (k) (CA.S.ui.esAb = CA.S.ui.esAb || {})[k] = t.open; if (t.open && t.querySelector('.chart-box')) CA.mountCharts(t); }, true);
  var act0 = CA.action;
  CA.action = function (act, el) {
    var g = function (a) { return el && el.getAttribute(a); };
    switch (act) {
      case 'esMes': CA.S.ui.esYm = g('data-v'); CA.S.ui.esAb = {}; return CA.render();
      case 'esGr': CA.S.ui.esGr = g('data-v'); return CA.render();
      case 'esAbre': var kk = g('data-k'), al = $(g('aria-controls')), on = el.getAttribute('aria-expanded') !== 'true'; (CA.S.ui.esAb = CA.S.ui.esAb || {})[kk] = on; el.setAttribute('aria-expanded', String(on)); if (al) al.hidden = !on; return;
      case 'esAprovar': return formAprovar(g('data-k'));
      case 'esAno': CA.S.ui.esAno = g('data-v'); return CA.render();
      case 'esMeta': return formMeta(g('data-uid'));
      case 'esMetaArq': return arquivarMeta(g('data-uid'));
      case 'esPrem': return formPremissas();
      case 'esCustos': return formCustos();
      case 'esGrupo': return formGrupo();
      case 'esCamp': return formCampanha(g('data-uid'));
      case 'esCampFim': return encerrarCampanha(g('data-uid'));
      case 'esAceitar': el.disabled = true; return decidir(g('data-k'), 'aceita').catch(function (e) { CA.toast(CA.errMsg(e), true); if (el.isConnected) el.disabled = false; });
      case 'esRecusar': return recusar(g('data-k'));
      case 'esSit': return mudarSit(g('data-uid'), g('data-v'));
      case 'esFeito': return formFeito(g('data-uid'));
      case 'esAvaliar': return formAvaliar(g('data-uid'));
    }
    return act0.apply(this, arguments);
  };
})(window.CA);
