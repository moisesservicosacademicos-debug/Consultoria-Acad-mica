/* Ambiente de desenvolvimento local do Ponto e Horas.
   Serve o sistema como ele é (mesmos arquivos) e troca só a conexão: em vez do Supabase de produção,
   um Postgres local com a migração do ponto e dados 100% fictícios (tests/ponto/ambiente.sql).
   Uso:
     psql -d ponto_dev -f tests/ponto/ambiente.sql -f supabase/migrations/20261206120000_ponto_horas.sql
     PGPASSWORD=... node tests/ponto/servidor-dev.js   (precisa do pacote "pg": NODE_PATH=<pasta>/node_modules)
   Login de teste: qualquer e-mail, senha "senha-teste". Nada aqui é publicado. */
'use strict';
var http = require('http'), fs = require('fs'), path = require('path');
var pg = require('pg');
var RAIZ = path.resolve(__dirname, '..', '..'), PORTA = +process.env.PORTA || 8099;
var pool = new pg.Pool({ host: '127.0.0.1', user: 'postgres', password: process.env.PGPASSWORD, database: process.env.PGDATABASE || 'ponto_dev', max: 8 });
var UID = '11111111-1111-1111-1111-111111111111';
var rede = 'ok'; // ok | cair (sem resposta) | perder-resposta (grava e não responde)
var mutacoes = {};

var API_JS = function () { /*
window.CA_API = (function () {
  var sess = null; try { sess = JSON.parse(localStorage.getItem('teste_sess') || 'null'); } catch (e) {}
  var ouvintes = [];
  function post(url, corpo) {
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-teste-uid': sess && sess.user ? sess.user.id : '' }, body: JSON.stringify(corpo || {}) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) { var e = new Error(j.message); e.code = j.code; throw e; } return j; }); });
  }
  return {
    // imita o cliente do Supabase para as telas que chamam CA.api.sb.rpc (produtividade): devolve { data, error }
    sb: { rpc: function (fn, args) { return post('/__teste/rpc', { fn: fn, args: args || {} }).then(function (d) { return { data: d, error: null }; }, function (e) { return { data: null, error: { message: e.message, code: e.code } }; }); } },
    getSession: async function () { return sess; },
    signIn: async function (email, senha) {
      if (senha !== 'senha-teste') throw new Error('Invalid login credentials');
      sess = { user: { id: '11111111-1111-1111-1111-111111111111', email: email }, expires_at: Date.now() / 1000 + 3600 };
      localStorage.setItem('teste_sess', JSON.stringify(sess)); return sess;
    },
    signOut: async function () { sess = null; localStorage.removeItem('teste_sess'); ouvintes.forEach(function (f) { f('SIGNED_OUT', null); }); },
    onAuth: function (f) { ouvintes.push(f); },
    pull: function (after) { return post('/__teste/pull', { after: after }); },
    mutate: function (ops, mid) { return post('/__teste/mutate', { ops: ops, mid: mid }); },
    rpc: function (fn, args) { return post('/__teste/rpc', { fn: fn, args: args }); },
    ensure: async function () { return sess; }
  };
})();
*/ }.toString().split('/*')[1].split('*/')[0];

function json(res, cod, obj) { res.writeHead(cod, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); }
function corpo(req) { return new Promise(function (ok) { var b = ''; req.on('data', function (c) { b += c; }); req.on('end', function () { try { ok(JSON.parse(b || '{}')); } catch (e) { ok({}); } }); }); }

async function rpc(uid, fn, args) {
  if (!/^(ponto|produtividade)_[a-z_]+$/.test(fn)) throw Object.assign(new Error('Função não permitida no ambiente de teste.'), { code: 'PGRST202' });
  var c = await pool.connect();
  try {
    await c.query('begin');
    await c.query('set local role authenticated');
    await c.query("select set_config('teste.uid', $1, true)", [uid || '']);
    var ks = Object.keys(args || {}), vals = ks.map(function (k) { var v = args[k]; return v !== null && typeof v === 'object' ? JSON.stringify(v) : v; });
    var sql = 'select public.' + fn + '(' + ks.map(function (k, i) { var v = args[k]; return k + ' => $' + (i + 1) + (v !== null && typeof v === 'object' ? '::jsonb' : typeof v === 'boolean' ? '::boolean' : k === 'p_jornada' ? '::uuid' : ''); }).join(', ') + ') as r';
    var r = await c.query(sql, vals);
    await c.query('commit');
    return r.rows[0].r;
  } catch (e) {
    await c.query('rollback').catch(function () {});
    throw Object.assign(new Error(e.message), { code: e.code === '42883' ? 'PGRST202' : e.code });
  } finally { c.release(); }
}

async function workspace() { var r = await pool.query("select data, revision, updated_at from public.app_workspace where id = 'nova_empresa_main'"); return r.rows[0]; }

/* Mesma lista de conjuntos aceitos pelo motor oficial (public.consultoria_workspace_mutate_v496,
   com 'resources' da migração 20261213180000_central_recursos.sql 'notificationReads' da 20261221100000_notificacoes_lidas.sql e os dois últimos da 20261225150000_planejamento_conjuntos.sql). Conjunto fora da lista: o banco
   ignora a operação e a conferência final falha; aqui a gravação é recusada do mesmo jeito. */
var CONJUNTOS = ['clients', 'serviceCatalog', 'crm', 'access', 'schedules', 'deadlines', 'recurringClients', 'recurringPayments', 'services', 'servicePayments', 'financeEntries', 'whatsappManualHistory', 'portals', 'resources', 'notificationReads', 'recurringExpenses', 'strategy'];
function aplicarOps(d, ops) {
  var conf = [];
  ops.forEach(function (o) {
    if ((o.type === 'upsert' || o.type === 'delete') && CONJUNTOS.indexOf(o.dataset) < 0) throw new Error('A alteração foi processada, mas a conferência final do registro não correspondeu ao pedido.');
    if (o.type === 'upsert' || o.type === 'delete') {
      var a = Array.isArray(d[o.dataset]) ? d[o.dataset] : (d[o.dataset] = []), k = a.findIndex(function (x) { return x && x._uid === o.uid; });
      var mt = d.meta || (d.meta = {}), mortos = mt.deletedRecordsV496 || (mt.deletedRecordsV496 = {}), ch = o.dataset + ':' + o.uid; // lançamento excluído não volta, como no motor oficial (nos demais conjuntos os testes recriam registros de propósito)
      if (o.type === 'upsert' && k < 0 && o.dataset === 'financeEntries' && mortos[ch]) throw new Error('Este registro já foi excluído e não pode ser recriado automaticamente por uma cópia antiga do sistema.');
      if (o.type === 'delete' && k >= 0) mortos[ch] = { dataset: o.dataset, uid: o.uid };
      if (o.type === 'upsert') { if (k >= 0) a[k] = o.record; else a.push(o.record); conf.push({ type: 'upsert', dataset: o.dataset, uid: o.uid, record: o.record }); }
      else { if (k >= 0) a.splice(k, 1); conf.push({ type: 'delete', dataset: o.dataset, uid: o.uid }); }
    } else if (o.type === 'set_top') { d[o.key] = o.value; conf.push({ type: 'set_top', key: o.key, exists: true, value: o.value }); }
    else if (o.type === 'delete_top') { delete d[o.key]; conf.push({ type: 'delete_top', key: o.key, exists: false }); }
    else if (o.type === 'set_meta') { d.meta = Object.assign({}, d.meta || {}, o.value || {}); conf.push({ type: 'set_meta', value: o.value }); }
  });
  return conf;
}

var MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.svg': 'image/svg+xml' };

http.createServer(async function (req, res) {
  var url = new URL(req.url, 'http://x'), p = url.pathname;
  try {
    if (p.indexOf('/__teste/') === 0) {
      var b = req.method === 'POST' ? await corpo(req) : {}, uid = req.headers['x-teste-uid'];
      if (p === '/__teste/api.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(API_JS); }
      if (p === '/__teste/rede') { rede = url.searchParams.get('modo') || 'ok'; return json(res, 200, { rede: rede }); }
      if (p === '/__teste/sql') { var q = await pool.query(b.sql, b.params || []); return json(res, 200, { rows: q.rows }); } // só para preparar cenários
      if (!uid) return json(res, 401, { message: 'not authenticated', code: 'PGRST301' });
      if (p === '/__teste/pull') {
        var w = await workspace(), changed = b.after == null || Number(b.after) !== Number(w.revision);
        return json(res, 200, { changed: changed, workspace: changed ? { data: w.data, revision: Number(w.revision), updated_at: w.updated_at } : undefined });
      }
      if (p === '/__teste/mutate') {
        if (mutacoes[b.mid]) return json(res, 200, mutacoes[b.mid]);
        // como o motor oficial (v500): a linha da base fica travada durante a gravação, então duas gravações
        // simultâneas (dois aparelhos) entram uma depois da outra e nenhuma perde a outra
        var cx = await pool.connect(), u, conf;
        try {
          await cx.query('begin');
          var w2 = (await cx.query("select data from public.app_workspace where id = 'nova_empresa_main' for update")).rows[0], d = w2.data;
          conf = aplicarOps(d, b.ops || []);
          u = await cx.query("update public.app_workspace set data = $1, revision = revision + 1, updated_at = now() where id = 'nova_empresa_main' returning revision, updated_at", [JSON.stringify(d)]);
          await cx.query('commit');
        } catch (e) { await cx.query('rollback').catch(function () {}); throw e; } finally { cx.release(); }
        mutacoes[b.mid] = { ok: true, confirmed: true, checks_ok: true, revision: Number(u.rows[0].revision), updated_at: u.rows[0].updated_at, confirmations: conf };
        return json(res, 200, mutacoes[b.mid]);
      }
      if (p === '/__teste/rpc') {
        if (rede === 'cair' && /^ponto_(comando|salvar|excluir)$/.test(b.fn)) { req.socket.destroy(); return; }
        var r = await rpc(uid, b.fn, b.args);
        if (rede === 'perder-resposta' && /^ponto_(comando|salvar|excluir)$/.test(b.fn)) { req.socket.destroy(); return; }
        return json(res, 200, r);
      }
      return json(res, 404, { message: 'não encontrado' });
    }
    var arq = path.join(RAIZ, p === '/' ? 'index.html' : decodeURIComponent(p));
    if (arq.indexOf(RAIZ) !== 0 || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) { res.writeHead(404); return res.end('404'); }
    var conteudo = fs.readFileSync(arq);
    if (path.basename(arq) === 'index.html') conteudo = Buffer.from(String(conteudo).replace('<script src="js/core.js', '<script src="/__teste/api.js"></script>\n<script src="js/core.js'));
    if (path.basename(arq) === 'sw.js') { res.writeHead(404); return res.end(); } // sem service worker no teste
    res.writeHead(200, { 'content-type': MIME[path.extname(arq)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(conteudo);
  } catch (e) {
    json(res, 400, { message: e.message, code: e.code || '' });
  }
}).listen(PORTA, '127.0.0.1', function () { console.log('Ambiente de desenvolvimento em http://127.0.0.1:' + PORTA + ' (banco local ' + (process.env.PGDATABASE || 'ponto_dev') + ')'); });
