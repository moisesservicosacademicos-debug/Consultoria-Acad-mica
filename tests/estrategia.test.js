/* Contas do Planejamento Estratégico, com números fictícios conferidos à mão. Uso: node tests/estrategia.test.js */
'use strict';
var E = require('../js/estrategia-motor.js'), ok = 0, ruim = 0;
function chk(n, c, x) { if (c) ok++; else { ruim++; console.log('FALHA ' + n, x === undefined ? '' : JSON.stringify(x)); } }
function perto(a, b, t) { return Math.abs(a - b) <= (t || 0.011); }
var id = 0;
function mens(o) { id++; return Object.assign({ uid: 'm' + id, cid: 'C' + id, nome: 'Aluno ' + id, status: 'Ativo', valor: 100, inicio: '2026-01-05', pausa: '', arquivo: '', reativ: '', ult: '', prox: '2027-04-10', dias: 25, aberto: 100, taxas: {} }, o); }
function meta(i, p, v, x) { return Object.assign({ _uid: i + p, tipo: 'meta', indicador: i, periodo: p, valor: v, situacao: 'ativa' }, x); }
function fin(data, rec, tipo, cid) { return { data: data, ym: data.slice(0, 7), rec: rec, desp: 0, tipo: tipo || 'event', cid: cid || '' }; }
function serv(n, total, dc, o) { id++; return Object.assign({ uid: 's' + id, sid: 'SV' + id, cid: 'X', nome: 'Aluno', servico: n, total: total, rec: total, saldo: 0, dc: dc, entregue: '', done: true, cancel: false, extra: false, prazo: '', proxPgto: '', ultPgto: dc }, o); }
function lead(st, contato, o) { id++; return Object.assign({ uid: 'l' + id, nome: 'Contato ' + id, status: st, nivel: 'Morno', valor: 0, follow: '', contato: contato, fechamento: '', origem: '', campanha: '', cid: '', servico: '' }, o); }
function D(o) { return Object.assign({ hoje: '2027-03-16', reg: [], horas: null, fin: [], mens: [], serv: [], spay: [], rpay: [], crm: [], cat: [] }, o); }
function rep(n, f) { var l = []; for (var i = 0; i < n; i++) l.push(f(i)); return l; }

/* períodos */
chk('períodos', E.periodo('2027-T2').a === '2027-04-01' && E.periodo('2027-S2').b === '2027-12-31' && E.periodo('2028-02').b === '2028-02-29' && !E.periodo('2027-13') && !E.periodo('2027-T5') && E.periodo('2027').meses.length === 12);

/* exemplo do proprietário: faltam 2.500 e o serviço custa 220 → 12 */
chk('2.500 ÷ 220 = 12 contratações', E.quantos(2500, 220) === 12); chk('divisão exata não sobe', E.quantos(660, 220) === 3 && E.quantos(0, 220) === 0 && E.quantos(100, 0) === 0);

/* meta de receita: só conta o que foi recebido, e até hoje */
var d = D({ reg: [meta('receita', '2027-03', 3100)], fin: [fin('2027-03-02', 1000), fin('2027-03-16', 600), fin('2027-03-20', 999), fin('2027-02-28', 500)] }), a = E.avaliarMeta(d, d.reg[0]);
chk('realizado ignora outro mês e data futura', a.realizado === 1600, a.realizado); chk('51,6% cumprido, faltam 1.500', perto(a.pct, 0.5161, 0.001) && a.resta === 1500);
chk('esperado no dia 16 de 31: 1.600, dentro do planejado', perto(a.esperado, 1600) && a.sit === 'dentro', a); chk('ritmo: 1.500 em 15 dias', a.ritmo.dias === 15 && perto(a.ritmo.valor, 1500));
var sit = function (v) { var q = D({ reg: d.reg, fin: [fin('2027-03-02', v)] }); return E.avaliarMeta(q, q.reg[0]).sit; };
chk('adiantada e atrasada', sit(2000) === 'adiantada' && sit(1200) === 'atrasada');
var e1 = D({ reg: [meta('receita', '2027-02', 500), meta('receita', '2027-01', 500), meta('receita', '2027-05', 500)], fin: [fin('2027-02-10', 500)] });
chk('encerrada: cumprida ou não atingida; futura não é atraso', E.avaliarMeta(e1, e1.reg[0]).sit === 'cumprida' && E.avaliarMeta(e1, e1.reg[1]).sit === 'nao' && E.avaliarMeta(e1, e1.reg[2]).sit === 'futura');
var e2 = D({ reg: [meta('receita', '2027-T1', 600), meta('receita', '2027-01', 100), meta('receita', '2027-02', 200), meta('receita', '2027-03', 310)] });
chk('trimestre distribuído pelas metas mensais: (100+200+160)/610 de 600', perto(E.avaliarMeta(e2, e2.reg[0]).esperado, 600 * 460 / 610), E.avaliarMeta(e2, e2.reg[0]).esperado);

/* carteira: crescimento líquido */
var car = D({ mens: [mens(), mens({ inicio: '2027-02-10' }), mens({ status: 'Pausado', pausa: '2027-02-20' }), mens({ status: 'Cancelado', arquivo: '2027-01-15' }), mens({ pausa: '2026-12-10', reativ: '2027-02-05' })] }), mv = E.movimento(car, '2027-02-01', '2027-02-28');
chk('fevereiro: 1 entrada, 1 reativação, 1 saída, líquido 1', mv.entradas === 1 && mv.reativacoes === 1 && mv.saidas === 1 && mv.liquido === 1, mv);
chk('ativos em cada data', E.ativosEm(car, '2026-12-31') === 3 && E.ativosEm(car, '2027-01-31') === 2 && E.ativosEm(car, '2027-02-28') === 3 && E.ativosEm(car, car.hoje) === 3, ['2026-12-31', '2027-01-31', '2027-02-28'].map(function (x) { return E.ativosEm(car, x); }));
chk('pausado depois de reativar sem data nova usa o último pagamento', E.intervalos(mens({ status: 'Pausado', pausa: '2026-08-28', reativ: '2026-09-19', ult: '2026-09-19' })).slice(-1)[0][1] === '2026-09-19');

/* meta de mensalistas: líquido, reposição de saídas e situação */
var pg = function (l, ms) { var o = []; l.forEach(function (x) { ms.forEach(function (m) { if (x.inicio.slice(0, 7) <= m && !(x.pausa && x.pausa.slice(0, 7) <= m)) o.push({ cid: x.cid, comp: m, data: m + '-10', valor: 100 }); }); }); return o; };
var L = rep(10, function () { return mens({ inicio: '2026-05-01' }); }), ms7 = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02'];
L.push(mens({ inicio: '2026-05-01', status: 'Pausado', pausa: '2026-12-20' }), mens({ inicio: '2026-11-10' }));
var m1 = D({ mens: L, rpay: pg(L, ms7), reg: [meta('mensalistas', '2027-03', 14, { referencia: 11 })] }), R = E.base(m1).cart, am = E.avaliarMeta(m1, m1.reg[0]);
chk('ritmo da carteira: 6 meses, 1 entrada e 1 saída', R.n === 6 && perto(R.novos, 1 / 6, 0.001) && perto(R.txSaida, 1 / (11 + 11 + 11 + 12 + 11 + 11), 0.001) && perto(R.liquido, 0, 0.001), R);
chk('meta 14, há 11: faltam 3; esperado 11 + 3×16/31', am.realizado === 11 && am.resta === 3 && perto(am.esperado, 11 + 3 * 16 / 31) && am.sit === 'atrasada', am);
chk('entradas brutas repõem as saídas previstas', am.ritmo.liquido === 3 && am.ritmo.brutos === 4, am.ritmo);
chk('projeção parte da carteira atual e nunca soma o que não existe', am.previsao.ref < 11.5 && am.previsao.con <= am.previsao.ref && am.previsao.ref <= am.previsao.oti, am.previsao);
var semH = D({ mens: rep(5, function () { return mens({ prox: '2027-05-10' }); }), reg: [meta('mensalistas', '2027-06', 9)] });
chk('sem histórico: ritmo nulo e carteira constante, sem inventar', E.base(semH).cart.novos === null && E.avaliarMeta(semH, semH.reg[0]).previsao.ref === 5);

/* taxa de manutenção, pagamento adiantado e inadimplência nas projeções */
var tx = D({ mens: [mens({ prox: '2027-04-10', aberto: 0, taxas: { '2027-04': 1 } }), mens({ prox: '2027-05-10' })] }), pr = E.projetar(tx, 'ref', '2027-05');
chk('abril: um paga 50 (taxa) e o outro já pagou adiantado; maio: 200', pr[1].mens === 50 && pr[2].mens === 200, pr);
var ina = D({ mens: rep(4, function () { return mens({ inicio: '2026-06-01' }); }) }); ina.rpay = [].concat.apply([], ina.mens.map(function (x, i) { return ['2026-11', '2026-12', '2027-01', '2027-02'].filter(function (m) { return !(i === 0 && m > '2026-11'); }).map(function (m) { return { cid: x.cid, comp: m, data: m + '-10', valor: 100 }; }); }));
chk('recebimento: 9 de 12 mensalidades = 75%', perto(E.base(ina).rec.taxa, 0.75), E.base(ina).rec); chk('projeção desconta a inadimplência', perto(E.projetar(ina, 'ref', '2027-04')[1].mens, 300));
var con = D({ serv: [serv('TCC', 900, '2027-02-01', { done: false, rec: 0, saldo: 900, proxPgto: '2027-04-10' })] }), pc = E.projetar(con, 'ref', '2027-04');
chk('contratado aparece separado do recebido', pc[1].contratado === 900 && pc[1].serv === 900 && pc[0].real === 0);

/* sazonalidade */
var sz = []; for (var y = 0, ym = '2024-01'; ym < '2027-03'; ym = E.ymAdd(ym, 1)) sz.push(fin(ym + '-10', ym.slice(5) === '01' ? 500 : 1000));
var S = E.base(D({ fin: sz })).S; chk('janeiro fraco é percebido e o índice é amortecido', S.idx[0] < 0.75 && S.idx[0] >= 0.6 && Math.abs(S.idx[4] - 1) < 0.06 && S.meses === 12, S.idx);
chk('com pouco histórico não há índice', E.base(D({ fin: [fin('2027-01-10', 100), fin('2027-02-10', 900)] })).S.meses === 0);
var cresce = []; for (var i = 0, q = '2024-01'; q < '2027-03'; q = E.ymAdd(q, 1), i++) cresce.push(fin(q + '-10', 500 + 40 * i)); chk('crescimento da empresa não vira sazonalidade', E.base(D({ fin: cresce })).S.idx.every(function (v) { return Math.abs(v - 1) < 0.02; }), E.base(D({ fin: cresce })).S.idx);

/* necessidade do mês */
var cat = [{ uid: 'c1', nome: 'Formatação', cat: '', valor: 220, promo: null, status: 'Ativo' }, { uid: 'c2', nome: 'TCC', cat: '', valor: 900, promo: 800, status: 'Ativo' }, { uid: 'c3', nome: 'Sem preço', cat: '', valor: 0, promo: null, status: 'Ativo' }, { uid: 'c4', nome: 'Inativo', cat: '', valor: 50, promo: null, status: 'Inativo' }];
var n1 = D({ reg: [meta('receita', '2027-03', 4000)], fin: [fin('2027-03-05', 1000)], mens: [mens({ prox: '2027-03-20', aberto: 100 }), mens({ prox: '2027-04-20', aberto: 100 })], serv: [serv('TCC', 600, '2027-03-01', { rec: 200, saldo: 400, done: false })], cat: cat }), N = E.necessidade(n1);
chk('4.000 − 1.000 recebido − 100 mensalidade − 400 contratado = 2.500', N.origem === 'definida' && N.falta === 3000 && N.faltaNovo === 2500, N);
var n2 = D({ reg: [meta('receita', '2027', 12000)], fin: [fin('2027-01-05', 1000), fin('2027-02-05', 1000), fin('2027-03-05', 300)] }), N2 = E.necessidade(n2);
chk('sem meta mensal: (12.000 − 2.000) ÷ 10 meses, marcada como calculada', N2.origem === 'calculada' && N2.alvo === 1000 && N2.faltaNovo === 700, N2); chk('sem meta alguma: nenhum valor inventado', E.necessidade(D({})).alvo === null);
var C = E.catalogo(n1); chk('preço: promocional, tabela, e fora quando não há', C[0].preco === 220 && C[1].preco === 800 && C[2].preco === null && C.length === 3, C);
var neg = D({ cat: cat, serv: [serv('Formatação', 200, '2027-01-10'), serv('formatacao', 180, '2027-02-10'), serv('Formatação', 999, '2027-02-11', { cancel: true })] }); chk('preço negociado: média dos contratos, sem o cancelado', E.catalogo(neg)[0].preco === 190 && E.catalogo(neg)[0].nNeg === 2);
var cb = E.combinacoes(D({ cat: cat, serv: [serv('Formatação', 220, '2027-01-10'), serv('Formatação', 220, '2027-02-10'), serv('TCC', 800, '2027-02-10')] }), 2500);
chk('toda combinação cobre o valor, com contas certas', cb.length > 0 && cb.every(function (c) { return c.total >= 2500 && perto(c.total, c.itens.reduce(function (t, x) { return t + x.n * x.c.preco; }, 0)) && c.n === c.itens.reduce(function (t, x) { return t + x.n; }, 0); }), cb.map(function (c) { return [c.n, c.total]; }));
chk('pago e concluído são contas diferentes', (function () { var z = E.catalogo(D({ cat: cat, serv: [serv('Formatação', 220, '2027-03-02', { rec: 0, saldo: 220, entregue: '2027-03-10', ultPgto: '' })] }))[0].mes; return z.contratados === 1 && z.concluidos === 1 && z.pagos === 0; })());

/* conversão e contatos: exemplo de 20% e três contratações → 15 */
var crm = rep(4, function () { return lead('Convertido/Fechado', '2027-01-10'); }).concat(rep(10, function () { return lead('Perdido', '2027-01-10'); }), rep(6, function () { return lead('Em negociação', '2027-01-20'); }), [lead('Novo contato', '2027-03-10')]), cv = E.conversao(D({}), crm);
chk('conversão: 4 ÷ (4 + 10 + 6 parados) = 20%; contato recente não pesa', cv.n === 20 && perto(cv.taxa, 0.2) && cv.conf === 'ok', cv);
var rc = E.recomendar(D({ crm: crm, mens: rep(11, function () { return mens({ prox: '2027-04-10' }); }), reg: [meta('mensalistas', '2027-03', 14, { referencia: 11 })] })), cap = rc.filter(function (r) { return r.regra === 'captar-mensalistas'; })[0];
chk('3 entradas com 20% de conversão → 15 contatos', cap && /15 contatos/.test(cap.quantidade) && cap.alvo === 3, cap);
chk('recomendação completa', rc.every(function (r) { return r.diag && r.dados.length && r.acao && r.quantidade && r.objetivo && r.ate && r.prioridade && r.criterio && r.medida; }) && rc.length >= 2, rc.map(function (r) { return r.regra; }));
var vies = rep(23, function () { return lead('Convertido/Fechado', '2027-01-10'); }).concat([lead('Perdido', '2027-01-10')]), dv = D({ crm: vies, mens: rep(11, function () { return mens(); }), reg: [meta('mensalistas', '2027-03', 14, { referencia: 11 })] }), rv = E.recomendar(dv);
chk('CRM que só registra quem fecha: não calcula contatos e pede registro', E.conversao(dv, vies).conf === 'vies' && !/contatos, cerca/.test(rv.filter(function (r) { return r.regra === 'captar-mensalistas'; })[0].quantidade) && rv.some(function (r) { return r.regra === 'registrar-contatos'; }));
dv = D(Object.assign({}, dv, { _b: undefined, reg: dv.reg.concat([{ tipo: 'config', conversao: 25 }]) })); cap = E.recomendar(dv).filter(function (r) { return r.regra === 'captar-mensalistas'; })[0]; chk('premissa de conversão é usada e identificada', /12 contatos/.test(cap.quantidade) && cap.dados.some(function (x) { return /premissa/.test(x); }), cap);
chk('base vazia não quebra nem inventa', E.recomendar(D({})).every(function (r) { return r.regra === 'registrar-contatos'; }) && E.riscos(D({}), '2027').length === 0 && E.precos(D({})).sugestoes.length === 0);

/* preços: piso, limite, capacidade */
var cfg = { tipo: 'config', margemMin: 20, custoHora: 30, descontoMax: 15, reajusteMax: 10, capacidadeHoras: 100, servicos: { c1: { horas: 3, custo: 10 } } }, sv3 = [serv('Formatação', 220, '2026-10-10'), serv('Formatação', 220, '2026-11-10'), serv('Formatação', 220, '2026-12-10'), serv('Formatação', 220, '2027-01-05'), serv('Formatação', 220, '2027-03-02')];
var dp = D({ cat: cat, serv: sv3, reg: [cfg, meta('receita', '2027-03', 2000)] }), P = E.precos(dp), s0 = P.sugestoes[0];
chk('promoção: 15% de 220 = 187, arredondado para 190', s0 && s0.tipo === 'promo' && s0.novo === 190 && perto(s0.desc, 30 / 220, 0.001), P); chk('margem: custo 100 → de 54,5% para 47,4%', perto(s0.margemDe, 120 / 220, 0.001) && perto(s0.margemPara, 90 / 190, 0.001)); chk('ponto de equilíbrio 1,33×; receita = vagas × preço; cabe na agenda', perto(s0.equilibrio, 120 / 90, 0.001) && s0.receita === s0.vagas * 190 && s0.horas <= P.cap.livres);
chk('sem margem, custo ou horas: nenhum preço', E.precos(D({ cat: cat, serv: sv3, reg: [meta('receita', '2027-03', 2000)] })).faltam.length === 4 && E.precos(D({ cat: cat, serv: sv3, reg: [Object.assign({}, cfg, { servicos: {} }), meta('receita', '2027-03', 2000)] })).sugestoes.length === 0);
var caro = E.precos(D({ cat: cat, serv: sv3, reg: [Object.assign({}, cfg, { servicos: { c1: { horas: 6, custo: 10 } } }), meta('receita', '2027-03', 2000)] })).sugestoes[0]; chk('preço abaixo da margem: corrige para o piso (190 ÷ 0,8 = 237,50 → 240), nunca desconta', caro.tipo === 'corrigir' && caro.novo === 240, caro);
var cheio = E.precos(D({ cat: cat, serv: sv3.concat(rep(20, function () { return serv('Formatação', 220, '2027-03-05', { done: false, rec: 0, saldo: 220 }); })), reg: [cfg, meta('receita', '2027-03', 9000)] })).sugestoes; chk('agenda cheia: sugere elevar (242 → 240), não descontar', cheio.length === 1 && cheio[0].tipo === 'elevar' && cheio[0].novo === 240, cheio);
chk('o piso segura o desconto', E.precos(D({ cat: cat, serv: sv3, reg: [Object.assign({}, cfg, { margemMin: 50 }), meta('receita', '2027-03', 2000)] })).sugestoes.every(function (s) { return s.novo >= 200; }));

/* campanha */
var cp = D({ crm: [lead('Convertido/Fechado', '2027-02-10', { campanha: 'k', cid: 'Z' }), lead('Perdido', '2027-02-11', { campanha: 'k' })], serv: [serv('TCC', 900, '2027-02-15', { cid: 'Z', sid: 'S1', rec: 300, saldo: 600 }), serv('TCC', 500, '2027-01-01', { cid: 'Z', sid: 'S0' })], spay: [{ sid: 'S1', cid: 'Z', data: '2027-02-15', valor: 300, servico: 'TCC' }, { sid: 'S0', cid: 'Z', data: '2027-01-01', valor: 500, servico: 'TCC' }], reg: [{ _uid: 'k', tipo: 'campanha', nome: 'K', canal: 'Status do WhatsApp', inicio: '2027-02-01', fim: '2027-02-28', investimento: 100 }] }), K = E.marketing(cp).campanhas[0];
chk('campanha: contratado 900, recebido 300, sem contar o que veio antes; retorno 200%', K.contratado === 900 && K.recebido === 300 && K.contratos === 1 && K.retorno === 2, K);

/* ciclo da estratégia */
var est = function (o) { return Object.assign({ _uid: 'e', tipo: 'estrategia', regra: 'captar-mensalistas', chave: 'captar-mensalistas|2027-03', medida: 'entradas', alvo: 4, base: 0, planejado: 20, feito: 20, inicio: '2027-02-01', fim: '2027-02-28', situacao: 'concluida' }, o); }, av = function (o, x) { return E.avaliarEstrategia(D(Object.assign({ mens: [mens({ inicio: '2027-02-10' }), mens({ inicio: '2027-02-12' })] }, x)), est(o)); };
chk('2 de 4 = parcial, avaliável', av({}).pode && av({}).resultado === 'parcial' && av({}).atual === 2); chk('não executada, sem andamento ou período aberto: não avalia', !av({ situacao: 'nao_executada' }).pode && !av({ feito: 0 }).pode && !av({ fim: '2027-03-31' }).pode);
chk('execução baixa aparece como causa', av({ feito: 5 }).causas.some(function (c) { return /25%/.test(c); })); chk('medida de reduzir: de 5 atrasos para 1, objetivo 0 = 80%', perto(E.avaliarEstrategia(D({ mens: [mens({ dias: -3 })] }), est({ medida: 'atraso', base: 5, alvo: 0 })).pct, 0.8));
var hist = function (o) { return E.recomendar(D({ crm: crm, mens: rep(11, function () { return mens(); }), reg: [meta('mensalistas', '2027-03', 14, { referencia: 11 }), est(o)] })).filter(function (r) { return r.regra === 'captar-mensalistas'; })[0]; }, feb = 'captar-mensalistas|2027-02';
chk('já decidida neste mês não repete', !hist({ situacao: 'nao_executada' })); chk('em execução de outro mês não repete', !hist({ chave: feb, situacao: 'em_execucao' }));
chk('virou o mês e funcionou: mantém; falhou: troca a ação', /^Manter/.test(hist({ chave: feb, situacao: 'avaliada', resultado: 'atingiu' }).continuidade) && (function (r) { return /^Trocar/.test(r.continuidade) && r.acao === r.alternativa; })(hist({ chave: feb, situacao: 'avaliada', resultado: 'nao' })));

/* central de decisões (4.42): diagnóstico, estratégia do mês, plano e confiabilidade */
function desp(data, v, nome, o) { return Object.assign({ data: data, ym: data.slice(0, 7), rec: 0, desp: v, tipo: 'desp', cid: '', nome: nome || 'Material' }, o); }
var det = ['2026-12', '2027-01', '2027-02'].reduce(function (l, m) { return l.concat([{ cid: 'A', comp: m, valor: 1 }, { cid: 'B', comp: m, valor: 1 }]); }, []); // dois mensalistas pagos no mês = lançamentos detalhados
var pass = [fin('2026-12-10', 1000), fin('2027-01-10', 1000), fin('2027-02-10', 1000), fin('2026-12-28', 500), fin('2027-01-28', 500), fin('2027-02-28', 500), desp('2026-12-05', 100), desp('2027-01-05', 100), desp('2027-02-05', 100)];
var g = E.diagnostico(D({ rpay: det, fin: pass.concat([fin('2027-03-05', 600), desp('2027-03-06', 90)]) }), '2027-03');
chk('diagnóstico compara com o mesmo dia dos 3 meses anteriores, não com o mês inteiro', g.ref.n === 3 && perto(g.ref.rec, 1000) && perto(g.ref.desp, 100), g.ref); chk('lucro e margem', perto(g.lucro, 510) && perto(g.margem, 0.85));
chk('receita 40% abaixo vira ponto crítico, com os números', g.nivel === 'critico' && /40%/.test(g.pontos[0].t) && /1\.000,00/.test(g.pontos[0].d), g.pontos);
var gp = E.diagnostico(D({ rpay: det, fin: pass }), '2027-02'); chk('mês encerrado usa o mês inteiro e não projeta', gp.tempo === 'passado' && perto(gp.rec, 1500) && gp.fimRec === undefined && gp.nec === null);
chk('sem meses anteriores não afirma que está bom', E.diagnostico(D({}), '2027-03').nivel === 'neutro');
var dr = D({ rpay: det, hoje: '2027-03-16', fin: [desp('2026-12-05', 100, 'Site'), desp('2027-01-05', 100, 'Site'), desp('2027-02-05', 100, 'Site'), desp('2027-01-09', 60), fin('2026-12-02', 1)], recs: [{ nome: 'SITE', valor: 100, pend: { '2027-03': 1, '2027-04': 1 } }, { nome: 'Outra', valor: 50, pend: { '2027-04': 1 } }] });
var p4 = E.despPrevista(dr, '2027-04'), p3 = E.despPrevista(dr, '2027-03'); chk('despesa prevista não conta a recorrente duas vezes', p4.recorrentes === 150 && perto(p4.avulsas, 20) && perto(p4.total, 170), p4); chk('no mês atual, só o que falta', p3.recorrentes === 100 && perto(p3.avulsas, 20 * 15 / 31), p3); chk('mês passado não tem previsão', E.despPrevista(dr, '2027-02').total === 0);
var cf = E.conferencia(D({ fin: [desp('2027-03-05', 100, 'Site', { auto: true }), desp('2027-03-07', 100, 'site'), desp('2027-02-05', 100, 'Site', { auto: true, conf: true })] })); chk('despesa automática e manual com o mesmo nome no mês: aponta', cf.duplicadas.length === 1 && cf.duplicadas[0].ym === '2027-03' && cf.aConferir === 1, cf);
chk('meses diferentes não são duplicidade', E.conferencia(D({ fin: [desp('2027-03-05', 1, 'Site', { auto: true }), desp('2027-02-07', 1, 'Site')] })).duplicadas.length === 0);
var foco = function (o, ym) { return E.estrategias(D(o), ym || '2027-03'); }, tops = function (o, ym) { return (foco(o, ym)[0] || {}).foco; };
chk('sem sinais nos dados: manter', tops({}) === 'manter'); chk('mês passado não recebe estratégia nova', foco({}, '2027-02').length === 0 && E.recomendar(D({}), '2027-02').length === 0);
var atr = rep(6, function () { return mens({ dias: -5, prox: '2027-03-11' }); }); chk('fim do mês com atraso que cobre a meta: receber primeiro', tops({ hoje: '2027-03-25', mens: atr, reg: [meta('receita', '2027-03', 600)] }) === 'receber');
var pzs = rep(4, function () { return mens({ status: 'Pausado', pausa: '2026-11-01' }); }).concat(rep(8, function () { return mens(); })); var jul = foco({ hoje: '2027-06-20', mens: pzs, reg: [meta('mensalistas', '2027-07', 12)] }, '2027-07');
chk('julho com pausados: reativar, citando a época como premissa do calendário', jul[0].foco === 'reativar' && jul[0].porque.some(function (x) { return /calendário acadêmico/.test(x); }), jul[0]); chk('meses diferentes, estratégias diferentes', tops({ mens: rep(8, function () { return mens(); }), reg: [meta('mensalistas', '2027-03', 12)] }) === 'captar');
var plano = function (r) { return { _uid: 'p', tipo: 'plano', ym: '2027-02', foco: 'captar', medida: 'entradas', alvo: r }; }, base2 = { mens: rep(8, function () { return mens(); }).concat([mens({ inicio: '2027-02-10' })]) }, pts = function (reg) { return foco({ mens: base2.mens, reg: [meta('mensalistas', '2027-03', 14)].concat(reg) }).filter(function (e) { return e.foco === 'captar'; })[0]; }, p0 = pts([]);
chk('resultado anterior pesa: funcionou sobe, falhou desce', pts([plano(1)]).pontos >= p0.pontos && pts([plano(9)]).pontos < p0.pontos && /não atingiu/.test(pts([plano(9)]).porque.join(' ')), [p0.pontos, pts([plano(1)]).pontos, pts([plano(9)]).pontos]);
var ap = E.avaliarPlano(D(base2), plano(1)); chk('plano encerrado é medido nos registros', ap.fechado && ap.atual === 1 && ap.resultado === 'atingiu', ap); chk('plano sem objetivo numérico não finge resultado', E.avaliarPlano(D(base2), Object.assign(plano(0))).resultado === null);
var abr = E.recomendar(D({ mens: atr, reg: [meta('mensalistas', '2027-04', 9)] }), '2027-04'); chk('mês futuro: chave e datas do mês; cobrança de hoje não entra', abr.length && abr.every(function (r) { return r.chave.slice(-7) === '2027-04' && r.inicio === '2027-04-01' && r.ate >= '2027-04-01'; }) && !abr.some(function (r) { return r.regra === 'cobrar-atrasados'; }), abr.map(function (r) { return [r.regra, r.inicio, r.ate]; }));
chk('toda ação diz o que fazer, como, prazo, meta e indicador', abr.every(function (r) { return r.acao && r.passos && r.ate && r.objetivo && E.MEDIDAS[r.medida] && r.alvo != null; }));
var ac = function (o) { return E.acompanhar(D({}), est(Object.assign({ inicio: '2027-03-01', fim: '2027-03-31', planejado: 20, feito: 0, medida: 'entradas', alvo: 3, situacao: 'em_execucao' }, o))); };
chk('ação atrás do ritmo: diz quanto falta por dia', ac({}).st === 'atrasada' && /20 de 20/.test(ac({}).ajuste), ac({})); chk('feita sem resultado: sugere a alternativa', ac({ feito: 20, alternativa: 'Trocar canal.' }).st === 'semResultado' && /trocar canal/.test(ac({ feito: 20, alternativa: 'Trocar canal.' }).ajuste)); chk('ainda não começou', ac({ inicio: '2027-04-01', fim: '2027-04-30' }).st === 'espera');
chk('limite de saídas só é avaliado no fim do prazo', !E.avaliarEstrategia(D({}), est({ inicio: '2027-03-01', fim: '2027-03-31', medida: 'saidas', base: 3, alvo: 1, planejado: 1, feito: 1, situacao: 'concluida' })).pode);

/* composição e série */
var co = D({ reg: [meta('receita', '2027', 12000), { tipo: 'config', mensalidadeNova: 120 }].concat(rep(6, function (i) { return meta('mensalistas', '2027-0' + (i + 1), 4 + i); })), mens: rep(4, function () { return mens(); }) }), X = E.composicao(co, '2027');
chk('mensalidades: 4×100 fixos + novos a 120; depois de junho mantém 9', perto(X.mens, 12 * 400 + 120 * (0 + 1 + 2 + 3 + 4 + 5 + 5 * 6)) && perto(X.serv, 12000 - X.mens), X);
var se = E.serie(co, 'mensalistas', '2027'); chk('série: realizado para no mês atual; projeção começa nele', se.real[2] === 4 && se.real[3] === null && se.proj[1] === null && se.proj[2] != null && se.plano[6] === null);
var t0 = Date.now(), gr = D({ mens: rep(300, function () { return mens({ inicio: '2026-0' + (1 + id % 9) + '-10' }); }), serv: rep(3000, function (i) { return serv(i % 2 ? 'TCC' : 'Formatação', 200, '2027-0' + (1 + i % 3) + '-01'); }), fin: rep(12000, function (i) { return fin('202' + (4 + i % 3) + '-0' + (1 + i % 9) + '-10', 50); }), crm: rep(2000, function (i) { return lead(i % 3 ? 'Perdido' : 'Convertido/Fechado', '2027-01-10'); }), cat: cat, reg: co.reg });
gr.rpay = pg(gr.mens, ms7); E.recomendar(gr); E.riscos(gr, '2027'); E.precos(gr); E.serie(gr, 'receita', '2027'); E.diagnostico(gr, '2027-03'); E.estrategias(gr, '2027-04'); E.conferencia(gr); var ms = Date.now() - t0; chk('base 50 vezes maior: tudo em menos de 1,5 s', ms < 1500, ms);
console.log(ruim ? ruim + ' falha(s), ' + ok + ' certas' : ok + ' verificações passaram (base ampliada: ' + ms + ' ms).'); process.exit(ruim ? 1 : 0);
