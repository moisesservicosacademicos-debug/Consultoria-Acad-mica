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
    if 'pull_v500' in u: est['pulls']=est.get('pulls',0)+1
    if 'pull_v500' in u and est.get('nega'): return r.fulfill(status=403,headers=CORS,json={'code':'42501','message':'Acesso administrativo não autorizado.'})
    if 'pull_v500' in u: return r.fulfill(status=200,headers=CORS,json={'changed':True,'workspace':{'data':DATA,'revision':1,'updated_at':'2026-12-23T10:00:00Z'}})
    if 'acesso_situacao' in u and est.get('semfator'): return r.fulfill(status=200,headers=CORS,json={'exigido':True,'liberado':False,'fator':'f1','prova':False,'email':'t•••@e.dev'})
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
    # sair apaga a sessão do aparelho mesmo com o acesso vencido e sem rede (antes, recarregar com internet entrava sem senha)
    for modo in ('sem rede','rede caiu, mas o navegador não sabe','servidor não responde'):
        c,pg=entrar()
        if modo=='sem rede': est['rede']=False; c.set_offline(True)
        elif modo[0]=='r': est['rede']=False
        else: c.route('**/logout**',lambda r: None)
        pg.evaluate("CA.sairDaConta()"); pg.wait_for_timeout(300 if modo=='sem rede' else 3600); g=pg.evaluate("()=>!!localStorage.getItem('ca2_auth')")
        est['rede']=True; c.set_offline(False); pg.reload(); pg.wait_for_timeout(3500); e=pg.evaluate(E)
        ok(not g and e['login'] and not e['app'],'sair com %s: sessão apagada e o login volta a ser pedido'%modo); c.close()
    # sair e entrar de novo logo em seguida não perde a sessão nova
    c,pg=entrar(); c.route('**/logout**',lambda r: None); pg.evaluate("CA.sairDaConta()"); pg.wait_for_timeout(800); nova=json.dumps(ses(int(time.time())+3500)); pg.evaluate(EXP,nova); pg.wait_for_timeout(3500)
    ok(pg.evaluate("()=>localStorage.getItem('ca2_auth')")==nova,'entrar de novo durante a saída lenta: a sessão nova é preservada'); c.close()
    # a base é pedida junto com a conferência do segundo fator (4.39.1): sem "liberado", nada dela pode ficar na página
    M="()=>({mfa:!document.getElementById('mfaForm').hidden, dados:CA.S.data===null&&CA.S.revision===null, app:document.getElementById('app').hidden, vazio:!document.getElementById('view').textContent.trim(), falhas:window.__f||0})"
    def abrir(aal,**k):
        est.update(rede=True,recusa=False,refresh=0,logout=0,nega=False,semfator=False,pulls=0); est.update(k); DATA['clients']=[{'Nome':'Pessoa Fictícia','ID Cliente':'CR-001','_uid':'x'}]
        x=ses(int(time.time())+3600); x['access_token']=jwt(int(time.time())+3600,aal)
        c=b.new_context(service_workers='block',bypass_csp=True); c.route('**://teemhlpfcnhfwveedmym.supabase.co/**',rota)
        c.add_init_script("window.__f=0;addEventListener('unhandledrejection',()=>window.__f++);localStorage.setItem('ca2_auth',%s);localStorage.setItem('ca2_idle_last',String(Date.now()));"%json.dumps(json.dumps(x)))
        pg=c.new_page(); pg.goto(U); pg.wait_for_timeout(4500); e=pg.evaluate(M); g=pg.evaluate("Object.entries(localStorage).concat(Object.entries(sessionStorage)).some(x=>x[1].includes('Pessoa Fict'))"); n=est['pulls']; c.close(); return e,g,n
    e,g,n_=abrir('aal2',semfator=True); ok(e['mfa'] and e['dados'] and e['app'] and e['vazio'] and not g and not e['falhas'],'segundo fator não liberado, mesmo com a base respondida: pede o código e descarta a base (%s)'%e)
    e,g,n_=abrir('aal2',semfator=True,nega=True); ok(e['mfa'] and e['dados'] and e['app'] and not e['falhas'] and n_<=2,'banco recusa a base: pede o código, sem erro solto nem repetição (%d pedidos)'%n_)
    e,g,n_=abrir('aal1',semfator=True); ok(e['mfa'] and n_==0,'só com a senha (aal1): a base nem é pedida')
    e,g,n_=abrir('aal2'); ok(not e['app'] and n_==1,'sessão liberada: entra com um único pedido da base (%d)'%n_)
    b.close()
print('%d verificações aprovadas, %d com falha.'%tuple(n)); raise SystemExit(1 if n[1] else 0)
