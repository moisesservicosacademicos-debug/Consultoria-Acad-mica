// Regras do envio push (supabase/functions/push-notify/index.ts) sem rede: extrai as funções puras do arquivo
// (datas, eventos de portal, pendencias, mensagem) e confere a conferência só no dia e o resto com 2 dias.
// Uso: node --experimental-strip-types tests/push/regras.test.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path';
const src = readFileSync(new URL('../../supabase/functions/push-notify/index.ts', import.meta.url), 'utf8').split('\n');
const ini = src.findIndex((l) => l.startsWith('const JANELA')), fim = src.findIndex((l) => l.startsWith('async function config'));
const corpo = [src[ini], ...src.slice(src.findIndex((l) => l.startsWith('function normDate')), fim)].join('\n') + '\nexport { pendencias, mensagem };\n';
const dir = mkdtempSync(join(tmpdir(), 'push-')); writeFileSync(join(dir, 'regras.ts'), corpo);
const { pendencias, mensagem } = await import(join(dir, 'regras.ts'));
let ok = 0, falhas = 0; const chk = (n, c, x = '') => { c ? ok++ : falhas++; console.log((c ? 'ok   ' : 'FALHA ') + n, c ? '' : x); };
const D = '2026-12-15', dia = (n) => { const t = new Date(Date.UTC(2026, 11, 15 + n)); return t.toISOString().slice(0, 10); };
const portal = (uid, prox, Eventos = []) => ({ _uid: uid, 'Status do acompanhamento': 'Ativo', 'Instituição': 'Fac ' + uid, 'Próxima conferência': prox, Eventos });
const base = (portals) => ({ portals, clients: [], services: [], deadlines: [{ _uid: 'd1', 'Prazo previsto': dia(2), Status: 'Em andamento', 'Serviço': 'TCC' }], schedules: [{ _uid: 's1', 'Data agendada': dia(1), Status: 'Aberto', Tipo: 'Trabalho', 'Descrição': 'Relatório de estágio' }] });
const prova = [{ id: 'p', tipo: 'prova', disciplina: 'Didática', prova: D, status: 'previsto' }];
const W = base([portal('a', D), portal('b', D, prova), portal('c', '')]);
for (const k of [2, 1]) {
  const L = pendencias(W, dia(-k)), pa = L.filter((n) => n.k.startsWith('pt:a:')), pb = L.filter((n) => n.k.startsWith('pt:b:'));
  chk(`D-${k}: conferência do portal a não gera push`, pa.length === 0, JSON.stringify(pa));
  chk(`D-${k}: portal b gera só o aviso da prova`, pb.length === 1 && !/Conferir/.test(pb[0].titulo) && /Prova/.test(pb[0].titulo), JSON.stringify(pb));
}
let L = pendencias(W, dia(-1));
chk('D-1: entrega (D+2 = 3 dias) fora; agendamento de D+1 (2 dias) entra', !L.some((n) => n.k === 'dl:d1') && L.some((n) => n.k === 'sch:s1' && n.dias === 2));
L = pendencias(W, dia(0));
chk('D: entrega a 2 dias continua avisando com antecedência', L.some((n) => n.k === 'dl:d1' && n.dias === 2));
const a0 = L.filter((n) => n.k.startsWith('pt:a:')), b0 = L.filter((n) => n.k.startsWith('pt:b:'));
chk('D: conferência do portal a gera um aviso, para hoje', a0.length === 1 && a0[0].dias === 0 && /^Conferir portal/.test(a0[0].titulo));
chk('D: portal b gera um só aviso com conferência e prova', b0.length === 1 && /^Conferir portal/.test(b0[0].titulo) && /Prova/.test(b0[0].titulo));
chk('D: mensagem marca hoje e é urgente', /Hoje/.test(mensagem(a0[0]).title) && mensagem(a0[0]).urgent === true);
chk('D: portal sem data programada continua avisando (regra antiga)', L.some((n) => n.k === 'pt:c:semprog'));
chk('D: nenhuma chave repetida', new Set(L.map((n) => n.k)).size === L.length);
L = pendencias(W, dia(1));
chk('D+1 sem registro: conferência atrasada continua avisando', L.some((n) => n.k === 'pt:a:' + D && n.dias === -1));
const W2 = base([portal('a', dia(3))]);
chk('reagendada para D+3: sem push em D, D+1, D+2', [0, 1, 2].every((k) => !pendencias(W2, dia(k)).some((n) => n.k.startsWith('pt:a:'))));
chk('reagendada para D+3: push em D+3 com chave nova', pendencias(W2, dia(3)).some((n) => n.k === 'pt:a:' + dia(3)));
console.log(`${ok} de ${ok + falhas} verificações passaram.`); process.exit(falhas ? 1 : 0);
