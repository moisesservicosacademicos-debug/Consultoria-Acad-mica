/* Planejamento Estratégico · motor de cálculo (sem tela, sem gravação, sem inteligência artificial externa).
   Recebe um retrato da base oficial (montado em js/estrategia.js a partir do CA.M) e devolve metas, projeções,
   necessidades comerciais, recomendações, preços sugeridos e avaliação das estratégias.
   Regras gerais:
   - "Realizado" só sai do que está registrado na base. Contratado, a receber e projetado têm campos próprios e nunca se misturam.
   - Toda conta que depende de histórico informa a confiança. Sem dados suficientes, devolve null e diz o que falta: nada é inventado.
   Usado no navegador (window.ESTRATEGIA) e nos testes (node tests/estrategia.test.js). */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.ESTRATEGIA = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- Datas e números ---------- */
  var MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function utc(d) { return Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)); }
  function iso(t) { var d = new Date(t); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function add(d, n) { return iso(utc(d) + n * 86400000); }
  function dif(a, b) { return Math.round((utc(b) - utc(a)) / 86400000); }
  function ymAdd(ym, n) { var i = +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1 + n; return Math.floor(i / 12) + '-' + pad(i % 12 + 1); }
  function fimMes(ym) { return add(ymAdd(ym, 1) + '-01', -1); }
  function ehData(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || ''); }
  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function teto(n) { return Math.ceil(n - 1e-9); }
  function lim(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function soma(l, f) { return l.reduce(function (t, x) { return t + (f(x) || 0); }, 0); }
  function norm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }
  function ymNome(ym) { return MES[+ym.slice(5, 7) - 1] + ' de ' + ym.slice(0, 4); }
  function dbr(d) { return ehData(d) ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; }
  function brl(v) { var s = Math.abs(r2(v)).toFixed(2).split('.'); return (v < -0.004 ? '-' : '') + 'R$ ' + s[0].replace(/\B(?=(\d{3})+$)/g, '.') + ',' + s[1]; }
  function pl(n, um, muitos) { return n + ' ' + (n === 1 ? um : muitos); }
  function pc(v) { return String(Math.round(v * 1000) / 10).replace('.', ',') + '%'; }

  /* Período da meta: '2027', '2027-S1', '2027-T2' ou '2027-03' */
  function periodo(p) {
    p = String(p || ''); var y = p.slice(0, 4), r = p.slice(5), m, n;
    if (/^\d{4}$/.test(p)) return mk('ano', y, 1, 12, 'Ano de ' + y);
    if (/^\d{4}-S[12]$/.test(p)) { n = +r[1]; return mk('semestre', y, n * 6 - 5, n * 6, n + 'º semestre de ' + y); }
    if (/^\d{4}-T[1-4]$/.test(p)) { n = +r[1]; return mk('trimestre', y, n * 3 - 2, n * 3, n + 'º trimestre de ' + y); }
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(p)) { m = +r; return mk('mes', y, m, m, ymNome(p)); }
    return null;
    function mk(tipo, y, a, b, nome) { var ms = []; for (var i = a; i <= b; i++) ms.push(y + '-' + pad(i)); return { id: p, tipo: tipo, a: ms[0] + '-01', b: fimMes(ms[ms.length - 1]), meses: ms, nome: nome }; }
  }

  /* ---------- Registros da seção (conjunto "strategy") ---------- */
  var CENARIOS = { con: { nome: 'Conservador', novos: 70, saidas: 130, serv: 80 }, ref: { nome: 'Referência', novos: 100, saidas: 100, serv: 100 }, oti: { nome: 'Otimista', novos: 130, saidas: 70, serv: 120 } };
  function config(reg) {
    var c = (reg || []).filter(function (r) { return r && r.tipo === 'config'; })[0] || {}, n = function (v) { v = parseFloat(v); return isFinite(v) && v >= 0 ? v : null; };
    var cen = {}; Object.keys(CENARIOS).forEach(function (k) {
      var b = CENARIOS[k], x = (c.cenarios || {})[k] || {}; cen[k] = { nome: b.nome };
      ['novos', 'saidas', 'serv'].forEach(function (q) { cen[k][q] = n(x[q]) == null ? b[q] : n(x[q]); });
    });
    return { mensalidadeNova: n(c.mensalidadeNova), capacidadeHoras: n(c.capacidadeHoras), custoHora: n(c.custoHora), margemMin: n(c.margemMin), descontoMax: n(c.descontoMax), reajusteMax: n(c.reajusteMax), conversao: n(c.conversao), servicos: c.servicos || {}, cen: cen };
  }
  function doTipo(D, t) { return (D.reg || []).filter(function (r) { return r && r.tipo === t; }); }
  function metas(D) { return doTipo(D, 'meta').filter(function (m) { return m.situacao !== 'arquivada' && periodo(m.periodo) && m.valor > 0; }); }
  function metaDe(D, ind, per) { return metas(D).filter(function (m) { return m.indicador === ind && m.periodo === per; })[0] || null; }

  /* ---------- Carteira de mensalistas ----------
     Cada mensalista vira um ou dois intervalos de atividade, pelas datas que a base guarda (início, pausa, reativação, saída).
     A base guarda só a última pausa e a última reativação: meses antigos são uma reconstrução, não um registro histórico. */
  function intervalos(x) {
    var ini = x.inicio; if (!ehData(ini)) return [];
    var p = ehData(x.pausa) ? x.pausa : '', r = ehData(x.reativ) ? x.reativ : '', fim = null, out = [];
    if (x.status !== 'Ativo') {
      fim = ehData(x.arquivo) && x.arquivo >= (r || '') ? x.arquivo : p && p >= r ? p : [x.ult, r].filter(ehData).sort().pop() || ini;
      if (fim < ini) fim = ini;
    }
    if (p && r && p < r && p > ini && (!fim || r <= fim)) { out.push([ini, p]); out.push([r, fim, true]); } else out.push([ini, fim]);
    return out;
  }
  function ativosHoje(D) { return D.mens.filter(function (x) { return x.status === 'Ativo'; }); }
  function ativosEm(D, d) {
    if (d >= D.hoje) return ativosHoje(D).length;
    return D.mens.filter(function (x) { return intervalos(x).some(function (i) { return i[0] <= d && (!i[1] || d < i[1]); }); }).length;
  }
  function movimento(D, a, b) {
    var o = { entradas: 0, reativacoes: 0, saidas: 0 };
    D.mens.forEach(function (x) { intervalos(x).forEach(function (i) {
      if (i[0] >= a && i[0] <= b) o[i[2] ? 'reativacoes' : 'entradas']++;
      if (i[1] && i[1] >= a && i[1] <= b) o.saidas++;
    }); });
    o.liquido = o.entradas + o.reativacoes - o.saidas; return o;
  }
  /* primeiro mês com pagamentos individualizados (antes disso a base só tem fechamentos consolidados) */
  function desdeDetalhe(D) {
    var by = {}; D.rpay.forEach(function (p) { if (p.comp && p.valor > 0) (by[p.comp] = by[p.comp] || {})[p.cid] = 1; });
    return Object.keys(by).sort().filter(function (k) { return Object.keys(by[k]).length >= 2; })[0] || null;
  }
  /* Ritmo da carteira nos últimos meses completos (até 6). O primeiro mês com detalhe fica fora: nele, todo mundo pareceria novo. */
  function ritmoCarteira(D) {
    var d0 = desdeDetalhe(D), ym = D.hoje.slice(0, 7), ms = [];
    for (var i = 1; i <= 6; i++) { var m = ymAdd(ym, -i); if (d0 && m > d0) ms.unshift(m); }
    var det = ms.map(function (m) { var v = movimento(D, m + '-01', fimMes(m)); v.ym = m; v.inicio = ativosEm(D, add(m + '-01', -1)); v.fim = ativosEm(D, fimMes(m)); return v; });
    if (det.length < 2) return { meses: det, n: det.length, novos: null, txSaida: null, liquido: null, conf: 'insuficiente' };
    var base = soma(det, function (x) { return x.inicio; });
    return { meses: det, n: det.length, novos: soma(det, function (x) { return x.entradas + x.reativacoes; }) / det.length, txSaida: base ? soma(det, function (x) { return x.saidas; }) / base : 0,
      liquido: soma(det, function (x) { return x.liquido; }) / det.length, conf: det.length >= 6 ? 'boa' : det.length >= 3 ? 'media' : 'baixa' };
  }
  function valorNoMes(x, ym) { return x.taxas && x.taxas[ym] ? r2(x.valor / 2) : x.valor; }
  /* Quanto do valor mensal devido entrou de fato, nas 3 últimas competências completas (inadimplência embutida) */
  function recebimento(D) {
    var ym = D.hoje.slice(0, 7), d0 = desdeDetalhe(D), prev = 0, pago = 0, n = 0;
    for (var i = 1; i <= 3; i++) {
      var m = ymAdd(ym, -i); if (!d0 || m < d0) continue; n++;
      D.mens.forEach(function (x) {
        if (!intervalos(x).some(function (v) { return v[0] <= fimMes(m) && (!v[1] || v[1] > fimMes(m)); })) return;
        var v = valorNoMes(x, m); prev += v; pago += Math.min(v, soma(D.rpay, function (p) { return p.cid === x.cid && p.comp === m ? p.valor : 0; }));
      });
    }
    return prev > 0 ? { taxa: lim(pago / prev, 0.5, 1), n: n, prev: r2(prev), pago: r2(pago) } : { taxa: null, n: 0, prev: 0, pago: 0 };
  }

  /* ---------- Receita ---------- */
  function receitaEntre(D, a, b, tipo) { return r2(soma(D.fin, function (f) { return f.data >= a && f.data <= b && f.data <= D.hoje && (!tipo || tipo(f.tipo)) ? f.rec : 0; })); }
  var ehServ = function (t) { return t === 'event' || t === 'extra'; }, ehMens = function (t) { return t === 'mens'; };
  /* Sazonalidade acadêmica: cada mês comparado com a média móvel centrada de 12 meses, para o crescimento da empresa não parecer
     estação do ano. Com poucos anos o índice é puxado para 1 (uma observação vale metade). Mês sem observação fica em 1. */
  function sazonalidade(D) {
    var by = {}, ym0 = null, ymH = D.hoje.slice(0, 7);
    D.fin.forEach(function (f) { if (f.rec > 0 && f.ym < ymH) { by[f.ym] = (by[f.ym] || 0) + f.rec; if (!ym0 || f.ym < ym0) ym0 = f.ym; } });
    var obs = []; for (var i = 0; i < 12; i++) obs.push([]);
    if (ym0) for (var m = ymAdd(ym0, 6); ymAdd(m, 6) < ymH; m = ymAdd(m, 1)) {
      var s = 0; for (var k = -6; k <= 6; k++) s += (by[ymAdd(m, k)] || 0) * (Math.abs(k) === 6 ? 0.5 : 1);
      if (s > 0) obs[+m.slice(5, 7) - 1].push((by[m] || 0) / (s / 12));
    }
    return { idx: obs.map(function (o) { return o.length ? lim(1 + (soma(o, function (x) { return x; }) / o.length - 1) * o.length / (o.length + 1), 0.6, 1.5) : 1; }), n: obs.map(function (o) { return o.length; }), meses: obs.filter(function (o) { return o.length; }).length };
  }
  function idxMes(S, ym) { return S.idx[+ym.slice(5, 7) - 1]; }
  /* Receita média de serviços por mês, sem o efeito da época do ano, nos últimos 6 meses completos com serviços registrados */
  function ritmoServicos(D, S) {
    var ymH = D.hoje.slice(0, 7), by = {}, ms = [];
    D.fin.forEach(function (f) { if (ehServ(f.tipo) && f.rec > 0) by[f.ym] = (by[f.ym] || 0) + f.rec; });
    var ini = Object.keys(by).sort()[0];
    for (var i = 1; i <= 6; i++) { var m = ymAdd(ymH, -i); if (ini && m >= ini) ms.push(m); }
    if (ms.length < 2) return { media: null, n: ms.length };
    return { media: soma(ms, function (m) { return (by[m] || 0) / idxMes(S, m); }) / ms.length, n: ms.length };
  }

  /* Tudo o que depende só da base é calculado uma vez por retrato */
  function base(D) {
    if (D._b) return D._b;
    var S = sazonalidade(D); return (D._b = { cfg: config(D.reg), S: S, cart: ritmoCarteira(D), rec: recebimento(D), serv: ritmoServicos(D, S), proj: {} });
  }

  /* ---------- Projeção ----------
     Mês atual: o que já entrou + o que ainda é esperado. Meses seguintes: carteira atual (com saídas previstas, taxas de manutenção já
     marcadas e meses já pagos adiantado) + novos mensalistas + serviços no ritmo recente ajustado pela época do ano. */
  function projetar(D, cen, ate) {
    var B = base(D), k = cen + '|' + ate; if (B.proj[k]) return B.proj[k];
    var c = B.cfg.cen[cen], ymH = D.hoje.slice(0, 7), fim = fimMes(ymH), dias = +fim.slice(8), resta = dif(D.hoje, fim) / dias;
    var at = ativosHoje(D), A = at.length, viva = 1, novosAc = 0, out = [], tx = (B.cart.txSaida || 0) * c.saidas / 100, nv = (B.cart.novos || 0) * c.novos / 100;
    var rec = B.rec.taxa == null ? 1 : B.rec.taxa, tick = at.length ? soma(at, function (x) { return x.valor; }) / at.length : 0, vNova = B.cfg.mensalidadeNova == null ? tick : B.cfg.mensalidadeNova;
    for (var m = ymH; m <= ate; m = ymAdd(m, 1)) {
      var f = m === ymH ? resta : 1, real = m === ymH ? receitaEntre(D, m + '-01', D.hoje) : 0, sai = Math.min(1, tx * f), antes = viva;
      viva *= 1 - sai; novosAc = novosAc * (1 - sai) + nv * f; A = at.length * viva + novosAc;
      var mens = m === ymH
        ? soma(at, function (x) { return ehData(x.prox) && x.prox.slice(0, 7) <= m ? x.aberto : 0; }) * rec
        : soma(at, function (x) { return ehData(x.prox) && x.prox.slice(0, 7) > m ? 0 : valorNoMes(x, m); }) * (antes + viva) / 2 * rec + novosAc * vNova * rec;
      var contr = soma(D.serv, function (s) { return !s.cancel && s.saldo > 0 && ehData(s.proxPgto) && (s.proxPgto.slice(0, 7) === m || (m === ymH && s.proxPgto < m)) ? s.saldo : 0; });
      var serv = Math.max((B.serv.media || 0) * idxMes(B.S, m) * c.serv / 100 * f, contr);
      out.push({ ym: m, ativos: A, real: real, mens: r2(mens), serv: r2(serv), contratado: r2(contr), receita: r2(real + mens + serv) });
    }
    return (B.proj[k] = out);
  }

  /* ---------- Acompanhamento de uma meta ---------- */
  var IND = {
    receita: { nome: 'Receita recebida', dinheiro: true, fluxo: true }, mensalistas: { nome: 'Mensalistas ativos', un: ['mensalista', 'mensalistas'] },
    contatos: { nome: 'Novos contatos no CRM', fluxo: true, un: ['contato', 'contatos'] }, grupo: { nome: 'Membros no grupo do WhatsApp', un: ['membro', 'membros'] }
  };
  function medicoes(D) { return doTipo(D, 'grupo').filter(function (g) { return ehData(g.data) && g.data <= D.hoje; }).sort(function (a, b) { return a.data < b.data ? -1 : 1; }); }
  function grupoEm(D, d) { var l = medicoes(D).filter(function (g) { return g.data <= d; }); return l.length ? l[l.length - 1].membros : null; }
  function grupoRitmo(D) { var l = medicoes(D), u = l[l.length - 1], p = u && l.filter(function (g) { return dif(g.data, u.data) >= 7 && dif(g.data, u.data) <= 120; })[0]; return p ? { porDia: (u.membros - p.membros) / dif(p.data, u.data), de: p, ate: u } : null; }
  function fmt(ind, v) { return IND[ind].dinheiro ? brl(v) : pl(Math.round(v), IND[ind].un[0], IND[ind].un[1]); }

  function pesos(D, ind, P) { // distribuição da meta pelos meses do período: metas mensais, se todas existirem; senão, a época do ano
    var S = base(D).S, ms = P.meses.map(function (m) { var x = P.tipo !== 'mes' && metaDe(D, ind, m); return x ? x.valor : null; });
    if (P.tipo !== 'mes' && ms.every(function (v) { return v != null; })) return { p: ms, fonte: 'metas mensais' };
    return { p: P.meses.map(function (m) { return ind === 'receita' ? idxMes(S, m) : 1; }), fonte: ind === 'receita' && S.meses ? 'época do ano' : 'divisão igual' };
  }
  function partida(D, meta, P) { // de quanto a meta de quantidade parte: referência informada, meta do período anterior ou a base real
    if (meta.referencia != null && meta.referencia !== '' && isFinite(meta.referencia)) return +meta.referencia;
    var ant = metas(D).filter(function (m) { var q = periodo(m.periodo); return m.indicador === meta.indicador && q.b === add(P.a, -1); })[0];
    if (ant) return ant.valor;
    return meta.indicador === 'grupo' ? grupoEm(D, P.a) : ativosEm(D, add(P.a, -1));
  }
  function avaliarMeta(D, meta) {
    var P = periodo(meta.periodo), I = IND[meta.indicador], ind = meta.indicador, h = D.hoje, plan = +meta.valor;
    var o = { meta: meta, P: P, I: I, ind: ind, planejado: plan, futura: h < P.a, encerrada: h > P.b, previsao: null }, ate = h < P.b ? h : P.b;
    if (ind === 'receita') o.realizado = o.futura ? 0 : receitaEntre(D, P.a, ate);
    else if (ind === 'contatos') o.realizado = o.futura ? 0 : D.crm.filter(function (c) { return c.contato >= P.a && c.contato <= ate; }).length;
    else if (ind === 'grupo') o.realizado = grupoEm(D, ate);
    else o.realizado = ativosEm(D, ate);
    if (o.realizado == null) { o.sit = 'sem'; o.sitNome = 'Sem medição'; o.falta = 'Registre a quantidade de membros do grupo para acompanhar esta meta.'; o.pct = null; o.resta = null; return o; }
    o.pct = plan ? o.realizado / plan : 0; o.resta = Math.max(0, r2(plan - o.realizado)); o.excede = Math.max(0, r2(o.realizado - plan));

    /* quanto já deveria estar cumprido hoje */
    var frac = o.futura ? 0 : o.encerrada ? 1 : (dif(P.a, h) + 1) / (dif(P.a, P.b) + 1);
    if (I.fluxo) {
      var W = pesos(D, ind, P), tot = soma(W.p, function (x) { return x; }), ja = 0; o.fontePeso = W.fonte;
      P.meses.forEach(function (m, i) { ja += W.p[i] * (h > fimMes(m) ? 1 : h < m + '-01' ? 0 : +h.slice(8) / +fimMes(m).slice(8)); });
      o.esperado = r2(plan * ja / (tot || 1));
    } else {
      o.partida = partida(D, meta, P); var b0 = o.partida == null ? o.realizado : o.partida; o.esperado = b0 + (plan - b0) * frac;
      if (P.tipo !== 'mes' && !o.futura && !o.encerrada) { // meta longa com metas mensais: o esperado segue o degrau de cada mês
        var ymH = h.slice(0, 7), mm = metaDe(D, ind, ymH); if (mm) o.esperado = avaliarMeta(D, mm).esperado;
      }
    }
    o.desvio = r2(o.realizado - o.esperado);

    /* previsão de cumprimento */
    if (!o.encerrada && (ind === 'receita' || ind === 'mensalistas')) {
      o.previsao = {}; Object.keys(CENARIOS).forEach(function (c) {
        var pr = projetar(D, c, P.b.slice(0, 7));
        o.previsao[c] = ind === 'mensalistas' ? pr[pr.length - 1].ativos : r2((o.futura ? 0 : receitaEntre(D, P.a, h)) + soma(pr, function (x) { return P.meses.indexOf(x.ym) >= 0 ? x.receita - x.real : 0; }));
      });
    } else if (!o.encerrada && ind === 'grupo') { var g = grupoRitmo(D); if (g) { var v = Math.max(0, o.realizado + g.porDia * dif(h, P.b)); o.previsao = { ref: v }; } }
    else if (!o.encerrada && !o.futura && frac >= 0.1) o.previsao = { ref: o.realizado / frac };

    /* situação */
    var tol = I.fluxo ? Math.max(o.esperado * 0.05, ind === 'receita' ? plan * 0.02 : 0.5) : ind === 'grupo' ? Math.max(1, plan * 0.02) : 0.75;
    if (o.encerrada) { o.sit = o.realizado >= plan - 0.004 ? 'cumprida' : 'nao'; o.sitNome = o.sit === 'cumprida' ? 'Cumprida' : 'Não atingida'; }
    else if (o.realizado >= plan - 0.004 && (I.fluxo ? !o.futura : true)) { o.sit = 'adiantada'; o.sitNome = 'Adiantada'; }
    else if (o.futura) { o.sit = 'futura'; o.sitNome = 'Ainda não começou'; }
    else { o.sit = o.desvio > tol ? 'adiantada' : o.desvio < -tol ? 'atrasada' : 'dentro'; o.sitNome = { adiantada: 'Adiantada', atrasada: 'Atrasada', dentro: 'Dentro do planejado' }[o.sit]; }

    /* ritmo necessário */
    if (!o.encerrada && o.resta > 0) {
      var ini = o.futura ? P.a : h, dd = Math.max(1, dif(ini, P.b) + (o.futura ? 1 : 0)), mr = dd / 30.4;
      o.diasRestantes = dd;
      if (I.fluxo) o.ritmo = { valor: o.resta / Math.max(1, mr), por: mr > 1.5 ? 'mes' : 'periodo', dias: dd, semana: o.resta / Math.max(1, dd / 7) };
      else {
        var at = ind === 'mensalistas' ? ativosHoje(D).length : o.realizado, liq = Math.max(0, plan - at), dt = Math.max(1, dif(h, P.b)), mt = Math.max(1, dt / 30.4), B = base(D);
        var repor = ind === 'mensalistas' && B.cart.txSaida != null ? (at + plan) / 2 * B.cart.txSaida * dt / 30.4 : null;
        o.ritmo = { valor: liq / mt, por: 'mes', liquido: liq, repor: repor, brutos: repor == null ? null : teto(liq + repor), dias: dt, historico: ind === 'mensalistas' ? B.cart.liquido : null };
      }
    }
    return o;
  }

  /* Série do gráfico planejado × realizado × projeção */
  function serie(D, ind, ano) {
    var ymH = D.hoje.slice(0, 7), ms = periodo(String(ano)).meses, pr = projetar(D, 'ref', ms[11]), con = projetar(D, 'con', ms[11]), oti = projetar(D, 'oti', ms[11]);
    var pj = function (l, m) { return l.filter(function (x) { return x.ym === m; })[0]; }, o = { meses: ms, plano: [], real: [], proj: [], con: [], oti: [] };
    if (ind === 'mensalistas') {
      ms.forEach(function (m) {
        var mt = metaDe(D, ind, m); o.plano.push(mt ? mt.valor : null);
        o.real.push(m < ymH ? ativosEm(D, fimMes(m)) : m === ymH ? ativosHoje(D).length : null);
        var p = pj(pr, m); o.proj.push(p ? p.ativos : null); o.con.push(p ? pj(con, m).ativos : null); o.oti.push(p ? pj(oti, m).ativos : null);
      });
      return o;
    }
    var anual = metaDe(D, 'receita', String(ano)), W = pesos(D, 'receita', periodo(String(ano))), tot = soma(W.p, function (x) { return x; }), aP = 0, aR = 0, aX = {}, k;
    for (k in { proj: 1, con: 1, oti: 1 }) aX[k] = null;
    ms.forEach(function (m, i) {
      aP += W.p[i]; o.plano.push(anual ? r2(anual.valor * aP / tot) : null);
      if (m <= ymH) { aR = r2(aR + receitaEntre(D, m + '-01', fimMes(m))); o.real.push(aR); } else o.real.push(null);
      [['proj', pr], ['con', con], ['oti', oti]].forEach(function (q) {
        var p = pj(q[1], m); if (!p) return o[q[0]].push(null);
        if (aX[q[0]] == null) aX[q[0]] = m <= ymH ? r2(aR - p.real) : 0;
        aX[q[0]] = r2(aX[q[0]] + p.receita); o[q[0]].push(aX[q[0]]);
      });
    });
    return o;
  }

  /* De onde vem a receita anual, se o plano de mensalistas se cumprir: quanto as mensalidades cobrem e quanto precisa vir de serviços */
  function composicao(D, ano) {
    var meta = metaDe(D, 'receita', String(ano)); if (!meta) return null;
    var B = base(D), ms = periodo(String(ano)).meses, at = ativosHoje(D), tick = at.length ? soma(at, function (x) { return x.valor; }) / at.length : 0;
    var vN = B.cfg.mensalidadeNova == null ? tick : B.cfg.mensalidadeNova, rec = B.rec.taxa == null ? 1 : B.rec.taxa, ult = null, mens = 0, com = 0;
    ms.forEach(function (m) { var x = metaDe(D, 'mensalistas', m); if (x) { ult = x.valor; com++; } if (ult == null) { mens += receitaEntre(D, m + '-01', fimMes(m), ehMens); return; } mens += (Math.min(ult, at.length) * tick + Math.max(0, ult - at.length) * vN) * rec; });
    if (!com) return null;
    var serv = Math.max(0, meta.valor - mens);
    return { meta: meta.valor, mens: r2(mens), serv: r2(serv), servMes: r2(serv / 12), servHoje: B.serv.media == null ? null : r2(B.serv.media), taxaRec: rec, recMedida: B.rec.taxa != null };
  }

  /* ---------- Necessidade do mês e catálogo ---------- */
  function necessidade(D) {
    var ym = D.hoje.slice(0, 7), a = ym + '-01', b = fimMes(ym), meta = metaDe(D, 'receita', ym), o = { ym: ym, dias: dif(D.hoje, b) + 1, origem: meta ? 'definida' : null, alvo: meta ? meta.valor : null };
    if (!meta) { // sem meta mensal: referência calculada a partir da meta maior, sempre identificada como cálculo
      var y = ym.slice(0, 4), m = +ym.slice(5), cands = [y + '-T' + Math.ceil(m / 3), y + '-S' + (m <= 6 ? 1 : 2), y];
      for (var i = 0; i < cands.length && !o.origem; i++) {
        var q = metaDe(D, 'receita', cands[i]); if (!q) continue;
        var P = periodo(q.periodo), S = base(D).S, falta = q.valor - receitaEntre(D, P.a, add(a, -1)), rest = P.meses.filter(function (k) { return k >= ym; });
        o.alvo = r2(Math.max(0, falta) * idxMes(S, ym) / soma(rest, function (k) { return idxMes(S, k); })); o.origem = 'calculada'; o.de = P.nome; o.metaDe = q.valor;
      }
    }
    o.recebido = receitaEntre(D, a, D.hoje);
    var rec = base(D).rec.taxa; o.mensAberto = r2(soma(ativosHoje(D), function (x) { return ehData(x.prox) && x.prox <= b ? x.aberto : 0; }));
    o.mensEsperado = r2(o.mensAberto * (rec == null ? 1 : rec));
    o.contratado = r2(soma(D.serv, function (s) { return !s.cancel ? s.saldo : 0; }));
    if (o.alvo == null) return o;
    o.falta = r2(Math.max(0, o.alvo - o.recebido)); o.faltaNovo = r2(Math.max(0, o.falta - o.mensEsperado - o.contratado));
    return o;
  }
  function horasServico(D, c) {
    var cfg = base(D).cfg.servicos[c.uid] || {}, h = parseFloat(cfg.horas); if (h > 0) return { h: h, fonte: 'informado por você', n: null };
    if (!D.horas) return null;
    var l = D.serv.filter(function (s) { return s.done && !s.cancel && norm(s.servico) === norm(c.nome) && D.horas.porServico[s.uid] >= 0.25; });
    return l.length >= 2 ? { h: r2(soma(l, function (s) { return D.horas.porServico[s.uid]; }) / l.length), fonte: 'média do ponto', n: l.length } : null;
  }
  function catalogo(D) {
    var B = base(D); if (B.cat) return B.cat;
    var h = D.hoje, ym = h.slice(0, 7), d6 = ymAdd(ym, -6) + '-01', prim = D.serv.map(function (s) { return s.dc; }).filter(ehData).sort()[0] || h;
    var meses = lim(dif(prim > d6 ? prim : d6, h) / 30.4, 1, 6.99);
    B.cat = D.cat.filter(function (c) { return c.status === 'Ativo' && !/mensalidade|plano mensal|taxa de manuten/.test(norm(c.nome)); }).map(function (c) {
      var L = D.serv.filter(function (s) { return !s.cancel && norm(s.servico) === norm(c.nome); }), rec = L.filter(function (s) { return s.dc >= d6; });
      var neg = L.filter(function (s) { return s.total > 0 && s.dc >= add(h, -365); }).sort(function (a, b) { return a.dc < b.dc ? 1 : -1; }).slice(0, 8);
      var mediaNeg = neg.length >= 2 ? r2(soma(neg, function (s) { return s.total; }) / neg.length) : null;
      var preco = mediaNeg != null ? [mediaNeg, 'média de ' + neg.length + ' contratos'] : c.promo > 0 ? [c.promo, 'preço promocional'] : c.valor > 0 ? [c.valor, 'preço do catálogo'] : [null, 'sem preço'];
      var mes = L.filter(function (s) { return s.dc.slice(0, 7) === ym; }), hs = horasServico(D, c);
      var d60 = L.filter(function (s) { return s.dc >= add(h, -60); }).length, ant = L.filter(function (s) { return s.dc < add(h, -60) && s.dc >= add(h, -180); }).length;
      return { uid: c.uid, nome: c.nome, cat: c.cat, tabela: c.valor > 0 ? c.valor : null, promo: c.promo > 0 ? c.promo : null, preco: preco[0], fonte: preco[1], negociado: mediaNeg, nNeg: neg.length,
        n6: rec.length, porMes: rec.length / meses, d60: d60, antes60: ant / 2, horas: hs, porHora: hs && preco[0] ? r2(preco[0] / hs.h) : null,
        mes: { contratados: mes.length, concluidos: L.filter(function (s) { return s.done && s.entregue.slice(0, 7) === ym; }).length, pagos: L.filter(function (s) { return s.saldo <= 0 && s.total > 0 && s.ultPgto.slice(0, 7) === ym; }).length,
          parciais: L.filter(function (s) { return s.saldo > 0 && s.rec > 0; }).length, recebido: r2(soma(D.spay, function (p) { return p.data.slice(0, 7) === ym && norm(p.servico) === norm(c.nome) ? p.valor : 0; })) } };
    });
    return B.cat;
  }
  function quantos(falta, preco) { return preco > 0 && falta > 0 ? teto(falta / preco) : 0; }
  function capacidade(D) {
    var cfg = base(D).cfg, h = D.hoje, ym = h.slice(0, 7);
    if (!(cfg.capacidadeHoras > 0)) return { ok: false, falta: 'Informe quantas horas por mês você tem para a consultoria (em Premissas).' };
    var usadas = D.horas ? D.horas.porMes[ym] || 0 : 0, comp = 0, sem = 0, C = catalogo(D);
    D.serv.forEach(function (s) { if (s.done || s.cancel) return; var c = C.filter(function (x) { return norm(x.nome) === norm(s.servico); })[0]; if (c && c.horas) comp += Math.max(0, c.horas.h - (D.horas && D.horas.porServico[s.uid] || 0)); else sem++; });
    var resta = Math.max(0, Math.min(cfg.capacidadeHoras - usadas, cfg.capacidadeHoras * (dif(h, fimMes(ym)) + 1) / +fimMes(ym).slice(8)));
    return { ok: true, total: cfg.capacidadeHoras, usadas: r2(usadas), comprometidas: r2(comp), livres: r2(Math.max(0, resta - comp)), uso: resta > 0 ? comp / resta : 1, semTempo: sem, semPonto: !D.horas };
  }

  /* Combinações de serviços que cobrem um valor. Nunca força um serviço que ninguém contratou nos últimos meses, se houver outros. */
  function combinacoes(D, falta) {
    if (!(falta > 0)) return [];
    var C = catalogo(D).filter(function (c) { return c.preco > 0; }), dem = C.filter(function (c) { return c.n6 > 0; }), L = dem.length ? dem : C, out = [];
    if (!L.length) return [];
    var fecha = function (nome, ordem, qual) {
      var q = {}, s = 0, n = 0; while (s < falta - 0.004 && n < 80) { var c = qual(ordem, q, falta - s); q[c.uid] = (q[c.uid] || 0) + 1; s += c.preco; n++; }
      if (s < falta - 0.004) return;
      var it = ordem.filter(function (c) { return q[c.uid]; }).map(function (c) { return { c: c, n: q[c.uid], total: r2(q[c.uid] * c.preco) }; }), hs = it.every(function (x) { return x.c.horas; }) ? r2(soma(it, function (x) { return x.c.horas.h * x.n; })) : null;
      var ch = it.map(function (x) { return x.c.uid + x.n; }).sort().join(); if (out.some(function (o) { return o.ch === ch; })) return;
      var ritmo = soma(L, function (c) { return c.porMes; });
      out.push({ nome: nome, itens: it, n: n, total: r2(s), horas: hs, ch: ch, vezes: ritmo > 0 ? n / ritmo : null });
    };
    var top = L.slice().sort(function (a, b) { return b.n6 - a.n6 || b.preco - a.preco; }).slice(0, 5);
    fecha('Pelo que os clientes já pedem', top, function (l, q) { return l.slice().sort(function (a, b) { return ((q[a.uid] || 0) + 1) / (a.n6 || 1) - ((q[b.uid] || 0) + 1) / (b.n6 || 1) || b.preco - a.preco; })[0]; });
    var caro = L.slice().sort(function (a, b) { return b.preco - a.preco; });
    fecha('Com menos contratos', caro, function (l, q, r) { // cada serviço até uma vez e meia o ritmo dele; o último contrato é o menor que fecha a conta
      var c = l.filter(function (x) { return x.preco >= r; }).pop(); if (c && (q[c.uid] || 0) < teto(Math.max(1, c.porMes * 1.5))) return c;
      for (var k = 1; k < 80; k++) { var d = l.filter(function (x) { return (q[x.uid] || 0) < teto(Math.max(1, x.porMes * 1.5)) * k; })[0]; if (d) return d; } return l[0];
    });
    var hh = L.filter(function (c) { return c.porHora; }).sort(function (a, b) { return b.porHora - a.porHora; }).slice(0, 4);
    if (hh.length >= 2) fecha('Com menos horas de trabalho', hh, function (l, q) { for (var k = 1; k < 80; k++) { var d = l.filter(function (x) { return (q[x.uid] || 0) < teto(Math.max(1, x.porMes * 1.5)) * k; })[0]; if (d) return d; } return l[0]; });
    return out;
  }

  /* ---------- Marketing ---------- */
  var CANAIS = ['Status do WhatsApp', 'Grupo próprio do WhatsApp', 'Contato pelo WhatsApp', 'Indicação de cliente', 'Grupos do Telegram', 'Outro'];
  function fechado(c) { return c.status === 'Convertido/Fechado'; }
  function perdido(c) { return c.status === 'Perdido'; }
  function aberto(c) { return !fechado(c) && !perdido(c); }
  function qualificado(c) { return /quente/i.test(c.nivel) || /^(Em negociação|Aguardando retorno|Convertido\/Fechado)$/.test(c.status); }
  /* Conversão: fechados ÷ (fechados + perdidos + abertos há mais de 30 dias). Contato parado há um mês conta como não convertido. */
  function conversao(D, L) {
    var f = L.filter(fechado).length, p = L.filter(perdido).length, v = L.filter(function (c) { return aberto(c) && ehData(c.contato) && c.contato < add(D.hoje, -30); }).length, n = f + p + v;
    var conf = n < 10 ? 'pouca' : (p + v) / n < 0.15 ? 'vies' : 'ok';
    return { total: L.length, fechados: f, perdidos: p, vencidos: v, n: n, taxa: n ? f / n : null, conf: conf, qualificados: L.filter(qualificado).length };
  }
  /* Taxa usada nas contas: a medida, quando é confiável; senão a premissa informada; senão nenhuma. */
  function taxaUsada(D) {
    var c = conversao(D, D.crm), p = base(D).cfg.conversao;
    if (c.conf === 'ok') return { taxa: c.taxa, fonte: 'medida', c: c };
    if (p > 0) return { taxa: Math.min(1, p / 100), fonte: 'premissa', c: c };
    return { taxa: null, fonte: null, c: c };
  }
  function campanha(D, k) {
    var L = D.crm.filter(function (c) { return c.campanha === k.uid; }), ate = add(ehData(k.fim) ? k.fim : D.hoje, 60), cids = {}; L.filter(fechado).forEach(function (c) { if (c.cid) cids[c.cid] = c.contato || k.inicio; });
    var sv = D.serv.filter(function (s) { return !s.cancel && cids[s.cid] && s.dc >= cids[s.cid] && s.dc <= ate; }), ids = {}; sv.forEach(function (s) { ids[s.sid + '|' + s.cid] = 1; });
    var rs = soma(D.spay, function (p) { return ids[p.sid + '|' + p.cid] ? p.valor : 0; }), rm = soma(D.rpay, function (p) { return cids[p.cid] && p.data >= cids[p.cid] && p.data <= ate ? p.valor : 0; });
    var inv = +k.investimento || 0, st = k.situacao === 'encerrada' || (ehData(k.fim) && k.fim < D.hoje) ? 'encerrada' : k.inicio > D.hoje ? 'programada' : 'ativa';
    return { k: k, sit: st, conv: conversao(D, L), contatos: L.length, qualificados: L.filter(qualificado).length, fechados: L.filter(fechado).length, contratos: sv.length, contratado: r2(soma(sv, function (s) { return s.total; })), recebido: r2(rs + rm), investimento: inv, retorno: inv > 0 ? r2((rs + rm - inv) / inv) : null, custoContato: inv > 0 && L.length ? r2(inv / L.length) : null };
  }
  function marketing(D) {
    var por = {}; CANAIS.concat(['Não informado']).forEach(function (c) { por[c] = []; });
    D.crm.forEach(function (c) { (por[c.origem] || por[c.origem ? 'Outro' : 'Não informado']).push(c); });
    return { canais: Object.keys(por).filter(function (k) { return por[k].length || (k !== 'Não informado' && k !== 'Outro'); }).map(function (k) { return { canal: k, conv: conversao(D, por[k]), recebido: receitaDe(D, por[k]) }; }),
      geral: conversao(D, D.crm), semOrigem: por['Não informado'].length, campanhas: doTipo(D, 'campanha').filter(function (k) { return k.situacao !== 'arquivada'; }).map(function (k) { return campanha(D, Object.assign({ uid: k._uid }, k)); }).sort(function (a, b) { return (b.k.inicio || '') < (a.k.inicio || '') ? -1 : 1; }), grupo: { medicoes: medicoes(D), ritmo: grupoRitmo(D) } };
  }
  function receitaDe(D, L) { var c = {}; L.filter(fechado).forEach(function (x) { if (x.cid) c[x.cid] = x.contato || ''; }); return r2(soma(D.spay, function (p) { return c[p.cid] != null && p.data >= c[p.cid] ? p.valor : 0; }) + soma(D.rpay, function (p) { return c[p.cid] != null && p.data >= c[p.cid] ? p.valor : 0; })); }

  /* ---------- Preços e promoções ----------
     Piso = (custo direto + horas × valor mínimo da hora) ÷ (1 − margem mínima). Nenhuma sugestão passa abaixo do piso nem do desconto máximo. */
  function precos(D) {
    var B = base(D), g = B.cfg, cap = capacidade(D), nec = necessidade(D), out = { sugestoes: [], faltam: [], cap: cap, semServico: [] };
    if (g.margemMin == null) out.faltam.push('margem mínima'); if (g.custoHora == null) out.faltam.push('valor mínimo da sua hora'); if (g.descontoMax == null) out.faltam.push('desconto máximo'); if (!cap.ok) out.faltam.push('horas disponíveis por mês');
    if (out.faltam.length) return out;
    var uso = cap.uso, dias = nec.dias;
    catalogo(D).forEach(function (c) {
      var p = c.tabela || c.negociado; if (!p || !c.n6) return;
      var x = g.servicos[c.uid] || {}, custo = x.custo === '' || x.custo == null ? null : +x.custo;
      if (!c.horas || custo == null) { out.semServico.push({ nome: c.nome, falta: [!c.horas ? 'tempo de execução' : '', custo == null ? 'custo direto' : ''].filter(Boolean) }); return; }
      var direto = custo + c.horas.h * g.custoHora, piso = direto / Math.max(0.05, 1 - g.margemMin / 100), mg = (p - direto) / p, cabem = Math.floor(cap.livres / c.horas.h);
      if (piso > p + 0.004) { out.sugestoes.push({ tipo: 'corrigir', c: c, normal: p, novo: r2(teto(piso / 5) * 5), motivo: 'O preço atual de ' + brl(p) + ' deixa margem de ' + pc(mg) + ', abaixo do mínimo de ' + pc(g.margemMin / 100) + ' que você definiu.', margemDe: mg, piso: r2(piso) }); return; }
      if (uso >= 0.9 || cabem < 1) {
        if (g.reajusteMax > 0 && c.d60 / 2 >= c.antes60 && c.d60 >= 2) { var up = r2(Math.floor(p * (1 + g.reajusteMax / 100) / 5) * 5); if (up > p) out.sugestoes.push({ tipo: 'elevar', c: c, normal: p, novo: up, motivo: 'Agenda com ' + pc(Math.min(1, uso)) + ' do tempo restante já comprometido e ' + pl(c.d60, 'contratação', 'contratações') + ' nos últimos 60 dias: a procura não pede desconto.', margemDe: mg, margemPara: (up - direto) / up, piso: r2(piso) }); }
        return;
      }
      var caiu = c.antes60 >= 1 && c.d60 / 2 < c.antes60 * 0.7, precisa = nec.faltaNovo > 0; if (!caiu && !precisa) return;
      var novo = r2(teto(Math.max(piso, p * (1 - g.descontoMax / 100)) / 5) * 5); if (novo > p * 0.97) return;
      var vagas = Math.min(cabem, precisa ? quantos(nec.faltaNovo, novo) : teto(c.antes60), teto(Math.max(2, c.porMes * 2))), mn = (novo - direto) / novo;
      if (vagas < 1) return;
      out.sugestoes.push({ tipo: 'promo', c: c, normal: p, novo: novo, desc: 1 - novo / p, margemDe: mg, margemPara: mn, piso: r2(piso), vagas: vagas, dias: Math.max(1, Math.min(7, dias)), receita: r2(vagas * novo), horas: r2(vagas * c.horas.h), lucro: r2(vagas * (novo - direto)),
        equilibrio: (p - direto) / Math.max(0.01, novo - direto), motivo: (caiu ? 'A procura caiu: ' + pl(c.d60, 'contratação', 'contratações') + ' nos últimos 60 dias, contra média de ' + String(r2(c.antes60 * 2)).replace('.', ',') + ' a cada 60 dias antes disso. ' : '') + (precisa ? 'Faltam ' + brl(nec.faltaNovo) + ' em contratos novos para a ' + (nec.origem === 'definida' ? 'meta' : 'referência') + ' do mês. ' : '') + 'Há ' + String(Math.round(cap.livres * 10) / 10).replace('.', ',') + ' horas livres.' });
    });
    var ord = { corrigir: 0, elevar: 1, promo: 2 }; out.sugestoes.sort(function (a, b) { return ord[a.tipo] - ord[b.tipo] || (b.lucro || 0) - (a.lucro || 0); });
    // promoções em excesso ensinam o cliente a esperar desconto: no máximo duas ao mesmo tempo
    var np = 0; out.sugestoes = out.sugestoes.filter(function (s) { return s.tipo !== 'promo' || ++np <= 2; }); return out;
  }

  /* ---------- Medidas usadas para avaliar estratégias ---------- */
  function atrasados(D) { return ativosHoje(D).filter(function (x) { return x.dias != null && x.dias < 0 && x.aberto > 0; }); }
  function parados(D) { return D.crm.filter(function (c) { return aberto(c) && (!ehData(c.follow) || c.follow < D.hoje); }); }
  function pausados(D) { return D.mens.filter(function (x) { return x.status === 'Pausado'; }); }
  function entreguesDevendo(D) { return D.serv.filter(function (s) { return s.done && !s.cancel && s.saldo > 0; }); }
  var MEDIDAS = {
    mensalistas: { nome: 'mensalistas ativos', estoque: true, f: function (D) { return ativosHoje(D).length; } },
    entradas: { nome: 'mensalistas novos ou reativados', f: function (D, a, b) { var m = movimento(D, a, b); return m.entradas + m.reativacoes; } },
    reativacoes: { nome: 'mensalistas reativados', f: function (D, a, b) { return movimento(D, a, b).reativacoes; } },
    contatos: { nome: 'contatos novos no CRM', f: function (D, a, b) { return D.crm.filter(function (c) { return c.contato >= a && c.contato <= b; }).length; } },
    qualificados: { nome: 'contatos qualificados novos', f: function (D, a, b) { return D.crm.filter(function (c) { return c.contato >= a && c.contato <= b && qualificado(c); }).length; } },
    comOrigem: { nome: 'contatos novos com origem informada', f: function (D, a, b) { return D.crm.filter(function (c) { return c.contato >= a && c.contato <= b && c.origem; }).length; } },
    fechamentos: { nome: 'contatos fechados', f: function (D, a, b) { return D.crm.filter(function (c) { return fechado(c) && c.fechamento >= a && c.fechamento <= b; }).length; } },
    servicos: { nome: 'serviços contratados', f: function (D, a, b) { return D.serv.filter(function (s) { return !s.cancel && s.dc >= a && s.dc <= b; }).length; } },
    receitaServicos: { nome: 'recebido em serviços', dinheiro: true, f: function (D, a, b) { return receitaEntre(D, a, b, ehServ); } },
    receita: { nome: 'receita recebida', dinheiro: true, f: function (D, a, b) { return receitaEntre(D, a, b); } },
    atraso: { nome: 'mensalidades em atraso', estoque: true, menor: true, f: function (D) { return atrasados(D).length; } },
    parados: { nome: 'contatos abertos sem retorno marcado', estoque: true, menor: true, f: function (D) { return parados(D).length; } },
    saldoEntregue: { nome: 'saldo de serviços já entregues', estoque: true, menor: true, dinheiro: true, f: function (D) { return r2(soma(entreguesDevendo(D), function (s) { return s.saldo; })); } },
    grupo: { nome: 'membros no grupo', estoque: true, f: function (D) { return grupoEm(D, D.hoje); } }
  };
  function medir(D, k, a, b) { var m = MEDIDAS[k]; return m ? m.f(D, a, b < D.hoje ? b : D.hoje) : null; }

  /* ---------- Recomendações ----------
     Cada regra só fala quando os dados sustentam. O texto cita os números usados. "regra" identifica a ideia; "chave", a ideia no mês. */
  function recomendar(D) {
    var B = base(D), h = D.hoje, ym = h.slice(0, 7), fim = fimMes(ym), out = [], tu = taxaUsada(D), nec = necessidade(D), rest = dif(h, fim) + 1;
    var prazo = function (n) { return add(h, n); }, semanas = Math.max(1, Math.round(rest / 7));
    var por = function (r) { r.chave = r.regra + '|' + ym; r.inicio = h; if (!r.ate) r.ate = prazo(14); r.base = MEDIDAS[r.medida].estoque ? medir(D, r.medida, h, h) : 0; out.push(r); };
    var mm = metaDe(D, 'mensalistas', ym), am = mm && avaliarMeta(D, mm), px = !mm && metas(D).filter(function (m) { return m.indicador === 'mensalistas' && periodo(m.periodo).tipo === 'mes' && m.periodo > ym; }).sort(function (a, b) { return a.periodo < b.periodo ? -1 : 1; })[0];
    if (!am && px && dif(h, px.periodo + '-01') <= 31) am = avaliarMeta(D, px);

    /* 1. Mensalistas: quantos contatos são necessários para a meta do mês */
    if (am && am.resta > 0 && am.ritmo) {
      var liq = teto(am.ritmo.liquido), br = Math.max(liq, am.ritmo.brutos || 0), n = tu.taxa ? teto(br / tu.taxa) : null, sem = Math.max(1, Math.round(am.ritmo.dias / 7));
      var dados = ['Hoje: ' + pl(ativosHoje(D).length, 'mensalista ativo', 'mensalistas ativos') + '; meta de ' + am.P.nome.toLowerCase() + ': ' + am.planejado + '.'];
      if (am.ritmo.repor != null) dados.push('Média recente de saídas: ' + pc(B.cart.txSaida) + ' da carteira por mês (últimos ' + B.cart.n + ' meses completos). Por isso são ' + br + ' entradas para ' + pl(liq, 'mensalista líquido', 'mensalistas líquidos') + '.');
      if (B.cart.liquido != null) dados.push('Crescimento líquido médio recente: ' + String(r2(B.cart.liquido)).replace('.', ',') + ' por mês.');
      dados.push(tu.fonte === 'medida' ? 'Conversão medida no CRM: ' + pc(tu.taxa) + ' (' + tu.c.fechados + ' de ' + tu.c.n + ').' : tu.fonte === 'premissa' ? 'Conversão de ' + pc(tu.taxa) + ' é premissa sua, não medição.' : 'A conversão do CRM ainda não é confiável, então a quantidade de contatos não foi calculada.');
      if (B.cart.novos != null && br / Math.max(0.5, am.ritmo.dias / 30.4) > Math.max(2, B.cart.novos * 3)) dados.push('Atenção: a média recente é de ' + String(r2(B.cart.novos)).replace('.', ',') + ' entradas por mês. Um ritmo mais de três vezes maior é improvável; se não houver ação nova que o sustente, vale revisar a meta.');
      var est = { regra: 'captar-mensalistas', area: 'Mensalistas', titulo: 'Captar ' + pl(br, 'mensalista', 'mensalistas') + ' até ' + dbr(am.P.b).slice(0, 5), diag: am.sit === 'atrasada' ? 'A carteira está abaixo do ritmo planejado para ' + am.P.nome.toLowerCase() + '.' : 'A meta de ' + am.P.nome.toLowerCase() + ' ainda depende de novas entradas.', dados: dados,
        prioridade: am.sit === 'atrasada' || am.ritmo.dias <= 15 ? 'alta' : 'media', ate: am.P.b, inicioMeta: am.P.a };
      if (n) { var melhor = melhorCanal(D); Object.assign(est, { acao: 'Apresentar a mensalidade a ' + n + ' contatos qualificados' + (melhor ? ', começando por ' + melhor.canal + ' (conversão de ' + pc(melhor.conv.taxa) + ')' : ', por indicação de clientes, Status e grupo próprio') + '.', quantidade: n + ' contatos, cerca de ' + teto(n / sem) + ' por semana', objetivo: pl(br, 'nova entrada', 'novas entradas') + ' de mensalista', medida: 'entradas', alvo: br, planejado: n }); }
      else Object.assign(est, { acao: 'Pedir uma indicação a cada mensalista em dia e registrar no CRM todo contato que aparecer, inclusive quem não fechar.', quantidade: pl(ativosHoje(D).filter(function (x) { return !(x.dias < 0); }).length, 'pedido de indicação', 'pedidos de indicação') + ' em 7 dias', objetivo: pl(br, 'nova entrada', 'novas entradas') + ' de mensalista', medida: 'entradas', alvo: br, planejado: ativosHoje(D).filter(function (x) { return !(x.dias < 0); }).length });
      est.criterio = 'Mensalistas novos ou reativados até ' + dbr(am.P.b) + ', contra ' + br + ' necessários.'; est.alternativa = 'Trocar o canal principal e oferecer a mensalidade a quem já contratou serviço pontual, que conhece o trabalho.';
      por(est);
    }

    /* 2. Reativar pausados */
    var pz = pausados(D); if (pz.length && am && am.resta > 0) por({ regra: 'reativar-pausados', area: 'Mensalistas', titulo: 'Retomar contato com ' + pl(pz.length, 'mensalista pausado', 'mensalistas pausados'), diag: 'Há clientes que já pagaram mensalidade e estão pausados enquanto a meta da carteira está aberta.', dados: ['Pausados: ' + pz.map(function (x) { return x.nome; }).slice(0, 6).join(', ') + (pz.length > 6 ? ' e mais ' + (pz.length - 6) : '') + '.', 'Valor mensal somado: ' + brl(soma(pz, function (x) { return x.valor; })) + '.'],
      acao: 'Falar com cada um, um a um, perguntando sobre o calendário do próximo período letivo antes de falar em valor.', quantidade: pl(pz.length, 'conversa', 'conversas') + ' em 10 dias', objetivo: 'Reativar pelo menos ' + pl(Math.max(1, Math.round(pz.length / 4)), 'mensalista', 'mensalistas'), medida: 'reativacoes', alvo: Math.max(1, Math.round(pz.length / 4)), planejado: pz.length, premissa: 'O alvo de um em cada quatro é premissa: a base não guarda histórico suficiente de reativações.', ate: prazo(21), prioridade: /-(01|02|07|08)$/.test(ym) || am.sit === 'atrasada' ? 'alta' : 'media', criterio: 'Reativações registradas no prazo.', alternativa: 'Oferecer retorno com a taxa de manutenção já prevista nas suas regras, se o aluno estiver em recesso.' });

    /* 3. Inadimplência */
    var at = atrasados(D); if (at.length) por({ regra: 'cobrar-atrasados', area: 'Recebimentos', titulo: 'Regularizar ' + pl(at.length, 'mensalidade em atraso', 'mensalidades em atraso'), diag: 'Há mensalidade vencida e não paga. Recuperar valor já contratado custa menos do que vender de novo.', dados: at.slice(0, 5).map(function (x) { return x.nome + ': ' + brl(x.aberto) + ', ' + pl(-x.dias, 'dia', 'dias') + ' de atraso.'; }).concat(at.length > 5 ? ['E mais ' + (at.length - 5) + '.'] : []),
      acao: 'Enviar lembrete individual aos vencidos, do mais antigo ao mais recente, e combinar data de pagamento.', quantidade: pl(at.length, 'contato', 'contatos') + ' em 3 dias', objetivo: 'Receber ' + brl(soma(at, function (x) { return x.aberto; })) + ' e zerar os atrasos', medida: 'atraso', alvo: 0, planejado: at.length, ate: prazo(10), prioridade: 'alta', criterio: 'Mensalidades em atraso no fim do prazo, contra ' + at.length + ' hoje.', alternativa: 'Propor pagamento parcial com data para o restante, registrado no sistema.' });

    /* 4. Serviços entregues e não pagos */
    var ed = entreguesDevendo(D), se = r2(soma(ed, function (s) { return s.saldo; })); if (ed.length) por({ regra: 'receber-entregues', area: 'Recebimentos', titulo: 'Receber ' + brl(se) + ' de serviços já entregues', diag: 'O trabalho foi concluído, mas o dinheiro não entrou: a meta operacional andou e a financeira não.', dados: ed.slice(0, 5).map(function (s) { return s.nome + ', ' + s.servico + ': ' + brl(s.saldo) + '.'; }).concat(ed.length > 5 ? ['E mais ' + (ed.length - 5) + '.'] : []),
      acao: 'Cobrar o saldo de cada serviço concluído, com o valor e a data de entrega.', quantidade: pl(ed.length, 'cobrança', 'cobranças') + ' em 3 dias', objetivo: 'Receber ' + brl(se), medida: 'saldoEntregue', alvo: 0, planejado: ed.length, ate: prazo(10), prioridade: 'alta', criterio: 'Saldo de serviços entregues no fim do prazo, contra ' + brl(se) + ' hoje.', alternativa: 'Nos próximos contratos, condicionar a entrega final ao pagamento do saldo.' });

    /* 5. Contatos parados */
    var pr = parados(D); if (pr.length) { var vp = r2(soma(pr, function (c) { return c.valor; })); por({ regra: 'retomar-parados', area: 'CRM', titulo: 'Dar retorno a ' + pl(pr.length, 'contato parado', 'contatos parados'), diag: 'Contatos em aberto estão sem data de retorno ou com o retorno vencido.', dados: [pr.slice(0, 5).map(function (c) { return c.nome; }).join(', ') + (pr.length > 5 ? ' e mais ' + (pr.length - 5) : '') + '.', vp > 0 ? 'Valor potencial informado: ' + brl(vp) + ' (é potencial, não receita).' : 'Nenhum deles tem valor potencial informado.'],
      acao: 'Fazer o retorno e, no mesmo dia, fechar, marcar nova data ou registrar como perdido.', quantidade: pl(pr.length, 'retorno', 'retornos') + ' em 3 dias', objetivo: 'Nenhum contato aberto sem próxima data', medida: 'parados', alvo: 0, planejado: pr.length, ate: prazo(7), prioridade: vp > 0 || pr.length >= 5 ? 'alta' : 'media', criterio: 'Contatos abertos sem retorno marcado no fim do prazo.', alternativa: 'Encerrar como perdido quem não respondeu a duas tentativas, para a taxa de conversão ficar real.' }); }

    /* 6. Serviços pontuais para a receita do mês */
    if (nec.alvo != null && nec.faltaNovo > 0) {
      var cb = combinacoes(D, nec.faltaNovo)[0], cp = capacidade(D);
      if (cb) { var nc = tu.taxa ? teto(cb.n / tu.taxa) : null, folga = am && (am.sit === 'adiantada'), txt = cb.itens.map(function (x) { return x.n + ' × ' + x.c.nome + ' (' + brl(x.c.preco) + ')'; }).join(', ');
        por({ regra: 'servicos-pontuais', area: 'Serviços', titulo: 'Contratar ' + pl(cb.n, 'serviço pontual', 'serviços pontuais') + ' neste mês', diag: (folga ? 'A captação de mensalistas está adiantada, então o esforço rende mais em serviços pontuais. ' : '') + 'Mesmo recebendo o que já está contratado, faltam ' + brl(nec.faltaNovo) + ' para a ' + (nec.origem === 'definida' ? 'meta' : 'referência') + ' do mês.',
          dados: [(nec.origem === 'definida' ? 'Meta do mês: ' : 'Referência calculada a partir da meta de ' + nec.de.toLowerCase() + ' (não é meta definida por você): ') + brl(nec.alvo) + '; recebido: ' + brl(nec.recebido) + '.', 'Ainda esperado: ' + brl(nec.mensEsperado) + ' de mensalidades e ' + brl(nec.contratado) + ' de serviços contratados.', 'Preços: ' + cb.itens.map(function (x) { return x.c.nome + ', ' + x.c.fonte; }).join('; ') + '.'].concat(cb.vezes > 2 ? ['Atenção: isso é ' + String(r2(cb.vezes)).replace('.', ',') + ' vezes o ritmo mensal recente de contratações. A meta do mês pode estar acima do que a procura atual sustenta.'] : []).concat(cp.ok && cb.horas != null && cb.horas > cp.livres ? ['Atenção: exige ' + cb.horas + ' h e há ' + cp.livres + ' h livres.'] : []),
          acao: 'Oferecer ' + txt + (nc ? ' a cerca de ' + nc + ' contatos qualificados' : ' aos mensalistas e a ex-clientes de serviços') + '.', quantidade: pl(cb.n, 'contratação paga', 'contratações pagas') + ' em ' + pl(rest, 'dia', 'dias') + ' (' + teto(cb.n / semanas) + ' por semana)', objetivo: brl(cb.total) + ' recebidos em serviços novos', medida: 'receitaServicos', alvo: r2(cb.total + nec.contratado), planejado: nc || cb.n, ate: fim, prioridade: cb.vezes > 2 || rest <= 10 ? 'alta' : 'media', criterio: 'Recebido em serviços até ' + dbr(fim) + ', incluindo os já contratados.', alternativa: 'Concentrar em um único serviço de maior procura e revisar a meta do mês.' }); }
    }

    /* 7. Extras para mensalistas */
    var d90 = add(h, -90), semX = ativosHoje(D).filter(function (x) { return !(x.dias < 0) && !D.serv.some(function (s) { return s.cid === x.cid && s.dc >= d90; }); }), ex = D.serv.filter(function (s) { return !s.cancel && s.extra && s.dc >= add(h, -180) && s.total > 0; });
    if (semX.length >= 3 && ex.length >= 3) { var tme = r2(soma(ex, function (s) { return s.total; }) / ex.length), alv = Math.max(1, Math.round(semX.length / 5)); por({ regra: 'extras-mensalistas', area: 'Serviços', titulo: 'Oferecer serviço extra a ' + pl(semX.length, 'mensalista', 'mensalistas'), diag: 'Parte da carteira em dia não contratou nenhum serviço extra nos últimos 90 dias.', dados: ['Extras contratados em 180 dias: ' + ex.length + ', valor médio de ' + brl(tme) + '.', 'Sem extra há 90 dias: ' + semX.length + ' de ' + ativosHoje(D).length + ' mensalistas.'],
      acao: 'Perguntar a cada um por TCC, relatório de estágio, extensão ou formatação previstos para o período e oferecer o serviço do catálogo que se encaixa.', quantidade: pl(semX.length, 'conversa', 'conversas') + ' em 14 dias', objetivo: pl(alv, 'extra contratado', 'extras contratados') + ', cerca de ' + brl(alv * tme), medida: 'servicos', alvo: alv, planejado: semX.length, premissa: 'O alvo de um em cada cinco é premissa, não medição.', ate: prazo(30), prioridade: nec.faltaNovo > 0 ? 'media' : 'baixa', criterio: 'Serviços contratados no prazo.', alternativa: 'Oferecer só no momento em que o portal do aluno mostrar atividade grande aberta.' }); }

    /* 8. Qualidade dos dados: sem isso, conversão e canal são chute */
    var c30 = D.crm.filter(function (c) { return c.contato >= add(h, -30); }), cg = tu.c;
    if (cg.conf !== 'ok' || (D.crm.length >= 5 && marketing(D).semOrigem / D.crm.length > 0.3)) por({ regra: 'registrar-contatos', area: 'Marketing', titulo: 'Registrar todo contato, com a origem', diag: cg.conf === 'vies' ? 'O CRM mostra ' + pc(cg.taxa) + ' de conversão porque quase só entra quem fecha. Com esse número, qualquer meta de contatos sairia baixa demais.' : cg.conf === 'pouca' ? 'Há poucos contatos com desfecho para calcular a conversão.' : 'A maior parte dos contatos não tem origem informada.', dados: ['Contatos com desfecho: ' + cg.n + ' (' + cg.fechados + ' fechados, ' + cg.perdidos + ' perdidos, ' + cg.vencidos + ' abertos há mais de 30 dias).', 'Sem origem: ' + marketing(D).semOrigem + ' de ' + D.crm.length + '.', 'Novos nos últimos 30 dias: ' + c30.length + '.'],
      acao: 'Lançar no CRM cada pessoa que perguntar preço, no mesmo dia, com a origem. Quem desistir vai para Perdido.', quantidade: 'Todos os contatos, por 30 dias', objetivo: 'Pelo menos 10 contatos novos com origem informada', medida: 'comOrigem', alvo: 10, planejado: 10, ate: prazo(30), prioridade: 'media', criterio: 'Contatos do período com origem preenchida.', alternativa: 'Reservar 5 minutos no fim do dia para lançar os contatos da conversa do WhatsApp.' });

    /* 9. Grupo do WhatsApp */
    var mg = metas(D).filter(function (m) { var P = periodo(m.periodo); return m.indicador === 'grupo' && P.a <= h && P.b >= h; }).sort(function (a, b) { return periodo(a.periodo).b < periodo(b.periodo).b ? -1 : 1; })[0], ag = mg && avaliarMeta(D, mg);
    if (ag && ag.sit === 'atrasada') { var sg = Math.max(1, ag.diasRestantes / 7); por({ regra: 'crescer-grupo', area: 'Marketing', titulo: 'Levar o grupo a ' + ag.planejado + ' membros', diag: 'O grupo próprio está crescendo abaixo do planejado.', dados: ['Última medição: ' + ag.realizado + ' membros; esperado para hoje: ' + Math.round(ag.esperado) + '.'].concat(ag.previsao ? ['No ritmo atual chega a ' + Math.round(ag.previsao.ref) + '.'] : []), acao: 'Convidar individualmente clientes atendidos e pedir a cada mensalista que indique um colega, sempre com a concordância da pessoa.', quantidade: teto(ag.resta / sg) + ' novos membros por semana', objetivo: ag.planejado + ' membros até ' + dbr(ag.P.b), medida: 'grupo', alvo: ag.planejado, planejado: teto(ag.resta), ate: ag.P.b, prioridade: 'baixa', criterio: 'Medição do grupo na data final.', alternativa: 'Oferecer um conteúdo útil por semana só para o grupo, para dar motivo de entrada.' }); }

    /* continuidade: a ideia já foi usada? mantém, amplia ou troca conforme o resultado, sem inventar novidade por virar o mês */
    var hist = doTipo(D, 'estrategia'), ORD = { alta: 0, media: 1, baixa: 2 };
    out = out.filter(function (r) { return !hist.some(function (e) { return e.regra === r.regra && (e.chave === r.chave || e.situacao === 'aceita' || e.situacao === 'em_execucao' || (e.situacao === 'concluida' && !e.resultado)); }); });
    out.forEach(function (r) {
      var u = hist.filter(function (e) { return e.regra === r.regra && e.situacao === 'avaliada'; }).sort(function (a, b) { return a.fim < b.fim ? 1 : -1; })[0]; if (!u) return;
      r.anterior = { fim: u.fim, resultado: u.resultado };
      if (u.resultado === 'atingiu') r.continuidade = 'Manter: a mesma estratégia atingiu o objetivo no ciclo encerrado em ' + dbr(u.fim) + '.';
      else if (u.resultado === 'parcial') r.continuidade = 'Ajustar: no ciclo encerrado em ' + dbr(u.fim) + ' o resultado foi parcial.' + (u.causas && u.causas[0] ? ' ' + u.causas[0] : '');
      else if (u.resultado === 'nao') { r.continuidade = 'Trocar a abordagem: no ciclo encerrado em ' + dbr(u.fim) + ' o objetivo não foi atingido.'; r.acaoAnterior = r.acao; r.acao = r.alternativa; }
    });
    // dentro da mesma prioridade, primeiro o que está mais perto de virar dinheiro
    var PERTO = ['cobrar-atrasados', 'receber-entregues', 'retomar-parados', 'reativar-pausados', 'captar-mensalistas', 'servicos-pontuais'], px2 = function (r) { var i = PERTO.indexOf(r.regra); return i < 0 ? 9 : i; };
    return out.sort(function (a, b) { return ORD[a.prioridade] - ORD[b.prioridade] || px2(a) - px2(b); });
  }
  function melhorCanal(D) { return marketing(D).canais.filter(function (c) { return c.canal !== 'Não informado' && c.canal !== 'Outro' && c.conv.conf === 'ok'; }).sort(function (a, b) { return b.conv.taxa - a.conv.taxa; })[0] || null; }

  /* ---------- Avaliação de uma estratégia ---------- */
  var SIT = { aceita: 'Aceita', em_execucao: 'Em execução', concluida: 'Concluída', avaliada: 'Avaliada', nao_executada: 'Não executada' };
  function avaliarEstrategia(D, e) {
    var M = MEDIDAS[e.medida], o = { atual: M ? medir(D, e.medida, e.inicio, e.fim) : null, M: M, encerrou: D.hoje > e.fim };
    if (!M || o.atual == null) { o.pode = false; o.motivo = 'Falta medição para comparar o resultado.'; return o; }
    var bs = +e.base || 0, al = +e.alvo || 0;
    o.pct = M.menor ? (bs > al ? lim((bs - o.atual) / (bs - al), 0, 9) : o.atual <= al ? 1 : 0) : M.estoque ? (al > bs ? lim((o.atual - bs) / (al - bs), 0, 9) : o.atual >= al ? 1 : 0) : al ? o.atual / al : 0;
    var fez = +e.feito || 0;
    if (e.situacao === 'nao_executada' || e.situacao === 'aceita') { o.pode = false; o.motivo = 'Ainda não foi executada: não há o que avaliar.'; }
    else if (e.situacao === 'avaliada') o.pode = false;
    else if (!fez) { o.pode = false; o.motivo = 'Registre quanto da ação foi feito antes de avaliar.'; }
    else if (!o.encerrou && o.pct < 1) { o.pode = false; o.motivo = 'O período de avaliação termina em ' + dbr(e.fim) + '.'; }
    else o.pode = true;
    o.resultado = o.pct >= 0.995 ? 'atingiu' : o.pct >= 0.5 ? 'parcial' : 'nao';
    o.causas = [];
    if (o.resultado !== 'atingiu') {
      var pl0 = +e.planejado || 0; if (pl0 && fez < pl0 * 0.7) o.causas.push('A execução ficou em ' + pc(fez / pl0) + ' do planejado (' + fez + ' de ' + pl0 + '): o problema pode ser volume, não a ideia.');
      else if (pl0) o.causas.push('A ação foi executada como planejado, então vale rever a abordagem ou o público.');
      var S = base(D).S, i = idxMes(S, e.inicio.slice(0, 7)); if (S.n[+e.inicio.slice(5, 7) - 1] && i < 0.9) o.causas.push('O mês costuma render ' + pc(1 - i) + ' abaixo da média, pelo histórico de receita.');
      var c = capacidade(D); if (c.ok && c.uso >= 0.9) o.causas.push('A agenda estava com a capacidade quase toda comprometida.');
      if ((e.medida === 'entradas' || e.medida === 'fechamentos') && medir(D, 'contatos', e.inicio, e.fim) < pl0 * 0.7) o.causas.push('Entraram menos contatos no CRM do que o necessário (' + medir(D, 'contatos', e.inicio, e.fim) + ' de ' + pl0 + ').');
    }
    return o;
  }

  /* ---------- Dificuldades previsíveis ----------
     Só entram as que os números já mostram; cada uma diz de onde saiu. */
  function riscos(D, ano) {
    var B = base(D), out = [], h = D.hoje, ym = h.slice(0, 7), por = function (n, t, d) { out.push({ nivel: n, t: t, d: d }); };
    var mens = metas(D).filter(function (m) { return m.indicador === 'mensalistas' && m.periodo.slice(0, 4) === String(ano) && periodo(m.periodo).b >= h; }).sort(function (a, b) { return periodo(a.periodo).b < periodo(b.periodo).b ? -1 : 1; }), ult = mens[mens.length - 1];
    if (ult && B.cart.liquido != null) {
      var a = avaliarMeta(D, ult), nec = a.ritmo ? a.ritmo.valor : 0;
      if (a.previsao && a.previsao.ref < a.planejado - 0.5) por(a.previsao.ref < a.realizado + 1 ? 'alta' : 'media', 'O ritmo atual não leva à meta de mensalistas', 'A meta pede ' + String(r2(nec)).replace('.', ',') + ' mensalistas líquidos por mês até ' + dbr(a.P.b) + '. A média dos últimos ' + B.cart.n + ' meses completos foi de ' + String(r2(B.cart.liquido)).replace('.', ',') + '. Mantido esse ritmo, a carteira chega a cerca de ' + Math.round(a.previsao.ref) + ', e não a ' + a.planejado + '.');
    }
    var c = composicao(D, ano); if (c && c.serv > 0 && c.servHoje != null && c.servMes > c.servHoje * 1.1) por('media', 'A meta de receita depende de vender mais serviços', 'Mesmo cumprindo o plano de mensalistas, as mensalidades cobrem cerca de ' + brl(c.mens) + '. Os serviços precisariam render ' + brl(c.servMes) + ' por mês; a média recente é ' + brl(c.servHoje) + '.');
    if (B.cart.txSaida >= 0.08) por('alta', 'Saídas altas na carteira', 'Em média ' + pc(B.cart.txSaida) + ' dos mensalistas saem ou pausam por mês. Parte das novas entradas só repõe essas saídas.');
    if (B.rec.taxa != null && B.rec.taxa < 0.95) por('media', 'Parte das mensalidades não entra', 'Nas últimas ' + B.rec.n + ' competências completas, ' + pc(B.rec.taxa) + ' do valor devido foi recebido. As projeções já descontam isso.');
    var fr = []; for (var i = 1; i <= 3; i++) { var m = ymAdd(ym, i), x = +m.slice(5, 7) - 1; if (B.S.n[x] && B.S.idx[x] < 0.9) fr.push(MES[x].toLowerCase() + ' (' + pc(1 - B.S.idx[x]) + ' abaixo da média)'); }
    if (fr.length) por('media', 'Meses fracos à frente', 'Pelo histórico de receita, costumam render menos: ' + fr.join(', ') + '. O índice usa poucos anos, então é uma indicação, não uma certeza.');
    var d180 = add(h, -180), tot = 0, cl = {}; D.fin.forEach(function (f) { if (f.rec > 0 && f.data >= d180 && f.cid) { cl[f.cid] = (cl[f.cid] || 0) + f.rec; tot += f.rec; } });
    var mx = Object.keys(cl).sort(function (p, q) { return cl[q] - cl[p]; })[0]; if (mx && Object.keys(cl).length >= 5 && cl[mx] / tot > 0.25) por('media', 'Receita concentrada em um cliente', 'Um único cliente respondeu por ' + pc(cl[mx] / tot) + ' do recebido nos últimos 180 dias.');
    var k = capacidade(D); if (k.ok && k.uso >= 0.9) por('alta', 'Agenda perto do limite', 'Os serviços abertos já ocupam ' + pc(Math.min(1, k.uso)) + ' das horas que restam no mês. Vender mais agora pode atrasar entregas.');
    return out.sort(function (p, q) { return (p.nivel === 'alta' ? 0 : 1) - (q.nivel === 'alta' ? 0 : 1); });
  }

  /* Foco do mês, em uma frase, para o plano mensal */
  function foco(D) {
    var ym = D.hoje.slice(0, 7), mm = metaDe(D, 'mensalistas', ym), a = mm && avaliarMeta(D, mm), n = necessidade(D);
    if (a && a.sit === 'atrasada') return { t: 'Recuperar o ritmo de mensalistas', d: 'A carteira está ' + pl(Math.max(1, Math.round(-a.desvio)), 'mensalista', 'mensalistas') + ' abaixo do esperado para hoje.' };
    if (a && a.sit === 'adiantada' && n.faltaNovo > 0) return { t: 'Concentrar em serviços pontuais', d: 'A carteira está adiantada e a receita ainda depende de ' + brl(n.faltaNovo) + ' em contratos novos.' };
    if (n.alvo != null && n.faltaNovo > 0) return { t: 'Mensalistas e serviços pontuais, juntos', d: 'Faltam ' + brl(n.faltaNovo) + ' em contratos novos para a ' + (n.origem === 'definida' ? 'meta' : 'referência') + ' do mês.' };
    if (n.alvo != null) return { t: 'Receber o que já está contratado', d: 'O que já entrou somado ao contratado cobre ' + brl(n.alvo) + '. O risco agora é de recebimento.' };
    return { t: 'Organizar o ponto de partida', d: 'Ainda não há meta de receita que inclua este mês.' };
  }

  return { periodo: periodo, config: config, CENARIOS: CENARIOS, IND: IND, CANAIS: CANAIS, MEDIDAS: MEDIDAS, SIT: SIT, metas: metas, metaDe: metaDe, avaliarMeta: avaliarMeta, serie: serie, composicao: composicao, projetar: projetar, base: base,
    ativosEm: ativosEm, movimento: movimento, intervalos: intervalos, necessidade: necessidade, catalogo: catalogo, quantos: quantos, combinacoes: combinacoes, capacidade: capacidade, marketing: marketing, conversao: conversao, taxaUsada: taxaUsada,
    qualificado: qualificado, precos: precos, recomendar: recomendar, avaliarEstrategia: avaliarEstrategia, medir: medir, foco: foco, riscos: riscos, fmt: fmt, ymAdd: ymAdd, fimMes: fimMes, add: add, brl: brl, dbr: dbr };
});
