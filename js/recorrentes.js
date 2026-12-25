/* Despesas recorrentes (Financeiro): cadastro das despesas que o banco lança sozinho no vencimento.
   Quem lança é a rotina private.lancar_despesas_recorrentes, no Supabase, com o aplicativo aberto ou fechado. Esta tela só cadastra,
   mostra a situação e desfaz ou confere cada lançamento. Conjunto da base: "recurringExpenses".
   O lançamento automático entra no resultado do mês como qualquer despesa, mas fica marcado como automático: ele registra o
   vencimento, não prova que o dinheiro saiu do banco. "Conferir pagamento" é o que registra essa confirmação. */
'use strict';
(function (CA) {
  var esc = CA.esc, brl = CA.brl, dbr = CA.dbr, ic = CA.icon, DS = 'recurringExpenses';
  var fin = CA.AREAS.filter(function (a) { return a.id === 'financeiro'; })[0];
  if (fin && !fin.subs.some(function (s) { return s[0] === 'recorrentes'; })) fin.subs.splice(fin.subs.map(function (s) { return s[0]; }).indexOf('despesas') + 1, 0, ['recorrentes', 'Despesas recorrentes']);

  var SIT = { ativa: ['Ativa', 'in'], suspensa: ['Suspensa', 'warn'], cancelada: ['Cancelada', 'mute'] };
  var nk = function (t) { return CA.normS(t).replace(/[^a-z0-9]+/g, ' ').trim(); };
  function arr(d, k) { return d && Array.isArray(d[k]) ? d[k] : []; }
  function uidLanc(r, ym) { return 'financeEntries_rec_' + r._uid + '_' + ym.replace('-', ''); }
  function ehAuto(f) { return !!f && f._autoRecorrente === '1'; }
  CA.despAuto = ehAuto;
  CA.seloAuto = function (f) { return !ehAuto(f) ? '' : ' · ' + (f['Pagamento conferido em'] ? 'automática, pagamento conferido' : 'automática, pagamento a conferir'); };

  /* Situação de uma competência: lancada | manual | desfeita | '' (as mesmas regras da rotina do banco) */
  function situacao(d, r, ym) {
    var u = uidLanc(r, ym), nome = nk(r.nome), man = null, aut = null;
    arr(d, 'financeEntries').forEach(function (f) { if (f._uid === u) aut = f; else if (CA.normDate(f.Data).slice(0, 7) === ym && !f._linkDs && CA.num(f['Despesa/Custo']) > 0 && nk(f['Serviço']) === nome) man = f; });
    if (aut) return { t: 'lancada', f: aut };
    var m = d && d.meta || {}, k = 'financeEntries:' + u;
    if ((m.deletedRecordsV496 || {})[k] || (m.deletedRecordsV470 || {})[k]) return { t: 'desfeita' };
    return man ? { t: 'manual', f: man } : { t: '' };
  }
  function desde(r) { var a = CA.normDate(r.inicio), b = CA.normDate(r.retomada); return CA.isISO(b) && b > a ? b : a; }
  /* próximo vencimento a lançar e, se houver, vencimento já passado que a rotina ainda não lançou */
  function agenda(d, r) {
    var o = { prox: '', atras: '' }, ini = desde(r), h = CA.today(); if (r.situacao !== 'ativa' || !CA.isISO(ini)) return o;
    var ym = ini.slice(0, 7), min = CA.ymAdd(h.slice(0, 7), -11); if (ym < min) ym = min;
    for (var i = 0; i < 40; i++, ym = CA.ymAdd(ym, 1)) {
      var v = CA.dueIn(ym, +r.dia); if (v < ini) continue; if (CA.isISO(r.fim) && v > r.fim) break;
      if (situacao(d, r, ym).t) continue;
      if (v < h) { o.atras = o.atras || v; continue; } o.prox = v; break;
    }
    return o;
  }

  CA.VIEWS['financeiro/recorrentes'] = function () {
    var d = CA.S.data, V = CA.views, L = arr(d, DS).filter(function (r) { return r && r._uid; }).map(function (r) { return { r: r, a: agenda(d, r) }; });
    var ord = { ativa: 0, suspensa: 1, cancelada: 2 }; L.sort(function (a, b) { return (ord[a.r.situacao] - ord[b.r.situacao]) || (a.a.prox || '9').localeCompare(b.a.prox || '9') || a.r.nome.localeCompare(b.r.nome, 'pt-BR'); });
    var at = L.filter(function (x) { return x.r.situacao === 'ativa'; }), tot = at.reduce(function (t, x) { return t + CA.num(x.r.valor); }, 0), px = at.filter(function (x) { return x.a.prox; })[0];
    var auto = arr(d, 'financeEntries').filter(ehAuto).sort(function (a, b) { return a.Data < b.Data ? 1 : -1; }), conf = auto.filter(function (f) { return !f['Pagamento conferido em']; });
    var out = '<div class="page-head"><div><h1>Despesas recorrentes</h1><p>Lançadas sozinhas no vencimento, pelo horário de Brasília, mesmo com o aplicativo fechado.</p></div><div class="page-actions"><button type="button" class="btn primary" data-act="recNova">' + ic('plus') + 'Nova recorrência</button></div></div>';
    if (!L.length) return out + '<div class="panel">' + V.empty('Nenhuma despesa recorrente', 'Cadastre assinaturas e contas fixas para não precisar lançar todo mês.') + '</div>';
    var k = function (lb, vl, ft, c) { return '<div class="fn-k' + (c ? ' ' + c : '') + '"><span>' + lb + '</span><b class="num">' + vl + '</b><small>' + ft + '</small></div>'; };
    out += '<div class="fn-ks es-k3">' + k('Compromisso mensal', '<span class="pv">' + brl(tot) + '</span>', at.length + (at.length === 1 ? ' recorrência ativa' : ' recorrências ativas'))
      + k('Próximo lançamento', px ? CA.dshort(px.a.prox) : '—', px ? esc(px.r.nome) + ' · <span class="pv">' + brl(px.r.valor) + '</span>' : 'nada programado')
      + k('Pagamentos a conferir', String(conf.length), conf.length ? 'lançados, sem confirmação no banco' : 'nenhum pendente', conf.length ? 'out' : '') + '</div>';
    out += '<div class="es-cards">' + L.map(function (x) {
      var r = x.r, s = SIT[r.situacao] || SIT.cancelada, b = function (l, a, i, c) { return V.lbtn(ic(i) + l, a, ' data-uid="' + esc(r._uid) + '"', c); };
      return '<section class="panel es-rec"><div class="es-h"><h2>' + esc(r.nome) + '</h2><span class="chip ' + s[1] + '">' + s[0] + '</span></div>'
        + '<b class="es-v num pv">' + brl(r.valor) + '</b><p class="es-s">Todo dia ' + esc(r.dia) + ' · ' + esc(r.grupo || 'Sem grupo') + ' · ' + esc(r.forma || '') + '</p>'
        + '<p class="es-s">' + (r.situacao === 'ativa' ? (x.a.prox ? 'Próximo lançamento em <b>' + dbr(x.a.prox) + '</b>' : 'Sem próximos lançamentos') + (CA.isISO(r.fim) ? ', até ' + dbr(r.fim) : '') : r.situacao === 'suspensa' ? 'Suspensa' + (r.suspensaEm ? ' em ' + dbr(r.suspensaEm) : '') + '. Nada é lançado até reativar.' : 'Cancelada' + (r.canceladaEm ? ' em ' + dbr(r.canceladaEm) : '') + '. O que já foi lançado continua no financeiro.') + '</p>'
        + (x.a.atras ? '<p class="note">O vencimento de ' + dbr(x.a.atras) + ' ainda não foi lançado. A rotina tenta de novo a cada 6 horas; se continuar assim amanhã, lance à mão.</p>' : '')
        + '<div class="es-ac">' + (r.situacao === 'ativa' ? b('Editar', 'recEditar', 'edit') + b('Suspender', 'recSuspender', 'pause') + b('Cancelar', 'recCancelar', 'x', 'danger') : r.situacao === 'suspensa' ? b('Reativar', 'recReativar', 'play') + b('Editar', 'recEditar', 'edit') + b('Cancelar', 'recCancelar', 'x', 'danger') : b('Reativar', 'recReativar', 'play')) + '</div></section>';
    }).join('') + '</div>';
    out += '<div class="groups es-gap"><details class="grp" data-k="rec-lanc"' + (conf.length ? ' open' : '') + '><summary><span class="tone out"></span>' + ic('chev').replace('<svg', '<svg class="chev"') + '<span class="t">Lançamentos automáticos<small>Desfazer um deles não cancela os próximos</small></span><span class="count">' + auto.length + '</span></summary>'
      + (auto.length ? '<div class="tbl-wrap"><table class="tbl stack"><thead><tr><th>Vencimento</th><th>Despesa</th><th>Situação</th><th class="r">Valor</th><th></th></tr></thead><tbody>' + auto.slice(0, 60).map(function (f) {
        var c = f['Pagamento conferido em'], u = ' data-uid="' + esc(f._uid) + '"';
        return '<tr><td class="num">' + dbr(f.Data) + '</td><td><span class="strong">' + esc(f['Serviço']) + '</span></td><td>' + (c ? '<span class="chip in">Pagamento conferido em ' + dbr(c) + '</span>' : '<span class="chip warn">Automático, a conferir</span>') + '</td><td class="r num strong out">− <span class="pv">' + brl(CA.num(f['Despesa/Custo'])) + '</span></td><td class="act tx">' + V.lbtn(ic(c ? 'undo' : 'check') + (c ? 'Tirar conferência' : 'Conferir pagamento'), 'recConferir', u) + V.lbtn(ic('undo') + 'Desfazer', 'undoDesp', u, 'danger') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : V.empty('Nenhum lançamento automático ainda', px ? 'O primeiro será em ' + dbr(px.a.prox) + '.' : '')) + '</details></div>';
    return out;
  };

  /* ---------- Gravação ---------- */
  var ERR = '<p class="form-err" role="alert" hidden></p>', falha = function (m) { throw new Error(m); };
  function achar(d, uid) { var r = arr(d, DS).filter(function (x) { return x._uid === uid; })[0]; return r ? JSON.parse(JSON.stringify(r)) : null; }
  function anotar(r, o) { r.historico = (Array.isArray(r.historico) ? r.historico : []).concat([Object.assign({ em: CA.ts() }, o)]).slice(-40); }
  async function mudar(uid, lido, fn, rot, msg) { // lido: quando o registro foi visto na tela; se outro aparelho mudou depois, não sobrepõe
    var d = await CA.fresh(), r = achar(d, uid); if (!r) falha('Esta recorrência não existe mais na base.');
    if (lido != null && String(r._editedAt || '') !== lido) falha('Esta recorrência foi alterada em outro aparelho. Feche e abra de novo para ver os dados atuais.');
    fn(r, d); Object.assign(r, CA.editor(CA.ts()));
    await CA.commit([{ type: 'upsert', dataset: DS, uid: uid, record: r }], rot, msg);
  }
  function form(uid) {
    var r = uid ? achar(CA.S.data, uid) : null, lido = r ? String(r._editedAt || '') : null, h = CA.today();
    var F = function (id, l, i, c, x) { return '<div class="field ' + (c || '') + '"><label for="' + id + '">' + l + '</label>' + i + (x ? '<small>' + x + '</small>' : '') + '</div>'; }, O = function (l, s) { return l.map(function (v) { return '<option' + (v === s ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join(''); };
    CA.modal({
      title: r ? 'Editar recorrência' : 'Nova despesa recorrente', sub: r ? r.nome + '. As mudanças valem para os próximos lançamentos.' : 'O sistema lança sozinho no dia do vencimento.',
      body: '<div class="form-grid">' + F('rcNm', 'Despesa', '<input id="rcNm" type="text" maxlength="60" autocomplete="off" value="' + esc(r ? r.nome : '') + '" placeholder="Ex.: assinatura de software">', 'full', 'Use o mesmo nome de quando lança à mão: é assim que o sistema evita repetir.')
        + F('rcVl', 'Valor', '<input id="rcVl" type="text" inputmode="decimal" placeholder="0,00" value="' + (r ? esc(CA.num(r.valor).toFixed(2).replace('.', ',')) : '') + '">') + F('rcDi', 'Dia do vencimento', '<input id="rcDi" type="number" min="1" max="31" inputmode="numeric" value="' + esc(r ? r.dia : '') + '">')
        + F('rcIn', 'Começa em', '<input id="rcIn" type="date" value="' + esc(r ? r.inicio : h) + '">') + F('rcFi', 'Termina em (opcional)', '<input id="rcFi" type="date" value="' + esc(r && r.fim || '') + '">')
        + F('rcGr', 'Grupo', '<select id="rcGr">' + O(CA.GRUPOS, r ? r.grupo : 'Ferramentas e sistemas') + '</select>') + F('rcFo', 'Forma', '<select id="rcFo">' + O(CA.FORMAS, r ? r.forma : 'Pix') + '</select>')
        + '<p class="full es-s" id="rcPv" aria-live="polite"></p></div>' + ERR,
      foot: [{ label: 'Cancelar', id: 'bNo' }, { label: r ? 'Salvar' : 'Cadastrar', cls: 'primary', id: 'bOk' }],
      mount: function (m) {
        var v = function (i) { return m.querySelector('#' + i).value.trim(); }, b = m.querySelector('#bOk'), aviso = '';
        var ler = function () { return { nome: v('rcNm').replace(/\s+/g, ' '), valor: CA.numOrNaN(v('rcVl')), dia: +v('rcDi'), inicio: v('rcIn'), fim: v('rcFi'), grupo: v('rcGr'), forma: v('rcFo') }; };
        var previa = function () {
          var x = ler(), p = m.querySelector('#rcPv'); aviso = '';
          if (!x.nome || !(x.dia >= 1 && x.dia <= 31) || !CA.isISO(x.inicio)) { p.textContent = ''; return; }
          var a = agenda(CA.S.data, Object.assign({ _uid: r ? r._uid : '_novo', situacao: 'ativa', retomada: r && r.retomada }, x));
          if (a.atras) aviso = 'Há vencimento desde ' + dbr(a.atras) + ' ainda sem lançamento: ele e os seguintes até hoje entram na próxima execução da rotina. Se não quiser isso, mude o início.';
          p.innerHTML = (a.prox ? 'Próximo lançamento: <b>' + dbr(a.prox) + '</b>. ' : '') + esc(aviso) + (x.dia > 28 ? ' Em mês mais curto, lança no último dia.' : '');
        };
        var fg = m.querySelector('.form-grid'); fg.addEventListener('input', previa); fg.addEventListener('change', previa); previa();
        m.querySelector('#bNo').onclick = CA.closeModal;
        b.onclick = function () { CA.run(b, m.querySelector('.form-err'), async function () {
          var x = ler(); if (x.nome.length < 2) falha('Informe a despesa.'); if (!(x.valor > 0)) falha('Informe o valor.'); if (!(x.dia >= 1 && x.dia <= 31 && x.dia % 1 === 0)) falha('O dia do vencimento vai de 1 a 31.');
          if (!CA.isISO(x.inicio)) falha('Informe quando começa.'); if (x.fim && x.fim < x.inicio) falha('A data final é anterior ao início.');
          var igual = function (d) { if (arr(d, DS).some(function (q) { return q._uid !== uid && q.situacao !== 'cancelada' && nk(q.nome) === nk(x.nome); })) falha('Já existe uma recorrência com esse nome. Edite a que existe ou use outro nome.'); };
          if (r) await mudar(uid, lido, function (g, d) { igual(d); var de = { valor: g.valor, dia: g.dia }; Object.assign(g, x); if (de.valor !== x.valor || de.dia !== x.dia) anotar(g, { acao: 'editada', de: de, para: { valor: x.valor, dia: x.dia } }); }, 'recorrencia', 'Recorrência atualizada.');
          else { var d = await CA.fresh(); igual(d); var ts = CA.ts(), n = Object.assign({ _uid: 'rec_' + CA.slug(x.nome) + '_' + CA.rnd(5), situacao: 'ativa', historico: [], _createdAt: ts, _editedAt: ts }, x, CA.creator()); await CA.commit([{ type: 'upsert', dataset: DS, uid: n._uid, record: n }], 'recorrencia', 'Recorrência cadastrada.'); }
          CA.closeLayers();
        }); };
      }
    });
  }
  async function trocar(uid, para) {
    var r = achar(CA.S.data, uid); if (!r) return CA.toast('Recorrência não encontrada.', true);
    var T = { suspensa: ['Suspender recorrência', '<b>' + esc(r.nome) + '</b> deixa de ser lançada até você reativar. Os meses suspensos não são cobrados depois.', 'Suspender'], cancelada: ['Cancelar recorrência', '<b>' + esc(r.nome) + '</b> não será mais lançada. As despesas já lançadas continuam no financeiro.', 'Cancelar recorrência', true], ativa: ['Reativar recorrência', '<b>' + esc(r.nome) + '</b> volta a ser lançada nos vencimentos a partir de hoje.', 'Reativar'] }[para];
    if (!(await CA.confirm(T[0], T[1], T[2], T[3]))) return;
    try { await mudar(uid, String(r._editedAt || ''), function (g) { var h = CA.today(); g.situacao = para; if (para === 'ativa') g.retomada = h; else g[para + 'Em'] = h; anotar(g, { acao: para }); }, 'recorrencia-' + para, para === 'ativa' ? 'Recorrência reativada.' : para === 'suspensa' ? 'Recorrência suspensa.' : 'Recorrência cancelada.'); }
    catch (e) { CA.toast(CA.errMsg(e), true); }
  }
  async function conferir(uid) {
    try {
      var d = await CA.fresh(), f = arr(d, 'financeEntries').filter(function (x) { return x._uid === uid; })[0]; if (!ehAuto(f)) falha('Lançamento não encontrado.');
      f = Object.assign({}, f, CA.editor(CA.ts())); var ja = f['Pagamento conferido em']; if (ja) delete f['Pagamento conferido em']; else f['Pagamento conferido em'] = CA.today();
      f.Status = ja ? 'Lançado automaticamente' : 'Pago';
      await CA.commit([{ type: 'upsert', dataset: 'financeEntries', uid: uid, record: f }], 'conferir-recorrente', ja ? 'Conferência retirada.' : 'Pagamento conferido.');
    } catch (e) { CA.toast(CA.errMsg(e), true); }
  }
  /* Usado ao lançar uma despesa à mão: já existe lançamento automático dela no mesmo mês? */
  CA.despRecorrenteNoMes = function (d, nome, data) { return arr(d, 'financeEntries').filter(function (f) { return ehAuto(f) && CA.normDate(f.Data).slice(0, 7) === data.slice(0, 7) && nk(f['Serviço']) === nk(nome); })[0] || null; };

  var act0 = CA.action;
  CA.action = function (act, el) {
    var u = el && el.getAttribute('data-uid');
    switch (act) {
      case 'recNova': return form(null);
      case 'recEditar': return form(u);
      case 'recSuspender': return trocar(u, 'suspensa');
      case 'recReativar': return trocar(u, 'ativa');
      case 'recCancelar': return trocar(u, 'cancelada');
      case 'recConferir': return conferir(u);
    }
    return act0.apply(this, arguments);
  };
  CA._rec = { agenda: agenda, situacao: situacao, desde: desde };
})(window.CA);
