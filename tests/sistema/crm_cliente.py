"""CRM → cliente → serviço, pela tela (celular e computador, claro e escuro).
Pré-requisitos: servidor de desenvolvimento em 8099 com a migração 20261222230000. Rodar: python3 tests/sistema/crm_cliente.py"""
import time
from playwright.sync_api import sync_playwright
res = []
def ok(c, n): res.append(bool(c)); print(('ok   ' if c else 'FALHA ') + n, flush=True)
with sync_playwright() as p:
    nav = p.chromium.launch(); erros = []
    for i, (W, H, mob) in enumerate([(412, 900, True), (1440, 900, False)]):
        for j, tema in enumerate(['light', 'dark']):
            T = f'[{W}/{tema}]'; RUN = f'{int(time.time()) % 100000:05d}{i}{j}'; nome = f'Lead Teste {RUN}'; tel = f'119{RUN}0'
            c = nav.new_context(viewport={'width': W, 'height': H}, is_mobile=mob, has_touch=mob)
            c.add_init_script(f"try{{localStorage.setItem('ca2_theme','{tema}')}}catch(e){{}}")
            pg = c.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)[:150]))
            pg.goto('http://127.0.0.1:8099/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
            pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden"); pg.wait_for_timeout(500)
            n = lambda: pg.evaluate("(()=>{const M=CA.M();return [M.clients.length,M.services.length,M.fin.length]})()")
            a = n()
            pg.evaluate("CA.action('newLead')"); pg.wait_for_selector('#lN')
            pg.fill('#lN', nome); pg.fill('#lT', tel); pg.fill('#lS', 'TCC'); pg.click('#bOk'); pg.wait_for_selector('#modal', state='hidden'); pg.wait_for_timeout(500)
            ok(n() == a, f'{T} contato em negociação não vira cliente')
            uid = pg.evaluate(f"CA.M().crm.find(x=>x.nome==='{nome}').uid")
            def converter():
                pg.evaluate(f"CA.action('lead',{{getAttribute:()=>'{uid}'}})"); pg.wait_for_selector('#lSt')
                pg.select_option('#lSt', 'Convertido/Fechado'); pg.click('#bOk'); pg.wait_for_selector('#modal', state='hidden')
                pg.wait_for_timeout(1200)
            converter()
            cli = pg.evaluate(f"(()=>{{const c=CA.M().clients.filter(c=>c.nome==='{nome}');return {{n:c.length,id:c[0]&&c[0].id}}}})()")
            ok(cli['n'] == 1 and n()[1:] == a[1:], f'{T} convertido entra na base ({cli["id"]}) sem criar serviço nem lançamento')
            ok('já está disponível em Novo serviço' in pg.inner_text('#toasts'), f'{T} aviso de cliente disponível')
            converter(); ok(n()[0] == a[0] + 1, f'{T} salvar de novo não duplica')
            pg.evaluate("CA.action('newSv')"); pg.wait_for_selector('#sC_q'); pg.fill('#sC_q', nome); pg.wait_for_timeout(200)
            pg.locator('#sC_l li').first.click()
            pg.fill('#sS', 'TCC'); pg.press('#sS', 'Tab'); pg.fill('#sT', '300'); pg.fill('#sPz', '2027-01-20'); pg.click('#bOk'); pg.wait_for_selector('#modal', state='hidden'); pg.wait_for_timeout(600)
            s = pg.evaluate(f"(()=>{{const s=CA.M().services.filter(s=>s.cid==='{cli['id']}');return s.map(s=>[s.total,s.prazo])}})()")
            ok(s == [[300, '2027-01-20']] and n()[0] == a[0] + 1, f'{T} serviço com data de entrega lançado para o cliente, sem recadastro')
            ok(pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1"), f'{T} sem rolagem lateral')
            c.close()
    ok(not erros, f'sem erros de JavaScript {erros[:3]}')
    nav.close()
print(f'{sum(res)}/{len(res)}'); raise SystemExit(0 if all(res) else 1)
