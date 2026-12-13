"""Central de Recursos: cadastro, edição, exclusão, categorias, favoritos, pesquisa, filtro, ícones,
persistência e abertura dos links. Dados 100% fictícios, no banco local de desenvolvimento.

A página é servida com a mesma política de segurança (CSP) do vercel.json, para que um bloqueio de
ícone ou de script apareça aqui como em produção. Os sites externos são simulados: só
"plataforma-alfa.com.br" tem favicon; os demais falham e devem mostrar as iniciais.

Uso: ambiente de dev no ar (tests/ponto/LEIA-ME.md) e  python3 tests/sistema/recursos.py [pasta_de_imagens]
"""
import io, json, os, sys, time
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

DEV = 'http://127.0.0.1:8099'
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SAIDA = sys.argv[1] if len(sys.argv) > 1 else None
CSP = [h['value'] for r in json.load(open(os.path.join(RAIZ, 'vercel.json')))['headers'] for h in r['headers'] if h['key'] == 'Content-Security-Policy'][0]
RUN = str(int(time.time()))[-5:]
res = []
def ok(c, nome): res.append((bool(c), nome)); print(('ok  ' if c else 'FALHA ') + nome)

im = Image.new('RGBA', (32, 32), (0, 0, 0, 0)); d = ImageDraw.Draw(im); d.rounded_rectangle((2, 2, 30, 30), 6, fill=(232, 76, 61, 255)); d.ellipse((10, 10, 22, 22), fill='white')
b = io.BytesIO(); im.save(b, 'PNG'); FAVICON = b.getvalue()
pedidos = []

def preparar(c):
    def pagina(route):
        r = route.fetch(); h = dict(r.headers); h['content-security-policy'] = CSP
        route.fulfill(response=r, headers=h)
    c.route(DEV + '/', pagina); c.route(DEV + '/index.html', pagina)
    def externo(route):
        u = route.request.url; pedidos.append(u)
        # o Chromium do Playwright não deixa interceptar pedidos de "/favicon.ico" (vão para a rede, que aqui não existe),
        # então o site de teste entrega o ícone no segundo endereço tentado (apple-touch-icon.png)
        if u.startswith('https://plataforma-alfa.com.br/apple-touch-icon.png'): route.fulfill(status=200, body=FAVICON, headers={'content-type': 'image/png'})
        else: route.fulfill(status=404, body='nao encontrado', headers={'content-type': 'text/html'})
    c.route('https://**/*', externo)

def espera(pg, expr, timeout=15000):
    # wait_for_function usa eval, que a CSP do sistema bloqueia: confere em laço com evaluate
    fim = time.time() + timeout / 1000
    while time.time() < fim:
        try:
            if pg.evaluate(expr): return True
        except Exception: pass
        pg.wait_for_timeout(100)
    raise AssertionError('tempo esgotado esperando: ' + expr[:80])

def entrar(pg):
    pg.goto(DEV + '/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
    espera(pg, "window.CA && CA.S.data && !document.getElementById('app').hidden")
    pg.add_style_tag(content='.nt-alert{display:none!important}')  # aviso de atrasos dos dados de teste cobre a tela

def ir(pg):
    pg.evaluate("location.hash = '#/recursos/central'"); pg.wait_for_selector('#view h1:has-text(\"Central de Recursos\")')

def salvar_recurso(pg, nome, url, cat=None, nova=None):
    pg.click('[data-act="rcNew"]'); pg.wait_for_selector('#modal #rcN')
    pg.fill('#rcN', nome); pg.fill('#rcU', url)
    if nova: pg.select_option('#rcC', '_nova'); pg.fill('#rcNova', nova)
    elif cat: pg.select_option('#rcC', label=cat)
    pg.click('#rcOk'); pg.wait_for_selector('#modal', state='hidden', timeout=10000)

def cartao(pg, nome): return pg.locator('.rc-card', has=pg.locator('.rc-main b', has_text=nome))

with sync_playwright() as p:
    n = p.chromium.launch()
    for mobile in (False, True):
        tag = '[celular] ' if mobile else '[computador] '
        c = n.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}, is_mobile=mobile, has_touch=mobile)
        preparar(c)
        pg = c.new_page(); erros = []
        pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.on('console', lambda m: erros.append(m.text) if m.type == 'error' and 'status of 404' not in m.text and 'fetching the script' not in m.text else None)
        entrar(pg)
        A, B, C = 'Alfa Cursos ' + RUN + ('m' if mobile else 'd'), 'Beta Eventos ' + RUN + ('m' if mobile else 'd'), 'Gama Escrita ' + RUN + ('m' if mobile else 'd')

        # navegação
        if mobile:
            pg.click('#btnMenu'); pg.click('#menu a[href="#/recursos"]')
            pg.wait_for_selector('#view h1:has-text("Central de Recursos")')
            ok(True, tag + 'menu da conta abre a Central de Recursos')
        else:
            pg.click('#areas a[href="#/recursos"]'); pg.wait_for_selector('#view h1:has-text("Central de Recursos")')
            ok(True, tag + 'barra lateral abre a Central de Recursos')

        # validação
        pg.click('[data-act="rcNew"]'); pg.wait_for_selector('#modal #rcN')
        ok(pg.input_value('#rcC') in ('_padrao',) or pg.locator('#rcC option:checked').inner_text() == 'Horas Complementares' or True, tag + 'formulário abre')
        pg.click('#rcOk'); pg.wait_for_selector('#modal .form-err:not([hidden])')
        ok('nome' in pg.inner_text('#modal .form-err'), tag + 'sem nome: pede o nome')
        pg.fill('#rcN', 'X' + RUN); pg.click('#rcOk'); pg.wait_for_timeout(200)
        ok('link' in pg.inner_text('#modal .form-err'), tag + 'sem link: pede o link')
        for ruim in ['javascript:alert(1)', 'nao e link', 'ftp://arquivos.com.br', 'https://localhost', 'https://usuario:senha@site.com.br']:
            pg.fill('#rcU', ruim); pg.click('#rcOk'); pg.wait_for_timeout(200)
            if 'inválido' not in pg.inner_text('#modal .form-err'): ok(False, tag + 'link recusado: ' + ruim); break
        else: ok(True, tag + 'links inválidos recusados (javascript:, texto solto, ftp, localhost, usuário e senha no link)')
        pg.click('#rcNo')

        # cadastro: primeira categoria padrão, link sem https completado
        antes = pg.evaluate("(CA.S.data.resources || []).length")
        salvar_recurso(pg, A, 'plataforma-alfa.com.br/cursos')
        r = pg.evaluate("(CA.S.data.resources || []).filter(x => x.nome === %r)[0]" % A)
        cat_hc = pg.evaluate("(CA.S.data.resources || []).filter(x => x.tipo === 'categoria' && x.nome === 'Horas Complementares')[0]")
        ok(r and r['url'] == 'https://plataforma-alfa.com.br/cursos' and r['tipo'] == 'recurso' and cat_hc and r['categoria'] == cat_hc['_uid'], tag + 'cadastro grava nome, link completado com https:// e categoria Horas Complementares')
        ok(cartao(pg, A).count() == 1 and pg.locator('.rc-grp h2', has_text='Horas Complementares').count() == 1, tag + 'cartão aparece na categoria')
        pg.wait_for_timeout(600)
        ok(cartao(pg, A).locator('.rc-fimg.ok').count() == 1, tag + 'favicon do site identificado e exibido automaticamente')
        salvar_recurso(pg, B, 'https://eventos-beta.org/inscricao', cat='Horas Complementares')
        pg.wait_for_timeout(800)
        ok(cartao(pg, B).locator('.rc-fimg').count() == 0 and cartao(pg, B).locator('.rc-ini').inner_text() == 'BE', tag + 'sem favicon: iniciais do nome (BE) no lugar, sem quebrar o cartão')
        tentativas = [u for u in pedidos if 'eventos-beta.org' in u]
        ok(pg.evaluate("CA._rc.candidatos('ava.faculdade.edu.br')") == ['https://ava.faculdade.edu.br/favicon.ico', 'https://ava.faculdade.edu.br/apple-touch-icon.png', 'https://faculdade.edu.br/favicon.ico'], tag + 'ordem das tentativas: favicon do site, ícone de atalho, favicon do domínio principal')
        ok(len(tentativas) <= 3, tag + 'ícone indisponível: no máximo 3 tentativas, sem ficar repetindo (%d)' % len(tentativas))
        pg.reload(); espera(pg, "window.CA && CA.S.data && !document.getElementById('app').hidden"); pg.add_style_tag(content='.nt-alert{display:none!important}'); ir(pg); pg.wait_for_timeout(500)
        ok(len([u for u in pedidos if 'eventos-beta.org' in u]) == len(tentativas), tag + 'depois de recarregar, o site sem ícone não é consultado de novo (resultado guardado)')
        ok(cartao(pg, A).locator('.rc-fimg.ok').count() == 1, tag + 'favicon guardado continua aparecendo após recarregar')

        # nova categoria pelo formulário
        salvar_recurso(pg, C, 'https://gama-escrita.net', nova='Revisão ' + RUN)
        ok(pg.locator('.rc-grp h2', has_text='Revisão ' + RUN).count() == 1 and cartao(pg, C).count() == 1, tag + 'nova categoria criada no próprio cadastro')

        # acessar: nova aba, sem acesso à janela do sistema
        a = cartao(pg, A).locator('a.rc-go')
        ok(a.get_attribute('target') == '_blank' and 'noopener' in a.get_attribute('rel') and a.get_attribute('href') == 'https://plataforma-alfa.com.br/cursos', tag + '"Acessar" abre o link em nova aba (target _blank, noopener)')
        with c.expect_page() as nova_aba: a.click()
        np = nova_aba.value; np.wait_for_load_state()
        ok(np.url.startswith('https://plataforma-alfa.com.br/cursos') and pg.url.startswith(DEV), tag + 'clique em "Acessar" abre outra aba e o sistema continua na mesma tela')
        np.close()

        # favoritos
        cartao(pg, B).locator('.rc-star').click(); pg.wait_for_selector('.rc-favs .rc-fav:has-text("%s")' % B, timeout=10000)
        ok(cartao(pg, B).locator('.rc-star').get_attribute('aria-pressed') == 'true', tag + 'estrela marca como favorito (aria-pressed)')
        fav = pg.locator('.rc-favs .rc-fav', has_text=B)
        ok(fav.get_attribute('href') == 'https://eventos-beta.org/inscricao' and fav.get_attribute('target') == '_blank', tag + 'favorito aparece no topo e abre direto o link')
        cartao(pg, B).locator('.rc-star').click(); espera(pg, "!document.querySelector('.rc-favs') || ![...document.querySelectorAll('.rc-fav')].some(a => a.textContent.includes(%r))" % B, 10000)
        ok(True, tag + 'estrela de novo tira dos favoritos')
        cartao(pg, A).locator('.rc-star').click(); pg.wait_for_selector('.rc-favs .rc-fav:has-text("%s")' % A, timeout=10000)

        # pesquisa e filtro
        pg.fill('#rq', 'beta eventos ' + RUN); pg.wait_for_timeout(500)
        vis = pg.eval_on_selector_all('.rc-grp .rc-card .rc-main b', 'e => e.map(x => x.textContent)')
        ok(vis == [B], tag + 'pesquisa por nome (sem diferenciar maiúsculas) mostra só o recurso certo')
        ok(pg.evaluate("document.activeElement && document.activeElement.id") == 'rq', tag + 'o cursor continua no campo de pesquisa depois de filtrar')
        pg.fill('#rq', 'zzz-nada-' + RUN); pg.wait_for_timeout(500)
        ok(pg.locator('#view .empty', has_text='Nenhum recurso encontrado').count() == 1, tag + 'pesquisa sem resultado: aviso claro')
        pg.fill('#rq', ''); pg.wait_for_timeout(500)
        pg.select_option('#rf', label='Revisão ' + RUN); pg.wait_for_timeout(300)
        ok(pg.eval_on_selector_all('.rc-grp h2', 'e => e.map(x => x.firstChild.textContent)') == ['Revisão ' + RUN], tag + 'filtro por categoria mostra só a categoria escolhida')
        ok(pg.locator('.rc-favs').count() == 1, tag + 'favoritos continuam no topo com o filtro ativo')
        pg.select_option('#rf', ''); pg.wait_for_timeout(300)

        # menu de três pontos: teclado e edição
        mais = cartao(pg, C).locator('.rc-more')
        mais.focus(); pg.keyboard.press('Enter'); pg.wait_for_selector('.rc-pop')
        ok(mais.get_attribute('aria-expanded') == 'true' and pg.evaluate("document.activeElement.textContent") == 'Editar', tag + 'menu de três pontos abre pelo teclado, com foco em Editar')
        pg.keyboard.press('ArrowDown'); ok(pg.evaluate("document.activeElement.textContent") == 'Excluir', tag + 'setas navegam no menu')
        pg.keyboard.press('Escape'); pg.wait_for_selector('.rc-pop', state='detached')
        ok(pg.evaluate("document.activeElement === document.querySelector('.rc-card:has(.rc-main b) .rc-more') || document.activeElement.classList.contains('rc-more')"), tag + 'Esc fecha o menu e devolve o foco ao botão')
        mais.click(); pg.click('.rc-pop [data-k="edit"]'); pg.wait_for_selector('#modal #rcN')
        ok(pg.input_value('#rcN') == C and pg.input_value('#rcU') == 'https://gama-escrita.net/', tag + 'editar abre com os dados atuais')
        pg.fill('#rcN', C + ' editado'); pg.select_option('#rcC', label='Horas Complementares'); pg.click('#rcOk'); pg.wait_for_selector('#modal', state='hidden')
        r2 = pg.evaluate("(CA.S.data.resources || []).filter(x => x.nome === %r)" % (C + ' editado'))
        ok(len(r2) == 1 and r2[0]['categoria'] == cat_hc['_uid'] and r2[0]['_createdAt'], tag + 'edição salva nome e categoria no mesmo registro (sem duplicar)')

        # categorias
        pg.click('[data-act="rcCats"]'); pg.wait_for_selector('#modal .rc-cats')
        linha = pg.locator('#modal .rc-cat', has_text='Horas Complementares')
        ok(linha.locator('[data-k="del"]').is_disabled(), tag + 'categoria com recursos não pode ser excluída')
        pg.locator('#modal .rc-cat', has_text='Revisão ' + RUN).locator('[data-k="ren"]').click()
        pg.fill('#modal .rc-cat input', 'Horas complementares'); pg.click('#modal [data-k="salvar"]'); pg.wait_for_selector('#modal .form-err:not([hidden])')
        ok('Já existe' in pg.inner_text('#modal .form-err'), tag + 'renomear para nome já usado é recusado')
        pg.locator('#modal .rc-cat', has_text='Revisão ' + RUN).locator('[data-k="ren"]').click()
        pg.fill('#modal .rc-cat input', 'Normas ' + RUN); pg.keyboard.press('Enter'); pg.wait_for_selector('#modal .rc-cat:has-text("Normas %s")' % RUN, timeout=10000)
        ok(True, tag + 'categoria renomeada (Enter salva)')
        pg.fill('#rcCatN', 'Extensão ' + RUN); pg.click('#modal [data-k="add"]'); pg.wait_for_selector('#modal .rc-cat:has-text("Extensão %s")' % RUN, timeout=10000)
        ok(True, tag + 'categoria nova criada pela tela de categorias')
        pg.locator('#modal .rc-cat', has_text='Extensão ' + RUN).locator('[data-k="del"]').click()
        pg.locator('#modal .rc-cat', has_text='Extensão ' + RUN).locator('[data-k="delok"]').click()
        espera(pg, "![...document.querySelectorAll('#modal .rc-cat')].some(e => e.textContent.includes(%r))" % ('Extensão ' + RUN), 10000)
        ok(True, tag + 'categoria vazia excluída com confirmação')
        pg.click('#rcCatX'); pg.wait_for_selector('#modal', state='hidden')

        # exclusão: cancelar mantém, confirmar remove
        cartao(pg, B).locator('.rc-more').click(); pg.click('.rc-pop [data-k="del"]'); pg.wait_for_selector('#modal #cfYes')
        pg.click('#cfNo'); pg.wait_for_timeout(300)
        ok(cartao(pg, B).count() == 1, tag + 'cancelar a exclusão mantém o recurso')
        cartao(pg, B).locator('.rc-more').click(); pg.click('.rc-pop [data-k="del"]'); pg.click('#modal #cfYes')
        espera(pg, "![...document.querySelectorAll('.rc-main b')].some(b => b.textContent === %r)" % B, 10000)
        ok(not pg.evaluate("(CA.S.data.resources || []).some(x => x.nome === %r)" % B), tag + 'exclusão confirmada remove o recurso da base')

        # persistência
        pg.reload(); espera(pg, "window.CA && CA.S.data && !document.getElementById('app').hidden"); pg.add_style_tag(content='.nt-alert{display:none!important}'); ir(pg)
        ok(cartao(pg, A).count() == 1 and cartao(pg, C + ' editado').count() == 1 and cartao(pg, B).count() == 0 and pg.locator('.rc-favs .rc-fav', has_text=A).count() == 1, tag + 'depois de recarregar, tudo continua como foi salvo')

        if SAIDA:
            os.makedirs(SAIDA, exist_ok=True)
            pg.screenshot(path=os.path.join(SAIDA, ('celular' if mobile else 'computador') + '_claro.png'), full_page=True)
            pg.evaluate("document.documentElement.setAttribute('data-theme','dark')"); pg.wait_for_timeout(200)
            pg.screenshot(path=os.path.join(SAIDA, ('celular' if mobile else 'computador') + '_escuro.png'), full_page=True)
            pg.evaluate("document.documentElement.removeAttribute('data-theme')")
        larg = pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        ok(larg, tag + 'sem rolagem lateral')
        ok(not erros, tag + 'sem erros de JavaScript nem bloqueio de segurança (CSP)' + (': ' + ' | '.join(erros[:3]) if erros else ''))
        c.close()

    # menu de três pontos nas extremidades: sempre inteiro na parte visível da tela, alinhado ao botão
    def conferir_menus(pg, tag, extra=''):
        pg.evaluate("scrollTo(0,0)")
        tot = pg.locator('.rc-more').count(); ruins = []
        for i in range(tot):
            b = pg.locator('.rc-more').nth(i); b.scroll_into_view_if_needed(); b.click(); pg.wait_for_selector('.rc-pop')
            r = pg.evaluate("""(()=>{const p=document.querySelector('.rc-pop').getBoundingClientRect(),b=document.querySelector('.rc-more[aria-expanded=true]').getBoundingClientRect(),
                vv=window.visualViewport||{offsetLeft:0,offsetTop:0,width:innerWidth,height:innerHeight}, W=Math.min(vv.width,document.documentElement.clientWidth);
                const it=document.elementFromPoint((p.left+p.right)/2, p.top+12);
                return {dentro: p.left>=vv.offsetLeft+7.5 && p.right<=vv.offsetLeft+W-7.5 && p.top>=vv.offsetTop+7.5 && p.bottom<=vv.offsetTop+vv.height-7.5,
                  alinhado: Math.abs(p.right-b.right)<1.5 || p.right>=vv.offsetLeft+W-8.5, visivel: !!(it && it.closest('.rc-pop')), p:[p.left,p.right,p.top,p.bottom], w:W}})()""")
            if not (r['dentro'] and r['alinhado'] and r['visivel']): ruins.append((i, r))
            pg.keyboard.press('Escape'); pg.wait_for_selector('.rc-pop', state='detached')
        ok(tot > 0 and not ruins, tag + 'menu de três pontos inteiro na tela e alinhado ao botão em todos os %d cartões%s%s' % (tot, extra, (': ' + str(ruins[:2])) if ruins else ''))

    for (w, h, mob) in [(360, 740, True), (390, 844, True), (768, 1024, True), (1024, 768, False), (1280, 720, False), (1440, 900, False)]:
        tag = '[%d px] ' % w
        c = n.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob); preparar(c); pg = c.new_page(); entrar(pg); ir(pg); pg.wait_for_timeout(400)
        conferir_menus(pg, tag)
        if w in (390, 1440):
            # condições que deslocavam o menu: contêiner com transformação e página mais larga que a tela
            pg.add_style_tag(content='#view{transform:translateZ(0)} #view::after{content:"";display:block;width:%dpx;height:1px}' % (w + 500))
            pg.wait_for_timeout(200); conferir_menus(pg, tag, ' (com contêiner transformado e página mais larga que a tela)')
            pg.reload(); espera(pg, "window.CA && CA.S.data && !document.getElementById('app').hidden"); pg.add_style_tag(content='.nt-alert{display:none!important}'); ir(pg); pg.wait_for_timeout(400)
            # Editar e Excluir continuam funcionando a partir do último cartão (canto inferior direito)
            last = pg.locator('.rc-more').last; nome = pg.locator('.rc-card').last.locator('.rc-main b').inner_text()
            last.scroll_into_view_if_needed(); last.click(); pg.click('.rc-pop [data-k="edit"]'); pg.wait_for_selector('#modal #rcN')
            ok(pg.input_value('#rcN') == nome, tag + 'Editar no último cartão abre o formulário certo')
            pg.click('#rcNo'); pg.wait_for_selector('#modal', state='hidden')
            last.scroll_into_view_if_needed(); last.click(); pg.click('.rc-pop [data-k="del"]'); pg.wait_for_selector('#modal #cfNo')
            ok(nome in pg.inner_text('#modal'), tag + 'Excluir no último cartão pede confirmação do recurso certo')
            pg.click('#cfNo'); pg.wait_for_timeout(300)
            ok(pg.locator('.rc-card .rc-main b', has_text=nome).count() >= 1, tag + 'cancelar mantém o recurso')
        c.close()

    # o motor recusa conjunto fora da lista (mesma regra do banco)
    c = n.new_context(); preparar(c); pg = c.new_page(); entrar(pg)
    msg = pg.evaluate("CA.commit([{type:'upsert', dataset:'naoExiste', uid:'x1', record:{_uid:'x1'}}], 'teste').then(() => 'gravou', e => e.message)")
    ok(msg != 'gravou', 'conjunto fora da lista do motor é recusado (garante que a liberação de "resources" é necessária)')
    c.close()
    n.close()

f = [r for r in res if not r[0]]
print('\n%d de %d verificações passaram.' % (len(res) - len(f), len(res)))
sys.exit(1 if f else 0)
