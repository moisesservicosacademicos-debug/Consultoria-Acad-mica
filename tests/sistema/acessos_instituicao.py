"""Acessos de portal agrupados por instituição (v4.31): seções em ordem alfabética, alunos em ordem alfabética,
aluno com acesso em duas faculdades nas duas seções, grafias diferentes da mesma faculdade numa seção só,
atualização sozinha ao cadastrar (pelo formulário), alterar a faculdade e remover, regra dos mensalistas ativos,
senha oculta e botões funcionando dentro da seção, seção aberta mantida após atualizar e tela de 390 px.
Dados fictícios; servidor de testes na porta 8099."""
from playwright.sync_api import sync_playwright

ok = falhas = 0
def chk(nome, cond, extra=''):
    global ok, falhas
    if cond: ok += 1
    else: falhas += 1
    print(('ok   ' if cond else 'FALHA ') + nome, '' if cond else extra)

GRAVAR = "async (ops) => { await CA.fresh(); await CA.commit(ops, 'teste'); }"
SECOES = """() => [...document.querySelectorAll('#view .acc-insts > details.grp')].map(d => ({
  nome: d.querySelector('summary .t').textContent, n: +d.querySelector('summary .count').textContent,
  alunos: [...d.querySelectorAll('tbody tr .strong')].map(x => x.textContent), uids: [...d.querySelectorAll('tbody tr[data-acc]')].map(x => x.dataset.acc), aberto: d.open }))"""
def cli(cid, nome, tipo='Cliente recorrente'): return {'type': 'upsert', 'dataset': 'clients', 'uid': 'clients_tai_' + cid, 'record': {'_uid': 'clients_tai_' + cid, 'ID Cliente': cid, '_clientId': cid, 'Nome': nome, 'WhatsApp': '', 'Faculdade': '', 'Tipo': tipo, 'Status Cadastro': 'Ativo', 'Data Cadastro': '2026-01-05'}}
def rc(cid, nome, st='Ativo'): return {'type': 'upsert', 'dataset': 'recurringClients', 'uid': 'rc_tai_' + cid, 'record': {'_uid': 'rc_tai_' + cid, 'ID Cliente': cid, '_clientId': cid, 'Cliente': nome, 'Plano': 'Mensal', 'Status': st, 'Valor Mensal': '100', 'Dia Vencimento': 10, 'Próximo Vencimento': '2027-01-10'}}
def acc(uid, cid, nome, fac, login='', senha='s3nha-ficticia'): return {'type': 'upsert', 'dataset': 'access', 'uid': uid, 'record': {'_uid': uid, '_clientId': cid, 'Nome do Aluno': nome, 'Faculdade': fac, 'Login do Portal': login or uid, 'Senha do Portal': senha, 'WhatsApp': '', 'Data de Cadastro': '2026-01-05'}}

with sync_playwright() as p:
    b = p.chromium.launch(); erros = []
    def abrir(w=1440, mob=False):
        c = b.new_context(viewport={'width': w, 'height': 900}, is_mobile=mob, has_touch=mob); pg = c.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.goto('http://127.0.0.1:8099/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
        pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden && document.getElementById('splash').hidden", timeout=20000)
        pg.add_style_tag(content='.nt-alert{display:none!important}')
        return pg
    pc = abrir()
    # base: só os acessos deste teste ficam ativos na seção (os fictícios da base são tirados e repostos no fim)
    base_acc = pc.evaluate("() => CA.S.data.access.map(a => a)")
    pc.evaluate(GRAVAR, [{'type': 'delete', 'dataset': 'access', 'uid': a['_uid']} for a in base_acc])
    ops = [cli('TA1', 'Bruno Teste'), rc('TA1', 'Bruno Teste'), cli('TA2', 'Álvaro Teste'), rc('TA2', 'Álvaro Teste'), cli('TA3', 'carla Teste'), rc('TA3', 'carla Teste'),
           cli('TA4', 'Davi Pausado'), rc('TA4', 'Davi Pausado', 'Pausado'), cli('TA5', 'Eva Eventual', 'Cliente não recorrente')]
    ops += [acc('acc_tai_1', 'TA1', 'Bruno Teste', 'Unicesumar'), acc('acc_tai_2', 'TA2', 'Álvaro Teste', 'UniCesumar '), acc('acc_tai_3', 'TA3', 'carla Teste', 'unicesumar'),
            acc('acc_tai_4', 'TA1', 'Bruno Teste', 'Estácio'),           # mesmo aluno em outra faculdade
            acc('acc_tai_5', 'TA2', 'Álvaro Teste', 'Estacio'),          # grafia sem acento: mesma seção
            acc('acc_tai_6', 'TA4', 'Davi Pausado', 'Anhanguera'),       # mensalista pausado: fora
            acc('acc_tai_7', 'TA5', 'Eva Eventual', ''),                 # sem faculdade: seção própria, por último
            acc('acc_tai_8', 'TA3', 'carla Teste', 'Anhembi Morumbi', senha='')]
    pc.evaluate(GRAVAR, ops)
    def ver(pg=pc): pg.evaluate("location.hash = '#/clientes/acessos'"); pg.wait_for_timeout(400); return pg.evaluate(SECOES)

    S = ver()
    nomes = [s['nome'] for s in S]
    chk('uma seção por instituição, em ordem alfabética, sem instituição por último', nomes == ['Anhembi Morumbi', 'Estácio', 'Unicesumar', 'Instituição não informada'], str(nomes))
    uc = next(s for s in S if s['nome'] == 'Unicesumar')
    chk('grafias diferentes (UniCesumar, unicesumar) na mesma seção, nome mais usado no título', uc['n'] == 3, str(uc))
    chk('alunos em ordem alfabética (acento e maiúscula não atrapalham)', uc['alunos'] == ['Álvaro Teste', 'Bruno Teste', 'carla Teste'], str(uc['alunos']))
    est = next(s for s in S if s['nome'] == 'Estácio')
    chk('aluno com duas faculdades aparece nas duas seções', 'Bruno Teste' in est['alunos'] and 'Bruno Teste' in uc['alunos'])
    chk('mensalista pausado continua fora (regra preservada)', 'Anhanguera' not in nomes and all('Davi Pausado' not in s['alunos'] for s in S))
    chk('contagem de cada seção = linhas', all(s['n'] == len(s['alunos']) for s in S))
    chk('resumo com total de acessos e instituições', pc.evaluate("document.querySelector('.acc-res').textContent").startswith('7 acessos em 4 instituições'), pc.evaluate("document.querySelector('.acc-res').textContent"))
    chk('nenhuma senha visível no texto da página', 's3nha-ficticia' not in pc.evaluate("document.getElementById('view').innerText"))

    # senha e botões dentro da seção
    pc.click('#view details.grp[data-k="acc:unicesumar"] summary'); pc.wait_for_timeout(200)
    pc.click('#view [data-act="showPw"][data-uid="acc_tai_2"]')
    chk('mostrar senha dentro da seção', pc.text_content('[data-pw="acc_tai_2"]') == 's3nha-ficticia')
    pc.click('#view [data-act="showPw"][data-uid="acc_tai_2"]')
    chk('ocultar de novo', pc.text_content('[data-pw="acc_tai_2"]') == '••••••••')

    # cadastrar pelo formulário: entra na seção certa e na posição alfabética; seção aberta continua aberta
    pc.click('#view [data-act="newAccess"]'); pc.wait_for_selector('#xC_q')
    pc.fill('#xC_q', 'Eva Eventual'); pc.wait_for_timeout(250); pc.keyboard.press('Enter'); pc.wait_for_timeout(150)
    pc.fill('#xF', 'UNICESUMAR'); pc.fill('#xL', 'eva.login'); pc.fill('#xS', 'outra-senha'); pc.click('#bOk')
    pc.wait_for_function("CA.S.data.access.some(a => a['Login do Portal'] === 'eva.login')", timeout=10000); pc.wait_for_timeout(400)
    S = pc.evaluate(SECOES); uc = next(s for s in S if s['nome'] == 'Unicesumar')
    chk('novo acesso cai na seção certa (grafia em maiúsculas) e em ordem', uc['alunos'] == ['Álvaro Teste', 'Bruno Teste', 'carla Teste', 'Eva Eventual'], str(uc['alunos']))
    chk('seção aberta continua aberta depois de salvar', uc['aberto'])

    # alterar a faculdade: muda de seção
    novo = pc.evaluate("CA.S.data.access.find(a => a['Login do Portal'] === 'eva.login')._uid")
    pc.click(f'#view [data-act="editAccess"][data-uid="{novo}"]'); pc.wait_for_selector('#xF'); pc.fill('#xF', 'Anhembi Morumbi'); pc.click('#bOk')
    pc.wait_for_function(f"CA.S.data.access.find(a => a._uid === '{novo}').Faculdade === 'Anhembi Morumbi'", timeout=10000); pc.wait_for_timeout(400)
    S = pc.evaluate(SECOES)
    chk('alterou a faculdade: sai de uma seção e entra na outra, em ordem', next(s for s in S if s['nome'] == 'Anhembi Morumbi')['alunos'] == ['carla Teste', 'Eva Eventual'] and 'Eva Eventual' not in next(s for s in S if s['nome'] == 'Unicesumar')['alunos'], str(S))

    # remover: seção vazia some
    pc.evaluate(GRAVAR, [{'type': 'delete', 'dataset': 'access', 'uid': 'acc_tai_7'}]); pc.wait_for_timeout(300)
    chk('removeu o único da seção: seção some', 'Instituição não informada' not in [s['nome'] for s in pc.evaluate(SECOES)])

    # reativar o pausado: a seção dele aparece sozinha
    pc.evaluate(GRAVAR, [rc('TA4', 'Davi Pausado', 'Ativo')]); pc.wait_for_timeout(300)
    chk('mensalista reativado: a seção dele aparece no lugar certo', [s['nome'] for s in pc.evaluate(SECOES)] == ['Anhanguera', 'Anhembi Morumbi', 'Estácio', 'Unicesumar'], str([s['nome'] for s in pc.evaluate(SECOES)]))

    # outro aparelho recebe a mudança sozinho
    cel = abrir(390, True); ver(cel)
    pc.evaluate(GRAVAR, [acc('acc_tai_9', 'TA2', 'Álvaro Teste', 'Uninassau')])
    cel.wait_for_function("[...document.querySelectorAll('#view .acc-insts > details.grp summary .t')].some(t => t.textContent === 'Uninassau')", timeout=70000)
    chk('celular: seção nova aparece sozinha pela sincronização', True)
    cel.click('#view details.grp[data-k="acc:unicesumar"] summary'); cel.wait_for_timeout(300)
    chk('390 px: sem rolagem lateral', cel.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    chk('390 px: botões de copiar/mostrar visíveis', cel.is_visible('#view [data-act="showPw"][data-uid="acc_tai_2"]'))
    cel.screenshot(path='/tmp/acc_inst_390.png'); pc.click('#view details.grp[data-k="acc:estacio"] summary'); pc.wait_for_timeout(200); pc.screenshot(path='/tmp/acc_inst_1440.png', full_page=False)

    # v4.31.1: e-mail longo (como os da Cruzeiro do Sul) não pode gerar rolagem lateral em nenhuma largura;
    # o texto mostrado e o valor copiado continuam iguais ao gravado; login com código HTML não vira HTML
    LONGO = 'aluna.exemplo.sobrenome.comprido@cruzeirodosul.edu.br'
    pc.evaluate(GRAVAR, [acc('acc_tai_l', 'TA1', 'Bruno Teste', 'Cruzeiro do Sul', LONGO, 'Senha#Comprida-2026'),
                         acc('acc_tai_x', 'TA2', 'Álvaro Teste', 'Cruzeiro do Sul', '<img src=x onerror=alert(1)>@x.br', 'abc')])
    for w, mob in ((320, True), (390, True), (768, True), (1024, False), (1440, False)):
        pg = abrir(w, mob); ver(pg)
        pg.evaluate("document.querySelectorAll('#view details.grp').forEach(d => d.open = true); document.querySelectorAll('[data-act=showPw]').forEach(b => b.click())")
        pg.wait_for_timeout(200)
        r = pg.evaluate("""() => ({ rol: [...document.querySelectorAll('#view .acc-insts .tbl-wrap')].filter(t => t.scrollWidth > t.clientWidth + 1).length,
            pag: document.documentElement.scrollWidth - innerWidth,
            fora: [...document.querySelectorAll('#view .acc-tbl td *')].filter(e => { const a = e.getBoundingClientRect(), q = e.closest('details').getBoundingClientRect(); return a.width && (a.right > q.right + .5 || a.left < q.left - .5); }).length,
            cols: [...document.querySelectorAll('#view .acc-tbl thead')].map(h => [...h.querySelectorAll('th')].map(t => Math.round(t.getBoundingClientRect().left)).join(',')) })""")
        chk(f'{w}px: login longo sem rolagem lateral e nada para fora do cartão', r['rol'] == 0 and r['pag'] <= 0 and r['fora'] == 0, str(r))
        if not mob or w >= 761: chk(f'{w}px: colunas alinhadas igual em todas as instituições', len(set(r['cols'])) == 1, str(set(r['cols'])))
        if w == 390:
            chk('texto do login igual ao gravado (quebra só no desenho)', pg.evaluate("document.querySelector('[data-acc=\"acc_tai_l\"] .acc-c .acc-v').textContent") == LONGO)
            chk('botão copiar leva o login original', pg.evaluate("document.querySelector('[data-acc=\"acc_tai_l\"] [aria-label=\"Copiar login\"]').getAttribute('data-v')") == LONGO)
            chk('login com código HTML aparece como texto', pg.evaluate("!document.querySelector('#view img[src=x]') && document.querySelector('[data-acc=\"acc_tai_x\"] .acc-v').textContent.startsWith('<img')"))
        pg.context.close()

    # integridade: registros de acesso intactos (só o que o teste mudou)
    r = pc.evaluate("() => CA.S.data.access.find(a => a._uid === 'acc_tai_2')")
    chk('registro do acesso intacto (faculdade com a grafia original, login, senha, vínculo)', r['Faculdade'] == 'UniCesumar ' and r['Senha do Portal'] == 's3nha-ficticia' and r['_clientId'] == 'TA2')

    # limpeza: tira os dados do teste e repõe os acessos fictícios da base
    lim = [{'type': 'delete', 'dataset': 'access', 'uid': u} for u in pc.evaluate("() => CA.S.data.access.map(a => a._uid)")]
    lim += [{'type': 'delete', 'dataset': ds, 'uid': pre + c} for c in ('TA1', 'TA2', 'TA3', 'TA4', 'TA5') for ds, pre in (('clients', 'clients_tai_'), ('recurringClients', 'rc_tai_'))]
    lim += [{'type': 'upsert', 'dataset': 'access', 'uid': a['_uid'], 'record': a} for a in base_acc]
    pc.evaluate(GRAVAR, lim)
    chk('base de testes restaurada', pc.evaluate("CA.S.data.access.length") == len(base_acc))
    chk('sem erros de JavaScript', not erros, str(erros[:3]))
    b.close()
print(f'{ok} de {ok + falhas} verificações passaram.')
raise SystemExit(1 if falhas else 0)
