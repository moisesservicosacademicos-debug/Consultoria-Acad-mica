/* Simulador do Supabase para testar o login em dois fatores com a biblioteca verdadeira (vendor/supabase.js).
   O banco usa as migrações reais do serviço de login (supabase/auth v2.200.0, a versão de produção) e a migração do 2FA.
   As respostas de /auth/v1 seguem o código-fonte dessa versão: níveis aal1/aal2, limites, uso do desafio, sessões derrubadas.
   Não é o serviço real: o envio de e-mail vai para uma caixa falsa em memória (GET /__caixa).
   Uso: ver tests/acesso/preparar.sh. Nada aqui é publicado. */
'use strict';
var http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), pg = require('pg');
var RAIZ = path.resolve(__dirname, '..', '..'), PORTA = +process.env.PORTA || 8098, BASE = 'http://127.0.0.1:' + PORTA, SEG = 'segredo-local';
var con = function (user) { return new pg.Pool({ host: '127.0.0.1', user: user, password: 'pg', database: process.env.PGDATABASE || 'acesso_dev', max: 6 }); };
var dono = con('postgres'), rest = con('authenticator');
var caixa = [], falha = '', ttl = 3600, renovacoes = 0;

var b64 = function (x) { return Buffer.from(x).toString('base64url'); };
function jwt(c) { var a = b64('{"alg":"HS256","typ":"JWT"}') + '.' + b64(JSON.stringify(c)); return a + '.' + crypto.createHmac('sha256', SEG).update(a).digest('base64url'); }
function ler(req) {
  var t = String(req.headers.authorization || '').replace(/^Bearer /, ''), p = t.split('.'); if (p.length !== 3) return null;
  if (crypto.createHmac('sha256', SEG).update(p[0] + '.' + p[1]).digest('base64url') !== p[2]) return null;
  var c = JSON.parse(Buffer.from(p[1], 'base64url')); return c.exp * 1000 < Date.now() ? null : c;
}
var B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function totp(seg, passo) {
  var bits = '', by = []; for (var ch of seg) bits += B32.indexOf(ch).toString(2).padStart(5, '0');
  for (var i = 0; i + 8 <= bits.length; i += 8) by.push(parseInt(bits.slice(i, i + 8), 2));
  var m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + (passo || 0)));
  var h = crypto.createHmac('sha1', Buffer.from(by)).update(m).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
class E2 extends Error { constructor(st, code, m) { super(m); this.st = st; this.code = code; } }
var q = async function (s, a) { return (await dono.query(s, a)).rows; };
async function tokens(sid) {
  var s = (await q('select * from auth.sessions where id=$1', [sid]))[0], u = (await q('select * from auth.users where id=$1', [s.user_id]))[0];
  var amr = await q('select authentication_method m, extract(epoch from updated_at)::int t from auth.mfa_amr_claims where session_id=$1 order by updated_at desc', [sid]);
  var aal = amr.some(function (x) { return x.m === 'totp'; }) ? 'aal2' : 'aal1', rt = crypto.randomBytes(9).toString('hex');
  await q('update auth.refresh_tokens set revoked=true where session_id=$1', [sid]);
  await q('insert into auth.refresh_tokens(token,user_id,session_id,revoked,created_at,updated_at,instance_id) values($1,$2,$3,false,now(),now(),$4)', [rt, u.id, sid, '00000000-0000-0000-0000-000000000000']);
  var exp = Math.floor(Date.now() / 1000) + ttl;
  var fs_ = await q('select id, friendly_name, factor_type::text, status::text, created_at, updated_at from auth.mfa_factors where user_id=$1', [u.id]);
  return { access_token: jwt({ sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email, session_id: sid, aal: aal, amr: amr.map(function (x) { return { method: x.m, timestamp: x.t }; }), exp: exp }), token_type: 'bearer', expires_in: ttl, expires_at: exp, refresh_token: rt, user: { id: u.id, aud: 'authenticated', email: u.email, factors: fs_, app_metadata: {}, user_metadata: {}, created_at: u.created_at } };
}
async function novaSessao(uid, metodo) {
  var sid = crypto.randomUUID();
  await q("insert into auth.sessions(id,user_id,created_at,updated_at,aal) values($1,$2,now(),now(),'aal1')", [sid, uid]);
  await q('insert into auth.mfa_amr_claims(id,session_id,created_at,updated_at,authentication_method) values(gen_random_uuid(),$1,now(),now(),$2)', [sid, metodo]);
  return tokens(sid);
}
async function auth(req, rota, b, url) {
  if (rota === '/token') {
    if (url.searchParams.get('grant_type') === 'password') {
      var u = (await q('select id from auth.users where email=lower($1) and encrypted_password=extensions.crypt($2,encrypted_password)', [b.email, b.password]))[0];
      if (!u) throw new E2(400, 'invalid_credentials', 'Invalid login credentials');
      return novaSessao(u.id, 'password');
    }
    var r = (await q('select session_id, revoked from auth.refresh_tokens where token=$1', [b.refresh_token]))[0];
    if (!r || r.revoked) throw new E2(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
    renovacoes++; return tokens(r.session_id);
  }
  var c = ler(req); if (!c) throw new E2(403, 'bad_jwt', 'invalid JWT');
  var s = (await q('select * from auth.sessions where id=$1', [c.session_id]))[0]; if (!s) throw new E2(403, 'session_not_found', 'Session from session_id claim in JWT does not exist');
  var us = (await q('select * from auth.users where id=$1', [c.sub]))[0], m;
  if (rota === '/user' && req.method === 'GET') return (await tokensUser(us));
  if (rota === '/logout') { await q(url.searchParams.get('scope') === 'local' ? 'delete from auth.sessions where id=$1' : 'delete from auth.sessions where user_id=(select user_id from auth.sessions where id=$1)', [s.id]); return null; }
  if (rota === '/reauthenticate') {
    if (falha === 'smtp') throw new E2(500, 'unexpected_failure', 'Error sending reauthentication email');
    if (falha === 'limite') throw new E2(429, 'over_email_send_rate_limit', 'email rate limit exceeded');
    if (us.reauthentication_sent_at && Date.now() - us.reauthentication_sent_at < 60000) throw new E2(429, 'over_email_send_rate_limit', 'For security purposes, you can only request this after 60 seconds.');
    var otp = String(crypto.randomInt(1e8)).padStart(8, '0'), h = crypto.createHash('sha224').update(us.email + otp).digest('hex');
    await q('update auth.users set reauthentication_token=$2, reauthentication_sent_at=now() where id=$1', [us.id, h]);
    await q("delete from auth.one_time_tokens where user_id=$1 and token_type='reauthentication_token'", [us.id]);
    await q("insert into auth.one_time_tokens(id,user_id,token_type,token_hash,relates_to) values(gen_random_uuid(),$1,'reauthentication_token',$2,$3)", [us.id, h, us.email]);
    caixa.push({ para: us.email, codigo: otp }); return {};
  }
  var fat = await q('select * , status::text st from auth.mfa_factors where user_id=$1', [us.id]);
  if (rota === '/factors') {
    if (fat.some(function (f) { return f.friendly_name === b.friendly_name; })) throw new E2(422, 'mfa_factor_name_conflict', 'A factor with this name exists');
    if (fat.some(function (f) { return f.st === 'verified'; }) && s.aal !== 'aal2') throw new E2(403, 'insufficient_aal', 'AAL2 required to enroll a new factor');
    var seg = ''; for (var i = 0; i < 32; i++) seg += B32[crypto.randomInt(32)];
    var id = crypto.randomUUID(), uri = 'otpauth://totp/' + encodeURIComponent(b.issuer + ':' + us.email) + '?algorithm=SHA1&digits=6&issuer=' + encodeURIComponent(b.issuer) + '&period=30&secret=' + seg;
    await q("insert into auth.mfa_factors(id,user_id,friendly_name,factor_type,status,created_at,updated_at,secret) values($1,$2,$3,'totp','unverified',now(),now(),$4)", [id, us.id, b.friendly_name, seg]);
    var svg = require('child_process').execFileSync('python3', [path.join(__dirname, 'qr.py'), uri]).toString();
    return { id: id, type: 'totp', friendly_name: b.friendly_name, totp: { qr_code: svg, secret: seg, uri: uri } };
  }
  if ((m = rota.match(/^\/factors\/([0-9a-f-]+)(\/challenge|\/verify)?$/))) {
    var f = fat.find(function (x) { return x.id === m[1]; }); if (!f) throw new E2(404, 'mfa_factor_not_found', 'Factor not found');
    if (m[2] === '/challenge') { var cid = crypto.randomUUID(); await q("insert into auth.mfa_challenges(id,factor_id,created_at,ip_address) values($1,$2,now(),'127.0.0.1')", [cid, f.id]); return { id: cid, type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 }; }
    if (m[2] === '/verify') {
      if (!(await q("select 1 from auth.mfa_challenges where id=$1 and factor_id=$2 and verified_at is null and created_at>now()-interval '5 minutes'", [b.challenge_id, f.id]))[0]) throw new E2(422, 'mfa_challenge_expired', 'MFA challenge has expired');
      if ([-1, 0, 1].every(function (d) { return totp(f.secret, d) !== b.code; })) throw new E2(422, 'mfa_verification_failed', 'Invalid TOTP code entered');
      await q('update auth.mfa_challenges set verified_at=now() where id=$1', [b.challenge_id]);
      await q("update auth.mfa_factors set status='verified' where id=$1", [f.id]);
      await q("insert into auth.mfa_amr_claims(id,session_id,created_at,updated_at,authentication_method) values(gen_random_uuid(),$1,now(),now(),'totp') on conflict on constraint mfa_amr_claims_session_id_authentication_method_pkey do update set updated_at=now()", [s.id]);
      await q("update auth.sessions set aal='aal2', factor_id=$2 where id=$1", [s.id, f.id]);
      await q("delete from auth.sessions where user_id=$1 and (aal is null or aal<'aal2')", [us.id]);
      await q("delete from auth.mfa_factors where user_id=$1 and status='unverified'", [us.id]);
      return tokens(s.id);
    }
    if (req.method === 'DELETE') { if (f.st === 'verified' && s.aal !== 'aal2') throw new E2(422, 'insufficient_aal', 'AAL2 required to unenroll verified factor'); await q('delete from auth.mfa_factors where id=$1', [f.id]); await q("update auth.sessions set aal='aal1', factor_id=null where factor_id=$1", [f.id]); return { id: f.id }; }
  }
  throw new E2(404, 'not_found', rota);
}
async function tokensUser(u) { return { id: u.id, aud: 'authenticated', email: u.email, factors: await q('select id, friendly_name, factor_type::text, status::text from auth.mfa_factors where user_id=$1', [u.id]) }; }

/* Como o PostgREST: conexão "authenticator", papel e claims do token por transação. */
async function comoUsuario(claims, fn) {
  var c = await rest.connect();
  try { await c.query('begin'); await c.query("select set_config('role',$1,true), set_config('request.jwt.claims',$2,true)", [claims ? 'authenticated' : 'anon', JSON.stringify(claims || { role: 'anon' })]); var r = await fn(c); await c.query('commit'); return r; }
  catch (e) { await c.query('rollback').catch(function () {}); throw e; } finally { c.release(); }
}
var MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
var CSP = JSON.parse(fs.readFileSync(path.join(RAIZ, 'vercel.json'))).headers[0].headers[0].value; // a mesma política de produção
http.createServer(async function (req, res) {
  var url = new URL(req.url, BASE), p = url.pathname, raw = ''; for await (var ch of req) raw += ch;
  var out = function (st, o) { res.writeHead(st, { 'content-type': 'application/json' }); res.end(o == null ? '' : JSON.stringify(o)); };
  try {
    var b = raw ? JSON.parse(raw) : {};
    if (p === '/__caixa') return out(200, caixa);
    if (p === '/__modo') { if (url.searchParams.has('falha')) falha = url.searchParams.get('falha'); if (url.searchParams.has('ttl')) ttl = +url.searchParams.get('ttl'); return out(200, { renovacoes: renovacoes }); }
    if (p === '/__sql') return out(200, await q(b.sql, b.params));
    if (p === '/__totp') return out(200, totp(url.searchParams.get('s'), +(url.searchParams.get('d') || 0)));
    if (p === '/__magico') return out(200, await novaSessao((await q('select id from auth.users limit 1'))[0].id, 'otp'));
    if (p.indexOf('/auth/v1') === 0) { var a = await auth(req, p.slice(8), b, url); return out(a == null ? 204 : 200, a); }
    if (p.indexOf('/rest/v1/') === 0) {
      var cl = ler(req); if (req.headers.authorization && !cl && !/sb_publishable/.test(req.headers.authorization)) return out(401, { code: 'PGRST301', message: 'JWT expired' });
      var fn = p.slice(9).replace(/^rpc\//, '');
      if (p.indexOf('/rest/v1/rpc/') !== 0) return out(200, await comoUsuario(cl, async function (c) { return (await c.query('select * from public.' + fn.replace(/\W/g, ''))).rows; }));
      if (!/^[a-z0-9_]+$/.test(fn)) return out(404, {});
      return out(200, await comoUsuario(cl, async function (c) {
        var ks = Object.keys(b), v = ks.map(function (k) { return b[k] !== null && typeof b[k] === 'object' ? JSON.stringify(b[k]) : b[k]; });
        return (await c.query('select public.' + fn + '(' + ks.map(function (k, i) { return k.replace(/\W/g, '') + ' => $' + (i + 1); }).join(',') + ') r', v)).rows[0].r;
      }));
    }
    var arq = path.join(RAIZ, p === '/' ? 'index.html' : p);
    if (arq.indexOf(RAIZ) || !fs.existsSync(arq) || p === '/sw.js') { res.writeHead(404); return res.end(); }
    var t = fs.readFileSync(arq); if (p === '/js/core.js') t = String(t).replace(/https:\/\/teemh[a-z]+\.supabase\.co/, BASE);
    res.writeHead(200, { 'content-type': MIME[path.extname(arq)] || 'application/octet-stream', 'cache-control': 'no-store', 'content-security-policy': CSP }); res.end(t);
  } catch (e) {
    if (e.st) return out(e.st, { code: e.code, error_code: e.code, msg: e.message, message: e.message });
    out(e.code === '42501' ? 403 : e.code === '42883' ? 404 : 400, { code: e.code === '42883' ? 'PGRST202' : e.code || '', message: e.message });
  }
}).listen(PORTA, '127.0.0.1', function () { console.log(BASE); });
