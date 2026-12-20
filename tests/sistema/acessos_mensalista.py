"""Acessos de portal seguem a situação do mensalista (v4.29), pelos botões reais do sistema:
pausar cobrança, reativar, arquivar e desarquivar o cadastro. Confere que nada é apagado nem alterado no registro do
acesso, que a lista se atualiza sozinha em outro aparelho, que a ficha do aluno e a tela do portal continuam mostrando
o acesso, e que funciona em 390 e 1440 px. Dados fictícios; servidor de testes na porta 8099."""
import json
from playwright.sync_api import sync_playwright

ok = falhas = 0
def chk(nome, cond, extra=''):
    global ok, falhas
    if cond: ok += 1
    else: falhas += 1
    print(('ok   ' if cond else 'FALHA ') + nome, '' if cond else extra)

CID, CID2, CID3 = 'CL-T91', 'CL-T92', 'CL-T93'
A1, A2, A3 = 'access_teste_t91', 'access_teste_t92', 'access_teste_t93'
def cliente(cid, nome, tipo): return {'_uid': 'clients_teste_' + cid, 'ID Cliente': cid, '_clientId': cid, '_clientKey': nome.lower() + '|semfone', 'Nome': nome, 'WhatsApp': '', 'Faculdade': 'Faculdade Fictícia', 'Tipo': tipo, 'Status Cadastro': 'Ativo', 'Data Cadastro': '2026-01-05'}
def mensal(cid, nome, st): return {'_uid': 'recurringClients_teste_' + cid, 'ID Cliente': cid, '_clientId': cid, 'Cliente': nome, 'Plano': 'Mensal', 'Status': st, 'Valor Mensal': '150', 'Dia Vencimento': 10, 'Próximo Vencimento': '2027-01-10', 'Ajuste Próximo Vencimento': '2027-01-10'}
def acesso(uid, cid, nome, fac): return {'_uid': uid, '_clientId': cid, 'Nome do Aluno': nome, 'Faculdade': fac, 'Login do Portal': 'login.' + cid.lower(), 'Senha do Portal': 'senha-ficticia-' + cid[-2:], 'WhatsApp': '', 'Data de Cadastro': '2026-01-05'}

GRAVAR = "async (ops) => { await CA.fresh(); await CA.commit(ops, 'teste'); }"
LINHAS = "() => [...document.querySelectorAll('#view tbody tr')].map(t => t.querySelector('.strong') && t.querySelector('.strong').textContent)"
# conteúdo do registro com as chaves em ordem fixa (o banco devolve o JSON com outra ordem de chaves)
REG = "(u) => { const a = CA.S.data.access.find(a => a._uid === u); return a ? JSON.stringify(Object.keys(a).sort().map(k => [k, a[k]])) : null; }"

with sync_playwright() as p:
    b = p.chromium.launch(); erros = []
    def abrir(**kw):
        c = b.new_context(**kw); pg = c.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.goto('http://127.0.0.1:8099/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
        pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden && document.getElementById('splash').hidden", timeout=20000)
        pg.add_style_tag(content='.nt-alert{display:none!important}')
        return pg
    pc = abrir(viewport={'width': 1440, 'height': 900})
    cel = abrir(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    pc.evaluate(GRAVAR, [
        {'type': 'upsert', 'dataset': 'clients', 'uid': 'clients_teste_' + CID, 'record': cliente(CID, 'Aluna Teste Ativa', 'Cliente recorrente')},
        {'type': 'upsert', 'dataset': 'recurringClients', 'uid': 'recurringClients_teste_' + CID, 'record': mensal(CID, 'Aluna Teste Ativa', 'Ativo')},
        {'type': 'upsert', 'dataset': 'access', 'uid': A1, 'record': acesso(A1, CID, 'Aluna Teste Ativa', 'Faculdade Fictícia')},
        # já arquivada antes da mudança (regra precisa valer para quem já estava assim)
        {'type': 'upsert', 'dataset': 'clients', 'uid': 'clients_teste_' + CID2, 'record': cliente(CID2, 'Aluno Teste Arquivado', 'Recorrente arquivado')},
        {'type': 'upsert', 'dataset': 'recurringClients', 'uid': 'recurringClients_teste_' + CID2, 'record': mensal(CID2, 'Aluno Teste Arquivado', 'Pausado')},
        {'type': 'upsert', 'dataset': 'access', 'uid': A2, 'record': acesso(A2, CID2, 'Aluno Teste Arquivado', 'Faculdade Fictícia')},
        # aluno eventual (não é mensalista): acesso continua aparecendo
        {'type': 'upsert', 'dataset': 'clients', 'uid': 'clients_teste_' + CID3, 'record': cliente(CID3, 'Aluno Teste Eventual', 'Cliente não recorrente')},
        {'type': 'upsert', 'dataset': 'access', 'uid': A3, 'record': acesso(A3, CID3, 'Aluno Teste Eventual', 'Faculdade Fictícia')}])
    orig = {u: pc.evaluate(REG, u) for u in (A1, A2, A3)}
    def credenciais(u): r = dict(json.loads(pc.evaluate(REG, u))); return (r['Login do Portal'], r['Senha do Portal'], r['_clientId'], r['Nome do Aluno'], r['Faculdade'])
    cred0 = {u: credenciais(u) for u in (A1, A2, A3)}

    def lista(pg):
        pg.evaluate("location.hash = '#/clientes/acessos'"); pg.wait_for_timeout(500)
        return pg.evaluate(LINHAS)
    def nota(pg): return pg.evaluate("(document.querySelector('.acc-oc')||{}).textContent || ''")

    L = lista(pc)
    chk('ativa aparece', 'Aluna Teste Ativa' in L)
    chk('já arquivado antes da versão nova não aparece', 'Aluno Teste Arquivado' not in L, str(L))
    chk('aluno eventual (não mensalista) continua aparecendo', 'Aluno Teste Eventual' in L)
    chk('aviso mostra só a contagem dos guardados, sem nome', 'guardado' in nota(pc) and 'Arquivado' not in nota(pc), nota(pc))
    def ocultos(pg): return pg.evaluate("CA.M().access.length - CA.M().accessVisiveis.length")
    n0 = ocultos(pc)
    chk('contagem do aviso = acessos guardados', nota(pc).startswith(str(n0) + ' '), nota(pc))

    def ficha(cid):
        pc.evaluate("(c) => { const e = document.createElement('button'); e.setAttribute('data-cid', c); CA.action('cli', e); }", cid); pc.wait_for_selector('#drawer:not([hidden]) [data-a]', timeout=5000)

    # pausar cobrança pelo botão da ficha
    ficha(CID); pc.click('#drawer [data-a="pause"]'); pc.click('#cfYes')
    pc.wait_for_function(f"CA.S.data.recurringClients.find(r => r._clientId === '{CID}').Status === 'Pausado'", timeout=10000); pc.evaluate("CA.closeLayers()")
    chk('pausou: acesso sai da lista', 'Aluna Teste Ativa' not in lista(pc))
    chk('pausou: registro do acesso intacto', credenciais(A1) == cred0[A1])
    cel.wait_for_function("CA.M().accessVisiveis.every(a => a.cid !== 'CL-T91')", timeout=70000)
    chk('outro aparelho: sumiu sozinho pela sincronização', 'Aluna Teste Ativa' not in lista(cel))
    # a ficha do aluno continua mostrando o acesso (os dados não foram escondidos do sistema, só da seção)
    ficha(CID); chk('ficha do aluno ainda mostra o acesso guardado', 'login.cl-t91' in pc.evaluate("document.getElementById('drawer').innerText")); pc.evaluate("CA.closeLayers()")

    # reativar pelo botão da ficha
    ficha(CID); pc.click('#drawer [data-a="react"]'); pc.wait_for_selector('#rP'); pc.fill('#rP', '2027-02-10'); pc.click('#bOk')
    pc.wait_for_function(f"CA.S.data.recurringClients.find(r => r._clientId === '{CID}').Status === 'Ativo'", timeout=10000); pc.evaluate("CA.closeLayers()")
    chk('reativou: acesso volta à lista', 'Aluna Teste Ativa' in lista(pc))
    cel.wait_for_function("CA.M().accessVisiveis.some(a => a.cid === 'CL-T91')", timeout=70000)
    chk('outro aparelho: voltou sozinho', 'Aluna Teste Ativa' in lista(cel))

    # arquivar pelo formulário de edição do cadastro (Tipo = Recorrente arquivado)
    ficha(CID); pc.click('#drawer [data-a="edit"]'); pc.wait_for_selector('#fTipo'); pc.select_option('#fTipo', 'Recorrente arquivado'); pc.click('#bOk')
    pc.wait_for_function(f"CA.S.data.clients.find(c => c['ID Cliente'] === '{CID}').Tipo === 'Recorrente arquivado'", timeout=10000); pc.evaluate("CA.closeLayers()")
    chk('arquivou: acesso sai da lista', 'Aluna Teste Ativa' not in lista(pc))
    ficha(CID); pc.click('#drawer [data-a="edit"]'); pc.wait_for_selector('#fTipo'); pc.select_option('#fTipo', 'Cliente recorrente'); pc.click('#bOk')
    pc.wait_for_function(f"CA.S.data.clients.find(c => c['ID Cliente'] === '{CID}').Tipo === 'Cliente recorrente'", timeout=10000); pc.evaluate("CA.closeLayers()")
    chk('desarquivou (mensalidade ativa): acesso volta', 'Aluna Teste Ativa' in lista(pc))

    # o arquivado antigo volta quando é desarquivado e reativado
    pc.evaluate(GRAVAR, [{'type': 'upsert', 'dataset': 'clients', 'uid': 'clients_teste_' + CID2, 'record': cliente(CID2, 'Aluno Teste Arquivado', 'Cliente recorrente')},
                         {'type': 'upsert', 'dataset': 'recurringClients', 'uid': 'recurringClients_teste_' + CID2, 'record': mensal(CID2, 'Aluno Teste Arquivado', 'Ativo')}])
    chk('arquivado antigo reativado: acesso volta', 'Aluno Teste Arquivado' in lista(pc))
    chk('contagem do aviso diminui ao reativar', ocultos(pc) == n0 - 1 and (nota(pc) == '' if n0 == 1 else nota(pc).startswith(str(n0 - 1) + ' ')), nota(pc))

    # cancelado também conta como desativado; um registro ativo a mais do mesmo aluno prevalece
    pc.evaluate(GRAVAR, [{'type': 'upsert', 'dataset': 'recurringClients', 'uid': 'recurringClients_teste_' + CID2, 'record': mensal(CID2, 'Aluno Teste Arquivado', 'Cancelado')}])
    chk('mensalidade cancelada: acesso sai', 'Aluno Teste Arquivado' not in lista(pc))
    rc2 = mensal(CID2, 'Aluno Teste Arquivado', 'Ativo'); rc2['_uid'] = 'recurringClients_teste_' + CID2 + '_novo'
    pc.evaluate(GRAVAR, [{'type': 'upsert', 'dataset': 'recurringClients', 'uid': rc2['_uid'], 'record': rc2}])
    chk('novo plano ativo do mesmo aluno: acesso volta', 'Aluno Teste Arquivado' in lista(pc))

    # recursos da seção para os visíveis: mostrar senha e editar continuam funcionando
    pc.evaluate("location.hash = '#/clientes/acessos'"); pc.wait_for_timeout(400)
    # a lista pode recolher linhas em "ver mais"; o clique vai direto no botão da linha
    pc.evaluate(f"document.querySelector('[data-act=\"showPw\"][data-uid=\"{A1}\"]').click()")
    chk('mostrar senha funciona', pc.text_content(f'[data-pw="{A1}"]') == 'senha-ficticia-91')
    pc.evaluate(f"document.querySelector('[data-act=\"editAccess\"][data-uid=\"{A1}\"]').click()"); pc.wait_for_selector('#modal:not([hidden]), #drawer:not([hidden])'); pc.evaluate("CA.closeLayers()")
    chk('editar acesso abre o formulário', True)

    # celular: lista sem corte nem rolagem lateral
    lista(cel); cel.wait_for_timeout(300)
    chk('390 px: sem rolagem lateral', cel.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    cel.screenshot(path='/tmp/acessos_390.png'); pc.screenshot(path='/tmp/acessos_1440.png')

    # nenhum registro de acesso foi alterado por nenhuma dessas ações
    for u in (A1, A2, A3):
        if pc.evaluate(REG, u) != orig[u]: print('  DIF', u, orig[u], '=>', pc.evaluate(REG, u))
    chk('nenhum dado de acesso alterado em todo o teste', all(credenciais(u) == cred0[u] for u in (A1, A2, A3)) and all(pc.evaluate(REG, u) == orig[u] for u in (A1, A2, A3)))

    ops = [{'type': 'delete', 'dataset': ds, 'uid': u} for ds, u in [('access', A1), ('access', A2), ('access', A3), ('clients', 'clients_teste_' + CID), ('clients', 'clients_teste_' + CID2), ('clients', 'clients_teste_' + CID3),
           ('recurringClients', 'recurringClients_teste_' + CID), ('recurringClients', 'recurringClients_teste_' + CID2), ('recurringClients', rc2['_uid'])]]
    pc.evaluate(GRAVAR, ops)
    chk('sem erros de JavaScript', not erros, str(erros[:3]))
    b.close()
print(f'{ok} de {ok + falhas} verificações passaram.')
raise SystemExit(1 if falhas else 0)
