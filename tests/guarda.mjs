/* Trava de publicação: roda em segundos, sem navegador e sem dependências. Uso: node tests/guarda.mjs [ramo-em-producao]
   Impede que uma atualização traga de volta algo já removido, perca algo aprovado ou saia com versões misturadas.
   Ao aprovar ou remover um recurso, acrescente a linha correspondente em APROVADOS ou REMOVIDOS. */
import { readFileSync as ler, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
process.chdir(new URL('..', import.meta.url).pathname);
const APROVADOS = [ // [o que é, arquivo, trecho que precisa existir]
  ['abertura institucional', 'boot.js', 'window.Abertura'],
  ['tela de acesso única, com etapas', 'index.html', 'data-etapa="abertura"'],
  ['monograma em relevo na abertura', 'index.html', 'monograma-3d.webp'],
  ['transições entre telas', 'js/transicoes.js', 'startViewTransition'],
  ['Acessos de portal agrupados por instituição', 'js/views.js', 'porInst'],
  ['aviso de instituição em branco no fim', 'js/views.js', 'Instituição não informada'],
  ['sino com número de não lidas', 'index.html', 'notifCount'],
  ['login em dois fatores', 'index.html', 'mfaForm'],
  ['encerramento por inatividade', 'js/inatividade.js', 'PADRAO = 120'],
  ['taxa de manutenção', 'js/actions.js', 'formTaxa'],
  ['página principal nunca reaproveitada do histórico', 'sw.js', "cache: 'no-store'"],
  ['janela antiga se atualiza', 'js/instalar.js', 'telaLivre'],
  ['central integrada por fontes (4.40)', 'js/notify.js', 'CA.fontesNotif'],
  ['retorno do CRM na central', 'js/notify.js', "mod: 'crm'"],
  ['concluir e reagendar retorno', 'js/actions.js', 'formRetorno'],
  ['protocolo permanente de qualidade', 'CLAUDE.md', 'Protocolo permanente de qualidade'],
  ['sair apaga a sessão do aparelho', 'js/core.js', 'removeItem(CHAVE)'],
  ['falta de rede não encerra a sessão', 'js/core.js', 'AuthRetryableFetchError'],
  ['despesas recorrentes (4.41)', 'js/recorrentes.js', "VIEWS['financeiro/recorrentes']"],
  ['planejamento estratégico (4.41)', 'js/estrategia.js', "V['estrategia/visao']"],
  ['estratégia do mês aprovada pelo gestor (4.42)', 'js/estrategia.js', "'strategy_plano_'"],
  ['conferência de despesas em dobro (4.42)', 'js/estrategia-motor.js', 'function conferencia'],
  ['origem do contato no CRM (4.41)', 'js/actions.js', "'Origem do contato'"]
];
const REMOVIDOS = [ // [o que é, padrão que não pode voltar]
  ['categoria "eventual" escrita na tela (virou "pontual" na 4.40.1; internamente continua igual)', /'Eventua(l|is)'|Serviços eventuais|Novos eventuais|' eventuais'|'eventual', 'Serviço eventual'|Cliente eventual:|' event\.[)<]/],
  ['abertura baseada no vídeo (4.35.0)', /ABERTURA_MS|focarLogin/],
  ['abertura repetida a cada etapa do login (corrigida na 4.39.0)', /splash\(true\)|spMarca|\bsp-ponte\b/],
  ['animação do livro na abertura (retirada na 4.38.0)', /abertura-livro|window\.Livro|sp-cena|sp-cn\b/],
  ['ondas da abertura', /spOnda|sp-o1/],
  ['primeira animação da abertura', /@keyframes (breathe|splash-txt)\b/],
  ['telas separadas de marketing e recomendações (unidas na 4.42)', /V\['estrategia\/(marketing|recomendacoes)'\]/],
  ['blocos antigos sem uso', /\.(an-d|aq|arg|anl|ap-n|cli-k6|cli-tb|ek-n|evneedle|pnt-bars|pnt-det|pnt-dr)(?![\w-])/]
];
const erros = [], ok = (c, t) => { if (!c) erros.push(t); };
const js = readdirSync('js').filter(f => f.endsWith('.js')), html = ler('index.html', 'utf8'), css = ler('styles.css', 'utf8');
const codigo = js.map(f => ler('js/' + f, 'utf8')).join('\n') + html + ler('boot.js', 'utf8') + css;

const v = /VERSAO = '([\d.]+)'/.exec(ler('sw.js', 'utf8'))?.[1];
ok(new RegExp(`version: ?'${v?.replaceAll('.', '\\.')}'`).test(ler('js/core.js', 'utf8')), `versão de js/core.js diferente da de sw.js (${v})`);
for (const m of html.matchAll(/([\w./-]+)\?v=([\d.]+)/g)) { if (!m[1].startsWith('vendor/')) ok(m[2] === v, `${m[1]} no index.html está na versão ${m[2]}, e não ${v}`); ok(existsSync(m[1].replace(/^\//, '')), `${m[1]} não existe`); }
for (const f of js) ok(codigo.includes('js/' + f), `js/${f} não é usado por ninguém (código órfão)`);
// a Vercel não aplica "/(index.html)?" ao endereço "/": cada um precisa da própria regra
const regras = JSON.parse(ler('vercel.json', 'utf8')).headers;
for (const p of ['/', '/index.html']) ok(regras.find(h => h.source === p)?.headers.find(h => h.key === 'Cache-Control')?.value === 'no-store', `vercel.json: "${p}" precisa de Cache-Control no-store`);

for (const [t, f, s] of APROVADOS) ok(existsSync(f) && ler(f, 'utf8').includes(s), `recurso aprovado sumiu: ${t} (${f})`);
ok((html.match(/id="lgMarca"/g) || []).length === 1 && (html.match(/monograma-3d\.webp" alt/g) || []).length === 1, 'a tela de acesso precisa ter uma única marca');
for (const [t, r] of REMOVIDOS) ok(!r.test(codigo), `recurso removido voltou: ${t}`);

const quadros = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map(m => m[1]);
for (const k of quadros) { ok(quadros.filter(x => x === k).length === 1, `animação definida duas vezes: ${k}`); ok(codigo.split(new RegExp(`(?<![\\w-])${k}(?![\\w-])`)).length > 2, `animação sem uso: ${k}`); }

// código mudou em relação ao que está publicado? então o número da versão também precisa mudar
const base = process.argv[2] || 'origin/main';
try {
  const mudou = execFileSync('git', ['diff', '--name-only', base, '--', '.', ':!tests', ':!supabase', ':!vercel.json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const antes = /VERSAO = '([\d.]+)'/.exec(execFileSync('git', ['show', base + ':sw.js'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[1];
  const n = x => x.split('.').reduce((a, b) => a * 1000 + +b, 0);
  if (mudou) ok(n(v) > n(antes), `há mudanças, mas a versão continua ${v} (publicada: ${antes}): os aparelhos misturariam arquivos`);
} catch { console.log('aviso: não consegui comparar com ' + base); }

if (erros.length) { console.log('NÃO PUBLICAR:\n- ' + [...new Set(erros)].join('\n- ')); process.exit(1); }
console.log(`guarda: ok (versão ${v}, ${APROVADOS.length} aprovados presentes, ${REMOVIDOS.length} removidos ausentes, ${quadros.length} animações únicas e em uso)`);
