/* Planejamento Estratégico: telas e gravações. As contas ficam em js/estrategia-motor.js.
   Nenhum cadastro é repetido aqui: clientes, financeiro, serviços, catálogo, CRM e ponto são lidos de onde já estão (CA.M e ponto).
   No conjunto "strategy" da base ficam só os registros próprios da seção, um por item, separados por "tipo":
     meta · config (premissas) · campanha · grupo (medição do grupo do WhatsApp) · estrategia (aceita, em execução, avaliada…)
   Recomendações são calculadas na hora e só viram registro quando você decide sobre elas. */
'use strict';
(function (CA) {
  var esc = CA.esc, brl = CA.brl, dbr = CA.dbr, ic = CA.icon, $ = CA.$, E = window.ESTRATEGIA, DS = 'strategy', V = CA.VIEWS;
  CA.ICONS.rota = '<path d="M4 20 9 9l4 5 7-10"/><path d="M15 4h5v5"/>';
  if (!CA.AREAS.some(function (a) { return a.id === 'estrategia'; })) {
    var pos = CA.AREAS.map(function (a) { return a.id; }).indexOf('crm') + 1;
    CA.AREAS.splice(pos, 0, { id: 'estrategia', label: 'Planejamento', icon: 'rota', subs: [['visao', 'Visão estratégica'], ['metas', 'Metas e projeções'], ['marketing', 'Marketing e crescimento'], ['recomendacoes', 'Recomendações'], ['historico', 'Histórico de estratégias']] });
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
      fin: M.fin.map(function (f) { return { data: f.data, ym: f.ym, rec: f.rec, desp: f.desp, tipo: f.tipo, cid: f.r._clientId || '' }; }),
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
  function kpi(l, v, f, c) { return '<div class="fn-k' + (c ? ' ' + c : '') + '"><span>' + l + '</span><b class="num">' + v + '</b><small>' + f + '</small></div>'; }
  function grp(k, t, s, n, tom, corpo, ab) { return '<details class="grp" data-k="' + k + '"' + (ab ? ' open' : '') + '><summary><span class="tone ' + tom + '"></span>' + ic('chev').replace('<svg', '<svg class="chev"') + '<span class="t">' + t + (s ? '<small>' + s + '</small>' : '') + '</span><span class="count">' + n + '</span></summary>' + corpo + '</details>'; }
  function lista(l) { return '<ul class="es-li">' + l.map(function (x) { return '<li>' + T(x) + '</li>'; }).join('') + '</ul>'; }
  var TOM = { adiantada: 'in', cumprida: 'in', dentro: 'info', atrasada: 'out', nao: 'out', futura: 'mute', sem: 'warn' }, COR = { adiantada: 'var(--c-green)', cumprida: 'var(--c-green)', dentro: 'var(--c-blue)', atrasada: 'var(--c-red)', nao: 'var(--c-red)', futura: 'var(--c-sky)', sem: 'var(--muted)' };
  var PRI = { alta: ['Prioridade alta', 'out'], media: ['Prioridade média', 'warn'], baixa: ['Prioridade baixa', 'mute'] };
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

  /* ================= VISÃO ESTRATÉGICA ================= */
  V['estrategia/visao'] = function () {
    ponto(); var d = D(), a = ano(d), ms = E.metas(d), h = d.hoje, ym = h.slice(0, 7);
    var out = head('Visão estratégica', 'Onde a empresa está, para onde o plano aponta e o que pode atrapalhar.', selAno(a)); if (!ms.length) return out + vazioMetas();
    var av = function (m) { return m && E.avaliarMeta(d, m); }, anual = av(E.metaDe(d, 'receita', a.y)), nec = E.necessidade(d);
    var mm = av(ms.filter(function (m) { var P = E.periodo(m.periodo); return m.indicador === 'mensalistas' && P.tipo === 'mes' && P.b >= h && m.periodo.slice(0, 4) >= a.y; }).sort(function (x, y) { return x.periodo < y.periodo ? -1 : 1; })[0]);
    var ks = '';
    if (mm) ks += kpi('Mensalistas ativos', String(CA.M().ativos.length), 'meta de ' + mm.P.nome.toLowerCase() + ': <b>' + mm.planejado + '</b>', mm.sit === 'atrasada' ? 'out' : mm.sit === 'adiantada' ? 'in' : '');
    if (anual) ks += kpi('Receita de ' + a.y, F('receita', anual.realizado), pc(anual.pct) + ' de <b class="pv">' + brl(anual.planejado) + '</b>', anual.sit === 'atrasada' ? 'out' : anual.sit === 'adiantada' ? 'in' : '');
    if (anual && anual.previsao) ks += kpi('Projeção para o ano', F('receita', anual.previsao.ref), 'estimativa: ' + pc(anual.previsao.ref / anual.planejado) + ' da meta', '');
    ks += nec.alvo != null ? kpi('Falta neste mês', F('receita', nec.falta), (nec.origem === 'definida' ? 'meta' : 'referência calculada') + ' de <b class="pv">' + brl(nec.alvo) + '</b>', '') : kpi('Recebido neste mês', F('receita', nec.recebido), 'sem meta de receita para o mês', '');
    out += '<div class="fn-ks es-ks">' + ks + '</div><div class="grid">';
    var gm = ms.some(function (m) { return m.indicador === 'mensalistas' && m.periodo.slice(0, 4) === a.y; });
    if (gm) out += painel(anual ? 'c6' : 'c12', 'Mensalistas ativos', 'Fim de cada mês de ' + a.y, grafico('esMens', d, 'mensalistas', a.y));
    if (anual) out += painel(gm ? 'c6' : 'c12', 'Receita acumulada', 'Soma do que foi recebido em ' + a.y, grafico('esRec', d, 'receita', a.y));
    var R = E.riscos(d, a.y), rec = E.recomendar(d), fc = E.foco(d);
    out += painel('c6', 'O que pode dificultar', 'Só o que os números já mostram', R.length ? '<div class="es-ris">' + R.map(function (r) { return '<div class="es-ri ' + r.nivel + '"><b>' + esc(r.t) + '</b><p>' + T(r.d) + '</p></div>'; }).join('') + '</div>' : CA.views.empty('Nenhum sinal de dificuldade nos dados atuais'));
    out += painel('c6', 'Foco de ' + CA.MES[+ym.slice(5, 7) - 1].toLowerCase(), '', '<div class="es-foco"><b>' + esc(fc.t) + '</b><p>' + T(fc.d) + '</p></div>' + (rec.length ? '<ol class="es-top">' + rec.slice(0, 3).map(function (r) { return '<li><span class="chip ' + PRI[r.prioridade][1] + '">' + PRI[r.prioridade][0].replace('Prioridade ', '') + '</span><span>' + T(r.titulo) + '</span></li>'; }).join('') + '</ol>' : ''), '<a class="btn-ghost sm" href="#/estrategia/recomendacoes">Ver o plano</a>');
    return out + '</div>';
  };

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
  function cartaoMeta(a) {
    var m = a.meta, u = ' data-uid="' + esc(m._uid) + '"', L = function (l, v) { return '<div><dt>' + l + '</dt><dd class="num">' + v + '</dd></div>'; }, rev = Array.isArray(m.revisoes) ? m.revisoes : [];
    return '<section class="panel es-meta"><div class="es-h"><div><h3>' + esc(a.I.nome) + '</h3><p class="es-s">' + esc(a.P.nome) + '</p></div><span class="chip ' + TOM[a.sit] + '">' + a.sitNome + '</span></div>'
      + '<div class="es-num"><b class="num">' + F(a.ind, a.realizado) + '</b><span>de ' + F(a.ind, a.planejado) + '</span><em>' + pc(a.pct) + '</em></div>' + (a.pct == null ? '' : barra(a))
      + (a.falta ? '<p class="note">' + esc(a.falta) + '</p>' : '<dl class="es-dl">' + L(a.excede > 0 ? 'Acima da meta' : 'Falta', F(a.ind, a.excede > 0 ? a.excede : a.resta)) + (a.futura || a.encerrada ? '' : L('Esperado até hoje', a.I.dinheiro ? F(a.ind, a.esperado) : n1(a.esperado)))
        + (a.encerrada ? '' : L('Ritmo necessário', ritmoTxt(a)) + L('Previsão no fim', previsaoTxt(a))) + '</dl>')
      + (m.obs ? '<p class="es-s">' + T(m.obs) + '</p>' : '') + (rev.length ? '<p class="es-s">Revisada ' + rev.length + (rev.length === 1 ? ' vez' : ' vezes') + '. Plano original: ' + F(a.ind, m.original && m.original.valor) + '.</p>' : '')
      + '<div class="es-ac">' + lb('Revisar', 'esMeta', 'edit', u) + lb('Arquivar', 'esMetaArq', 'archive', u) + '</div></section>';
  }
  V['estrategia/metas'] = function () {
    ponto(); var d = D(), a = ano(d), out = head('Metas e projeções', 'Realizado é o que está registrado na base. Projeção é estimativa e aparece sempre identificada.', selAno(a) + btn(ic('edit') + 'Premissas', 'esPrem') + btn(ic('plus') + 'Nova meta', 'esMeta', 'primary'));
    var L = E.metas(d).filter(function (m) { return m.periodo.slice(0, 4) === a.y; }).map(function (m) { return E.avaliarMeta(d, m); }); if (!L.length) return out + vazioMetas();
    var ord = { ano: 0, semestre: 1, trimestre: 2, mes: 3 }, G = function (k, t, l, tom, ab, sub) { l.sort(function (x, y) { return x.P.a < y.P.a ? -1 : x.P.a > y.P.a ? 1 : ord[x.P.tipo] - ord[y.P.tipo]; }); return l.length ? grp(k, t, sub || '', l.length, tom, '<div class="es-cards dentro">' + l.map(cartaoMeta).join('') + '</div>', ab) : ''; };
    var maior = function (x) { return x.P.tipo !== 'mes'; }, cur = L.filter(function (x) { return !x.encerrada && !x.futura && !maior(x); }), fut = L.filter(function (x) { return x.futura && !maior(x); }).sort(function (x, y) { return x.P.a < y.P.a ? -1 : 1; });
    var gr = L.filter(function (x) { return !x.encerrada && maior(x); }); out += '<div class="groups">' + G('es-gr', 'Metas do período', gr, 'act', true) + G('es-cur', 'Metas deste mês', cur, 'in', true) + G('es-fut', 'Próximos meses', fut, 'info', !cur.length && !gr.length) + G('es-fim', 'Encerradas', L.filter(function (x) { return x.encerrada; }), 'mute') + '</div>';
    out += '<div class="grid es-gap">' + cenarios(d, a.y) + composicao(d, a.y) + calculadora(d) + '</div>'; return out;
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
  /* catálogo: quantos serviços pagos cobrem o que falta */
  function calculadora(d) {
    var n = E.necessidade(d), sim = CA.numOrNaN(CA.S.ui.esSim), usa = sim > 0 ? sim : n.faltaNovo || 0, C = E.catalogo(d), cap = E.capacidade(d), out = '';
    var nome = CA.MES[+n.ym.slice(5, 7) - 1].toLowerCase(), P = function (l, v) { return '<div><dt>' + l + '</dt><dd class="num pv">' + v + '</dd></div>'; };
    if (n.alvo == null) out += '<p class="note">Não há meta de receita que inclua ' + nome + '. Cadastre uma meta mensal ou digite um valor abaixo para simular.</p>';
    else out += '<dl class="es-dl w">' + P(n.origem === 'definida' ? 'Meta de ' + nome : 'Referência calculada', brl(n.alvo)) + P('Já recebido', brl(n.recebido)) + P('Mensalidades esperadas', brl(n.mensEsperado)) + P('Serviços contratados a receber', brl(n.contratado)) + P('Falta em contratos novos', brl(n.faltaNovo)) + '</dl>' + (n.origem === 'calculada' ? '<p class="es-s">Você não definiu meta para ' + nome + '. A referência divide o que falta da meta de ' + esc(n.de.toLowerCase()) + ' pelos meses restantes, conforme a época do ano.</p>' : '');
    out += '<div class="es-sim"><label for="esSim">Simular outro valor</label><input id="esSim" type="text" inputmode="decimal" autocomplete="off" placeholder="' + (n.faltaNovo > 0 ? n.faltaNovo.toFixed(2).replace('.', ',') : 'Ex.: 1.000,00') + '" value="' + esc(CA.S.ui.esSim || '') + '"></div>';
    var it = C.filter(function (c) { return c.preco > 0; }).sort(function (a, b) { return b.n6 - a.n6 || b.preco - a.preco; }), semP = C.length - it.length;
    if (usa > 0) {
      var cb = E.combinacoes(d, usa); if (cb.length) out += '<h3 class="es-t">Combinações que cobrem ' + '<span class="pv">' + brl(usa) + '</span></h3><div class="es-cards dentro">' + cb.map(function (c) {
        var av = c.vezes > 2 ? 'Isso é ' + n1(c.vezes) + ' vezes o ritmo mensal recente. Difícil de sustentar em um mês.' : '', hh = c.horas != null ? c.horas > (cap.ok ? cap.livres : Infinity) ? 'Exige ' + n1(c.horas) + ' h e há ' + n1(cap.livres) + ' h livres.' : n1(c.horas) + ' h de trabalho.' : '';
        return '<div class="es-cb"><b>' + esc(c.nome) + '</b><ul>' + c.itens.map(function (x) { return '<li><span>' + x.n + ' × ' + esc(x.c.nome) + '</span><span class="num pv">' + brl(x.total) + '</span></li>'; }).join('') + '</ul><p><span>' + c.n + (c.n === 1 ? ' contratação paga' : ' contratações pagas') + '</span><b class="num pv">' + brl(c.total) + '</b></p>' + (hh ? '<small>' + hh + '</small>' : '') + (av ? '<small class="out">' + av + '</small>' : '') + '</div>';
      }).join('') + '</div>';
    } else if (n.alvo != null) out += '<p class="note info">O que já entrou somado ao contratado cobre o mês. Falta receber, não vender.</p>';
    out += grp('es-cat', 'Serviço por serviço', usa > 0 ? 'Quantos de cada um, sozinho, cobririam o valor' : 'Preços e andamento do mês', it.length, 'act', '<div class="tbl-wrap"><table class="tbl stack"><thead><tr><th>Serviço</th><th class="r">Preço usado</th><th class="r">Necessários</th><th class="r">Contratados no mês</th><th class="r">Concluídos</th><th class="r">Pagos</th><th class="r">Recebido no mês</th></tr></thead><tbody>'
      + it.map(function (c) { var q = usa > 0 ? E.quantos(usa, c.preco) : null; return '<tr><td><span class="strong">' + esc(c.nome) + '</span><span class="sub">' + (c.n6 ? c.n6 + (c.n6 === 1 ? ' contratação' : ' contratações') + ' em 6 meses' : 'sem contratações em 6 meses') + (c.horas ? ' · ' + n1(c.horas.h) + ' h cada' : '') + (c.porHora ? ' · <span class="pv">' + brl(c.porHora) + '</span>/h' : '') + '</span></td><td class="r num"><span class="pv">' + brl(c.preco) + '</span><span class="sub">' + esc(c.fonte) + '</span></td><td class="r num strong">' + (q == null ? '—' : q + ' <span class="sub">' + (q === 1 ? 'paga' : 'pagas') + '</span>') + '</td><td class="r num hide-m">' + c.mes.contratados + '</td><td class="r num hide-m">' + c.mes.concluidos + '</td><td class="r num hide-m">' + c.mes.pagos + (c.mes.parciais ? '<span class="sub">' + c.mes.parciais + ' em aberto</span>' : '') + '</td><td class="r num hide-m"><span class="pv">' + brl(c.mes.recebido) + '</span></td></tr>'; }).join('') + '</tbody></table></div>', !!CA.S.ui.esSim);
    return painel('c12', 'Quantos serviços para fechar o mês', 'Serviço concluído não é dinheiro recebido: a conta só considera contratações pagas por inteiro.', out + (semP ? '<p class="es-s">' + semP + (semP === 1 ? ' serviço do catálogo está' : ' serviços do catálogo estão') + ' sem preço e sem contratos recentes, e ' + (semP === 1 ? 'ficou' : 'ficaram') + ' fora da conta.</p>' : ''), '<a class="btn-ghost sm" href="#/servicos/catalogo">Abrir o catálogo</a>');
  }

  /* ================= MARKETING ================= */
  function confTxt(c) { return c.conf === 'pouca' ? 'poucos dados' : c.conf === 'vies' ? 'quase só fechados registrados' : c.fechados + ' de ' + c.n; }
  V['estrategia/marketing'] = function () {
    var d = D(), K = E.marketing(d), g = K.geral, G = K.grupo.medicoes, u = G[G.length - 1], p = G[G.length - 2], d30 = CA.addDays(d.hoje, -30), nv = d.crm.filter(function (c) { return c.contato >= d30; });
    var out = head('Marketing e crescimento', 'Lê os contatos do CRM. Nada é enviado nem publicado automaticamente.', btn(ic('users') + 'Medir grupo', 'esGrupo') + btn(ic('plus') + 'Nova campanha', 'esCamp', 'primary'));
    out += '<div class="fn-ks es-ks">' + kpi('Contatos em 30 dias', String(nv.length), nv.filter(E.qualificado).length + ' qualificados')
      + kpi('Conversão', g.conf === 'ok' ? pc(g.taxa) : '—', g.conf === 'ok' ? g.fechados + ' fechados de ' + g.n : g.conf === 'vies' ? 'não confiável: ' + g.fechados + ' de ' + g.n + ' fecharam' : 'faltam contatos com desfecho', g.conf === 'ok' ? '' : 'out')
      + kpi('Grupo do WhatsApp', u ? String(u.membros) : '—', u ? (p ? (u.membros >= p.membros ? '+' : '−') + Math.abs(u.membros - p.membros) + ' desde ' + dbr(p.data).slice(0, 5) : 'medido em ' + dbr(u.data).slice(0, 5)) : 'nenhuma medição')
      + kpi('Contatos sem origem', String(K.semOrigem), 'de ' + d.crm.length + ' no CRM', K.semOrigem ? 'out' : '') + '</div>';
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

  /* ================= RECOMENDAÇÕES ================= */
  function cartaoRec(r) {
    var L = function (l, v) { return '<div><dt>' + l + '</dt><dd>' + v + '</dd></div>'; }, k = ' data-k="' + esc(r.regra) + '"';
    return '<section class="panel es-reco ' + r.prioridade + '"><div class="es-h"><div><p class="es-s">' + esc(r.area) + '</p><h3>' + T(r.titulo) + '</h3></div><span class="chip ' + PRI[r.prioridade][1] + '">' + PRI[r.prioridade][0] + '</span></div>'
      + (r.continuidade ? '<p class="note info">' + T(r.continuidade) + '</p>' : '') + '<p>' + T(r.diag) + '</p><p class="es-acao"><b>O que fazer</b>' + T(r.acao) + '</p>'
      + '<dl class="es-dl t">' + L('Quantidade', T(r.quantidade)) + L('Objetivo', T(r.objetivo)) + L('Avaliar em', dbr(r.ate)) + L('Como medir', T(r.criterio)) + '</dl>'
      + '<details class="es-pre"><summary>Dados usados</summary>' + lista(r.dados.concat(r.premissa ? [r.premissa] : [])) + '</details>'
      + '<div class="es-ac">' + btn('Aceitar', 'esAceitar', 'primary sm', k) + lb('Não vou fazer', 'esRecusar', 'x', k) + '</div></section>';
  }
  V['estrategia/recomendacoes'] = function () {
    ponto(); var d = D(), R = E.recomendar(d), fc = E.foco(d), And = reg(CA.S.data).filter(function (r) { return r.tipo === 'estrategia' && /^(aceita|em_execucao|concluida)$/.test(r.situacao); });
    var out = head('Recomendações', 'Plano de ' + CA.ymLabel(d.hoje.slice(0, 7)).toLowerCase() + ', recalculado a cada mudança na base. Você decide o que aceitar.');
    out += '<section class="panel es-focob"><div class="es-foco"><b>' + esc(fc.t) + '</b><p>' + T(fc.d) + '</p></div></section>';
    if (And.length) out += '<h2 class="es-t">Em andamento</h2><div class="es-cards">' + And.map(function (e) { return cartaoEst(d, e); }).join('') + '</div>';
    out += '<h2 class="es-t">Sugeridas</h2>' + (R.length ? '<div class="es-cards">' + R.map(cartaoRec).join('') + '</div>' : '<div class="panel">' + CA.views.empty('Nenhuma sugestão nova', And.length ? 'O que os dados pediam já está em andamento.' : 'Os dados atuais não sustentam uma recomendação específica.') + '</div>');
    return out + precosTela(d);
  };
  function precosTela(d) {
    var P = E.precos(d), corpo = '';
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
    return '<div class="grid es-gap">' + painel('c12', 'Preços e promoções', 'Sugestões. O catálogo só muda se você mudar.', corpo) + '</div>';
  }

  /* ================= HISTÓRICO ================= */
  var RES = { atingiu: ['Atingiu o objetivo', 'in'], parcial: ['Resultado parcial', 'warn'], nao: ['Não atingiu', 'out'] };
  function medidaTxt(M, v) { return v == null ? '—' : M.dinheiro ? '<span class="pv">' + brl(v) + '</span>' : String(v); }
  function cartaoEst(d, e) {
    var a = E.avaliarEstrategia(d, e), M = a.M || {}, u = ' data-uid="' + esc(e._uid) + '"', S = e.situacao, L = function (l, v) { return '<div><dt>' + l + '</dt><dd class="num">' + v + '</dd></div>'; }, pl = +e.planejado || 0, fim = S === 'avaliada';
    var chip = fim ? RES[e.resultado] || RES.nao : [E.SIT[S], { aceita: 'info', em_execucao: 'act', concluida: 'warn', nao_executada: 'mute' }[S]];
    var ac = S === 'aceita' ? btn('Começar', 'esSit', 'primary sm', u + ' data-v="em_execucao"') + lb('Não vou fazer', 'esSit', 'x', u + ' data-v="nao_executada"') : S === 'em_execucao' ? btn('Registrar andamento', 'esFeito', 'primary sm', u) + lb('Concluir execução', 'esSit', 'check', u + ' data-v="concluida"') : S === 'concluida' ? (a.pode ? btn('Avaliar resultado', 'esAvaliar', 'primary sm', u) : '') + lb('Corrigir andamento', 'esFeito', 'edit', u) : '';
    return '<section class="panel es-reco"><div class="es-h"><div><p class="es-s">' + esc(e.area || '') + ' · ' + dbr(e.inicio) + ' a ' + dbr(e.fim) + '</p><h3>' + T(e.titulo) + '</h3></div><span class="chip ' + chip[1] + '">' + chip[0] + '</span></div><p class="es-acao"><b>Ação</b>' + T(e.acao) + '</p>'
      + (S === 'nao_executada' ? (e.motivo ? '<p class="es-s">Motivo: ' + esc(e.motivo) + '</p>' : '') : '<dl class="es-dl">' + L('Executado', (+e.feito || 0) + (pl ? ' de ' + pl : '')) + L(M.nome ? M.nome.charAt(0).toUpperCase() + M.nome.slice(1) : 'Resultado', medidaTxt(M, fim ? e.obtido : a.atual) + ' <small>(objetivo: ' + medidaTxt(M, +e.alvo) + (M.estoque ? ', partiu de ' + medidaTxt(M, +e.base || 0) : '') + ')</small>') + '</dl>')
      + (fim ? ((e.causas || []).length ? '<p class="es-s">Possíveis causas:</p>' + lista(e.causas) : '') + (e.nota ? '<p class="es-s">' + T(e.nota) + '</p>' : '') : a.motivo && S !== 'nao_executada' ? '<p class="es-s">' + esc(a.motivo) + '</p>' : '')
      + (ac ? '<div class="es-ac">' + ac + '</div>' : '') + '</section>';
  }
  V['estrategia/historico'] = function () {
    var d = D(), L = reg(CA.S.data).filter(function (r) { return r.tipo === 'estrategia'; }).sort(function (a, b) { return (a._createdAt || '') < (b._createdAt || '') ? 1 : -1; }), av = L.filter(function (e) { return e.situacao === 'avaliada'; }), ok = av.filter(function (e) { return e.resultado === 'atingiu'; }).length;
    var out = head('Histórico de estratégias', 'O que foi decidido, executado e aprendido. Resultado no período não prova que a ação foi a causa.');
    var rev = []; reg(CA.S.data).forEach(function (m) { if (m.tipo === 'meta') (m.revisoes || []).forEach(function (r) { rev.push({ m: m, r: r }); }); }); rev.sort(function (a, b) { return a.r.em < b.r.em ? 1 : -1; });
    out += '<div class="fn-ks es-ks">' + kpi('Decididas', String(L.length), 'desde o início') + kpi('Em andamento', String(L.filter(function (e) { return /^(aceita|em_execucao|concluida)$/.test(e.situacao); }).length), 'aceitas, em execução ou a avaliar') + kpi('Avaliadas', String(av.length), av.length ? ok + (ok === 1 ? ' atingiu' : ' atingiram') + ' o objetivo' : 'nenhuma ainda') + kpi('Metas revisadas', String(rev.length), 'o plano original fica guardado') + '</div>';
    if (!L.length && !rev.length) return out + '<div class="panel">' + CA.views.empty('Nada registrado ainda', 'Aceite uma recomendação para começar a acompanhar.') + '</div>';
    out += '<div class="groups">'; [['aceita', 'info'], ['em_execucao', 'act'], ['concluida', 'warn'], ['avaliada', 'in'], ['nao_executada', 'mute']].forEach(function (s) { var l = L.filter(function (e) { return e.situacao === s[0]; }); if (l.length) out += grp('es-h-' + s[0], { aceita: 'Aceitas', em_execucao: 'Em execução', concluida: 'Concluídas, a avaliar', avaliada: 'Avaliadas', nao_executada: 'Não executadas' }[s[0]], '', l.length, s[1], '<div class="es-cards dentro">' + l.map(function (e) { return cartaoEst(d, e); }).join('') + '</div>', s[0] !== 'nao_executada' && s[0] !== 'avaliada'); });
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
  async function decidir(regra, situacao, motivo) {
    var r = E.recomendar(D()).filter(function (x) { return x.regra === regra; })[0]; if (!r) throw new Error('Os dados mudaram e esta sugestão não se aplica mais.');
    var uid = 'strategy_est_' + CA.slug(regra) + '_' + r.chave.slice(-7), d = await CA.fresh(), ex = achar(d, uid); if (ex) throw new Error('Esta sugestão já foi decidida em outro aparelho.');
    await gravar(uid, null, function () {}, 'estrategia', situacao === 'aceita' ? 'Estratégia aceita. Ela está em andamento.' : 'Decisão registrada.', { tipo: 'estrategia', regra: r.regra, chave: r.chave, area: r.area, titulo: r.titulo, diagnostico: r.diag, dados: r.dados, acao: r.acao, quantidade: r.quantidade, objetivo: r.objetivo, criterio: r.criterio, prioridade: r.prioridade, medida: r.medida, alvo: r.alvo, base: r.base, planejado: r.planejado, inicio: r.inicio, fim: r.ate, situacao: situacao, motivo: motivo || '', feito: 0, passos: [{ em: CA.today(), para: situacao }] });
  }
  function recusar(k) { abrir({ t: 'Não vou fazer', s: 'A sugestão não volta neste mês.', ok: 'Registrar', b: campo('nM', 'Motivo (opcional)', inp('nM', 'text', '', ' maxlength="160"'), 'full') }, async function (v) { await decidir(k, 'nao_executada', v('nM')); }); }
  async function mudarSit(uid, para) { var e = achar(CA.S.data, uid); if (!e) return; if (para === 'concluida' && !(+e.feito > 0)) { CA.toast('Antes de concluir, registre quanto da ação foi feito.', true); return formFeito(uid); } try { await gravar(uid, String(e._editedAt || ''), function (r) { r.situacao = para; r.passos = (r.passos || []).concat([{ em: CA.today(), para: para }]); }, 'estrategia-' + para, para === 'em_execucao' ? 'Execução iniciada.' : para === 'concluida' ? 'Execução concluída. Falta avaliar o resultado.' : 'Marcada como não executada.'); } catch (x) { CA.toast(CA.errMsg(x), true); } }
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
  var act0 = CA.action;
  CA.action = function (act, el) {
    var g = function (a) { return el && el.getAttribute(a); };
    switch (act) {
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
