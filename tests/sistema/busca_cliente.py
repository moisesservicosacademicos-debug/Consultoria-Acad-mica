"""Busca de cliente nos formulários (4.20.0): nome completo/parcial, sem acento, telefone em qualquer formato,
erro de digitação, teclado, troca, lançamento real, outros formulários, acessibilidade e desempenho com 20 mil clientes.
Pré-requisitos: servidor de desenvolvimento em 8099 (dados fictícios). Rodar: python3 tests/sistema/busca_cliente.py"""
import os, time
RUN = str(int(time.time()))[-6:]
from playwright.sync_api import sync_playwright
AXE = '/tmp/lint/node_modules/axe-core/axe.min.js'
res = []
def ok(c, n): res.append((bool(c), n)); print(('ok   ' if c else 'FALHA ') + n, flush=True)

def abrir_servico(pg):
    pg.evaluate("CA.action('newSv')"); pg.wait_for_selector('#modal:not([hidden]) #sC_q')
def buscar(pg, t, idc='sC'):
    pg.fill(f'#{idc}_q', ''); pg.type(f'#{idc}_q', t, delay=10); pg.wait_for_timeout(120)
    return pg.evaluate(f"[...document.querySelectorAll('#{idc}_l li')].map(li=>li.querySelector('b').innerText)"), pg.inner_text(f'#modal .cbusca[data-cb={idc}] .cb-info')

with sync_playwright() as p:
    n = p.chromium.launch(); erros = []
    for W, H, mob in [(412, 900, True), (1440, 900, False)]:
        for tema in ['light', 'dark']:
            T = f'[{W}/{tema}]'
            c = n.new_context(viewport={'width': W, 'height': H}, is_mobile=mob, has_touch=mob)
            c.add_init_script(f"try{{localStorage.setItem('ca2_theme','{tema}')}}catch(e){{}}")
            pg = c.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)[:150]))
            pg.goto('http://127.0.0.1:8099/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
            pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden"); pg.wait_for_timeout(600)
            alvo = pg.evaluate("(()=>{const c=CA.M().clients.find(c=>c.tel && CA.telDig(c.tel).length>=10 && /\\s/.test(c.nome));return {nome:c.nome,tel:CA.telDig(c.tel),id:c.id}})()")
            total = pg.evaluate("CA.M().clients.length")
            abrir_servico(pg)
            pg.focus('#sC_q'); pg.wait_for_timeout(150)
            ok(pg.is_visible('#sC_l') and pg.locator('#sC_l li').count() == min(total, 50), f'{T} ao tocar no campo, a lista aparece ({pg.locator("#sC_l li").count()} de {total})')
            # nome completo, parcial, sem acento e sem maiúscula, palavras fora de ordem
            partes = alvo['nome'].split()
            for desc, q in [('nome completo', alvo['nome']), ('nome parcial', partes[-1][:3]), ('sem acento/maiúscula', pg.evaluate("t=>CA.normS(t).toUpperCase()", alvo['nome'])), ('palavras fora de ordem', ' '.join(reversed(partes)))]:
                l, info = buscar(pg, q)
                ok(alvo['nome'] in l and (desc != 'nome completo' or l[0] == alvo['nome']), f'{T} {desc} ("{q}"): {"1º" if l and l[0]==alvo["nome"] else "presente" if alvo["nome"] in l else "ausente"} · {info}')
            # telefone em vários formatos
            t = alvo['tel']; ddd, num = t[:2], t[2:]
            for q in [t, f'({ddd}) {num[:-4]}-{num[-4:]}', f'+55 {ddd} {num}', f'55{t}', num, num[-4:]]:
                l, info = buscar(pg, q)
                ok(l and l[0] == alvo['nome'] if len(q.replace(' ', '')) > 5 else alvo['nome'] in l, f'{T} telefone "{q}": {l[:1]} · {info}')
            # ID
            l, _ = buscar(pg, alvo['id']); ok(l and l[0] == alvo['nome'], f'{T} pelo ID ({alvo["id"]})')
            # erro de digitação
            pal = partes[0]; erro = pal[:2] + pal[3] + pal[2] + pal[4:] if len(pal) >= 5 else pal + 'x'
            l, info = buscar(pg, erro); ok(any(pal.lower() in x.lower() for x in l) and 'parecidos' in info, f'{T} erro de digitação ("{erro}") ainda encontra · {info}')
            # nada encontrado
            l, info = buscar(pg, 'zzqxw'); ok(not l and 'Nenhum cliente encontrado' in info and 'Cliente novo' in info, f'{T} nada encontrado: mensagem clara · {info}')
            # destaque do trecho buscado
            buscar(pg, partes[-1][:3]); ok(pg.locator('#sC_l li mark').count() > 0, f'{T} trecho buscado em destaque')
            # teclado: setas + Enter
            buscar(pg, alvo['nome']); pg.keyboard.press('ArrowDown'); pg.keyboard.press('ArrowUp'); pg.keyboard.press('Enter'); pg.wait_for_timeout(150)
            ok(pg.input_value('#sC') == alvo['id'] and pg.is_visible('.cbusca[data-cb=sC] .cb-sel') and not pg.is_visible('#sC_l'), f'{T} Enter escolhe o cliente e fecha a lista')
            # Esc fecha só a lista, não o formulário
            pg.click('.cb-trocar'); pg.wait_for_timeout(100); ok(pg.input_value('#sC') == '' and pg.is_visible('#sC_q'), f'{T} "Trocar" limpa a escolha e volta à busca')
            pg.keyboard.press('Escape'); pg.wait_for_timeout(150); ok(not pg.is_visible('#sC_l') and pg.is_visible('#modal'), f'{T} Esc fecha a lista e mantém o formulário')
            # toque/clique num resultado
            buscar(pg, alvo['nome']); pg.locator('#sC_l li').first.click(); pg.wait_for_timeout(150)
            ok(pg.input_value('#sC') == alvo['id'], f'{T} toque no resultado escolhe o cliente')
            # sem rolagem lateral no celular, lista dentro da tela
            sw = pg.evaluate("document.documentElement.scrollWidth"); ok(sw <= W, f'{T} sem rolagem lateral ({sw})')
            # acessibilidade com a lista aberta
            pg.click('.cb-trocar'); buscar(pg, partes[-1][:3])
            pg.evaluate(open(AXE).read())
            v = pg.evaluate("async()=>{const r=await axe.run(document.querySelector('#modal'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return r.violations.map(v=>v.id+':'+v.nodes.length)}")
            ok(not v, f'{T} acessibilidade com a lista aberta: {v or "sem violações"}')
            if W == 412 and tema == 'light': pg.screenshot(path='/tmp/busca_cel.png')
            if W == 1440 and tema == 'light': pg.screenshot(path='/tmp/busca_pc.png')
            # lançamento real com o cliente escolhido
            if tema == 'light':
                pg.keyboard.press('Escape'); buscar(pg, alvo['nome']); pg.keyboard.press('Enter')
                pg.fill('#sS', f'Teste da busca {W} {RUN}'); pg.fill('#sT', '150'); pg.fill('#sPz', '2027-01-30'); pg.click('#bOk')
                pg.wait_for_selector('#modal', state='hidden', timeout=10000); pg.wait_for_timeout(500)
                sv = pg.evaluate(f"CA.M().services.filter(s=>s.r['Serviço/Projeto']==='Teste da busca {W} {RUN}').map(s=>s.r._clientId)")
                ok(sv == [alvo['id']], f'{T} serviço lançado para o cliente escolhido ({sv})')
            # agendamento e acesso de portal
            for act, idc, cf in [('newSch', 'aC', 'aF'), ('newAccess', 'xC', 'xF')]:
                pg.evaluate(f"CA.closeLayers && CA.closeLayers(); CA.action('{act}')"); pg.wait_for_selector(f'#modal:not([hidden]) #{idc}_q')
                l, _ = buscar(pg, alvo['nome'], idc); pg.keyboard.press('Enter'); pg.wait_for_timeout(150)
                ok(l and l[0] == alvo['nome'] and pg.input_value(f'#{idc}') == alvo['id'], f'{T} {act}: busca e escolha funcionam (faculdade: "{pg.input_value("#"+cf)}")')
                pg.evaluate("CA.closeLayers()")
            # desempenho: 20 mil clientes
            if W == 1440 and tema == 'light':
                tm = pg.evaluate("""(()=>{const base=CA.M(), N=20000, cl=[];const nomes=['Ana','Bruno','Carla','Daniel','Eduarda','Felipe','Gabriela','Heitor','Isabela','João','Larissa','Marcos','Natália','Otávio','Paula','Rafael','Sabrina','Thiago','Úrsula','Vinícius'];
                  const sob=['Silva','Souza','Oliveira','Santos','Pereira','Lima','Carvalho','Ferreira','Rodrigues','Almeida','Gonçalves','Ribeiro','Martins','Araújo'];
                  for(let i=0;i<N;i++){cl.push({id:'CL-'+String(i).padStart(5,'0'),nome:nomes[i%20]+' '+sob[(i*7)%14]+' '+sob[(i*3)%14]+' '+i,tel:'(11) 9'+String(10000000+i*37).slice(-8),tipo:'',status:'Ativo'})}
                  const M={clients:cl,cById:{},rcByCid:{}};
                  let t0=performance.now(); CA.buscaCliente.filtrar(M,'a'); const ix=performance.now()-t0;
                  const qs=['ana','ana silva','gonca','rafael lima 1234','(11) 91000','11910003','9876','vinicus','CL-01234','sabrina olive'], ts=[];
                  qs.forEach(q=>{let t=performance.now(); for(let k=0;k<5;k++) CA.buscaCliente.filtrar(M,q); ts.push((performance.now()-t)/5)});
                  return {indice:Math.round(ix), max:Math.round(Math.max(...ts)*10)/10, media:Math.round(ts.reduce((a,b)=>a+b)/ts.length*10)/10}})()""")
                ok(tm['max'] < 30, f'{T} 20 mil clientes: índice {tm["indice"]} ms; busca média {tm["media"]} ms, pior {tm["max"]} ms por tecla')
            c.close()
    ok(not erros, f'sem erros de JavaScript {erros[:2]}')
    n.close()
print(f"{sum(1 for r in res if r[0])} de {len(res)} verificações passaram.")
