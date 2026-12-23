# Falta de rede não pode encerrar a sessão. Usa a biblioteca real do Supabase com respostas simuladas (dados fictícios).
# Uso: python3 tests/pwa/servir.py . 8311 & python3 tests/acesso/sessao_rede.py 8311
import base64,json,time,sys
from playwright.sync_api import sync_playwright
P=sys.argv[1]; U=f'http://127.0.0.1:{P}/'
def jwt(exp,aal='aal2'):
    e=lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
    return e({'alg':'HS256','typ':'JWT'})+'.'+e({'sub':'11111111-1111-1111-1111-111111111111','aal':aal,'session_id':'s1','exp':exp,'role':'authenticated','email':'t@e.dev'})+'.x'
def ses(exp): return {'access_token':jwt(exp),'refresh_token':'r1','token_type':'bearer','expires_in':3600,'expires_at':exp,'user':{'id':'11111111-1111-1111-1111-111111111111','email':'t@e.dev','aud':'authenticated','app_metadata':{},'user_metadata':{},'created_at':'2026-01-01T00:00:00Z'}}
CORS={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','access-control-expose-headers':'*'}
DATA={}
est={'rede':True,'refresh':0,'logout':0}
def rota(r):
    if not est['rede']: return r.abort('internetdisconnected')
    u=r.request.url
    if r.request.method=='OPTIONS': return r.fulfill(status=200,headers=CORS)
    if 'token?grant_type=refresh' in u:
        est['refresh']+=1
        if est.get('recusa'): return r.fulfill(status=400,headers=CORS,json={'code':'refresh_token_not_found','message':'Invalid Refresh Token: Refresh Token Not Found'})
        return r.fulfill(status=200,headers=CORS,json=ses(int(time.time())+3600))
    if 'logout' in u: est['logout']+=1; return r.fulfill(status=204,headers=CORS)
    if 'pull_v500' in u: return r.fulfill(status=200,headers=CORS,json={'changed':True,'workspace':{'data':DATA,'revision':1,'updated_at':'2026-12-23T10:00:00Z'}})
    if 'acesso_situacao' in u: return r.fulfill(status=200,headers=CORS,json={'liberado':True})
    return r.fulfill(status=200,headers=CORS,json={})
n=[0,0]
def ok(c,t): n[0 if c else 1]+=1; print(('  ok   ' if c else '  FALHOU ')+t)
E="()=>({app:!document.getElementById('app').hidden, login:!document.getElementById('login').hidden, msg:document.getElementById('lgErr').hidden?'':document.getElementById('lgErr').textContent, sessaoGuardada:!!localStorage.getItem('ca2_auth')})"
def ver(pg):
    t=time.time()
    while time.time()-t<100:
        e=pg.evaluate(E)
        if e['app'] and est['refresh']: break
        pg.wait_for_timeout(500)
    return e, time.time()-t
with sync_playwright() as p:
    b=p.chromium.launch()
    def ctx(exp):
        c=b.new_context(service_workers='block',bypass_csp=True); c.route('**://teemhlpfcnhfwveedmym.supabase.co/**',rota)
        c.add_init_script("if(!localStorage.getItem('ca2_auth')&&!sessionStorage.getItem('ini')){sessionStorage.setItem('ini','1');localStorage.setItem('ca2_auth',%s);} localStorage.setItem('ca2_idle_last',String(Date.now()));"%json.dumps(json.dumps(ses(exp)))); return c
    EXP="(s)=>localStorage.setItem('ca2_auth',s)"
    def entrar():
        est.update(rede=True,recusa=False,refresh=0,logout=0); c=ctx(int(time.time())+3600); pg=c.new_page(); pg.goto(U); pg.wait_for_function("!document.getElementById('app').hidden",timeout=20000); pg.wait_for_timeout(1500)
        pg.evaluate(EXP,json.dumps(ses(int(time.time())-60))); return c,pg
    c,pg=entrar(); est['rede']=False; pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(45000); e=pg.evaluate(E)
    ok(e['app'] and e['sessaoGuardada'],'em uso, acesso vencido e sem rede: continua no sistema')
    est['rede']=True; pg.evaluate("window.dispatchEvent(new Event('online'))"); e,t=ver(pg); ok(e['app'] and est['refresh']==1 and t<10,'rede voltou: acesso renovado em %.1f s, uma vez só'%t); c.close()
    est.update(rede=False,refresh=0,logout=0); c=ctx(int(time.time())-60); pg=c.new_page(); pg.goto(U); pg.wait_for_timeout(45000); e=pg.evaluate(E)
    ok(e['login'] and 'Sem conexão' in e['msg'] and e['sessaoGuardada'],'aberto do zero sem rede: explica e guarda a sessão')
    est['rede']=True; pg.evaluate("window.dispatchEvent(new Event('online'))"); e,t=ver(pg); ok(e['app'] and t<15,'rede voltou: entra sozinho em %.1f s, sem senha'%t); c.close()
    # segurança: sessão recusada de verdade pelo servidor continua sendo encerrada
    c,pg=entrar(); est['recusa']=True; pg.evaluate("CA.pull(false).catch(()=>0)"); pg.wait_for_timeout(4000); e=pg.evaluate(E)
    ok(e['login'] and not e['app'] and not e['sessaoGuardada'] and pg.evaluate("CA.S.data===null"),'sessão recusada pelo servidor: encerra e limpa os dados'); c.close()
    b.close()
print('%d verificações aprovadas, %d com falha.'%tuple(n)); raise SystemExit(1 if n[1] else 0)
