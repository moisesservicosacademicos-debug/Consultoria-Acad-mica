"""Ataques diretos às portas do servidor, sem passar pela tela. Uso: preparar.sh e depois este arquivo."""
import json, sys, threading, urllib.request, urllib.error
B = 'http://127.0.0.1:8098'; ok = bad = 0
def req(m, p, b=None, t=None):
    r = urllib.request.Request(B + p, method=m, data=None if b is None else json.dumps(b).encode(), headers={'content-type': 'application/json', **({'authorization': 'Bearer ' + t} if t else {})})
    try:
        with urllib.request.urlopen(r) as x: s, c = x.status, x.read()
    except urllib.error.HTTPError as e: s, c = e.code, e.read()
    return s, (json.loads(c) if c else None)
def chk(n, c, d=''):
    global ok, bad
    if c: ok += 1
    else: bad += 1
    print(('ok   ' if c else 'FALHA'), n, '' if c else d)
sql = lambda s, p=None: req('POST', '/__sql', {'sql': s, 'params': p or []})[1]
login = lambda e='oficial@exemplo.dev': req('POST', '/auth/v1/token?grant_type=password', {'email': e, 'password': 'senha-teste'})[1]['access_token']
rpc = lambda f, t, **a: req('POST', '/rest/v1/rpc/' + f, a, t)
pull = lambda t: rpc('consultoria_workspace_pull_v500', t, p_workspace_id='nova_empresa_main')
def envelhecer(): sql("update auth.users set reauthentication_sent_at = reauthentication_sent_at - interval '61 seconds'")
def limpar(): sql("delete from private.mfa_evento"); envelhecer()
def email(t):
    p = rpc('acesso_pedir_codigo', t)
    if not p[1].get('ok'): return p
    s = req('GET', '/auth/v1/reauthenticate', None, t); assert s[0] == 200, s
    return req('GET', '/__caixa')[1][-1]['codigo']
def cadastrar(t, nome='a'):
    f = req('POST', '/auth/v1/factors', {'friendly_name': nome, 'factor_type': 'totp', 'issuer': 'X'}, t)
    return f if f[0] != 200 else (f[1]['id'], f[1]['totp']['secret'])
def verificar(t, fid, seg):
    c = req('POST', f'/auth/v1/factors/{fid}/challenge', {}, t)[1]['id']
    return req('POST', f'/auth/v1/factors/{fid}/verify', {'challenge_id': c, 'code': req('GET', '/__totp?s=' + seg)[1]}, t)

import re
corpos = re.findall(r'as \$\$(.*?)\$\$;', open('supabase/migrations/20261223090000_autenticacao_2fa.sql').read(), re.S)
sem = [c for b in corpos for c in b.split(';') if re.search(r'^\s*(update|delete)\b|\bthen\s+(update|delete)\b', c, re.I) and ' where ' not in c.lower().replace('\n', ' ')]
chk('toda gravação das funções tem filtro (o Supabase recusa as que não têm)', not sem, sem)
a = login()
chk('antes da ativação, senha continua entrando (publicar não tranca ninguém)', pull(a)[0] == 200)
chk('sem login: nada', pull(None)[0] == 404 or pull(None)[0] == 403, pull(None))
chk('conta sem administração não usa a recuperação', rpc('acesso_pedir_codigo', login('intruso@exemplo.dev'))[0] == 403)
m = req('GET', '/__magico')[1]['access_token']
chk('sessão por link de e-mail (sem senha) não recupera', rpc('acesso_pedir_codigo', m)[0] == 403)
# primeira ativação
a = login(); outra = login()
fid, seg = cadastrar(a); v = verificar(a, fid, seg)[1]['access_token']
chk('autenticador sem prova do e-mail não ativa', rpc('acesso_ativar', v)[1].get('ok') is False)
chk('exigência ainda desligada', sql('select exigido from private.mfa_config')[0]['exigido'] is False)
a = login(); outra = login(); cod = email(a)
chk('código errado é recusado e conta', rpc('acesso_confirmar_codigo', a, p_codigo='00000000')[1] == {'ok': False, 'motivo': 'errado', 'restam': 4})
chk('código certo confirma', rpc('acesso_confirmar_codigo', a, p_codigo=cod)[1] == {'ok': True})
chk('mesmo código não serve de novo', rpc('acesso_confirmar_codigo', a, p_codigo=cod)[1].get('motivo') == 'vencido')
chk('outras sessões caíram', rpc('acesso_situacao', outra)[0] == 403)
chk('ativar sem o código do app não funciona', rpc('acesso_ativar', a)[1].get('ok') is False)
fid, seg = cadastrar(a); r = verificar(a, fid, seg); t2 = r[1]['access_token']
chk('ativação completa', rpc('acesso_ativar', t2)[1] == {'ok': True} and sql('select exigido from private.mfa_config')[0]['exigido'])
chk('sessão com dois fatores lê a base', pull(t2)[0] == 200)
# exigência
s1 = login()
chk('só senha: leitura negada', pull(s1)[0] == 403)
chk('só senha: gravação negada', rpc('consultoria_workspace_mutate_v500', s1, p_workspace_id='nova_empresa_main', p_operations=[], p_mutation_id='x')[0] == 403)
chk('só senha: tabela direta vazia (RLS)', req('GET', '/rest/v1/app_workspace', None, s1)[1] == [] and req('GET', '/rest/v1/app_profiles', None, s1)[1] == [])
chk('dois fatores: tabela direta responde', len(req('GET', '/rest/v1/app_workspace', None, t2)[1]) == 1 and len(req('GET', '/rest/v1/app_profiles', None, t2)[1]) == 1)
chk('tabelas internas fora do alcance', all(req('GET', '/rest/v1/' + x, None, t2)[0] >= 400 for x in ('mfa_config', 'mfa_fator')))
import base64
fora = [sql("select has_function_privilege('authenticated', p.oid, 'execute') x from pg_proc p where proname=$1", [f])[0]['x'] for f in ('mfa_dono', 'mfa_confiavel', 'mfa_bloqueio')]
chk('funções internas sem permissão', not any(fora))
chk('só senha: não cadastra outro autenticador', cadastrar(s1, 'b')[0] == 403)
chk('só senha: não remove o autenticador', req('DELETE', '/auth/v1/factors/' + fid, None, s1)[0] == 422)
p = s1.split('.'); c = json.loads(base64.urlsafe_b64decode(p[1] + '==')); c['aal'] = 'aal2'
falso = p[0] + '.' + base64.urlsafe_b64encode(json.dumps(c).encode()).decode().rstrip('=') + '.' + p[2]
chk('token adulterado para dois fatores é recusado', pull(falso)[0] in (401, 403))
req('POST', '/auth/v1/logout?scope=local', {}, t2)
chk('depois de sair, o token antigo não lê mais', pull(t2)[0] == 403)
s1 = login(); t3 = verificar(s1, fid, seg)[1]['access_token']
chk('login seguinte com senha + app', pull(t3)[0] == 200)
# recuperação
limpar(); s2 = login(); cod = email(s2)
sql("update auth.users set reauthentication_sent_at = now() - interval '11 minutes'")
chk('código com mais de 10 min não vale', rpc('acesso_confirmar_codigo', s2, p_codigo=cod)[1]['motivo'] == 'vencido')
limpar(); cod = email(s2)
rs = [rpc('acesso_confirmar_codigo', s2, p_codigo='%08d' % i)[1] for i in range(5)]
chk('5 erros anulam o código', rs[-1]['motivo'] == 'vencido' and rpc('acesso_confirmar_codigo', s2, p_codigo=cod)[1]['ok'] is False, rs)
envelhecer(); email(s2); [rpc('acesso_confirmar_codigo', s2, p_codigo='%08d' % i) for i in range(5)]
r = rpc('acesso_pedir_codigo', s2)[1]
chk('10 erros em 24 h bloqueiam', r.get('motivo') == 'bloqueado' and r.get('ate'), r)
chk('bloqueio da recuperação não atrapalha o login normal', pull(t3)[0] == 200)
limpar(); [rpc('acesso_pedir_codigo', s2) for _ in range(3)]
chk('4º envio na mesma hora é recusado', rpc('acesso_pedir_codigo', s2)[1].get('motivo') == 'pedidos')
limpar(); cod = email(s2); res = []
th = [threading.Thread(target=lambda i=i: res.append(rpc('acesso_confirmar_codigo', s2, p_codigo='%08d' % i)[1]['motivo'])) for i in range(20)]
[x.start() for x in th]; [x.join() for x in th]
n = sql("select count(*)::int n from private.mfa_evento where tipo='erro'")[0]['n']
chk('20 tentativas simultâneas não passam do limite', n == 5, (n, res))
limpar(); s2 = login(); cod = email(s2)
chk('recuperação aceita o código', rpc('acesso_confirmar_codigo', s2, p_codigo=cod)[1]['ok'])
chk('sessão do aparelho perdido cai na hora', pull(t3)[0] == 403)
chk('só o e-mail confirmado ainda não abre a base', pull(s2)[0] == 403)
ladrao = login(); f2 = cadastrar(ladrao, 'ladrao'); tl = verificar(ladrao, *f2)[1]['access_token']
chk('quem só tem a senha cadastra app mas não entra', pull(tl)[0] == 403 and rpc('acesso_ativar', tl)[1]['ok'] is False)
limpar(); s2 = login(); cod = email(s2); rpc('acesso_confirmar_codigo', s2, p_codigo=cod)
f3 = cadastrar(s2, 'novo'); t4 = verificar(s2, *f3)[1]['access_token']
sql("update private.mfa_prova set em = now() - interval '16 minutes'")
chk('prova do e-mail vence em 15 min', rpc('acesso_ativar', t4)[1]['ok'] is False)
sql('update private.mfa_prova set em = now()')
chk('novo autenticador ativado e base liberada', rpc('acesso_ativar', t4)[1]['ok'] and pull(t4)[0] == 200)
s5 = login()
chk('autenticador antigo não existe mais', req('POST', f'/auth/v1/factors/{fid}/challenge', {}, s5)[0] == 404)
# integrações e emergência
r = sql("with c as materialized (select set_config('request.jwt.claims','{\"sub\":\"11111111-1111-1111-1111-111111111111\",\"role\":\"authenticated\"}',true) x) select (select private.is_app_admin() where c.x is not null) ok from c")
chk('conexão direta do dono (artefato e painel do Supabase) segue funcionando com a exigência ligada', r[0]['ok'] is True, r)
sql('update private.mfa_config set exigido=false'); chk('chave de emergência libera a senha', pull(s5)[0] == 200)
sql('update private.mfa_config set exigido=true'); chk('e volta a exigir', pull(s5)[0] == 403)
sql('delete from private.mfa_config'); chk('configuração ausente: fecha, não abre', pull(s5)[0] == 403)
print(f'servidor: {ok}/{ok + bad}'); sys.exit(bad > 0)
