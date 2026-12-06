"""Base fictícia no MESMO formato da base real (estrutura, campos, situações e variações de formato levantadas
na base oficial em 06/12/2026, sem nenhum dado pessoal). Usada para testes de estresse do sistema inteiro.
Uso: python3 tests/sistema/base_ficticia.py > /tmp/base.json"""
import json, random, sys, datetime as dt

random.seed(20261206)
HOJE = dt.date(2026, 12, 6)
def d(x): return x.isoformat()
def dias(n): return HOJE + dt.timedelta(days=n)
def ym_add(y, m, n):
    m += n - 1; return y + m // 12, m % 12 + 1
def comp(y, m): return f'{y:04d}-{m:02d}-01'
FORMAS = ['Pix', 'Pix', 'Pix', 'Dinheiro', 'Transferência']
SERV = ['TCC', 'Artigo científico', 'Relatório de estágio', 'Slides', 'Atividade', 'Portfólio', 'Formatação ABNT', 'Projeto de extensão', 'Mapa mental', 'Resumo expandido']
CAT = ['TCC e artigos', 'Trabalhos acadêmicos', 'Formatação', 'Extensão', 'Provas e atividades', 'Consultoria acadêmica', 'Outros']
FAC = ['Uniasselvi', 'UniCesumar', 'Cruzeiro do Sul Virtual', 'FMU', 'UniDrummond', 'UniDomBosco', 'Anhanguera', 'Estácio']
seq = [0]
def uid(p):
    seq[0] += 1; return f'{p}_{1790000000000 + seq[0] * 7919}'
def fone(i): return f'(11) 9 {8000 + i:04d}-{1000 + i * 7 % 9000:04d}'
def tel(i): return f'119{8000 + i:04d}{1000 + i * 7 % 9000:04d}'
def nome(i): return f'Aluno Fictício {i:02d}'
def chave(i): return f'aluno ficticio {i:02d}|{tel(i)}'
def criador(ts):
    return {'_userCreated': '1', '_createdAt': ts, '_createdBy': 'teste@exemplo.dev', '_createdByEmail': 'teste@exemplo.dev', '_createdByName': 'teste (painel web)', '_createdByRole': 'primary'}

W = {k: [] for k in ['clients', 'recurringClients', 'recurringPayments', 'services', 'servicePayments', 'financeEntries', 'deadlines', 'schedules', 'crm', 'serviceCatalog', 'access', 'portals', 'whatsappManualHistory']}
W.update({'meta': {}, 'settings': {}, 'messageSettings': {}, 'audit': {}, 'verifier': {}})

def fin(data, rec=0, desp=0, cliente='', servico='', link='', link_uid='', grupo='', status='Recebido', forma='Pix', textual=False):
    u = uid('financeEntries')
    r = {'_uid': u, 'ID': f'FIN-{len(W["financeEntries"]) + 1:04d}', 'Data': data, 'Cliente': cliente, 'Serviço': servico, 'Status': status, 'Forma de Pagamento': forma,
         'Receita Recebida': (f'{rec:.2f}' if textual and rec else rec), 'Despesa/Custo': desp, 'Tipo de pagador': random.choice(['', 'Pessoa física'])}
    if link: r['_linkDs'], r['_linkUid'] = link, link_uid
    if grupo is not None and desp: r['Grupo da Despesa'] = grupo
    r.update(criador(data + 'T12:00:00.000Z'))
    W['financeEntries'].append(r); return u

# catálogo (Valor Referência às vezes vazio ou texto, como na base real)
for i, s in enumerate(SERV + ['Prova online', 'Laboratório virtual', 'Revisão de texto', 'Plano de aula', 'Fichamento', 'Resenha', 'Estudo de caso', 'Apresentação oral', 'Questionário', 'Pesquisa de campo', 'Recarga']):
    W['serviceCatalog'].append({'_uid': uid('serviceCatalog'), 'ID Serviço Catálogo': f'CAT-{i + 1:03d}', 'Serviço': s, 'Categoria': CAT[i % len(CAT)],
        'Valor Referência': random.choice(['', '', '', 350, '120', '90']), 'Preço Promocional': random.choice(['', '', '', '80', '150']), 'Status': 'Ativo'})

# clientes
for i in range(1, 49):
    tipo = 'Cliente recorrente' if i <= 16 else random.choice(['Cliente não recorrente'] * 4 + ['Contato comercial', 'Recorrente arquivado'])
    c = {'_uid': uid('clients'), 'ID Cliente': f'CR-{i:03d}' if i % 9 else f'CL-{i:03d}', 'Nome': nome(i), 'WhatsApp': fone(i), 'Tipo': tipo,
         'Status Cadastro': 'Arquivado' if tipo == 'Recorrente arquivado' else 'Ativo', 'Faculdade': FAC[i % len(FAC)], 'Data Cadastro': d(dt.date(2024, 6, 1) + dt.timedelta(days=i * 17)),
         '_clientKey': chave(i), 'Observações': random.choice(['', '', 'Prefere contato à noite.'])}
    c.update(criador(c['Data Cadastro'] + 'T10:00:00.000Z')); W['clients'].append(c)
CID = {i: W['clients'][i - 1]['ID Cliente'] for i in range(1, 49)}

# mensalistas e mensalidades (normais, parciais, antecipadas, dispensadas)
for i in range(1, 17):
    st = 'Ativo' if i <= 12 else ('Pausado' if i <= 14 else 'Cancelado')
    valor = random.choice([80, 100, 110, 100]); dia = random.choice([3, 6, 10, 15, 27, 31])
    rcu = uid('recurringClients')
    pagos = []
    y, m = 2026, 3
    while (y, m) <= (2026, 11):
        if st != 'Ativo' and (y, m) > (2026, 8): break
        venc = dt.date(y, m, min(dia, [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]))
        pago_em = venc + dt.timedelta(days=random.choice([-5, 0, 0, 2, 9]))
        if pago_em > HOJE: break
        tipo, statusm = 'Pagamento mensal', 'Mensalidade quitada'
        partes = [valor]
        if random.random() < .12: partes = [valor / 2, valor / 2]          # pago em duas metades
        if random.random() < .06: tipo, partes = 'Mensalidade dispensada', [0]
        for k, v in enumerate(partes):
            pu = uid('recurringPayments')
            r = {'_uid': pu, '_clientId': CID[i], 'Cliente': nome(i), 'Competência': comp(y, m), 'Data Recebimento': d(pago_em if k == 0 else min(HOJE, pago_em + dt.timedelta(days=12))) if v or tipo != 'Mensalidade dispensada' else '',
                 'Valor Recebido': v, 'Forma Pagamento': random.choice(['Pix', '']), 'Status da Mensalidade': statusm if len(partes) == 1 else 'Mensalidade antecipada quitada' if k == 0 else statusm,
                 'Tipo de Lançamento': tipo, 'Valor Mensal Previsto': valor, 'Data Prevista Próx. Pgto': d(venc + dt.timedelta(days=30)), 'Status Próximo': random.choice(['Em dia', None])}
            if v > 0:
                fu = fin(r['Data Recebimento'], rec=v, cliente=nome(i), servico='Mensalidade · ' + r['Competência'][:7], link='recurringPayments', link_uid=pu)
                r['_financeUid'] = fu
            r.update(criador(r['Data Recebimento'] or comp(y, m))); W['recurringPayments'].append(r)
        pagos.append((y, m)); y, m = ym_add(y, m, 1)
    ultimo = pagos[-1] if pagos else (2026, 2)
    py, pm = ym_add(*ultimo, 1)
    if i == 3: py, pm = 2026, 11   # um mensalista em atraso
    prox = d(dt.date(py, pm, min(dia, 28)))
    W['recurringClients'].append({'_uid': rcu, 'ID Cliente': CID[i], 'Cliente': nome(i), 'WhatsApp': fone(i), 'Status': st, 'Valor Mensal': random.choice([valor, str(valor)]),
        'Dia Vencimento': dia if i != 15 else '', 'Próximo Vencimento': prox if st == 'Ativo' else '', 'Ajuste Próximo Vencimento': prox if i % 4 else '',
        'Último Pagamento': d(dt.date(*ultimo, 1) + dt.timedelta(days=dia - 1 if dia < 28 else 0)) if pagos else '', 'Início do Plano': '' if i % 3 else '2026-03-01',
        'Forma Preferida': 'Pix', '_clientKey': chave(i), 'Observações': ''})
# fechamentos consolidados importados (cliente "consolidado" que não existe em clientes, como na base real)
for k, mm in enumerate(range(1, 7)):
    W['recurringPayments'].append({'_uid': f'recurringPayments_{k + 1}', '_clientId': 'CR-900', 'Cliente': 'Consolidado', 'Competência': comp(2026, mm), 'Data Recebimento': d(dt.date(2026, mm, 28)), 'Valor Recebido': random.choice([590, 3300, 2710])})
    fin(d(dt.date(2026, mm, 28)), rec=random.choice([590, 3300, 2710]), cliente='', servico='Receita consolidada do mês', status='Consolidado')
W['recurringClients'].append({'_uid': uid('recurringClients'), 'ID Cliente': 'CR-900', 'Cliente': 'ADM', 'Status': 'Cancelado', 'Valor Mensal': '', 'Dia Vencimento': ''})

# serviços com pagamentos (entrada, saldo final, pagamento único), prazos ligados
for i in range(1, 57):
    ci = random.randint(1, 48); s = random.choice(SERV); total = random.choice([60, 90, 120, 250, 350, 450, 900, 1200])
    dc = HOJE - dt.timedelta(days=random.randint(3, 540)); prazo = dc + dt.timedelta(days=random.randint(5, 60))
    done = prazo < HOJE - dt.timedelta(days=2) or random.random() < .3
    extra = ci <= 16 and random.random() < .3
    su = uid('services'); sid = f'SV-{i:03d}'
    pays = []
    if done or random.random() < .5:
        if random.random() < .6: pays = [total]
        else: pays = [round(total / 2, 2), round(total - total / 2, 2)] if done else [round(total / 2, 2)]
    rec = 0
    for k, v in enumerate(pays):
        pu = uid('servicePayments'); data = d(min(HOJE, dc + dt.timedelta(days=k * 15)))
        fu = fin(data, rec=v, cliente=nome(ci), servico=f'{s} · {sid}' + (' · Extra de recorrente' if extra else ''), link='servicePayments', link_uid=pu, textual=random.random() < .05)
        W['servicePayments'].append({'_uid': pu, 'ID Serviço': sid, '_clientId': CID[ci], 'Cliente': nome(ci), 'Serviço/Projeto': s, 'Data Recebimento': data, 'Valor Recebido': v,
            'Forma Pagamento': random.choice(['Pix', '']), 'Tipo Parcela': 'Pagamento único' if len(pays) == 1 and v == total else ('Entrada' if k == 0 else 'Saldo final'),
            '_financeUid': fu, '_serviceClassV438': 'recurring-extra' if extra else 'eventual', 'Tipo de pagador': 'Pessoa física'})
        rec += v
    saldo = round(total - rec, 2)
    r = {'_uid': su, 'ID Serviço': sid, '_clientId': CID[ci], 'Cliente': nome(ci), 'Serviço/Projeto': s, 'WhatsApp': fone(ci), 'Valor Total Contratado': str(total), 'Total Recebido': rec,
         'Saldo a Receber': saldo, 'Status Financeiro': 'Quitado' if saldo <= 0 else 'Parcialmente recebido' if rec else 'Pendente', 'Status Entrega': 'Concluído' if done else 'Em produção',
         'Vínculo do projeto': 'Extra de recorrente' if extra else 'Serviço eventual', '_serviceClassV438': 'recurring-extra' if extra else 'eventual',
         'Data Contratação': d(dc) if i != 7 else '', 'Data Entrega Prevista': d(prazo), 'Data Prevista Próx. Pgto': '' if saldo <= 0 else d(prazo), 'Observações': ''}
    if done: r['Data Entrega Real'] = r['Entrega real'] = d(min(HOJE, prazo + dt.timedelta(days=random.choice([-2, 0, 1, 4]))))
    r.update(criador(d(dc) + 'T09:00:00.000Z')); W['services'].append(r)
    W['deadlines'].append({'_uid': uid('deadlines'), 'Cliente/Aluno': nome(ci), 'Serviço': s, 'Descrição / Etapa': 'Entrega final', 'Prazo previsto': d(prazo), 'Status': 'Concluído' if done else 'Em andamento',
        'Entrega real': r.get('Data Entrega Real', ''), '_linkDs': 'services', '_linkUid': su, '_clientId': CID[ci]})
# prazos avulsos
for i in range(2):
    W['deadlines'].append({'_uid': uid('deadlines'), 'Cliente/Aluno': nome(40 + i), 'Serviço': 'Prova', 'Descrição / Etapa': 'Prova presencial', 'Prazo previsto': d(dias(i * 3 - 1)), 'Status': 'Em andamento', 'Entrega real': ''})

# despesas (grupo vazio, ausente ou preenchido; valores às vezes texto)
for k in range(40):
    data = d(HOJE - dt.timedelta(days=random.randint(0, 300)))
    fin(data, desp=random.choice([20, 99.9, 110, '35']), servico=random.choice(['ChatGPT', 'Claude', 'Recarga', 'Gemini IA', 'Material']), grupo=random.choice(['', None, 'Ferramentas e sistemas', 'Operacional']), status='Pago')

# agendamentos (inclui datas dia-mês-ano), CRM (follow-up vazio), acessos
for i in range(7):
    dt_ = dias(random.randint(-20, 15)); txt = d(dt_) if i % 3 else dt_.strftime('%d-%m-%Y')
    W['schedules'].append({'_uid': uid('schedules'), 'ID': f'AG-{i + 1:03d}', 'Tipo': random.choice(['Prova', 'Trabalho']), 'Cliente/Aluno': nome(20 + i), 'Descrição': 'Avaliação', 'Data agendada': txt,
        'Horário': '19:00', 'Faculdade': FAC[i % 8], 'Situação do agendamento': 'Resolvido' if i < 4 else 'Pendente', 'Status': 'Resolvido' if i < 4 else 'Pendente', '_clientId': CID[20 + i]})
for i in range(26):
    W['crm'].append({'_uid': uid('crm'), 'Nome': nome(30 + i % 18), 'WhatsApp': fone(30 + i % 18), 'Serviço de interesse': random.choice(SERV), 'Status comercial': random.choice(['Convertido/Fechado'] * 4 + ['Aguardando retorno', 'Em negociação', '']),
        'Etapa do funil': 'Fechado', 'Nível de interesse': random.choice(['Morno', 'Quente', 'Muito quente']), 'Valor potencial': random.choice(['150', '90', '450']),
        'Data do contato': d(HOJE - dt.timedelta(days=random.randint(1, 200))), 'Próximo follow-up': random.choice(['', '', '', d(dias(random.randint(-5, 10)))]), 'Observações': ''})
for i in range(14):
    W['access'].append({'_uid': uid('access'), 'Nome do Aluno': nome(i + 1), 'Faculdade': FAC[i % 8], 'Login do Portal': f'login{i:02d}', 'Senha do Portal': 'senha-ficticia', 'WhatsApp': fone(i + 1), '_clientId': CID[i + 1]})

# portais (recesso, eventos e histórico de conferências)
for i in range(13):
    ult = HOJE - dt.timedelta(days=random.randint(0, 20)); prox = ult + dt.timedelta(days=random.choice([3, 7, 14]))
    p = {'_uid': f'portal_pt_{i}_{seq[0]}a', '_clientId': CID[i + 1], '_clientKey': chave(i + 1), 'Cliente/Aluno': nome(i + 1), 'WhatsApp': fone(i + 1), 'Instituição': FAC[i % 8], 'Curso': random.choice(['Pedagogia', 'Nutrição', 'Direito', 'Serviço Social']),
         'Endereço do portal': f'https://portal{i}.exemplo.dev/aluno/', 'Matrícula': '', 'Antecedência do aviso': 2, 'Status do acompanhamento': 'Ativo',
         'Situação constatada': random.choice(['em_dia', 'pendencias', 'em_dia']), 'Última conferência': ult.isoformat() + 'T10:30', 'Próxima conferência': d(prox),
         'Recesso': {'inicio': d(dias(-10)), 'fim': d(dias(20)), 'retorno': d(dias(21))} if i < 3 else None,
         'Eventos': [] if i % 4 else [{'id': f'ev_{i}a', 'tipo': 'atividade', 'descricao': 'Atividade avaliativa', 'disciplina': '', 'inicio': d(dias(-3)), 'fim': d(dias(4)), 'prova': '', 'obs': '', 'status': 'aberta', 'criado': '2026-12-01T10:00:00.000Z', 'atualizado': '2026-12-01T10:00:00.000Z'}],
         'Histórico': [{'id': f'h_{i}a{k}', 'em': (ult - dt.timedelta(days=7 * k)).isoformat() + 'T10:30', 'por': 'teste@exemplo.dev', 'tipo': 'conferencia', 'situacao': 'em_dia', 'resumo': 'Sem pendências.', 'obs': '', 'novos': [], 'alterados': [], 'encerrado': '', 'antecipada': False, 'proxima': d(prox)} for k in range(1 + i % 3)]}
    p.update(criador('2026-11-25T10:00:00.000Z')); W['portals'].append(p)
W['whatsappManualHistory'].append({'_uid': uid('whatsappManualHistory'), 'Cliente': nome(1), 'message': 'Mensagem de teste'})

json.dump(W, sys.stdout, ensure_ascii=False)
