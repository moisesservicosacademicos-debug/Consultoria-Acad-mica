/* Testes do motor do ponto: node tests/ponto/motor.test.js (dados fictícios) */
'use strict';
var P = require('../../js/ponto-motor.js');
var ok = 0, falhas = [];
function eq(nome, real, esperado) {
  var passou = typeof esperado === 'number' && typeof real === 'number' ? Math.abs(real - esperado) < 1e-6 : JSON.stringify(real) === JSON.stringify(esperado);
  if (passou) ok++; else falhas.push(nome + ': esperado ' + JSON.stringify(esperado) + ', obtido ' + JSON.stringify(real));
}
var MIN = 60000, H = 60 * MIN;
// horário de Brasília -> ISO
function br(s) { return P.deLocal(s); }
function bl(tipo, a, f, c) { return Object.assign({ id: 'b' + Math.random(), tipo: tipo, inicio: br(a), fim: f ? br(f) : null }, c || {}); }
var TCC = { vinculo: 'servico', ref_uid: 'sv1', ref_nome: 'TCC', tipo_nome: 'TCC', cliente_nome: 'Aluna Fictícia', servico_codigo: 'SV-901' };
var SLD = { vinculo: 'servico', ref_uid: 'sv2', ref_nome: 'Slides', tipo_nome: 'Slides', cliente_nome: 'Aluno Fictício', servico_codigo: 'SV-902' };
var agora = br('2026-12-06T19:00');

var dados = { jornadas: [
  // 30/11: começa 23:00 e vai até 01:30 do dia 1º (conferida): 1h em novembro, 1h30 em dezembro
  { id: 'j1', inicio: br('2026-11-30T23:00'), fim: br('2026-12-01T01:30'), conferida_em: br('2026-12-01T09:00'), blocos: [bl('trabalho', '2026-11-30T23:00', '2026-12-01T01:30', Object.assign({ atividade: 'execucao' }, TCC))] },
  // 03/12: TCC 1h execução, pausa 15min, WhatsApp 20min sem serviço classificado
  { id: 'j2', inicio: br('2026-12-03T09:00'), fim: br('2026-12-03T10:35'), blocos: [
    bl('trabalho', '2026-12-03T09:00', '2026-12-03T10:00', Object.assign({ atividade: 'execucao' }, TCC)),
    bl('pausa', '2026-12-03T10:00', '2026-12-03T10:15'),
    bl('trabalho', '2026-12-03T10:15', '2026-12-03T10:35', { vinculo: null, atividade: 'whatsapp' })] },
  // Slides: 1h na entrega (04/12) + 35min de ajustes no dia seguinte
  { id: 'j3', inicio: br('2026-12-04T14:00'), fim: br('2026-12-04T15:00'), blocos: [bl('trabalho', '2026-12-04T14:00', '2026-12-04T15:00', Object.assign({ atividade: 'execucao' }, SLD))] },
  { id: 'j4', inicio: br('2026-12-05T08:00'), fim: br('2026-12-05T08:35'), blocos: [bl('trabalho', '2026-12-05T08:00', '2026-12-05T08:35', Object.assign({ atividade: 'ajustes' }, SLD))] },
  // esquecido aberto desde ontem: pendente, fora dos totais
  { id: 'j5', inicio: br('2026-12-05T22:00'), fim: null, blocos: [bl('trabalho', '2026-12-05T22:00', null, { vinculo: 'sem', atividade: 'gestao' })] }
] };

// Fechamento de dezembro
var F = P.fechamento(dados, '2026-12', 720, agora);
var esperado = 1.5 * H + 1 * H + 20 * MIN + 1 * H + 35 * MIN; // 4h25
eq('1. horas líquidas de dezembro (virada de mês recortada)', F.ms, esperado);
eq('1. pausa fora do total', F.pausasMs, 15 * MIN);
eq('2. recebimento por hora = recebido no mês ÷ horas líquidas', F.porHora, 720 / (esperado / H));
var soma = function (l) { return l.reduce(function (t, x) { return t + x.ms; }, 0); };
eq('3. visão por atividade soma o mesmo total', soma(F.porAtividade), esperado);
eq('3. visão por tipo soma o mesmo total', soma(F.porTipo), esperado);
eq('3. visão por trabalho soma o mesmo total', soma(F.porTrabalho), esperado);
eq('4. horas sem classificação (WhatsApp sem serviço)', F.semClassificacaoMs, 20 * MIN);
eq('5. ponto aberto desde ontem fica pendente', F.nPendentes, 1);
eq('5. pendência identificada', F.pendentes[0].motivo, 'aberta_virou_dia');
eq('6. WhatsApp conta como atividade', F.porAtividade.filter(function (a) { return a.codigo === 'whatsapp'; })[0].ms, 20 * MIN);

// Novembro recebe só a parte trabalhada em novembro
var N = P.fechamento(dados, '2026-11', 0, agora);
eq('7. novembro: só 1h (23:00 às 00:00)', N.ms, 1 * H);
eq('7. sem horas no mês e sem recebimento: "sem dados" só quando não há horas', P.fechamento(dados, '2026-10', 500, agora).porHora, null);

// Ficha do trabalho: acumulado desde o início, em todos os meses
var T1 = P.trabalho(dados, 'sv1', 600, agora);
eq('8. TCC acumula novembro e dezembro (2h30 + 1h = 3h30)', T1.ms, 3.5 * H);
eq('8. recebido por hora usa todas as horas do trabalho', T1.porHora, 600 / 3.5);
var T2 = P.trabalho(dados, 'sv2', 120, agora, '2026-12-04');
eq('9. ajustes após entrega: 1h + 35min = 1h35', P.dur(T2.ms), '1h35');
eq('9. duas etapas visíveis', T2.etapas.map(function (e) { return e.dia + ' ' + e.nome + ' ' + P.dur(e.ms); }), ['2026-12-04 Execução 1h', '2026-12-05 Ajustes após entrega 35min']);
eq('9. separação antes/depois da entrega', [T2.antesEntregaMs, T2.depoisEntregaMs], [1 * H, 35 * MIN]);
eq('10. trabalho sem recebimento não mostra valor por hora', P.trabalho(dados, 'sv2', 0, agora).porHora, null);

// Pendências
eq('11. encerrado em outro dia sem confirmação é pendente', P.pendencia({ inicio: br('2026-12-05T22:00'), fim: br('2026-12-06T02:00') }, agora), 'encerrada_outro_dia');
eq('11. encerrado à meia-noite exata não é pendente', P.pendencia({ inicio: br('2026-12-05T22:00'), fim: br('2026-12-06T00:00') }, agora), null);
eq('11. conferido deixa de ser pendente', P.pendencia({ inicio: br('2026-12-05T22:00'), fim: br('2026-12-06T02:00'), conferida_em: agora }, agora), null);
eq('11. aberto hoje não é pendente', P.pendencia({ inicio: br('2026-12-06T08:00'), fim: null }, agora), null);

// Sobreposição antes de salvar
var sob = P.sobreposicoes([{ inicio: br('2026-12-03T09:30'), fim: br('2026-12-03T09:50') }], dados.jornadas, null, agora);
eq('12. aviso de sobreposição com outro ponto', sob.length === 1 && sob[0].jornada.id, 'j2');
eq('12. editar o próprio ponto não acusa sobreposição', P.sobreposicoes([{ inicio: br('2026-12-03T08:50'), fim: br('2026-12-03T10:35') }], dados.jornadas, 'j2', agora).length, 0);
eq('12. trechos do formulário que se cruzam', P.sobreposicoes([{ inicio: br('2026-12-07T09:00'), fim: br('2026-12-07T10:00') }, { inicio: br('2026-12-07T09:30'), fim: br('2026-12-07T11:00') }], [], null, agora)[0].tipo, 'interna');

// Fuso e formatos
eq('13. dia em Brasília (00:30 UTC = 21:30 do dia anterior)', P.diaBR('2026-12-06T00:30:00Z'), '2026-12-05');
eq('13. ida e volta do campo de horário', P.paraLocal(P.deLocal('2026-12-06T09:15')), '2026-12-06T09:15');
eq('13. duração', [P.dur(35 * MIN), P.dur(2 * H), P.dur(95 * MIN)], ['35min', '2h', '1h35']);

console.log(ok + ' verificações passaram' + (falhas.length ? ', ' + falhas.length + ' falharam:\n  ' + falhas.join('\n  ') : '.'));
process.exit(falhas.length ? 1 : 0);
