/* Testes do motor do IPO: node tests/produtividade.test.js
   Cada cenário monta obrigações no mesmo formato do registro permanente (produtividade.obrigacao). */
'use strict';
var IPO = require('../js/produtividade-motor.js');
var ok = 0, falhas = [];
function eq(nome, real, esperado, tol) {
  var passou = (real === null || esperado === null) ? real === esperado : Math.abs(real - esperado) <= (tol == null ? 1e-9 : tol);
  if (typeof esperado === 'string' || typeof esperado === 'boolean') passou = real === esperado;
  if (passou) ok++; else falhas.push(nome + ': esperado ' + JSON.stringify(esperado) + ', obtido ' + JSON.stringify(real));
}
var seq = 0;
function ob(o) {
  seq++;
  return Object.assign({
    chave: 'sv:t' + seq, categoria: 'servicos', origem: 'servico', ref_uid: 't' + seq, cliente_id: 'CL-' + seq, cliente_nome: 'Aluno ' + seq,
    instituicao: 'Inst', portal_uid: null, tipo: 'TCC', titulo: 'TCC', dados: {}, criada_em: '2026-01-01',
    prazo_original: o.prazo, prazo_atual: o.prazo, prazos: [], concluida_em: o.conc || null,
    situacao: o.situacao || (o.conc ? 'concluida' : 'aberta'), registro: 'monitorado'
  }, o.extra || {});
}
function pt(o) { var r = ob(o); r.categoria = 'portais'; r.origem = 'conferencia_portal'; r.chave = 'pc:' + (o.portal || 'p1') + ':' + seq; r.portal_uid = o.portal || 'p1'; r.tipo = 'Conferência de portal'; return r; }
function M(hoje, obs, configs) { return IPO.preparar({ hoje: hoje, obrigacoes: obs, eventos: [], configs: configs || [{ versao: 1, vigente_desde: '2020-01-01', parametros: IPO.PADRAO }], snapshots: [] }); }
function dia(m, d) { return IPO.avaliar(m, m.lista, d, d); }

// Segunda 2026-03-02 (exemplo do enunciado): 5 previstos, 3 concluídos, 2 atrasados; regularizados na quarta
var S = [ob({ prazo: '2026-03-02', conc: '2026-03-02' }), ob({ prazo: '2026-03-02', conc: '2026-03-01' }), ob({ prazo: '2026-03-02', conc: '2026-03-02' }),
  ob({ prazo: '2026-03-02', conc: '2026-03-04' }), ob({ prazo: '2026-03-02', conc: '2026-03-04' })];
var m1 = M('2026-03-10', S);
var seg = dia(m1, '2026-03-02'), ter = dia(m1, '2026-03-03'), qua = dia(m1, '2026-03-04');
eq('1. parcial: cumprimento segunda 3/5', seg.cats.sv.cump, 60);
eq('1. parcial: pendências segunda 0/2', seg.cats.sv.reg, 0);
eq('1. parcial: IPO segunda = 0,8*60 + 0,2*0', seg.ipo, 48);
eq('2. sem novas obrigações, com pendências: terça avaliada', ter.ipo, 0);
eq('2. terça: 2 pendências contadas uma vez', ter.cats.sv.pendN, 2);
eq('3. regularização: quarta 2/2 regularizadas', qua.cats.sv.reg, 100);
eq('3. regularização entra na produção de quarta', qua.tot.real, 2);
eq('3. histórico preserva o atraso (2 com atraso na segunda)', IPO.avaliar(m1, m1.lista, '2026-03-02', '2026-03-10').tot.atr, 2);
var sem = IPO.avaliar(m1, m1.lista, '2026-03-02', '2026-03-08');
eq('4. semana: sem duplicar (cumprimento 3/5, pendências 2/2)', sem.ipo, 0.8 * 60 + 0.2 * 100);
eq('4. semana: pendências contadas uma vez', sem.cats.sv.pendN, 2);
eq('5. entrega antecipada contada no dia em que ocorreu (domingo 01/03)', dia(m1, '2026-03-01').tot.real, 1);
eq('5. antecipada não gera nota no dia sem vencimento', dia(m1, '2026-03-01').ipo, null);
eq('5. antecipada classificada', IPO.avaliar(m1, m1.lista, '2026-03-02', '2026-03-02').tot.ant, 1);

// dia sem obrigações e sem pendências
var m0 = M('2026-03-10', [ob({ prazo: '2026-03-20' })]);
eq('6. dia sem obrigações: Sem demanda', dia(m0, '2026-03-05').ipo, null);
eq('6. classe Sem demanda', dia(m0, '2026-03-05').classe.nome, 'Sem demanda');
eq('7. prazo futuro não penaliza', IPO.avaliar(m0, m0.lista, '2026-03-01', '2026-03-10').ipo, null);

// todas cumpridas / todas vencidas
var mA = M('2026-03-10', [ob({ prazo: '2026-03-05', conc: '2026-03-05' }), ob({ prazo: '2026-03-05', conc: '2026-03-04' })]);
eq('8. todas cumpridas = 100', dia(mA, '2026-03-05').ipo, 100);
var mV = M('2026-03-10', [ob({ prazo: '2026-03-05' }), ob({ prazo: '2026-03-05' })]);
eq('9. todas vencidas e não cumpridas = 0', dia(mV, '2026-03-05').ipo, 0);
eq('9. pendências abertas por vários dias continuam (dia 09)', dia(mV, '2026-03-09').cats.sv.pendN, 2);
eq('9. dias de atraso das abertas no fim do dia 09 (2x4)', dia(mV, '2026-03-09').tot.diasAbertas, 8);

// hoje ainda em andamento: vence hoje e não entregue não penaliza; entregue hoje conta
var mH = M('2026-03-10', [ob({ prazo: '2026-03-10' }), ob({ prazo: '2026-03-10', conc: '2026-03-10' })]);
eq('10. dia em andamento: só a entregue conta', dia(mH, '2026-03-10').cats.sv.cumpN, 1);
eq('10. dia em andamento: 100%', dia(mH, '2026-03-10').ipo, 100);

// regularização de pendência antiga (venceu em janeiro, regularizada em março)
var mR = M('2026-03-31', [ob({ prazo: '2026-01-10', conc: '2026-03-15' }), ob({ prazo: '2026-03-05', conc: '2026-03-05' })]);
var mar = IPO.avaliar(mR, mR.lista, '2026-03-01', '2026-03-31');
eq('11. pendência antiga entra no controle de março', mar.cats.sv.pendN, 1);
eq('11. pendência antiga regularizada em março', mar.cats.sv.reg, 100);
eq('11. março: cumprimento só com prazos de março', mar.cats.sv.cumpN, 1);
eq('11. fevereiro: pendência aberta derruba o controle', IPO.avaliar(mR, mR.lista, '2026-02-01', '2026-02-28').ipo, 0);
eq('11. janeiro continua registrando o atraso', IPO.avaliar(mR, mR.lista, '2026-01-01', '2026-01-31').cats.sv.cump, 0);
eq('11. tempo médio de atraso (64 dias)', mar.tot.atrasoMedio, 64);

// alterações de prazo
var antes = ob({ prazo: '2026-03-05', conc: '2026-03-08' }); antes.prazo_atual = '2026-03-10'; antes.prazos = [{ em: '2026-03-03', de: '2026-03-05', para: '2026-03-10' }];
var depois = ob({ prazo: '2026-03-05', conc: '2026-03-08' }); depois.prazo_atual = '2026-03-10'; depois.prazos = [{ em: '2026-03-07', de: '2026-03-05', para: '2026-03-10' }];
var mP = M('2026-03-31', [antes, depois]);
eq('12. prazo renegociado antes do vencimento vale', mP.lista[0].D, '2026-03-10');
eq('12. prazo alterado depois do vencimento não apaga o atraso', mP.lista[1].D, '2026-03-05');
eq('12. alteração tardia registrada como não aplicada', mP.lista[1].histPrazo[0].aplicada, false);
eq('12. pontualidade: no prazo x atraso', IPO.pontualidade(mP.lista[0], mP.hoje) + '|' + IPO.pontualidade(mP.lista[1], mP.hoje), 'antecipada|atraso');

// cancelamento e remoção
var mC = M('2026-03-31', [ob({ prazo: '2026-03-05', situacao: 'cancelada' }), ob({ prazo: '2026-03-05', situacao: 'removida' }), ob({ prazo: '2026-03-05', conc: '2026-03-05' })]);
eq('13. cancelada e removida fora do cálculo', IPO.avaliar(mC, mC.lista, '2026-03-01', '2026-03-31').cats.sv.cumpN, 1);
eq('13. motivo auditável', mC.lista[0].excl + '|' + mC.lista[1].excl, 'Cancelada|Removida da base');

// duplicidade entre módulos
var d1 = ob({ prazo: '2026-03-05', conc: '2026-03-05', extra: { cliente_id: 'CL-X' } });
var d2 = ob({ prazo: '2026-03-05', conc: '2026-03-06', extra: { cliente_id: 'CL-X', origem: 'agendamento', chave: 'ag:d2' } });
var d3 = ob({ prazo: '2026-03-05', extra: { cliente_id: 'CL-X', origem: 'evento_portal', chave: 'pe:d3' } });
var d4 = ob({ prazo: '2026-03-05', extra: { cliente_id: 'CL-X', origem: 'prazo', chave: 'dl:d4' } });
var d5 = ob({ prazo: '2026-03-05', extra: { cliente_id: 'CL-X', origem: 'prazo', chave: 'dl:d5' } });
var mD = M('2026-03-31', [d1, d2, d3, d4, d5]);
var avD = mD.lista.filter(function (o) { return o.aval; }).map(function (o) { return o.k; }).sort().join(',');
eq('14. duplicidade: mantém serviço + 1 prazo extra (2 prazos avulsos distintos)', avD, ['dl:d5', d1.chave].sort().join(','));
var pr1 = ob({ prazo: '2026-12-14', extra: { cliente_id: 'CL-M', origem: 'prazo', chave: 'dl:p', tipo: 'Prova', titulo: 'Prova FMU' } });
var pr2 = ob({ prazo: '2026-12-10', extra: { cliente_id: 'CL-M', origem: 'agendamento', chave: 'ag:p', tipo: 'Prova', titulo: 'Prova da FMU' } });
var mPr = M('2026-11-28', [pr1, pr2]);
eq('14. prova do mesmo aluno em duas fontes dentro da janela', mPr.lista[1].dup, 'dl:p');

// mesmo aluno e mesmo prazo, dois compromissos distintos registrados em dois módulos: pareia pelo título
var q1 = ob({ prazo: '2026-12-12', extra: { cliente_id: 'CL-Q', origem: 'prazo', chave: 'dl:aie', titulo: 'Atividade Integradora Específica IV adolescência' } });
var q2 = ob({ prazo: '2026-12-12', extra: { cliente_id: 'CL-Q', origem: 'prazo', chave: 'dl:est', titulo: 'Etapa 3 de Estágio Supervisionado' } });
var q3 = ob({ prazo: '2026-12-12', extra: { cliente_id: 'CL-Q', origem: 'agendamento', chave: 'ag:est', titulo: 'Estágio Supervisionado Etapa 3' } });
var q4 = ob({ prazo: '2026-12-12', extra: { cliente_id: 'CL-Q', origem: 'agendamento', chave: 'ag:aie', titulo: 'AIE IV: adolescência e obesidade' } });
var q5 = ob({ prazo: '2026-12-12', extra: { cliente_id: 'CL-Q', origem: 'evento_portal', chave: 'pe:aie', titulo: 'Atividade Integradora Específica IV' } });
var mQ2 = M('2026-11-28', [q1, q2, q3, q4, q5]);
var byK = {}; mQ2.lista.forEach(function (o) { byK[o.k] = o; });
eq('14. pareamento por título (estágio)', byK['ag:est'].dup, 'dl:est');
eq('14. pareamento por título (AIE agenda)', byK['ag:aie'].dup, 'dl:aie');
eq('14. pareamento por título (AIE portal)', byK['pe:aie'].dup, 'dl:aie');
eq('14. registro principal lista os demais', byK['dl:aie'].registros.length, 2);
eq('14. 2 compromissos reais', mQ2.lista.filter(function (o) { return o.aval; }).length, 2);

// conferências de portais com periodicidades diferentes, dentro e fora do prazo
var P = [pt({ portal: 'semanal', prazo: '2026-03-06', conc: '2026-03-06' }), pt({ portal: 'semanal', prazo: '2026-03-13', conc: '2026-03-15' }), pt({ portal: 'semanal', prazo: '2026-03-22', conc: '2026-03-20' }),
  pt({ portal: 'mensal', prazo: '2026-03-30' })];
var mT = M('2026-03-31', P.concat([ob({ prazo: '2026-03-10', conc: '2026-03-10' })]));
var marT = IPO.avaliar(mT, mT.lista, '2026-03-01', '2026-03-31');
eq('15. portais: cumprimento 2/4', marT.cats.pt.cump, 50);
eq('15. portais: pendências 1 regularizada de 2', marT.cats.pt.reg, 50);
eq('15. IPO ponderado 70/30', marT.ipo, (70 * 100 + 30 * 50) / 100);
var pp = IPO.porPortal(mT, mT.lista);
var sem_ = pp.filter(function (x) { return x.uid === 'semanal'; })[0], men = pp.filter(function (x) { return x.uid === 'mensal'; })[0];
eq('15. portal semanal: 2 no prazo, 1 atrasada', sem_.noPrazo * 10 + sem_.atrasadas, 21);
eq('15. portal mensal: 1 vencida', men.vencidas, 1);
eq('15. conferência atrasada continua pesando enquanto aberta (dia 31)', dia(mT, '2026-03-31').cats.pt.reg, 0);

// redistribuição de pesos: só portais avaliáveis
var mRP = M('2026-03-31', [pt({ prazo: '2026-03-06', conc: '2026-03-06' })]);
eq('16. sem serviços: peso redistribuído para portais', dia(mRP, '2026-03-06').ipo, 100);

// alteração de pesos e critérios (versionada)
var cfgB = JSON.parse(JSON.stringify(IPO.PADRAO)); cfgB.componentes = { prazos: 50, pendencias: 50 }; cfgB.meta = 80;
var mW = M('2026-03-10', S, [{ versao: 1, vigente_desde: '2020-01-01', parametros: IPO.PADRAO }, { versao: 2, vigente_desde: '2026-03-03', parametros: cfgB }]);
eq('17. versão vigente em 02/03 = 1', mW.cfgAt('2026-03-02').versao, 1);
eq('17. versão vigente em 03/03 = 2', mW.cfgAt('2026-03-03').versao, 2);
eq('17. segunda pelos critérios atuais (50/50)', IPO.avaliar(mW, mW.lista, '2026-03-02', '2026-03-02', mW.cfg.p).ipo, 30);
eq('17. fotografia usa os critérios da época', IPO.fotografia(mW, '2026-03-02').resultado.ipo, 48);
eq('17. classificação com faixas', IPO.classe(mW.cfg.p, 96).nome + '|' + IPO.classe(mW.cfg.p, 84.9).nome, 'Excelente|Precisa melhorar');

// comparações: mês em andamento x mesmo trecho do anterior; ano incompleto x mesmo trecho do ano anterior
var C = [ob({ prazo: '2026-02-05', conc: '2026-02-05' }), ob({ prazo: '2026-02-20', conc: '2026-02-25' }), ob({ prazo: '2026-03-05', conc: '2026-03-07' }),
  ob({ prazo: '2025-02-05', conc: '2025-02-05' }), ob({ prazo: '2025-11-05', conc: '2025-11-09' })];
var mCmp = M('2026-03-10', C);
var cm = IPO.comparar(mCmp, mCmp.lista, 'mes');
eq('18. mês em andamento compara 01–10/02', cm.anterior.a + '..' + cm.anterior.b, '2026-02-01..2026-02-10');
eq('18. diferença em p.p.', cm.dif.pp, cm.atual.ipo - 100);
var ca = IPO.comparar(mCmp, mCmp.lista, 'ano');
eq('18. ano incompleto compara 01/01–10/03 do ano anterior', ca.anterior.a + '..' + ca.anterior.b, '2025-01-01..2025-03-10');
eq('18. ano anterior equivalente: só a entrega de fevereiro/2025', ca.anterior.cats.sv.cumpN, 1);
var cf = IPO.comparar(mCmp, mCmp.lista, 'mes', '2026-02-15');
eq('18. mês fechado compara mês inteiro anterior', cf.anterior.a + '..' + cf.anterior.b, '2026-01-01..2026-01-31');
eq('18. consolidado pelos registros, não média de dias', IPO.avaliar(mCmp, mCmp.lista, '2026-02-01', '2026-02-28').cats.sv.cump, 50);

// ausência de dados
var mNada = M('2026-03-10', []);
eq('19. sem dados: Sem demanda', IPO.avaliar(mNada, mNada.lista, '2026-01-01', '2026-03-10').classe.nome, 'Sem demanda');
eq('19. sem dados: tendência insuficiente', IPO.tendencia(mNada, mNada.lista).estado, 'insuficiente');

// tendência: queda contínua x oscilação pequena
function serieMeses(notas) {
  var L = [];
  notas.forEach(function (n, i) {
    var mm = ('0' + (i + 1)).slice(-2);
    for (var k = 0; k < 10; k++) L.push(ob({ prazo: '2026-' + mm + '-10', conc: k < n ? '2026-' + mm + '-10' : '2026-' + mm + '-12' }));
  });
  return L;
}
var mQ = M('2026-06-28', serieMeses([10, 9, 8, 7, 6, 5]));
eq('20. tendência decrescente', IPO.tendencia(mQ, mQ.lista).estado, 'decrescente');
var mE = M('2026-06-28', serieMeses([9, 10, 9, 10, 9, 10]));
eq('20. pequenas oscilações = estável', IPO.tendencia(mE, mE.lista).estado, 'estavel');

// séries e evolução das pendências
var sr = IPO.serie(m1, m1.lista, 'semana', '2026-03-01', '2026-03-10');
eq('21. série semanal: 3 semanas (24/02, 02/03, 09/03)', sr.length, 3);
var pend = IPO.pendenciasPorDia(m1, m1.lista, '2026-03-01', '2026-03-05');
eq('21. pendências por dia (01..05): 0,2,2,0,0', pend.map(function (x) { return x.total; }).join(','), '0,2,2,0,0');

// diagnóstico só com dados reais (sem texto quando não há dados)
var dg = IPO.diagnostico(m1, m1.lista);
eq('22. diagnóstico com capacidade de regularização', dg.pontos.some(function (t) { return /2 de 2 obrigações atrasadas/.test(t); }), true);

console.log(ok + ' verificações aprovadas' + (falhas.length ? ', ' + falhas.length + ' falharam:\n - ' + falhas.join('\n - ') : '.'));
process.exit(falhas.length ? 1 : 0);
