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
// v8: CRM e recebimentos com as mesmas regras da central; valores nunca vão no aviso
{
  const crm = (uid, f, st = 'Em negociação') => ({ _uid: uid, Nome: 'Contato ' + uid, 'Serviço de interesse': 'TCC', 'Status comercial': st, 'Próximo follow-up': f });
  const X = { crm: [crm('c1', D), crm('c2', D, 'Convertido/Fechado'), crm('c3', D, 'Perdido'), crm('c4', '')], recurringClients: [{ _uid: 'r1', _clientId: 'CR-1', Cliente: 'Aluno', Status: 'Ativo', 'Valor Mensal': 100, 'Próximo Vencimento': dia(2) }, { _uid: 'r2', _clientId: 'CR-2', Status: 'Pausado', 'Próximo Vencimento': D }],
    services: [{ _uid: 'v1', Cliente: 'Aluno', 'Serviço/Projeto': 'TCC', 'Status Entrega': 'Concluído', 'Saldo a Receber': 300, 'Data Prevista Próx. Pgto': D }, { _uid: 'v2', 'Status Entrega': 'Concluído', 'Saldo a Receber': 0, 'Data Prevista Próx. Pgto': D }] };
  const ks = (n) => pendencias(X, dia(n)).map((x) => x.k).sort().join(' ');
  chk('véspera: retorno do CRM não avisa', !ks(-1).includes('crm:'));
  chk('no dia: retorno, mensalidade a 2 dias e pagamento combinado', ks(0) === ['crm:c1:' + D, 'mn:r1:' + dia(2).slice(0, 7), 'pg:v1:' + D].sort().join(' '), ks(0));
  const ms = pendencias(X, dia(3)).map(mensagem);
  chk('dia seguinte sem retorno: atrasado', ms.some((m) => /Retorno atrasado há 3 dias: TCC/.test(m.title) && m.url === '/#/crm/funil'), JSON.stringify(ms));
  chk('nenhum valor em dinheiro no aviso', ms.every((m) => !/R\$|100|300/.test(m.title + m.body)));
}
// v7: rodar() com banco e envio simulados: uma ida só ao registro, sem repetir avisos, e sem perder o aviso se ninguém recebeu
const r0 = src.findIndex((l) => l.startsWith('async function rodar')), r1 = src.findIndex((l, i) => i > r0 && l === '}');
writeFileSync(join(dir, 'rodar.ts'), `import { pendencias, mensagem } from './regras.ts';
type Item = any; const WS = 'w';
export function monta(admin: any, enviar: any, agoraBR: any) {
${src.slice(r0, r1 + 1).join('\n')}
return rodar; }
`);
const { monta } = await import(join(dir, 'rodar.ts'));
function banco(ws, subs) {
  const log = new Map(), n = { ida: 0 };
  const from = (t) => {
    if (t === 'push_subscriptions') return { select: async () => ({ data: subs }) };
    if (t === 'app_workspace') return { select: () => ({ eq: () => ({ single: async () => ({ data: { data: ws } }) }) }) };
    return { upsert: (L) => { n.ida++; const ins = []; for (const x of [].concat(L)) { const c = [x.k, x.slot, x.day].join('|'); if (!log.has(c)) { log.set(c, x); ins.push({ k: x.k }); } } return { select: async () => ({ data: ins, error: null }) }; },
      delete: () => { const f = []; const q = { eq: (c, v) => (f.push((x) => x[c] === v), q), in: (c, v) => (f.push((x) => v.includes(x[c])), q), lt: (c, v) => (f.push((x) => x[c] < v), q), then: (r) => { for (const [k, x] of log) if (f.every((g) => g(x))) log.delete(k); r({}); } }; return q; } };
  };
  return { from, log, n };
}
{
  const Wn = base([portal('a', D), portal('b', D, prova)]); let modo = 'ok'; const mand = [];
  const env = async (subs, ps) => { mand.push(ps.length); return modo === 'ok' ? { ok: ps.length, fail: 0, gone: 0 } : modo === 'caiu' ? { ok: 0, fail: ps.length, gone: 0 } : { ok: 0, fail: 1, gone: 1 }; };
  const db = banco(Wn, [{ id: 1 }]); let rel = { hoje: D, hora: 9 }; const rodar = monta(db, env, () => rel);
  const total = pendencias(Wn, D).length;
  modo = 'caiu'; let r = await rodar(); chk('envio fora do ar: tentou e desfez a marca', r.ok === 0 && db.log.size === 0, JSON.stringify([...db.log.keys()]));
  modo = 'ok'; r = await rodar(); chk('15 min depois avisa tudo o que estava pendente', r.novos === total && db.log.size === total, JSON.stringify(r));
  const i0 = db.n.ida; r = await rodar(); chk('não repete o que já foi avisado', r.enviados === 0 && mand.length === 2); chk('uma ida só ao banco por conferência', db.n.ida - i0 === 1);
  rel = { hoje: D, hora: 15 }; r = await rodar(); chk('à tarde reavisa só hoje e atrasados', r.novos === pendencias(Wn, D).filter((x) => x.dias <= 0).length, JSON.stringify(r));
  rel = { hoje: dia(1), hora: 9 }; modo = 'gone'; r = await rodar(); chk('aparelho desinscrito não fica em repetição', db.log.size > 0);
  rel = { hoje: D, hora: 23 }; r = await rodar(); chk('silêncio noturno mantido', !!r.skipped);
  chk('sem pendências não grava nada', (await monta(banco(base([]).deadlines ? { portals: [], clients: [], services: [], deadlines: [], schedules: [] } : {}, [{ id: 1 }]), env, () => ({ hoje: D, hora: 9 }))()).pendentes === 0);
}
console.log(`${ok} de ${ok + falhas} verificações passaram.`); process.exit(falhas ? 1 : 0);
