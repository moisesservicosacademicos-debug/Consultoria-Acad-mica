"""Abertura com a demora real do servidor. Biblioteca verdadeira do Supabase, respostas simuladas com dados fictícios e um
atraso fixo por chamada (600 ms: mediana medida nos registros de produção em 24/12/2026, do Brasil até us-west-2).
Mede, com sessão já validada pelo segundo fator, o tempo até a base chegar e até o painel ficar livre.
Uso: python3 tests/pwa/servir.py <raiz> <porta> para cada versão; python3 tests/desempenho/rede.py <base.json> <atraso ms> <rodadas> <porta> [<porta>...]"""
import base64, json, sys, time, statistics as st
from playwright.sync_api import sync_playwright
BASE = json.load(open(sys.argv[1])); ATRASO = int(sys.argv[2]); N = int(sys.argv[3]); PORTAS = sys.argv[4:]
e = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
exp = int(time.time()) + 3600; UID = '11111111-1111-1111-1111-111111111111'
SES = {'access_token': e({'alg': 'HS256', 'typ': 'JWT'}) + '.' + e({'sub': UID, 'aal': 'aal2', 'session_id': 's1', 'exp': exp, 'role': 'authenticated', 'email': 't@e.dev'}) + '.x', 'refresh_token': 'r1', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': exp, 'user': {'id': UID, 'email': 't@e.dev', 'aud': 'authenticated', 'app_metadata': {}, 'user_metadata': {}, 'created_at': '2026-01-01T00:00:00Z'}}
FALSO = """(()=>{localStorage.setItem('ca2_auth',%s);localStorage.setItem('ca2_idle_last',String(Date.now()));
const F=window.fetch;window.__p=[];window.fetch=function(u,o){const s=String(u&&u.url||u);if(!s.includes('supabase.co'))return F.apply(this,arguments);
const r={u:s.split('/').pop().split('?')[0],t0:performance.now()};__p.push(r);
let b={};if(s.includes('pull_v500'))b={ok:true,changed:true,workspace:{data:window.__base(),revision:1,updated_at:'2026-12-23T10:00:00Z'}};else if(s.includes('acesso_situacao'))b={exigido:true,liberado:true};
return new Promise(k=>setTimeout(()=>{r.t1=performance.now();k(new Response(JSON.stringify(b),{status:200,headers:{'content-type':'application/json'}}))},%d))};
window.__base=()=>JSON.parse(%s);
const p=t=>{const a=document.getElementById('app'),l=document.getElementById('login');if(!window.__livre&&window.CA&&CA.S&&CA.S.data&&a&&!a.hidden&&l&&l.hidden)window.__livre=t;requestAnimationFrame(p)};requestAnimationFrame(p)})()""" % (json.dumps(json.dumps(SES)), ATRASO, json.dumps(json.dumps(BASE)))
with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, w, h, cpu in (('computador', 1440, 900, 1), ('celular', 390, 844, 4)):
        R = {q: [] for q in PORTAS}; seq = {}
        for i in range(N):
            for q in PORTAS:
                c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=w < 700, has_touch=w < 700, service_workers='block', bypass_csp=True)
                c.add_init_script(FALSO); g = c.new_page(); cdp = c.new_cdp_session(g); cdp.send('Emulation.setCPUThrottlingRate', {'rate': cpu})
                g.goto(f'http://127.0.0.1:{q}/'); g.wait_for_function('() => window.__livre', timeout=30000); g.wait_for_timeout(300)
                x = g.evaluate('({livre: __livre, p: __p})'); pl = [k for k in x['p'] if 'pull' in k['u']]
                R[q].append((pl[0]['t1'], x['livre'], len(pl))); seq[q] = [(k['u'][:34], round(k['t0']), round(k.get('t1') or 0)) for k in x['p'][:6]]; c.close()
        print(f'\n{nome} (CPU {cpu}x, {ATRASO} ms por chamada, mediana de {N})')
        for q in PORTAS: print(f'  porta {q}: base recebida {round(st.median(v[0] for v in R[q]))} ms | painel livre {round(st.median(v[1] for v in R[q]))} ms (de {round(min(v[1] for v in R[q]))} a {round(max(v[1] for v in R[q]))}) | pedidos da base {R[q][0][2]}\n    sequência: {seq[q]}')
    b.close()
