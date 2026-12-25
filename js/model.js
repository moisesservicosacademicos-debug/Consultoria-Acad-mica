/* Modelo: leitura e cálculo a partir da base oficial (sem gravar nada) */
'use strict';
(function (CA) {
  var num = CA.num, r2 = CA.r2, normS = CA.normS;
  var memo = null;
  CA.invalidate = function () { memo = null; };

  function arr(d, k) { return Array.isArray(d && d[k]) ? d[k] : []; }

  // O extrato fornece os valores. Os pagamentos vinculados identificam o serviço,
  // inclusive nos registros antigos que só têm o vínculo no lado do pagamento.
  CA.receitaPorTipo = function (M, inicio, fim) {
    var grupos = { mensalidades: 0, tcc: 0, relatorios: 0, atividades: 0, outros: 0 };
    var primeiraData = '', ultimaData = '', total = 0;
    var nomesDeServicos = new Set(M.catalogAll.map(function (c) { return normS(c.nome).trim(); }));
    var mensalidades = new Set(), porUid = new Map(), porLancamento = new Map();
    M.rpay.forEach(function (p) { if (p.fin) mensalidades.add(p.fin); });
    M.spay.forEach(function (p) {
      if (p.uid) porUid.set(p.uid, p);
      if (p.fin) porLancamento.set(p.fin, p);
    });
    M.fin.forEach(function (f) {
      if (!(f.rec > 0) || f.data < inicio || f.data > fim) return;
      var raw = String(f.r['Serviço'] || '').trim();
      var pago = (f.link === 'servicePayments' && porUid.get(f.linkUid)) || (!f.link && porLancamento.get(f.uid));
      if (/consolidad/i.test(raw)) return;
      var grupo;
      if (f.tipo === 'mens' || (!f.link && mensalidades.has(f.uid))) grupo = 'mensalidades';
      else {
        var nome = normS((pago && pago.servico) || raw.replace(/^.*?·\s*SV-\d+\s*·\s*/i, '')).trim();
        if (/consolidad/i.test(nome)) return;
        if (!f.link && !pago && /^(mensalidades?\b|pagamento recorrente\b)/.test(nome)) grupo = 'mensalidades';
        else if (/\btccs?\b|\btrabalho de conclusao de curso\b/.test(nome)) grupo = 'tcc';
        else if (/\brelatorios?\b/.test(nome)) grupo = 'relatorios';
        else if (/\batividades?\b/.test(nome)) grupo = 'atividades';
        else if (!M.naoServico(nome) && !/^(sem tipo|nao informado|receita|pagamento|recebimento)\b/.test(nome) &&
                 (pago || f.link === 'servicePayments' || nomesDeServicos.has(nome))) grupo = 'outros';
        else return;
      }
      var centavos = Math.round(f.rec * 100);
      grupos[grupo] += centavos;
      total += centavos;
      if (!primeiraData || f.data < primeiraData) primeiraData = f.data;
      if (f.data > ultimaData) ultimaData = f.data;
    });
    Object.keys(grupos).forEach(function (k) { grupos[k] /= 100; });
    return { grupos: grupos, total: total / 100, primeiraData: primeiraData, ultimaData: ultimaData };
  };

  /* Taxa de manutenção (recesso acadêmico): 50% da mensalidade contratada, só nos meses marcados no mensalista em
     'Taxas de Manutenção' ({ 'AAAA-MM': {...} }). O 'Valor Mensal' nunca é alterado, e a conta parte sempre dele: por isso
     o mês seguinte volta sozinho ao valor integral e converter vários meses não acumula desconto. */
  CA.TAXA = 'Taxa de manutenção';
  CA.taxaMeses = function (r) { var t = r && r['Taxas de Manutenção']; return t && typeof t === 'object' && !Array.isArray(t) ? t : {}; };
  CA.valorTaxa = function (mensal) { return Math.round(Math.round(num(mensal) * 100) / 2) / 100; };
  CA.valorMes = function (r, comp) { return CA.taxaMeses(r)[comp] ? CA.valorTaxa(r['Valor Mensal']) : num(r['Valor Mensal']); };
  function ehTaxa(r) { return r['Tipo de Cobrança'] === CA.TAXA; }

  CA.M = function () {
    if (memo && memo.hoje === CA.today()) return memo; // recalcula sozinho na virada do dia
    var d = CA.S.data || {}, hoje = CA.today();
    var M = { hoje: hoje };

    /* Clientes */
    M.clients = arr(d, 'clients').map(function (c) {
      return { r: c, uid: c._uid, id: c['ID Cliente'] || c._clientId || '', nome: c.Nome || '(sem nome)', tel: c.WhatsApp || '', tipo: c.Tipo || 'Cliente não recorrente', status: c['Status Cadastro'] || 'Ativo', fac: c.Faculdade || '', key: c._clientKey || '', desde: c['Data Cadastro'] || '' };
    }).sort(function (a, b) { return a.nome.localeCompare(b.nome, 'pt-BR'); });
    M.cById = {}; M.clients.forEach(function (c) { if (c.id) M.cById[c.id] = c; });

    /* Mensalistas */
    M.rpay = arr(d, 'recurringPayments').map(function (p) {
      var comp = CA.normDate(p['Competência']).slice(0, 7);
      return { r: p, uid: p._uid, cid: p._clientId || '', nome: p.Cliente || '', comp: /^\d{4}-\d{2}$/.test(comp) ? comp : '', data: CA.normDate(p['Data Recebimento']), valor: num(p['Valor Recebido']), forma: p['Forma Pagamento'] || '', status: p['Status da Mensalidade'] || p['Tipo de Lançamento'] || '', tipo: p['Tipo de Lançamento'] || '', taxa: ehTaxa(p), fin: p._financeUid || '' };
    }).sort(function (a, b) { return (b.data + b.comp).localeCompare(a.data + a.comp); });
    M.rcl = arr(d, 'recurringClients').map(function (r) {
      var prox = CA.normDate(r['Próximo Vencimento'] || r['Ajuste Próximo Vencimento']);
      var dia = parseInt(r['Dia Vencimento'], 10);
      var st = r.Status || 'Ativo', dias = CA.isISO(prox) ? CA.days(hoje, prox) : null;
      var faixa = st !== 'Ativo' ? (st === 'Pausado' ? 'pausado' : 'inativo') : dias === null ? 'semdata' : dias < 0 ? 'atraso' : dias <= 7 ? 'breve' : 'emdia';
      var cid = r['ID Cliente'] || r._clientId || '';
      var c = M.cById[cid];
      return { r: r, uid: r._uid, cid: cid, nome: r.Cliente || (c && c.nome) || '', tel: r.WhatsApp || (c && c.tel) || '', status: st, valor: num(r['Valor Mensal']), dia: dia >= 1 && dia <= 31 ? dia : null, prox: prox, ult: CA.normDate(r['Último Pagamento']), dias: dias, faixa: faixa, key: r._clientKey || (c && c.key) || '', inicio: CA.normDate(r['Início do Plano']), forma: r['Forma Preferida'] || 'Pix', obs: r['Observações'] || '' };
    }).sort(function (a, b) { return (a.prox || '9999').localeCompare(b.prox || '9999') || a.nome.localeCompare(b.nome, 'pt-BR'); });
    M.rcByCid = {}; M.rcl.forEach(function (x) { if (x.cid) M.rcByCid[x.cid] = x; });
    /* Quanto falta pagar de uma competência: abate pagamentos parciais e adiantamentos.
       Registros antigos sem a marca "parcial" contam como competência quitada (como foram lançados). */
    M.pagosComp = function (cid, comp) { return M.rpay.filter(function (p) { return p.cid === cid && p.comp === comp; }); };
    M.ehTaxa = function (x, comp) { return !!CA.taxaMeses(x.r)[comp]; };
    M.valorComp = function (x, comp) { return CA.valorMes(x.r, comp); };
    M.restanteComp = function (x, comp) {
      var ps = M.pagosComp(x.cid, comp), valor = M.valorComp(x, comp); if (!ps.length) return valor;
      var pago = ps.reduce(function (t, p) { return t + p.valor; }, 0);
      if (pago >= valor - 0.005) return 0;
      return ps.every(function (p) { return /parcial/i.test(p.status); }) ? r2(valor - pago) : 0;
    };
    M.rcl.forEach(function (x) {
      x.compAberta = CA.isISO(x.prox) ? x.prox.slice(0, 7) : '';
      x.valorAberto = M.valorComp(x, x.compAberta); x.taxaAberta = M.ehTaxa(x, x.compAberta);
      var rest = x.compAberta ? M.restanteComp(x, x.compAberta) : x.valor;
      x.cobrar = rest > 0 ? rest : x.valorAberto; x.pagoAberto = r2(x.valorAberto - x.cobrar);
    });

    /* Serviços */
    M.spay = arr(d, 'servicePayments').map(function (p) {
      return { r: p, uid: p._uid, sid: p['ID Serviço'] || '', cid: p._clientId || '', nome: p.Cliente || '', data: CA.normDate(p['Data Recebimento']), valor: num(p['Valor Recebido']), forma: p['Forma Pagamento'] || '', parcela: p['Tipo Parcela'] || '', fin: p._financeUid || '', servico: p['Serviço/Projeto'] || '' };
    }).sort(function (a, b) { return b.data.localeCompare(a.data); });
    M.services = arr(d, 'services').map(function (s) {
      var total = num(s['Valor Total Contratado']), rec = num(s['Total Recebido']);
      var saldoRaw = s['Saldo a Receber'], saldo = saldoRaw === '' || saldoRaw == null ? r2(total - rec) : num(saldoRaw);
      var ent = s['Status Entrega'] || 'Em produção', prazo = CA.normDate(s['Data Entrega Prevista']);
      var vinc = s['Vínculo do projeto'] || (s._serviceClassV438 === 'recurring-extra' ? 'Extra de recorrente' : 'Serviço eventual');
      var done = ent === 'Concluído' || ent === 'Cancelado';
      return { r: s, uid: s._uid, sid: s['ID Serviço'] || '', cid: s._clientId || '', nome: s.Cliente || '', servico: s['Serviço/Projeto'] || 'Serviço', total: total, rec: rec, saldo: Math.max(0, r2(saldo)), ent: ent, fin: s['Status Financeiro'] || '', vinc: vinc, extra: /recorrente/i.test(vinc), prazo: prazo, dc: CA.normDate(s['Data Contratação']), entregue: CA.normDate(s['Data Entrega Real'] || s['Entrega real']), done: done, dias: CA.isISO(prazo) ? CA.days(hoje, prazo) : null, proxPgto: saldo > 0 ? CA.normDate(s['Data Prevista Próx. Pgto']) : '', tel: s.WhatsApp || '' };
    }).sort(function (a, b) { return (b.dc || '').localeCompare(a.dc || '') || b.sid.localeCompare(a.sid); });
    M.svByUid = {}; M.services.forEach(function (s) { M.svByUid[s.uid] = s; });
    M.paysOf = function (s) { return M.spay.filter(function (p) { return p.sid === s.sid && (!s.cid || !p.cid || p.cid === s.cid); }); };

    /* Financeiro (mesma regra do artefato: Receita Recebida e Despesa/Custo por data) */
    M.fin = arr(d, 'financeEntries').map(function (f) {
      var rec = num(f['Receita Recebida']), desp = num(f['Despesa/Custo']), ds = f._linkDs || '', raw = String(f['Serviço'] || '');
      var tipo = desp > 0 && !rec ? 'desp' : ds === 'recurringPayments' ? 'mens' : ds === 'servicePayments' ? (/extra de recorrente/i.test(raw) ? 'extra' : 'event') : (rec > 0 ? 'outro' : 'zero');
      return { r: f, uid: f._uid, data: CA.normDate(f.Data), ym: CA.normDate(f.Data).slice(0, 7), rec: rec, desp: desp, tipo: tipo, desc: (tipo === 'desp' ? raw : CA.nomeCategoria(raw)).replace(/\s*·\s*SV-\d+/g, ''), cliente: f.Cliente || '', forma: f['Forma de Pagamento'] || '', grupo: f['Grupo da Despesa'] || '', link: ds, linkUid: f._linkUid || '', id: f.ID, taxa: ehTaxa(f) };
    }).filter(function (f) { return /^\d{4}-\d{2}$/.test(f.ym); })
      .sort(function (a, b) { return b.data.localeCompare(a.data) || String(b.r._createdAt || '').localeCompare(String(a.r._createdAt || '')); });
    var byM = {};
    M.fin.forEach(function (f) {
      var m = byM[f.ym] || (byM[f.ym] = { ym: f.ym, rec: 0, desp: 0, pl: 0, mens: 0, event: 0, extra: 0, outro: 0, n: 0 });
      m.rec += f.rec; m.desp += f.desp; m.n++;
      if (f.tipo === 'desp' && f.grupo === 'Pró-labore') m.pl += f.desp;
      if (f.tipo in m) m[f.tipo] += f.rec;
    });
    M.months = Object.keys(byM).sort().map(function (k) { var m = byM[k]; m.rec = r2(m.rec); m.desp = r2(m.desp); m.pl = r2(m.pl); m.res = r2(m.rec - m.desp); return m; });
    M.monthOf = function (ym) { return byM[ym] || { ym: ym, rec: 0, desp: 0, pl: 0, res: 0, mens: 0, event: 0, extra: 0, outro: 0, n: 0 }; };
    var acc = { rec: 0, desp: 0, pl: 0 };
    M.fin.forEach(function (f) { if (f.data <= hoje) { acc.rec += f.rec; acc.desp += f.desp; if (f.tipo === 'desp' && f.grupo === 'Pró-labore') acc.pl += f.desp; } });
    M.acc = { rec: r2(acc.rec), desp: r2(acc.desp), pl: r2(acc.pl), res: r2(acc.rec - acc.desp), desde: M.months.length ? M.months[0].ym : hoje.slice(0, 7) };

    /* Prazos e agenda */
    M.deadlines = arr(d, 'deadlines').map(function (x) {
      var pr = CA.normDate(x['Prazo previsto']);
      return { r: x, uid: x._uid, nome: x['Cliente/Aluno'] || '', servico: x['Serviço'] || '', desc: x['Descrição / Etapa'] || '', prazo: pr, status: x.Status || '', link: x._linkDs === 'services' ? x._linkUid : '', open: !/conclu|cancel/i.test(x.Status || ''), dias: CA.isISO(pr) ? CA.days(hoje, pr) : null, cid: x._clientId || '' };
    });
    M.schedules = arr(d, 'schedules').map(function (s) {
      var dt = CA.normDate(s['Data agendada']), st = s['Situação do agendamento'] || s.Status || 'Pendente';
      return { r: s, uid: s._uid, id: s.ID || '', tipo: s.Tipo || '', nome: s['Cliente/Aluno'] || '', desc: s['Descrição'] || '', data: dt, hora: s['Horário'] || '', fac: s.Faculdade || '', status: st, open: !/resolvid|conclu|cancel/i.test(st), dias: CA.isISO(dt) ? CA.days(hoje, dt) : null, cid: s._clientId || '' };
    }).sort(function (a, b) { return (a.data || '9999').localeCompare(b.data || '9999'); });

    /* Fila de prazos: serviços em produção + prazos avulsos abertos */
    var linked = {};
    M.prazos = [];
    M.services.forEach(function (s) {
      if (s.done) return;
      M.prazos.push({ kind: 'sv', s: s, nome: s.nome, titulo: s.servico, prazo: s.prazo, dias: s.dias, saldo: s.saldo, extra: s.extra, sid: s.sid });
      linked[s.uid] = 1;
    });
    M.deadlines.forEach(function (x) {
      if (!x.open || x.link) return; // prazo ligado a serviço: o serviço já aparece (ou foi apagado)
      M.prazos.push({ kind: 'dl', x: x, nome: x.nome, titulo: x.servico || x.desc || 'Prazo', prazo: x.prazo, dias: x.dias, saldo: 0 });
    });
    M.prazos.sort(function (a, b) { return (a.prazo || '9999').localeCompare(b.prazo || '9999'); });

    /* CRM, catálogo e acessos */
    M.crm = arr(d, 'crm').map(function (c) {
      var st = c['Status comercial'] || (c['Etapa do funil'] === 'Fechado' ? 'Convertido/Fechado' : '') || 'Novo contato';
      return { r: c, uid: c._uid, nome: c.Nome || '', tel: c.WhatsApp || '', servico: c['Serviço de interesse'] || '', status: st, nivel: c['Nível de interesse'] || '', valor: num(c['Valor potencial']), follow: CA.normDate(c['Próximo follow-up']), motivo: String(c['Motivo do retorno'] || '').trim(), contato: CA.normDate(c['Data do contato']), origem: c['Origem do contato'] || '', campanha: c._campanhaUid || '', obs: c['Observações'] || '' };
    }).sort(function (a, b) { return (b.contato || '').localeCompare(a.contato || ''); });
    M.catalog = arr(d, 'serviceCatalog').map(function (c) {
      return { r: c, uid: c._uid, id: c['ID Serviço Catálogo'] || '', nome: c['Serviço'] || '', cat: c.Categoria || 'Outros', valor: num(c['Valor Referência']), promo: c['Preço Promocional'] === '' || c['Preço Promocional'] == null ? null : num(c['Preço Promocional']), status: c.Status || 'Ativo', obs: c['Observações'] || '' };
    }).sort(function (a, b) { return a.nome.localeCompare(b.nome, 'pt-BR'); });
    /* O catálogo mostra só serviços prestados. Assinaturas, recargas e demais despesas (nomes já lançados como despesa),
       créditos/adiantamentos e itens arquivados ficam fora, sem apagar nada da base. */
    var despNomes = {}; M.fin.forEach(function (f) { if (f.tipo === 'desp' && f.desc) despNomes[normS(f.desc)] = 1; });
    var naoServ = /^(recarga|recarga telef[oô]nica|gemini( ia)?|chat ?gpt|claude|assinatura .*|servi[cç]o|outros|cr[eé]dito antecipado.*|adiantamento.*|antecipa[cç][aã]o.*)$/i;
    M.naoServico = function (nome) { nome = String(nome || '').trim(); return !nome || naoServ.test(nome) || !!despNomes[normS(nome)]; };
    M.catalogAll = M.catalog;
    M.catalogFora = M.catalog.filter(function (c) { return c.status === 'Arquivado' || M.naoServico(c.nome); });
    M.catalog = M.catalog.filter(function (c) { return M.catalogFora.indexOf(c) < 0; });
    M.access = arr(d, 'access').map(function (a) {
      return { r: a, uid: a._uid, nome: a['Nome do Aluno'] || '', fac: a.Faculdade || '', login: a['Login do Portal'] || '', senha: a['Senha do Portal'] || '', tel: a.WhatsApp || '', cid: a._clientId || '' };
    }).sort(function (a, b) { return a.nome.localeCompare(b.nome, 'pt-BR'); });
    /* v4.29: a seção Acessos de portal mostra só os acessos de quem está ativo. Saem da lista (sem apagar nada) os acessos
       de mensalista arquivado (cadastro "Recorrente arquivado") ou desativado (mensalidade pausada ou cancelada); voltam
       sozinhos quando o cadastro é desarquivado e a mensalidade reativada. Acesso de quem não é mensalista segue visível. */
    var rcSit = {}; // aluno com mais de um registro de mensalidade: basta um ativo para contar como ativo
    M.rcl.forEach(function (x) { if (x.cid) rcSit[x.cid] = rcSit[x.cid] === 'Ativo' || x.status === 'Ativo' ? 'Ativo' : x.status; });
    M.access.forEach(function (a) {
      var c = a.cid ? M.cById[a.cid] : null, st = a.cid ? rcSit[a.cid] : null;
      a.oculto = !!((c && c.tipo === 'Recorrente arquivado') || (st && st !== 'Ativo'));
    });
    M.accessVisiveis = M.access.filter(function (a) { return !a.oculto; });
    M.serviceNames = (function () {
      var set = {};
      M.catalog.forEach(function (c) { if (c.status === 'Ativo' && c.nome) set[c.nome] = 1; });
      M.services.forEach(function (s) { if (s.servico && !M.naoServico(s.servico)) set[s.servico] = 1; });
      return Object.keys(set).sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
    })();

    /* Indicadores do painel */
    var ym = hoje.slice(0, 7);
    M.now = M.monthOf(ym);
    M.prev = M.monthOf(CA.ymAdd(ym, -1));
    M.aReceber = r2(M.services.reduce(function (t, s) { return t + (s.saldo > 0 ? s.saldo : 0); }, 0));
    M.atrasados = M.rcl.filter(function (x) { return x.faixa === 'atraso'; });
    M.ativos = M.rcl.filter(function (x) { return x.status === 'Ativo'; });
    M.mrr = r2(M.ativos.reduce(function (t, x) { return t + x.valor; }, 0));
    M.taxasMes = M.ativos.filter(function (x) { return M.ehTaxa(x, ym); }).length;
    M.previstoMes = r2(M.ativos.reduce(function (t, x) { return t + M.valorComp(x, ym); }, 0));
    M.prazosSemana = M.prazos.filter(function (p) { return p.dias !== null && p.dias <= 7; });

    memo = M;
    return M;
  };

  CA.clientName = function (cid, fallback) { var c = CA.M().cById[cid]; return c ? c.nome : (fallback || cid || ''); };
  CA.normKey = function (s) { return normS(s).replace(/\s+/g, ' ').trim(); };
})(window.CA);
