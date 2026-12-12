/* Telas */
'use strict';
(function (CA) {
  var esc = CA.esc, brl = CA.brl, brl0 = CA.brl0, ic = CA.icon, dbr = CA.dbr, $ = CA.$;

  var AREAS = CA.AREAS = [
    { id: 'painel', label: 'Painel', icon: 'home', subs: [['visao', 'Visão geral']] },
    { id: 'clientes', label: 'Clientes', icon: 'users', subs: [['base', 'Base de acadêmicos'], ['evolucao', 'Evolução da base'], ['acessos', 'Acessos de portal']] },
    { id: 'mensalidades', label: 'Mensalidades', icon: 'repeat', subs: [['situacao', 'Situação dos mensalistas'], ['competencia', 'Competência do mês'], ['pagamentos', 'Pagamentos recebidos']] },
    { id: 'servicos', label: 'Serviços', icon: 'file', subs: [['andamento', 'Em andamento'], ['receber', 'A receber'], ['concluidos', 'Concluídos'], ['catalogo', 'Catálogo']] },
    { id: 'financeiro', label: 'Financeiro', icon: 'chart', subs: [['resumo', 'Resultado do mês'], ['evolucao', 'Evolução desde o início'], ['extrato', 'Extrato'], ['despesas', 'Despesas'], ['anual', 'Tabela ano a ano']] },
    { id: 'agenda', label: 'Agenda', icon: 'cal', subs: [['prazos', 'Prazos de entrega'], ['agendamentos', 'Agendamentos']] },
    { id: 'crm', label: 'CRM', icon: 'target', subs: [['funil', 'Funil'], ['contatos', 'Contatos']] }
  ];
  var MOBILE = ['painel', 'clientes', 'mensalidades', 'servicos', 'financeiro'];

  /* ---------- Roteamento ---------- */
  CA.parseRoute = function () {
    var h = (location.hash || '').replace(/^#\/?/, '').split('/');
    var a = AREAS.filter(function (x) { return x.id === h[0]; })[0] || AREAS[0];
    var sub = a.subs.some(function (s) { return s[0] === h[1]; }) ? h[1] : a.subs[0][0];
    CA.S.route = { area: a.id, sub: sub };
  };
  CA.go = function (area, sub) { location.hash = '#/' + area + (sub ? '/' + sub : ''); };
  window.addEventListener('hashchange', function () { var f = function () { CA.parseRoute(); CA.render(true); }; if (CA.mov) CA.mov.trocar(f); else f(); });

  function badges(M) {
    var hojeAtras = M.prazos.filter(function (p) { return p.dias !== null && p.dias < 0; }).length;
    return { mensalidades: M.atrasados.length, agenda: hojeAtras + (CA.portalLateCount ? CA.portalLateCount() : 0) };
  }

  /* Só troca o conteúdo de uma parte da tela quando ele mudou: redesenhar o que já está igual era o que fazia
     menus, números e gráficos "piscarem" a cada sincronização. */
  function setHTML(el, html) { if (el && (el._h !== html || (html && !el.firstChild))) { el.innerHTML = html; el._h = html; return true; } return false; }
  CA.setHTML = setHTML;
  CA.render = function (scrollTop) {
    clearTimeout(quietT); quietT = null;
    if (!CA.S.data) return;
    var M = CA.M(), R = CA.S.route, area = AREAS.filter(function (a) { return a.id === R.area; })[0], b = badges(M);
    var AC = { painel: 'var(--c-blue)', clientes: 'var(--c-green)', mensalidades: 'var(--c-orange)', servicos: 'var(--c-yellow)', financeiro: 'var(--c-red)', agenda: 'var(--c-sky)', produtividade: '#14A89A', ponto: '#5B6CF0', crm: 'var(--c-violet)' };
    setHTML($('areas'), AREAS.map(function (a) {
      var on = a.id === R.area, many = a.subs.length > 1;
      return '<a class="sn" href="#/' + a.id + '"' + (on ? ' aria-current="page"' : '') + '><span class="si" style="--c:' + AC[a.id] + '">' + ic(a.icon) + '</span><span class="sl">' + esc(a.label) + '</span>'
        + (b[a.id] ? '<span class="badge" title="Itens em atraso">' + b[a.id] + '</span>' : '') + (many ? '<svg class="chev" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>' : '') + '</a>'
        + (on && many ? '<div class="ssub">' + a.subs.map(function (sb) { return '<a href="#/' + a.id + '/' + sb[0] + '"' + (sb[0] === R.sub ? ' aria-current="page"' : '') + '>' + esc(sb[1]) + '</a>'; }).join('') + '</div>' : '');
    }).join(''));
    if (!$('sideTasks').hidden) { $('sideTasks').innerHTML = ''; $('sideTasks').hidden = true; }
    setHTML($('bottomnav'), AREAS.filter(function (a) { return MOBILE.indexOf(a.id) >= 0; }).map(function (a) {
      return '<a href="#/' + a.id + '"' + (a.id === R.area ? ' aria-current="page"' : '') + '>' + ic(a.icon) + '<span>' + esc(a.label === 'Mensalidades' ? 'Mensal.' : a.label) + '</span>' + (b[a.id] ? '<span class="badge">' + b[a.id] + '</span>' : '') + '</a>';
    }).join(''));
    setHTML($('subtabs'), area.subs.map(function (s) {
      return '<a href="#/' + area.id + '/' + s[0] + '"' + (s[0] === R.sub ? ' aria-current="page"' : '') + '>' + esc(s[1]) + '</a>';
    }).join(''));
    var fn = VIEWS[R.area + '/' + R.sub] || VIEWS['painel/visao'];
    var keepOpen = {};
    document.querySelectorAll('#view details.grp[data-k]').forEach(function (dt) { if (dt.open) keepOpen[dt.getAttribute('data-k')] = 1; });
    var y = window.scrollY, rk = R.area + '/' + R.sub, nova = rk !== CA._rk; CA._rk = rk;
    // campo da tela em edição (busca, filtros): continua com o cursor e o texto no mesmo lugar depois do redesenho
    var fa = document.activeElement, foco = null;
    if (fa && fa.id && $('view').contains(fa) && /^(INPUT|SELECT|TEXTAREA)$/.test(fa.tagName)) {
      foco = { id: fa.id, v: fa.value, a: null, b: null };
      try { foco.a = fa.selectionStart; foco.b = fa.selectionEnd; } catch (e) {}
    }
    var html;
    try { html = fn(M); }
    catch (e) {
      if (window.console) console.error(e);
      html = '<div class="panel">' + empty('Não foi possível montar esta tela', 'Atualize a base pelo menu da conta. Os dados continuam salvos.') + '</div>';
    }
    var vw = $('view');
    if (!scrollTop && !nova && vw._h === html && vw.firstChild) { // nada mudou nesta tela: não redesenha
      setTitle(area.label);
      return;
    }
    if (CA.hideTip) CA.hideTip();
    vw.innerHTML = html; vw._h = html;
    var sob = $('splash') && !$('splash').hidden; // ainda coberta pela abertura: entrar animada não tem função
    if (nova && !sob && !(CA.mov && CA.mov.emCurso)) { var vw0 = $('view'); vw0.classList.remove('vin'); void vw0.offsetWidth; vw0.classList.add('vin'); }
    document.querySelectorAll('#view details.grp[data-k]').forEach(function (dt) { if (keepOpen[dt.getAttribute('data-k')]) dt.open = true; });
    bindView();
    CA.mountCharts($('view'));
    if (CA.bindRt) CA.bindRt($('view'));
    if (scrollTop) window.scrollTo(0, 0); else if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
    if (foco && !nova) {
      var nf = $(foco.id);
      if (nf && nf !== document.activeElement) {
        if (nf.tagName !== 'SELECT' && nf.value !== foco.v) nf.value = foco.v;
        try { nf.focus({ preventScroll: true }); if (foco.a != null) nf.setSelectionRange(foco.a, foco.b); } catch (e) {}
      }
    }
    setTitle(area.label);
  };
  // título da aba sem regravar à toa (o contador do sino "(2)" à frente é preservado)
  function setTitle(label) {
    var tt = label + ' · Consultoria Acadêmica', m = document.title.match(/^\(\d+\+?\)\s*/), pre = m ? m[0] : '';
    if (document.title !== pre + tt) document.title = pre + tt;
  }

  /* Redesenho em segundo plano (dados novos do banco, outro aparelho, virada do dia): nunca por baixo de um
     formulário ou ficha aberta, nem enquanto você digita, seleciona texto ou lê o balão de um gráfico.
     Fica guardado e acontece assim que a tela estiver livre, sem piscar nada no meio da leitura. */
  var quietT = null;
  function ocupado() {
    if (!CA.S.data) return false;
    if (CA.layerOpen && CA.layerOpen()) return true;
    if (!$('menu').hidden) return true;
    var a = document.activeElement;
    if (a && $('view').contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return true;
    var sel = window.getSelection && window.getSelection();
    if (sel && !sel.isCollapsed && sel.anchorNode && $('view').contains(sel.anchorNode)) return true;
    var ft = document.getElementById('ftip'); if (ft && ft.classList.contains('on')) return true;
    if (document.querySelector('#view .xf')) return true; // troca 6/12 meses em andamento
    return false;
  }
  CA.renderQuiet = function () {
    clearTimeout(quietT); quietT = null;
    if (!CA.S.data) return;
    if (ocupado()) { quietT = setTimeout(CA.renderQuiet, 1500); return; }
    CA.render();
  };

  function sideTasks(M) {
    var it = M.prazos.filter(function (p) { return CA.isISO(p.prazo); }).map(function (p) { return { titulo: p.titulo, nome: p.nome, dias: p.dias, d: p.prazo, act: p.kind === 'sv' ? 'sv' : 'dl', uid: p.kind === 'sv' ? p.s.uid : p.x.uid }; })
      .concat(M.schedules.filter(function (s) { return s.open && CA.isISO(s.data); }).map(function (s) { return { titulo: s.desc || s.tipo || 'Compromisso', nome: s.nome, dias: s.dias, d: s.data, act: 'sch', uid: s.uid }; }))
      .sort(function (a, b) { return a.d.localeCompare(b.d); }).slice(0, 5);
    return '<div class="sb-h"><span>Próximos prazos</span><a href="#/agenda/prazos">Ver todos</a></div>'
      + (it.length ? it.map(function (p) {
        var c = p.dias < 0 ? 'var(--c-red)' : p.dias <= 2 ? 'var(--c-orange)' : 'var(--c-green)';
        var q = p.dias < 0 ? (-p.dias) + (p.dias === -1 ? ' dia de atraso' : ' dias de atraso') : p.dias === 0 ? 'hoje' : p.dias === 1 ? 'amanhã' : 'em ' + p.dias + ' dias';
        return '<button type="button" class="sb-i" data-sact="' + p.act + '" data-uid="' + esc(p.uid) + '"><span class="ar" style="--c:' + c + '"><svg viewBox="0 0 24 24"><path d="M5 12h12M13 6l6 6-6 6"/></svg></span><span class="t"><b>' + esc(p.titulo) + '</b><small>' + esc(p.nome) + ' · ' + q + '</small></span></button>';
      }).join('') : '<p class="sb-e">Nenhuma entrega em aberto.</p>');
  }

  /* ---------- Peças ---------- */
  function head(title, sub, actions) {
    return '<div class="page-head"><div><h1>' + esc(title) + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + '</div>' + (actions ? '<div class="page-actions">' + actions + '</div>' : '') + '</div>';
  }
  function btn(label, act, cls, attrs) { return '<button type="button" class="btn ' + (cls || '') + '" data-act="' + act + '"' + (attrs || '') + '>' + label + '</button>'; }
  function lbtn(label, act, attrs, cls) { return '<button type="button" class="btn-ghost sm ' + (cls || '') + '" data-act="' + act + '"' + (attrs || '') + '>' + label + '</button>'; }
  function grp(key, title, sub, count, tone, right, body) {
    return '<details class="grp" data-k="' + esc(key) + '"><summary><span class="tone ' + tone + '"></span>' + ic('chev').replace('<svg', '<svg class="chev"')
      + '<span class="t">' + esc(title) + (sub ? '<small>' + sub + '</small>' : '') + '</span>' + (right ? '<span class="s num">' + right + '</span>' : '') + '<span class="count">' + count + '</span></summary>' + body + '</details>';
  }
  function empty(t, s) { return '<div class="empty"><b>' + esc(t) + '</b>' + (s ? esc(s) : '') + '</div>'; }
  function when(iso, dias) {
    if (!CA.isISO(iso)) return '<div class="when"><b>–</b><span>sem data</span></div>';
    var cls = dias !== null && dias < 0 ? ' out' : dias !== null && dias <= 2 ? ' warn' : '';
    return '<div class="when' + cls + '"><b>' + iso.slice(8, 10) + '</b><span>' + CA.MES3[+iso.slice(5, 7) - 1] + '</span></div>';
  }
  function prazoTxt(d) { return d === null ? 'sem prazo' : d < 0 ? (-d) + (d === -1 ? ' dia' : ' dias') + ' de atraso' : d === 0 ? 'vence hoje' : d === 1 ? 'vence amanhã' : 'em ' + d + ' dias'; }
  CA.prazoTxt = prazoTxt;
  function chipFaixa(x) {
    return { atraso: '<span class="chip out">Em atraso</span>', breve: '<span class="chip warn">Vence em breve</span>', emdia: '<span class="chip in">Em dia</span>', pausado: '<span class="chip mute">Pausado</span>', inativo: '<span class="chip mute">' + esc(x.status) + '</span>', semdata: '<span class="chip info">Sem vencimento</span>' }[x.faixa];
  }
  CA.chipFaixa = chipFaixa;
  function monthNav(key, ym) {
    return '<div class="month-nav"><button type="button" data-act="mes" data-k="' + key + '" data-d="-1" aria-label="Mês anterior">' + ic('left') + '</button><span>' + esc(CA.ymLabel(ym)) + '</span><button type="button" data-act="mes" data-k="' + key + '" data-d="1" aria-label="Próximo mês">' + ic('chev') + '</button></div>';
  }
  function uiMonth(key) { return CA.S.ui[key] || CA.today().slice(0, 7); }
  function delta(a, b) {
    if (!b) return '';
    var p = Math.round((a - b) / Math.abs(b) * 100);
    return (p >= 0 ? '+' : '') + p + '% sobre o mês anterior';
  }
  var TIPO = CA.TIPO = { mens: ['Mensalidades', 'var(--in)'], event: ['Serviços eventuais', 'var(--action)'], extra: ['Extras de mensalistas', '#E0922A'], outro: ['Outros recebimentos', 'var(--muted)'] };

  var C = CA.C = { rec: 'var(--in)', desp: 'var(--out)', res: 'var(--action)', trend: 'var(--gold)' };
  function lbl(ym) { return CA.MES3[+ym.slice(5, 7) - 1] + '/' + ym.slice(2, 4); }
  CA.lbl = lbl;
  function varPct(a, b) { if (!b) return ''; var p = Math.round((a - b) / Math.abs(b) * 100); return '<span class="' + (p >= 0 ? 'in' : 'out') + '">' + (p >= 0 ? '▲ ' : '▼ ') + Math.abs(p) + '%</span>'; }
  CA.varPct = varPct;
  function monthTip(sr, i, curYm, extra) {
    var m = sr[i], prev = sr[i - 1], marg = m.rec ? Math.round(m.res / m.rec * 100) + '%' : '—';
    return CA.tipMonth(CA.ymLabel(m.ym) + (m.ym === curYm ? ' · parcial' : ''), [
      ['Receita', brl(m.rec), C.rec], ['Despesas', brl(m.desp), C.desp], ['Lucro líquido', '<b>' + brl(m.res) + '</b>', C.res]
    ].concat(extra || []), 'Margem ' + marg + (prev && prev.rec ? ' · receita ' + varPct(m.rec, prev.rec) + ' sobre ' + CA.MES3[+prev.ym.slice(5, 7) - 1] : ''));
  }
  /* Painel: últimos 12 meses com detalhe por mês */
  var HERO_G = [['Ferramentas e sistemas', 'var(--st-g1)'], ['Operacional', 'var(--st-g2)'], ['Impostos e taxas', 'var(--st-g3)'], ['Pró-labore', 'var(--st-g4)'], ['Marketing', 'var(--st-g5)'], ['Outros', 'var(--st-g6)'], ['Sem grupo', 'var(--st-g7)']];
  function chart12(M, sr, used) {
    var end = M.hoje.slice(0, 7), nM = sr.length;
    var leg = '<div class="hero-leg"><span><i class="sq" style="background:var(--st-lucro)"></i>Lucro líquido</span>' + used.map(function (g) { return '<span><i class="sq" style="background:' + g[1] + '"></i>' + esc(g[0]) + '</span>'; }).join('') + '<span><i class="ln-r"></i>Receita</span></div>';
    var tip = function (i) {
      var m = sr[i], rows = [['Receita', '<b>' + brl(m.rec) + '</b>', 'var(--st-line)']];
      used.forEach(function (g) { if (m.g[g[0]]) rows.push([g[0], brl(m.g[g[0]]), g[1]]); });
      rows.push(['Lucro líquido', '<b>' + brl(m.res) + '</b>', 'var(--st-lucro)']);
      var prev = sr[i - 1];
      return CA.tipMonth(CA.ymLabel(m.ym) + (m.ym === end ? ' · em andamento' : ''), rows, 'Margem ' + (m.rec ? Math.round(m.res / m.rec * 100) + '%' : '—') + (prev && prev.rec ? ' · receita ' + varPct(m.rec, prev.rec) + ' sobre ' + CA.MES3[+prev.ym.slice(5, 7) - 1] : ''));
    };
    return CA.chart('painel12', { kind: 'hero', months: sr, groups: used, partialLast: true, height: CA.S.ui.chartH || 262, tip: tip,
      aria: 'Receita, despesas por grupo e lucro líquido mês a mês', tick: function (i) { return CA.MES3[+sr[i].ym.slice(5, 7) - 1] + (nM === 6 ? '/' + sr[i].ym.slice(2, 4) : ''); } }) + '<div class="hero-legm">' + leg + '</div>';
  }
  function pctTxt(v) { return (Math.round(v * 10) / 10).toString().replace('.', ',') + '%'; }
  function periodData(M) {
    var nM = CA.S.ui.heroN || 12, end = M.hoje.slice(0, 7), sr = CA.monthSeries(M, CA.ymAdd(end, -(nM - 1)), end), pv = CA.monthSeries(M, CA.ymAdd(end, -(2 * nM - 1)), CA.ymAdd(end, -nM));
    var byG = {}; M.fin.forEach(function (f) { if (f.tipo !== 'desp') return; var g = HERO_G.some(function (x) { return x[0] === f.grupo; }) ? f.grupo : 'Sem grupo'; var o = byG[f.ym] || (byG[f.ym] = {}); o[g] = (o[g] || 0) + f.desp; });
    sr.forEach(function (m) { m.g = byG[m.ym] || {}; });
    var used = HERO_G.filter(function (g) { return sr.some(function (m) { return m.g[g[0]] > 0; }); });
    var sum = function (a, k) { return a.reduce(function (t, m) { return t + (m[k] || 0); }, 0); };
    var rec = sum(sr, 'rec'), desp = sum(sr, 'desp'), res = sum(sr, 'res'), recP = sum(pv, 'rec'), pl = sum(sr, 'pl');
    var mens = sum(sr, 'mens'), ev = sum(sr, 'event'), ex = sum(sr, 'extra'), ou = sum(sr, 'outro');
    var gTot = {}; used.forEach(function (g) { gTot[g[0]] = sr.reduce(function (t, m) { return t + (m.g[g[0]] || 0); }, 0); });
    var closed = sr.slice(0, -1), best = closed.reduce(function (b, m) { return m.rec > b.rec ? m : b; }, closed[0] || sr[0]);
    var media = closed.length ? sum(closed, 'rec') / closed.length : 0, cur = sr[sr.length - 1];
    var marg = rec ? res / rec * 100 : null, opx = rec ? desp / rec * 100 : null, recor = rec ? mens / rec * 100 : null, cresc = recP ? (rec - recP) / recP * 100 : null;
    var per = 'nos últimos ' + nM + ' meses';
    var P = { nM: nM, sr: sr, used: used };
    var out = '<div class="dash-h c12"><div><h2>Resultado da consultoria</h2><p class="muted">Receita, despesas e lucro líquido ' + per + ', com o mês atual em andamento.</p></div>'
      + '<div class="seg hero-seg" role="group" aria-label="Período">' + [[6, '6 meses'], [12, '12 meses']].map(function (o) { return '<button type="button" data-act="heroN" data-k="' + o[0] + '" aria-pressed="' + (nM === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
    out += '<div class="dash c12"><div class="dash-main">';
    // medidores
    P.gauges = CA.gauge(marg, 'Margem líquida', 'lucro de <span class="pv">' + brl(res) + '</span>')
      + CA.gauge(opx, 'Despesas sobre a receita', '<span class="pv">' + brl(desp) + '</span> no período')
      + CA.gauge(recor, 'Receita recorrente', 'vinda de mensalidades')
      + CA.gauge(cresc, 'Crescimento da receita', recP ? 'sobre os ' + nM + ' meses anteriores' : 'sem período anterior', 'signed');
    // gráfico principal
    P.chart = chart12(M, sr, used);
    // DRE
    var row = function (lbl, v, cls, pctOf) { return '<tr class="' + (cls || '') + '"><td>' + lbl + '</td><td class="r num pv">' + (cls && cls.indexOf('neg') >= 0 && v ? '− ' : '') + brl(v) + '</td><td class="r num">' + (rec ? pctTxt(v / rec * 100) : '—') + '</td></tr>'; };
    var dre = '<table class="dre"><thead><tr><th>Demonstrativo ' + per.replace('nos ', 'dos ') + '</th><th class="r">Valor</th><th class="r">% receita</th></tr></thead><tbody>'
      + row('Receita bruta', rec, 'tot')
      + row('Mensalidades', mens, 'sub') + row('Serviços eventuais', ev, 'sub') + (ex ? row('Extras de mensalistas', ex, 'sub') : '') + (ou ? row('Outros recebimentos', ou, 'sub') : '')
      + row('Despesas', desp, 'tot neg')
      + (used.length ? used.map(function (g) { return row(esc(g[0]), gTot[g[0]], 'sub'); }).join('') : '<tr class="sub"><td colspan="3" class="muted">Nenhuma despesa lançada no período</td></tr>')
      + (pl > 0 ? row('Lucro antes do pró-labore', res + pl, 'tot') : '')
      + row('Lucro líquido', res, 'net') + '</tbody></table>';
    P.dre = dre;
    // margem mês a mês
    var mg = sr.map(function (m) { return m.rec ? Math.round(m.res / m.rec * 1000) / 10 : null; }), mgOk = mg.filter(function (v) { return v != null; });
    var mMed = marg != null ? Math.round(marg * 10) / 10 : null;
    P.marg = (mgOk.length ? CA.chart('painelMarg', {
      aria: 'Margem líquida mês a mês', height: 178, partialLast: true, yfmt: function (v) { return Math.round(v) + '%'; },
      labels: sr.map(function (m) { return m.ym; }), ticks: function (i) { return CA.MES3[+sr[i].ym.slice(5, 7) - 1]; },
      hlines: mMed != null ? [{ v: mMed, label: 'Margem do período ' + pctTxt(mMed) }] : [],
      series: [{ type: 'area', color: 'var(--st-lucro)', values: mg }],
      tip: function (i) { var m = sr[i]; return CA.tipMonth(CA.ymLabel(m.ym), [['Margem líquida', '<b>' + (mg[i] == null ? '—' : pctTxt(mg[i])) + '</b>', 'var(--st-lucro)'], ['Receita', brl(m.rec), 'var(--st-line)'], ['Despesas', brl(m.desp), 'var(--out)']], m.ym === end ? 'Mês em andamento' : ''); }
    }) : empty('Sem receita no período'));
    // leituras
    var maiorG = used.slice().sort(function (a, b) { return gTot[b[0]] - gTot[a[0]]; })[0];
    var tk = [];
    tk.push('Receita de <b class="pv">' + brl(rec) + '</b> ' + per + (recP ? ', ' + (rec >= recP ? 'alta' : 'queda') + ' de <b>' + pctTxt(Math.abs(cresc)) + '</b> sobre os ' + nM + ' meses anteriores.' : '.'));
    tk.push('De cada R$ 100,00 recebidos, <b>' + brl(rec ? res / rec * 100 : 0) + '</b> viraram lucro líquido.');
    if (recor != null) tk.push('Mensalidades respondem por <b>' + pctTxt(recor) + '</b> da receita' + (ev ? '; serviços eventuais, por <b>' + pctTxt(ev / rec * 100) + '</b>.' : '.'));
    if (maiorG) tk.push('Maior despesa: <b>' + esc(maiorG[0]) + '</b>, com <b class="pv">' + brl(gTot[maiorG[0]]) + '</b> (' + pctTxt(gTot[maiorG[0]] / desp * 100) + ' das despesas).');
    if (best && best.rec) tk.push('Melhor mês: <b>' + esc(CA.ymLabel(best.ym).toLowerCase()) + '</b>, com <b class="pv">' + brl(best.rec) + '</b>.');
    tk.push(CA.MES[+cur.ym.slice(5, 7) - 1] + ' até agora: <b class="pv">' + brl(cur.rec) + '</b> recebidos' + (media ? ', <b>' + pctTxt(cur.rec / media * 100) + '</b> da média mensal.' : '.'));
    P.tk = tk; P.tkNote = opx != null && opx < 10;
    P.rec = rec; P.res = res; P.desp = desp; P.margP = marg; P.opxP = opx; P.recorP = recor; P.cresc = cresc;
    return P;
  }
  function mix(m) {
    var tot = m.mens + m.event + m.extra + m.outro;
    if (!tot) return empty('Sem recebimentos neste mês');
    var bar = '<div class="mix">' + ['mens', 'event', 'extra', 'outro'].map(function (k) { return m[k] ? '<i style="width:' + (m[k] / tot * 100) + '%;background:' + TIPO[k][1] + '"></i>' : ''; }).join('') + '</div>';
    var leg = '<div class="mix-l">' + ['mens', 'event', 'extra', 'outro'].filter(function (k) { return m[k]; }).map(function (k) {
      return '<span class="sw" style="background:' + TIPO[k][1] + '"></span><span>' + TIPO[k][0] + '</span><span class="v num">' + brl(m[k]) + '</span>';
    }).join('') + '</div>';
    return bar + leg;
  }

  /* ---------- Linhas reutilizadas ---------- */
  function prazoRow(p) {
    var sub = p.nome + (p.kind === 'sv' ? ' · ' + p.sid + (p.extra ? ' · extra de mensalista' : '') : ' · prazo avulso');
    var right = p.saldo > 0 ? '<div class="val num">' + brl(p.saldo) + '<small>a receber</small></div>' : '';
    return '<button type="button" class="row" data-act="' + (p.kind === 'sv' ? 'sv' : 'dl') + '" data-uid="' + esc(p.kind === 'sv' ? p.s.uid : p.x.uid) + '">' + when(p.prazo, p.dias)
      + '<div class="main"><b>' + esc(p.titulo) + '</b><span>' + esc(sub) + ' · ' + prazoTxt(p.dias) + '</span></div>' + right + '</button>';
  }
  function mensRow(x) {
    return '<button type="button" class="row" data-act="cli" data-cid="' + esc(x.cid) + '">' + when(x.prox, x.dias)
      + '<div class="main"><b>' + esc(x.nome) + '</b><span>' + (x.faixa === 'atraso' ? 'Venceu há ' + (-x.dias) + (x.dias === -1 ? ' dia' : ' dias') : prazoTxt(x.dias)) + (x.ult ? ' · último pagamento ' + CA.dshort(x.ult) : '') + '</span></div>'
      + '<div class="val num">' + brl(x.cobrar) + (x.pagoAberto > 0 ? '<small>falta de ' + brl(x.valor) + '</small>' : '') + '</div></button>';
  }
  function finRow(f) {
    var isOut = f.tipo === 'desp';
    var t = isOut ? f.desc : (f.cliente || f.desc), s = isOut ? 'Despesa' + (f.grupo ? ' · ' + f.grupo : '') : (TIPO[f.tipo] ? TIPO[f.tipo][0].replace(/s$/, '').replace('Serviços eventuai', 'Serviço eventual').replace('Extras de mensalista', 'Extra de mensalista').replace('Outros recebimento', 'Outro recebimento') : '');
    if (!isOut && f.tipo !== 'mens') { var parts = f.desc.split(' · '); if (parts.length > 1) s += ' · ' + parts[parts.length - 1]; }
    if (!isOut && f.tipo === 'mens') { var pp = f.desc.split(' · '); if (pp.length > 1) s = 'Mensalidade · ' + pp[pp.length - 1]; }
    return '<div class="row">' + when(f.data, 0).replace(' warn', '')
      + '<div class="main"><b>' + esc(t) + '</b><span>' + esc(s) + (f.forma ? ' · ' + esc(f.forma) : '') + '</span></div>'
      + '<div class="val num ' + (isOut ? 'out' : 'in') + '">' + (isOut ? '− ' + brl(f.desp) : brl(f.rec)) + '</div></div>';
  }

  /* ---------- Painel ---------- */
  var VIEWS = CA.VIEWS = {};
  var AVC = ['var(--c-blue)', 'var(--c-green)', 'var(--c-orange)', 'var(--c-violet)', 'var(--c-red)', 'var(--c-sky)', 'var(--c-yellow)'];
  function avColor(t) { var h = 0; String(t || '').split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return AVC[h % AVC.length]; }
  function ini(n) { var p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function eh(title, more, extra, exp) { return '<div class="eh"><h2>' + title + '</h2>' + (extra || '') + (exp ? '<button type="button" class="eh-x" data-act="painelExp" data-k="' + exp + '" title="Expandir" aria-label="Expandir ' + title + '"><svg viewBox="0 0 24 24"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg><span class="eh-n" hidden></span></button>' : '') + (more ? '<a class="eh-m" href="#/' + more + '" aria-label="Abrir a página completa" title="Abrir a página completa">' + ic('chev') + '</a>' : '') + '</div>'; }
  /* listas do painel: mostra só as linhas inteiras que cabem; as demais ficam no "expandir" (+N) */
  CA.fitLists = function (root) {
    (root || document).querySelectorAll('.erp .el-list').forEach(function (L) {
      var kids = [].slice.call(L.children), btn = L.parentNode.querySelector('.eh-n'), n = 0, cut = false, lb = L.getBoundingClientRect().bottom;
      kids.forEach(function (k) { k.style.display = ''; });
      kids.forEach(function (k) {
        if (getComputedStyle(k).display === 'none') { n++; return; }
        if (cut || k.getBoundingClientRect().bottom > lb + 0.5) { cut = true; k.style.display = 'none'; n++; }
      });
      if (btn) { btn.hidden = !n; btn.textContent = n ? '+' + n : ''; }
    });
  };
  /* Um único tratamento de redimensionamento para a tela toda. No celular a barra de endereço aparece e some
     durante a rolagem e muda só a altura da janela: isso não redesenha mais os gráficos (era o "tremor" ao rolar).
     Largura nova redesenha os gráficos; altura nova só reacomoda as listas do painel. */
  var fitT, lastW = window.innerWidth, lastH = window.innerHeight;
  window.addEventListener('resize', function () {
    clearTimeout(fitT);
    fitT = setTimeout(function () {
      var w = window.innerWidth, h = window.innerHeight, dw = Math.abs(w - lastW), dh = Math.abs(h - lastH);
      if (!dw && !dh) return;
      lastW = w; lastH = h;
      if (dw) { CA.mountCharts(); if (CA.bindRt) CA.bindRt(document); }
      else if (w >= 900 || dh > 160) CA.fitLists(document.getElementById('view'));
    }, 160);
  });
  /* receita total: o quadro de detalhes aparece em qualquer ponto do quadro (anel e lista) */
  CA.bindRt = function (root) {
    (root || document).querySelectorAll('.rt2').forEach(function (box) {
      if (box._rt) return; box._rt = 1;
      var src = box.querySelector('[data-rtip]'); if (!src) return;
      var tip = document.createElement('div'); tip.className = 'tip rt-tip'; tip.hidden = true; tip.innerHTML = src.getAttribute('data-rtip'); box.appendChild(tip);
      box.addEventListener('pointermove', function (e) {
        var r = box.getBoundingClientRect(); tip.hidden = false;
        var x = e.clientX - r.left + 14, y = e.clientY - r.top + 10, tw = tip.offsetWidth, th = tip.offsetHeight;
        if (x + tw > r.width) x = e.clientX - r.left - tw - 14; if (x < 0) x = 0;
        if (y + th > r.height + 40) y = Math.max(-10, r.height + 40 - th);
        tip.style.left = x + 'px'; tip.style.top = y + 'px';
      });
      box.addEventListener('pointerleave', function () { tip.hidden = true; });
    });
  };
  CA.painelExpand = function (k) {
    var X = CA.painelX || {}, tt = { an: 'Análise de receita', la: 'Últimos lançamentos', me: 'Mensalistas', sv: 'Serviços em andamento', cl: 'Clientes que mais pagaram' };
    if (k === 'an') { CA.drawer({ title: tt.an, sub: X.anSub || '', wide: true, body: '<div class="ec ec-an ec-x">' + X.an() + '</div>', mount: function (d) { setTimeout(function () { CA.mountCharts(d); CA.bindRt(d); }, 40); } }); return; }
    CA.drawer({ title: tt[k] || '', sub: X[k + 'Sub'] || '', body: '<div class="el-list el-x">' + (X[k] || '') + '</div>' });
  };
  VIEWS['painel/visao'] = function (M) {
    var hoje = M.hoje, nowYm = hoje.slice(0, 7), nM = CA.S.ui.heroN || 12;
    var dia = +hoje.slice(8, 10), diasMes = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7), 0).getDate();
    var fech = CA.monthSeries(M, CA.ymAdd(nowYm, -12), CA.ymAdd(nowYm, -1)).filter(function (m, i, a) { return a.slice(0, i + 1).some(function (x) { return x.rec > 0; }); });
    var media = fech.length ? fech.reduce(function (t, m) { return t + m.rec; }, 0) / fech.length : 0;
    var proj = dia ? M.now.rec / dia * diasMes : M.now.rec;
    var mesNome = CA.MES[+nowYm.slice(5, 7) - 1].toLowerCase();
    var sr = CA.monthSeries(M, CA.ymAdd(nowYm, -(nM - 1)), nowYm);
    var sum = function (k) { return sr.reduce(function (t, m) { return t + (m[k] || 0); }, 0); };
    var rec12 = sum('rec'), desp12 = sum('desp');
    var out = '<div class="erp">';
    // KPIs
    var KI = {
      up: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
      dn: '<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',
      ent: '<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M8 2.5v3M16 2.5v3M4 9.5h16M8.5 14.5l2 2 4-4"/>',
      mens: '<path d="M4 7h16v12H4z"/><path d="M4 11h16M8 15h3"/>'
    };
    var kpi = function (lb, vl, ft, icon, tone, go, cls) { return '<button type="button" class="ek' + (cls ? ' ' + cls : '') + '" data-go="' + go + '"><span class="ek-t"><span class="ek-l">' + lb + '</span><b class="num pv">' + vl + '</b><small>' + ft + '</small></span><span class="ek-i" style="--c:' + tone + '"><svg viewBox="0 0 24 24">' + KI[icon] + '</svg></span></button>'; };
    var nEnt = M.prazos.length, nAtr = M.prazos.filter(function (p) { return p.dias < 0; }).length;
    var atrVal = M.atrasados.reduce(function (t, x) { return t + x.cobrar; }, 0);
    out += '<div class="ek-row">'
      + kpi('Receita de ' + mesNome, brl(M.now.rec), (media ? Math.round(M.now.rec / media * 100) + '% da média · ' : '') + 'projeção <span class="pv">' + brl(proj) + '</span>', 'up', 'var(--c-green)', 'financeiro/resumo', 'ek-rec')
      + kpi('Despesas de ' + mesNome, brl(M.now.desp), 'lucro do mês <span class="pv">' + brl(M.now.res) + '</span>', 'dn', 'var(--c-red)', 'financeiro/despesas', 'ek-desp')
      + kpi('Entregas em aberto', String(nEnt), nAtr ? '<em class="bad">' + nAtr + (nAtr === 1 ? ' atrasada' : ' atrasadas') + '</em>' : 'nenhuma atrasada', 'ent', 'var(--c-blue)', 'agenda/prazos', 'ek-ent' + (nAtr ? ' has-bad' : ''))
      + kpi('Mensalidades em atraso', String(M.atrasados.length), M.atrasados.length ? '<span class="pv">' + brl(atrVal) + '</span> a cobrar' : (M.ativos.length === 1 ? 'o mensalista está em dia' : 'todos os ' + M.ativos.length + ' mensalistas em dia'), 'mens', M.atrasados.length ? 'var(--c-red)' : 'var(--c-green)', 'mensalidades/situacao', 'ek-mens' + (M.atrasados.length ? ' bad' : ''))
      + '</div>';
    // Análise de receita: 5 quadros do ano escolhido (trimestres, total do ano, ano × ano anterior, tipos de serviço e clientes)
    var pc = function (v) { return (Math.round(Math.abs(v) * 10) / 10).toString().replace('.', ',') + '%'; };
    var somaFin = function (a, b) { var t = 0; M.fin.forEach(function (f) { if (f.rec > 0 && f.data >= a && f.data <= b) t += f.rec; }); return t; };
    var anoAt = +hoje.slice(0, 4), anosF = {}; M.fin.forEach(function (f) { if (f.rec > 0) anosF[+f.data.slice(0, 4)] = 1; });
    var anos = Object.keys(anosF).map(Number).filter(function (a) { return a <= anoAt; }).sort().slice(-3); if (anos.indexOf(anoAt) < 0) anos.push(anoAt);
    var Y = anos.indexOf(+CA.S.ui.anoAn) >= 0 ? +CA.S.ui.anoAn : anoAt, isCur = Y === anoAt, fimY = isCur ? hoje : Y + '-12-31', dm = CA.dbr(hoje).slice(0, 5);
    var qAt = isCur ? Math.floor((+hoje.slice(5, 7) - 1) / 3) : 3, QN = ['1º tri', '2º tri', '3º tri', '4º tri'];
    var qs = [0, 1, 2, 3].map(function (q) {
      var m1 = (q * 3 + 1 < 10 ? '0' : '') + (q * 3 + 1), m3 = (q * 3 + 3 < 10 ? '0' : '') + (q * 3 + 3), parc = isCur && q === qAt;
      if (q > qAt) return { q: q, fut: true, a: 0, b: 0 };
      return { q: q, parc: parc, a: somaFin(Y + '-' + m1 + '-01', parc ? hoje : CA.monthEnd(Y + '-' + m3)), b: somaFin((Y - 1) + '-' + m1 + '-01', parc ? (Y - 1) + hoje.slice(4) : CA.monthEnd((Y - 1) + '-' + m3)) };
    });
    var totY = somaFin(Y + '-01-01', fimY), totP = somaFin((Y - 1) + '-01-01', (Y - 1) + '-12-31'), totPm = isCur ? somaFin((Y - 1) + '-01-01', (Y - 1) + hoje.slice(4)) : totP;
    var QC = ['var(--aq-1)', 'var(--aq-2)', 'var(--aq-3)', 'var(--aq-4)'];
    var recebidos = CA.receitaPorTipo(M, Y + '-01-01', fimY);
    var grupos = recebidos.grupos;
    var tipos = [['Mensalidades', grupos.mensalidades], ['TCC', grupos.tcc], ['Relatórios', grupos.relatorios],
      ['Atividades', grupos.atividades], ['Outros', grupos.outros]].filter(function (t) {
      return t[1] > 0;
    }).sort(function (a, b) { return b[1] - a[1]; });
    var periodoTipos = CA.dbr(recebidos.primeiraData);
    if (recebidos.ultimaData !== recebidos.primeiraData) periodoTipos += ' a ' + CA.dbr(recebidos.ultimaData);
    var linhasTipos = tipos.map(function (tipo) {
      return { name: tipo[0], v: tipo[1], tip: CA.tipMonth(tipo[0], [
        ['Receita identificada', '<b>' + brl(tipo[1]) + '</b>', 'var(--ranking-cor)'],
        ['Participação no valor identificado', pc(tipo[1] / recebidos.total * 100), 'transparent']
      ], '') };
    });
    var cli = Object.create(null);
    M.fin.forEach(function (f) {
      if (f.rec > 0 && f.data >= Y + '-01-01' && f.data <= fimY && f.cliente &&
          (f.link || !/consolidad/i.test(f.r['Serviço'] || ''))) {
        var nome = f.cliente.trim();
        cli[nome] = (cli[nome] || 0) + f.rec;
      }
    });
    var tops = Object.keys(cli).map(function (k) { return [k, cli[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 4);
    var tipQ = function (t) { return CA.tipMonth(QN[t.q] + ' de ' + Y + (t.parc ? ' · até ' + dm : ''), [['Receita', '<b>' + brl(t.a) + '</b>', QC[t.q]], ['Participação no ano', totY ? pc(t.a / totY * 100) : '—', 'transparent']], ''); };
    var tipG = function (t) { var v = t.b ? (t.a - t.b) / t.b * 100 : null; return CA.tipMonth(QN[t.q] + (t.parc ? ' · até ' + dm + ' nos dois anos' : ''), [[String(Y), '<b>' + brl(t.a) + '</b>', 'var(--aq-4)'], [String(Y - 1), brl(t.b), 'var(--aq-1)']], v == null ? (t.fut ? 'Trimestre ainda não começou' : 'Sem receita em ' + (Y - 1) + ' para comparar') : (v >= 0 ? 'Alta de ' : 'Queda de ') + pc(v) + ' sobre ' + (Y - 1)); };
    var ph = function (t, extra, cls) { return '<div class="ap' + (cls ? ' ' + cls : '') + '"><div class="ap-h"><b>' + t + '</b>' + (extra || '') + '</div><div class="ap-b">'; };
    var ysel = '<div class="seg es" role="group" aria-label="Ano">' + anos.map(function (a) { return '<button type="button" data-act="anoAn" data-v="' + a + '" aria-pressed="' + (a === Y) + '">' + a + '</button>'; }).join('') + '</div>';
    var anIn = function (sfx) {
      return '<div class="ag">'
        + ph('Receita por trimestre', isCur ? '<small>' + Y + ' até ' + dm + '</small>' : '<small>' + Y + '</small>') + CA.chart('anQ' + sfx, { kind: 'pieq', fill: true, aria: 'Receita por trimestre', parts: qs.filter(function (t) { return !t.fut; }).map(function (t) { return { label: QN[t.q], v: t.a, color: QC[t.q], tip: tipQ(t) }; }) }) + '</div></div>'
        + ph('Receita total', '<small>' + Y + (isCur ? ' até ' + dm : '') + '</small>', 'ap-total') + (function () {
          var base = isCur ? totPm : totP, v = base ? (totY - base) / base * 100 : null, sh = totY + base ? totY / (totY + base) * 100 : 100;
          var row = function (c, l, val) { return '<div class="rt-r"><i style="background:' + c + '"></i><span class="rt-l">' + l + '</span><b class="num pv">' + brl(val) + '</b></div>'; };
          var lb = isCur ? ' até ' + dm : '', ex = [[String(Y) + lb, '<b>' + brl(totY) + '</b>', 'var(--c-green)'], [String(Y - 1) + lb, brl(base), 'var(--c-blue)']].concat(isCur && totP ? [[(Y - 1) + ' inteiro', brl(totP), 'transparent']] : []);
          var nota = v == null ? '' : (v >= 0 ? 'Alta de ' : 'Queda de ') + pc(v) + ' sobre ' + (Y - 1) + (isCur ? ' no mesmo período' : '');
          var mx = Math.max(totY, base, 1), linha = function (ano, val, cls) { return '<div class="rt-r ' + cls + '"><span class="rt-l">' + ano + '</span><span class="rt-t"><i style="width:' + Math.max(3, val / mx * 100).toFixed(1) + '%"></i></span><b class="num pv">' + brl(val) + '</b></div>'; };
          return '<div class="rt2"><i hidden data-rtip="' + esc(CA.tipMonth('Receita total' + lb, ex, nota)) + '"></i>'
            + '<div class="rt-top"><b class="rt-big num pv">' + brl(totY) + '</b>' + (v == null ? '<span class="rt-var">sem ' + (Y - 1) + '</span>' : '<span class="rt-var ' + (v >= 0 ? 'up' : 'dn') + '">' + (v >= 0 ? '▲ ' : '▼ ') + Math.round(Math.abs(v)) + '% vs. ' + (Y - 1) + '</span>') + '</div>'
            + '<div class="rt-list">' + linha(Y, totY, 'a') + (base ? linha(Y - 1, base, 'b') : '') + '</div>'
            + (isCur && totP ? '<div class="rt-foot">' + (Y - 1) + ' inteiro <b class="num pv">' + brl(totP) + '</b></div>' : '') + '</div>';
        })() + '</div></div>'
        + ph(Y + ' × ' + (Y - 1) + ' por trimestre', isCur ? '<small>' + QN[qAt] + ' até ' + dm + '</small>' : '', 'ap-comparativo') + CA.chart('anC' + sfx, { kind: 'cols', fill: true, legend: true, aria: 'Receita por trimestre comparada com o ano anterior', cats: QN, series: [{ name: String(Y), color: 'var(--aq-4)', values: qs.map(function (t) { return t.a; }) }, { name: String(Y - 1), color: 'var(--aq-1)', values: qs.map(function (t) { return t.b; }) }], tips: qs.map(tipG) }) + '</div></div>'
        + ph('Receita por tipo de serviço', '<small>' + Y + '</small>', 'w ap-servicos')
        + (tipos.length ? (function () {
            var ant = CA.receitaPorTipo(M, (Y - 1) + '-01-01', isCur ? (Y - 1) + hoje.slice(4) : (Y - 1) + '-12-31'), ga = ant.grupos || {}, KEY = { 'Mensalidades': 'mensalidades', 'TCC': 'tcc', 'Relatórios': 'relatorios', 'Atividades': 'atividades', 'Outros': 'outros' };
            var vb = tipos.map(function (t) { return ga[KEY[t[0]]] || 0; }), temB = vb.some(function (v) { return v > 0; }), lb = isCur ? ' até ' + dm : '';
            var series = [{ name: String(Y), color: 'var(--tp-a)', values: tipos.map(function (t) { return t[1]; }) }].concat(temB ? [{ name: String(Y - 1), color: 'var(--tp-b)', values: vb }] : []);
            return CA.chart('anT' + sfx, { kind: 'cols', fill: true, legend: temB, aria: 'Receita por tipo de serviço', cats: tipos.map(function (t) { return t[0]; }), series: series,
              tips: tipos.map(function (t, i) { return CA.tipMonth(t[0], [[Y + lb, '<b>' + brl(t[1]) + '</b>', 'var(--tp-a)']].concat(temB ? [[(Y - 1) + lb, brl(vb[i]), 'var(--tp-b)']] : []).concat([['Parte da receita identificada', pc(t[1] / recebidos.total * 100), 'transparent']]), temB ? '' : 'Lançamentos de ' + (Y - 1) + ' não têm tipo de serviço'); }) });
          })() : '<p class="ap-e">Nenhum recebimento com tipo identificado em ' + Y + '.</p>') + '</div></div>'
        + ph('Clientes que mais pagaram', '<small>' + Y + '</small>', 'w ap-clientes') + CA.chart('anH' + sfx, { kind: 'hbars', fill: true, aria: 'Quatro clientes que mais pagaram no ano', rows: tops.map(function (t, i) { return { name: t[0], v: t[1], tip: CA.tipMonth(t[0], [['Pago em ' + Y, '<b>' + brl(t[1]) + '</b>', 'var(--ranking-cor)'], ['Parte da receita do ano', totY ? pc(t[1] / totY * 100) : '—', 'transparent']], (i + 1) + 'º no ranking') }; }) }) + '</div></div>'
        + '</div>';
    };
    var PX = CA.painelX = { an: function () { return anIn('X'); }, anSub: isCur ? Y + ' até ' + CA.dbr(hoje) : 'Ano de ' + Y };
    out += '<section class="ec ec-an">' + eh('Análise de receita', 'financeiro/evolucao', ysel, 'an') + anIn('') + '</section>';
    // Últimos lançamentos
    var lanRow = function (f) {
      var out_ = f.tipo === 'desp', nome = out_ ? f.desc : (f.cliente || f.desc), sub = out_ ? 'Despesa' + (f.grupo ? ' · ' + f.grupo : '') : (CA.TIPO[f.tipo] ? CA.TIPO[f.tipo][0].replace(/s$/, '').replace('Serviços eventuai', 'Serviço eventual').replace('Extras de mensalista', 'Extra de mensalista').replace('Outros recebimento', 'Outro recebimento') : 'Lançamento');
      return '<div class="el"><span class="av" style="--c:' + (out_ ? 'var(--c-red)' : avColor(nome)) + '">' + esc(ini(nome)) + '</span><span class="el-t"><b>' + esc(nome) + '</b><small>' + esc(sub) + ' · ' + CA.dshort(f.data).replace(' ', '/') + '</small></span><span class="ok' + (out_ ? ' o' : '') + '">' + (out_ ? '<svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg>' : '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>') + '</span><span class="el-v num pv' + (out_ ? ' out' : '') + '">' + (out_ ? '− ' + brl(f.desp) : brl(f.rec)) + '</span></div>';
    };
    var lan = M.fin.slice(0, 12).map(lanRow).join('');
    PX.la = M.fin.slice(0, 40).map(lanRow).join('') || '<p class="e-empty">Nenhum lançamento ainda.</p>'; PX.laSub = 'Os 40 mais recentes · extrato completo em Financeiro';
    out += '<section class="ec ec-la">' + eh('Últimos lançamentos', 'financeiro/extrato', '', 'la') + '<div class="el-list fitl">' + (lan || '<p class="e-empty">Nenhum lançamento ainda.</p>') + '</div></section>';
    // Mensalistas
    var ord = { atraso: 0, breve: 1, semdata: 2, emdia: 3 };
    var mens = M.rcl.filter(function (x) { return x.status === 'Ativo'; }).sort(function (a, b) { return (ord[a.faixa] - ord[b.faixa]) || String(a.prox).localeCompare(String(b.prox)); }).map(function (x) {
      var c = x.faixa === 'atraso' ? 'var(--c-red)' : x.faixa === 'breve' ? 'var(--c-yellow)' : 'var(--c-green)';
      var sub = (x.faixa === 'atraso' ? 'venceu ' + CA.dshort(x.prox).replace(' ', '/') : x.prox ? 'vence ' + CA.dshort(x.prox).replace(' ', '/') : 'sem vencimento') + (x.pagoAberto > 0 ? ' · ' + brl(x.pagoAberto) + ' adiantado' : '');
      return '<button type="button" class="el" data-act="cli" data-cid="' + esc(x.cid) + '"><span class="st" style="--c:' + c + '"><svg viewBox="0 0 24 24">' + (x.faixa === 'atraso' ? '<path d="M12 6v7M12 17.5v.5"/>' : x.faixa === 'breve' ? '<path d="M12 7v5l3 2"/>' : '<path d="m6 12 4 4 8-8"/>') + '</svg></span><span class="el-t"><b>' + esc(x.nome) + '</b><small>' + sub + '</small></span><span class="el-v num pv">' + brl(x.cobrar) + '</span></button>';
    }).join('');
    PX.me = mens || '<p class="e-empty">Nenhum mensalista ativo.</p>'; PX.meSub = M.ativos.length + ' mensalistas ativos';
    out += '<section class="ec ec-me">' + eh('Mensalistas', 'mensalidades/situacao', '<span class="eh-c">' + M.ativos.length + '</span>', 'me') + '<div class="el-list fitl">' + (mens || '<p class="e-empty">Nenhum mensalista ativo.</p>') + '</div></section>';
    // Serviços em andamento
    var svA = M.services.filter(function (x) { return x.ent !== 'Concluído' && x.ent !== 'Cancelado'; }).sort(function (a, b) { return String(a.prazo || '9').localeCompare(String(b.prazo || '9')); });
    var sv = svA.map(function (x) {
      var d = CA.isISO(x.prazo) ? CA.days(hoje, x.prazo) : null;
      var cor = d == null ? 'var(--line-strong)' : d < 0 ? 'var(--c-red)' : d <= 2 ? 'var(--c-orange)' : 'var(--c-green)';
      var chip = d == null ? '<span class="el-ch">sem prazo</span>' : '<span class="el-ch' + (d < 0 ? ' bad' : d <= 2 ? ' warn' : '') + '">' + (d < 0 ? (-d) + (d === -1 ? ' dia' : ' dias') + ' de atraso' : d === 0 ? 'hoje' : d === 1 ? 'amanhã' : CA.dshort(x.prazo).replace(' ', '/')) + '</span>';
      return '<button type="button" class="el" data-act="sv" data-uid="' + esc(x.uid) + '"><span class="dot" style="--c:' + cor + '"></span><span class="el-t"><b>' + esc(x.servico) + '</b><small>' + esc(x.nome) + ' · <span class="pv">' + brl(x.total) + '</span></small></span>' + chip + '</button>';
    }).join('');
    PX.sv = sv || '<p class="e-empty">Nenhum serviço em andamento.</p>'; PX.svSub = svA.length + ' em andamento, por prazo';
    out += '<section class="ec ec-sv">' + eh('Serviços em andamento', 'servicos/andamento', '<span class="eh-c">' + svA.length + '</span>', 'sv') + '<div class="el-list fitl">' + (sv || '<p class="e-empty">Nenhum serviço em andamento.</p>') + '</div></section>';
    return out + '</div>';
  };
  function timeline(M) {
    var ev = [];
    M.prazos.forEach(function (p) { if (!CA.isISO(p.prazo)) return; ev.push({ t: 'ent', d: p.prazo, dias: p.dias, nome: p.nome, tit: p.titulo, sub: p.kind === 'sv' ? p.sid : 'entrega', act: p.kind === 'sv' ? 'sv' : 'dl', uid: p.kind === 'sv' ? p.s.uid : p.x.uid }); });
    M.schedules.forEach(function (s) { if (!s.open || !CA.isISO(s.data)) return; ev.push({ t: 'ag', d: s.data, dias: s.dias, nome: s.nome, tit: s.desc || s.tipo || 'Compromisso', sub: (s.tipo || 'agenda').toLowerCase() + (s.hora ? ' · ' + s.hora : ''), act: 'sch', uid: s.uid }); });
    M.rcl.forEach(function (x) { if (x.faixa !== 'atraso' && x.faixa !== 'breve') return; ev.push({ t: 'cob', d: x.prox, dias: x.dias, nome: x.nome, tit: 'Mensalidade de ' + x.nome, sub: (x.faixa === 'atraso' ? 'venceu ' : 'vence ') + CA.dshort(x.prox).replace(' ', '/') + ' · cobrança' + (x.pagoAberto > 0 ? ' do restante' : ''), valor: x.cobrar, act: 'cli', cid: x.cid }); });
    // agrupa entregas e agenda da mesma pessoa no mesmo dia
    var grp = {}, list = [];
    ev.forEach(function (e) {
      if (e.t === 'cob') { list.push(e); return; }
      var k = (e.nome || '').toLowerCase() + '|' + e.d;
      if (grp[k]) { var G = grp[k]; G.n++; if (G.tits.indexOf(e.tit) < 0) G.tits.push(e.tit); if (e.t === 'ag') G.t = G.t === 'ent' ? 'mix' : G.t; return; }
      grp[k] = Object.assign({ n: 1, tits: [e.tit] }, e); list.push(grp[k]);
    });
    list.sort(function (a, b) { return a.d.localeCompare(b.d) || (a.t === 'cob' ? -1 : 1); });
    var max = 60;
    var cor = { ent: 'var(--info)', ag: 'var(--warn)', mix: 'var(--info)', cob: 'var(--action)' };
    var html = '', sec = '', shown = 0;
    list.forEach(function (e) {
      if (shown >= max) return;
      var s2 = e.dias < 0 ? 'Atrasado' : e.dias <= 7 ? 'Próximos 7 dias' : CA.MES[+e.d.slice(5, 7) - 1] + (e.d.slice(0, 4) !== M.hoje.slice(0, 4) ? ' de ' + e.d.slice(0, 4) : '');
      if (s2 !== sec) { html += '<div class="tl-d">' + esc(s2) + '</div>'; sec = s2; }
      var tit = e.tits ? e.tits.join(' + ') : e.tit;
      var sub = e.t === 'cob' ? e.sub : esc(e.nome) + ' · ' + CA.dshort(e.d).replace(' ', '/') + ' · ' + (e.n > 1 ? e.n + ' itens' : esc(e.sub));
      var right = e.t === 'cob' ? '<span class="r num pv">' + brl(e.valor) + '</span>'
        : e.dias < 0 ? '<span class="chip out">' + (-e.dias) + (e.dias === -1 ? ' dia' : ' dias') + '</span>'
        : '<span class="chip ' + (e.t === 'ag' ? 'warn' : 'act') + '">' + (e.dias === 0 ? 'hoje' : e.dias === 1 ? 'amanhã' : 'em ' + e.dias + ' dias') + '</span>';
      html += '<button type="button" class="tl-i" data-act="' + e.act + '"' + (e.uid ? ' data-uid="' + esc(e.uid) + '"' : '') + (e.cid ? ' data-cid="' + esc(e.cid) + '"' : '') + '><i style="background:' + (e.dias < 0 ? 'var(--out)' : cor[e.t]) + '"></i><span class="m"><b>' + esc(tit) + '</b><span>' + sub + '</span></span>' + right + '</button>';
      shown++;
    });
    if (!list.length) html = '<div class="pn-empty">Nenhum compromisso pela frente.</div>';
    var lastF = M.fin[0];
    return '<section class="panel pa-tl"><div class="panel-h"><h2>Próximos compromissos' + (list.length ? ' <span class="cnt">' + list.length + '</span>' : '') + '</h2>' + lbtn('Agenda', 'go', ' data-go="agenda/prazos"') + '</div><div class="tl">' + html + '</div>'
      + '<div class="tl-f"><button type="button" class="tl-more lnk" data-act="tlMore" hidden></button><span class="tl-last">' + (lastF ? 'Último lançamento: ' + esc(lastF.tipo === 'desp' ? lastF.desc : (lastF.cliente || lastF.desc)) + ', <span class="pv">' + (lastF.tipo === 'desp' ? '− ' + brl(lastF.desp) : brl(lastF.rec)) + '</span> em ' + CA.dshort(lastF.data).replace(' ', '/') : 'Nenhum lançamento ainda') + '</span>' + lbtn('Extrato', 'go', ' data-go="financeiro/extrato"') + '</div></section>';
  }
  CA.painelDrawer = function (kind) {
    var M = CA.M(), P = periodData(M), per = 'últimos ' + P.nM + ' meses';
    if (kind === 'dre') {
      CA.drawer({ title: 'Demonstrativo de resultado', sub: per, body: '<section class="panel dre-p">' + P.dre + '</section><section class="panel" style="margin-top:12px"><div class="panel-h"><h2>Margem líquida por mês</h2></div><div class="panel-b">' + P.marg + '</div></section><div class="takeaways" style="margin-top:12px"><h3>Leituras do período</h3><ul>' + P.tk.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul></div>',
        mount: function (d) { setTimeout(function () { CA.mountCharts(d); }, 30); } });
    } else {
      CA.drawer({ title: 'Leituras do período', sub: per, body: '<div class="takeaways"><ul>' + P.tk.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>' + (P.tkNote ? '<p class="tk-note">Despesas abaixo de 10% da receita costumam indicar custos não lançados (impostos, ferramentas, pró-labore).</p>' : '') + '</div>' });
    }
  };
  function schRow(s) {
    return '<button type="button" class="row" data-act="sch" data-uid="' + esc(s.uid) + '">' + when(s.data, s.dias)
      + '<div class="main"><b>' + esc(s.desc || s.tipo) + '</b><span>' + esc(s.nome) + (s.tipo ? ' · ' + esc(s.tipo) : '') + (s.hora ? ' · ' + esc(s.hora) : '') + ' · ' + prazoTxt(s.dias).replace('vence', 'é') + '</span></div>'
      + (s.open ? '<span class="chip warn">Pendente</span>' : '<span class="chip in">Resolvido</span>') + '</button>';
  }

  /* ---------- Clientes ---------- */
  VIEWS['clientes/base'] = function (M) {
    var q = CA.normS(CA.S.ui.cq || ''), f = CA.S.ui.cf || '';
    var list = M.clients.filter(function (c) {
      if (f && c.tipo !== f) return false;
      if (!q) return true;
      return CA.normS(c.nome + ' ' + c.id + ' ' + c.tel + ' ' + c.fac).indexOf(q) >= 0 || (CA.telDig(q).length >= 4 && CA.telDig(c.tel).indexOf(CA.telDig(q)) >= 0);
    });
    var out = head('Base de acadêmicos', M.clients.length + ' clientes cadastrados', btn(ic('plus') + 'Novo cliente', 'newClient', 'primary'));
    out += '<div class="toolbar"><div class="search">' + ic('search') + '<input type="search" id="cq" placeholder="Buscar por nome, telefone, ID ou faculdade" value="' + esc(CA.S.ui.cq || '') + '" aria-label="Buscar cliente"></div>'
      + '<select id="cf" aria-label="Filtrar por tipo"><option value="">Todos os tipos</option>' + ['Cliente recorrente', 'Cliente não recorrente', 'Contato comercial', 'Recorrente arquivado'].map(function (t) { return '<option' + (t === f ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></div>';
    var groups = [['Cliente recorrente', 'Mensalistas', 'in'], ['Cliente não recorrente', 'Eventuais', 'act'], ['Contato comercial', 'Contatos comerciais', 'info'], ['Recorrente arquivado', 'Mensalistas arquivados', 'mute']];
    var known = groups.map(function (g) { return g[0]; });
    var others = list.filter(function (c) { return known.indexOf(c.tipo) < 0; });
    out += '<div class="groups">';
    var any = false;
    groups.forEach(function (g) {
      var items = list.filter(function (c) { return c.tipo === g[0]; });
      if (!items.length) return; any = true;
      out += clientGroup(M, 'cli-' + g[0], g[1], items, g[2], q);
    });
    if (others.length) { any = true; out += clientGroup(M, 'cli-outros', 'Outros', others, 'mute', q); }
    if (!any) out += empty('Nenhum cliente encontrado', q ? 'Confira a grafia ou busque pelo telefone.' : '');
    out += '</div>';
    return out;
  };

  /* ---------- Clientes: evolução da base ---------- */
  /* Base de clientes = quem já contratou a consultoria, menos os mensalistas que saíram (arquivados).
     Entrada: a data em que passou a ser cliente (cadastro, ou a primeira contratação/pagamento quando é anterior
     ao cadastro ou quando o cliente veio do CRM). Saída: data de arquivamento do mensalista (ou da pausa definitiva,
     ou do último pagamento). Contatos comerciais sem fechamento ficam fora. */
  var CONTATO = 'Contato comercial';
  function baseClientes(M) {
    var crmIds = {}; M.crm.forEach(function (c) { var id = c.r && (c.r['ID Cliente'] || c.r._clientId); if (id) crmIds[id] = 1; });
    var first = {}, put = function (cid, d) { d = CA.normDate(d); if (cid && CA.isISO(d) && (!first[cid] || d < first[cid])) first[cid] = d; };
    M.services.forEach(function (sv) { put(sv.cid, sv.dc); });
    M.fin.forEach(function (f) { if (f.rec > 0) put(f.r && f.r._clientId, f.data); });
    M.rpay.forEach(function (p) { put(p.cid, p.data); });
    var ultPag = {}; M.rpay.forEach(function (p) { var d = CA.normDate(p.data); if (p.cid && CA.isISO(d) && (!ultPag[p.cid] || d > ultPag[p.cid])) ultPag[p.cid] = d; });
    var seen = {}, tels = {}, dups = [], cli = [], ct = [], sem = [], semSaida = [];
    M.clients.forEach(function (c) {
      var uk = c.id || c.uid; if (seen[uk]) return; seen[uk] = 1;
      var tel = CA.telDig(c.tel); if (tel.length >= 8) { if (tels[tel]) dups.push(c.nome + ' / ' + tels[tel]); else tels[tel] = c.nome; }
      var cad = CA.normDate(c.desde), fd = first[c.id], d = cad, origem = 'cadastro';
      if (c.tipo === CONTATO) { ct.push(c); return; }
      if (fd && (!CA.isISO(cad) || fd < cad || crmIds[c.id])) { d = fd; origem = crmIds[c.id] ? 'fechamento' : 'primeira contratação'; }
      if (!CA.isISO(d)) { sem.push(c); return; }
      var mens = c.tipo === 'Cliente recorrente' || c.tipo === 'Recorrente arquivado', saida = null;
      if (c.tipo === 'Recorrente arquivado') {
        var rc = M.rcByCid[c.id], r = rc ? rc.r : {};
        saida = [r['Data Arquivamento'], r['Data Pausa'], ultPag[c.id], r._editedAt, c.r._editedAt].map(CA.normDate).filter(CA.isISO)[0] || null;
        if (saida && saida < d) saida = d;
        if (!saida) semSaida.push(c);
      }
      cli.push({ c: c, d: d, mens: mens, saida: saida, origem: origem });
    });
    cli.sort(function (a, b) { return a.d.localeCompare(b.d); });
    return { cli: cli, ct: ct, sem: sem, dups: dups, semSaida: semSaida };
  }
  VIEWS['clientes/evolucao'] = function (M) {
    var hoje = M.hoje, anoAt = +hoje.slice(0, 4), md = hoje.slice(5), B = baseClientes(M), cli = B.cli, MES = CA.MES3;
    if (!cli.length) return head('Evolução da base', 'Entradas, saídas e tamanho da base de clientes') + empty('Nenhum cliente com data de entrada', 'Preencha a data de cadastro dos clientes para ver a evolução.');
    var u = CA.S.ui, gran = u.cliG || 'trimestre', dm = CA.dbr(hoje).slice(0, 5);
    var fmtP = function (x) { return x == null ? '—' : (x > 0 ? '+' : x < 0 ? '−' : '') + String(Math.round(Math.abs(x) * 10) / 10).replace('.', ',') + '%'; };
    var baseEm = function (d) { return cli.filter(function (x) { return x.d <= d && !(x.saida && x.saida <= d); }).length; };
    var mov = function (a, b) {
      var ent = cli.filter(function (x) { return x.d >= a && x.d <= b; }), sai = cli.filter(function (x) { return x.saida && x.saida >= a && x.saida <= b; });
      var ini = baseEm(CA.dateAddISO(a, -1)), fim = baseEm(b);
      var novosAtivos = ent.filter(function (x) { return !(x.saida && x.saida <= b); });
      return { ini: ini, fim: fim, ent: ent.length, entM: ent.filter(function (x) { return x.mens; }).length, entE: ent.filter(function (x) { return !x.mens; }).length, sai: sai.length,
        novM: novosAtivos.filter(function (x) { return x.mens; }).length, novE: novosAtivos.filter(function (x) { return !x.mens; }).length, ret: fim - novosAtivos.length, its: ent, saiIts: sai };
    };
    var inicio = cli[0].d;

    /* períodos do gráfico */
    var perOf = function (d) { var y = +d.slice(0, 4), m = +d.slice(5, 7); if (gran === 'mes') return [d.slice(0, 8) + '01', CA.monthEnd(d.slice(0, 7))]; if (gran === 'trimestre') { var q = Math.floor((m - 1) / 3) * 3 + 1; return [y + '-' + (q < 10 ? '0' : '') + q + '-01', CA.monthEnd(y + '-' + (q + 2 < 10 ? '0' : '') + (q + 2))]; } return [y + '-01-01', y + '-12-31']; };
    var tickOf = function (a) { if (gran === 'mes') return MES[+a.slice(5, 7) - 1] + '/' + a.slice(2, 4); if (gran === 'trimestre') return Math.ceil(+a.slice(5, 7) / 3) + 'º tri/' + a.slice(2, 4); return a.slice(0, 4); };
    var nomeOf = function (a) { if (gran === 'mes') return CA.ymLabel(a.slice(0, 7)); if (gran === 'trimestre') return Math.ceil(+a.slice(5, 7) / 3) + 'º trimestre de ' + a.slice(0, 4); return 'Ano de ' + a.slice(0, 4); };
    var periods = [], cur = perOf(inicio)[0], g = 0;
    while (cur <= hoje && g++ < 400) { var P = perOf(cur), b = P[1] < hoje ? P[1] : hoje, mv = mov(P[0], b); mv.a = P[0]; mv.b = b; mv.tick = tickOf(P[0]); mv.parcial = P[1] > hoje; periods.push(mv); cur = CA.dateAddISO(P[1], 1); }

    /* indicadores */
    var aIni = anoAt + '-01-01', Y = mov(aIni, hoje), Yb = mov((anoAt - 1) + '-01-01', (anoAt - 1) + '-' + md);
    var cresc = Y.ini ? (Y.fim - Y.ini) / Y.ini * 100 : null;
    var ativosM = cli.filter(function (x) { return x.mens && !x.saida; }).length, ativosE = cli.filter(function (x) { return !x.mens; }).length;
    var kp = function (lb, vl, ft, cls) { return '<div class="ek ek-static' + (cls ? ' ' + cls : '') + '"><span class="ek-t"><span class="ek-l">' + lb + '</span><b class="num">' + vl + '</b><small>' + ft + '</small></span></div>'; };
    var out = head('Evolução da base', 'Quantos clientes entraram, quantos saíram e o tamanho da base em cada período') + '<div class="grid">';
    out += '<div class="ek-row cli-k c12">'
      + kp('Base hoje', String(baseEm(hoje)), ativosM + ' mensalistas ativos · ' + ativosE + ' eventuais')
      + kp('Entraram em ' + anoAt, String(Y.ent), Y.entM + ' mensalistas · ' + Y.entE + ' eventuais' + (Yb.ent || Y.ent ? ' · ' + Yb.ent + ' no mesmo período de ' + (anoAt - 1) : ''), 'up')
      + kp('Saíram em ' + anoAt, String(Y.sai), Y.sai ? 'mensalistas arquivados' : 'nenhuma saída no ano', Y.sai ? 'warn' : '')
      + kp('Crescimento da base em ' + anoAt, cresc == null ? '—' : fmtP(cresc), 'de ' + Y.ini + ' em 1º/jan para ' + Y.fim + ' hoje', Y.fim >= Y.ini ? 'up' : 'down')
      + '</div>';

    /* gráfico único */
    var tip = function (i) {
      var p = periods[i];
      return CA.tipMonth(nomeOf(p.a) + (p.parcial ? ' · até ' + dm : ''), [
        ['Base no início', String(p.ini), 'var(--cli-ret)'],
        ['Entraram', '<b>+' + p.ent + '</b>' + (p.ent ? ' <small>(' + p.entM + ' mens. · ' + p.entE + ' event.)</small>' : ''), 'var(--c-green)'],
        ['Saíram', p.sai ? '<b>−' + p.sai + '</b>' : '0', 'var(--c-red)'],
        ['Base no fim', '<b>' + p.fim + '</b>', 'transparent']
      ], p.ini ? (p.fim === p.ini ? 'Base estável no período' : 'Base ' + (p.fim > p.ini ? 'cresceu ' : 'caiu ') + fmtP((p.fim - p.ini) / p.ini * 100)) : 'Início da base');
    };
    var gseg = '<div class="seg es" role="group">' + [['mes', 'Mês'], ['trimestre', 'Trimestre'], ['ano', 'Ano']].map(function (o) { return '<button type="button" data-act="cliGran" data-v="' + o[0] + '" aria-pressed="' + (gran === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';
    out += '<section class="panel c12 cli-ev"><div class="panel-h"><div><h2>Tamanho da base por ' + ({ mes: 'mês', trimestre: 'trimestre', ano: 'ano' })[gran] + '</h2><p class="muted">Cada coluna é o total de clientes no fim do período: a parte cinza já era cliente, as partes coloridas entraram no período. Em vermelho, abaixo da linha, quem saiu.</p></div>' + gseg + '</div><div class="panel-b">'
      + '<div class="hero-leg"><span><i class="sq" style="background:var(--cli-ret)"></i>Já eram clientes</span><span><i class="sq" style="background:var(--c-green)"></i>Novos mensalistas</span><span><i class="sq" style="background:var(--c-blue)"></i>Novos eventuais</span><span><i class="sq" style="background:var(--c-red)"></i>Saíram</span></div>'
      + CA.chart('cliBase', { kind: 'basemov', height: 340, periods: periods, tip: tip, aria: 'Tamanho da base de clientes por período, com entradas e saídas' }) + '</div></section>';

    /* ano a ano */
    var anos = []; for (var y = +inicio.slice(0, 4); y <= anoAt; y++) anos.push(y);
    var linhas = anos.map(function (yy) {
      var parcial = yy === anoAt, mv = mov(yy + '-01-01', parcial ? hoje : yy + '-12-31'), cr = mv.ini ? (mv.fim - mv.ini) / mv.ini * 100 : null;
      return '<tr><td class="strong">' + yy + (parcial ? '<small>até ' + dm + '</small>' : '') + '</td><td class="r num">' + mv.ini + '</td><td class="r num in">+' + mv.ent + '<small>' + mv.entM + ' mens. · ' + mv.entE + ' event.</small></td><td class="r num ' + (mv.sai ? 'out' : 'muted') + '">' + (mv.sai ? '−' + mv.sai : '0') + '</td><td class="r num strong">' + mv.fim + '</td><td class="r num ' + (cr == null ? 'muted' : cr >= 0 ? 'in' : 'out') + '">' + (cr == null ? 'início' : fmtP(cr)) + '</td></tr>';
    }).join('');
    out += '<section class="panel c7"><div class="panel-h"><h2>Ano a ano</h2></div><div class="panel-b tbl-wrap"><table class="tbl cli-ya"><thead><tr><th>Ano</th><th class="r">Base em 1º/jan</th><th class="r">Entraram</th><th class="r">Saíram</th><th class="r">Base no fim</th><th class="r">Crescimento</th></tr></thead><tbody>' + linhas + '</tbody></table>'
      + '<p class="muted tbl-note">Base no fim = base em 1º/jan + entraram − saíram. Crescimento compara a base no fim com a de 1º de janeiro' + '.</p></div></section>';

    /* ritmo no ano */
    var cl = ['var(--line-strong)', 'var(--c-sky)', 'var(--c-blue)'], ult = anos.slice(-3);
    var series = ult.map(function (yy, k) {
      var c2 = 0, vals = [];
      for (var m = 1; m <= 12; m++) {
        if (yy === anoAt && m > +hoje.slice(5, 7)) { vals.push(null); continue; }
        var mm = (m < 10 ? '0' : '') + m; c2 += cli.filter(function (x) { return x.d.slice(0, 7) === yy + '-' + mm; }).length; vals.push(c2);
      }
      return { type: 'line', color: cl[cl.length - ult.length + k], name: String(yy), values: vals };
    });
    out += '<section class="panel c5"><div class="panel-h"><div><h2>Ritmo de entrada no ano</h2><p class="muted">Novos clientes somados mês a mês</p></div></div><div class="panel-b">'
      + '<div class="hero-leg">' + series.map(function (sr) { return '<span><i class="ln-c" style="background:' + sr.color + '"></i>' + sr.name + '</span>'; }).join('') + '</div>'
      + CA.chart('cliRitmo', { height: 230, labels: MES.slice(), ticks: function (i) { return MES[i]; }, yfmt: function (v) { return String(Math.round(v)); }, series: series,
        tip: function (i) { return CA.tipMonth('Até o fim de ' + CA.MES[i].toLowerCase(), series.map(function (sr) { return [sr.name, sr.values[i] == null ? '—' : '<b>' + sr.values[i] + '</b>', sr.color]; }), ''); } }) + '</div></section>';

    /* leitura */
    var dicas = [], ultima = cli[cli.length - 1].d, diasSem = CA.days(ultima, hoje);
    dicas.push('A base começou ' + anoAt + ' com <b>' + Y.ini + '</b> clientes e está com <b>' + Y.fim + '</b>: entraram ' + Y.ent + ' e saíram ' + Y.sai + (cresc != null ? ' (' + fmtP(cresc) + ').' : '.'));
    if (Yb.ent || Y.ent) dicas.push('Entradas em ' + anoAt + ' até ' + dm + ': <b>' + Y.ent + '</b>, contra <b>' + Yb.ent + '</b> no mesmo período de ' + (anoAt - 1) + '.');
    if (diasSem >= 30) dicas.push('A última entrada de cliente novo foi em <b>' + CA.dbr(ultima) + '</b>, há ' + diasSem + ' dias. Desde então, os serviços foram para clientes que já estavam na base.');
    if (B.ct.length) dicas.push('<b>' + B.ct.length + '</b> ' + (B.ct.length === 1 ? 'contato comercial ainda não fechou e fica' : 'contatos comerciais ainda não fecharam e ficam') + ' fora da base.');
    if (B.semSaida.length) dicas.push('Sem data de saída registrada (contados como ainda na base): ' + B.semSaida.map(function (c) { return esc(c.nome); }).join(', ') + '.');
    if (B.sem.length) dicas.push('<b>' + B.sem.length + '</b> sem data de entrada (fora do gráfico): ' + B.sem.slice(0, 5).map(function (c) { return esc(c.nome); }).join(', ') + '.');
    if (B.dups.length) dicas.push('Possível cadastro duplicado (mesmo telefone): ' + B.dups.slice(0, 4).map(esc).join('; ') + '.');
    out += '<div class="note info c12 cli-notes"><b>Leitura da base</b><ul>' + dicas.map(function (d) { return '<li>' + d + '</li>'; }).join('') + '</ul></div>';
    return out + '</div>';
  };
  function clientGroup(M, key, title, items, tone, q) {
    var rows = items.map(function (c) {
      var rc = M.rcByCid[c.id], nsv = M.services.filter(function (s) { return s.cid === c.id; }).length;
      var sit = rc ? chipFaixa(rc) : (c.status !== 'Ativo' ? '<span class="chip mute">' + esc(c.status) + '</span>' : '');
      return '<tr class="click" data-act="cli" data-cid="' + esc(c.id) + '" data-uid="' + esc(c.uid) + '" tabindex="0"><td><span class="strong">' + esc(c.nome) + '</span><span class="sub">' + esc(c.id) + '</span></td><td class="hide-m num">' + esc(CA.telFmt(c.tel)) + '</td><td class="hide-m">' + esc(c.fac || '—') + '</td><td class="hide-m r">' + nsv + '</td><td class="r">' + sit + '</td></tr>';
    }).join('');
    var tbl = '<div class="tbl-wrap"><table class="tbl stack"><thead><tr><th>Cliente</th><th>WhatsApp</th><th>Faculdade</th><th class="r">Serviços</th><th class="r">Situação</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    var html = grp(key, title, '', items.length, tone, '', tbl);
    return q ? html.replace('<details class="grp"', '<details class="grp" open') : html;
  }
  VIEWS['clientes/acessos'] = function (M) {
    var out = head('Acessos de portal', 'Logins e senhas dos portais das faculdades. As senhas ficam ocultas até você pedir para ver.', btn(ic('plus') + 'Novo acesso', 'newAccess', 'primary'));
    if (!M.access.length) return out + '<div class="panel">' + empty('Nenhum acesso cadastrado') + '</div>';
    var rows = M.access.map(function (a) {
      return '<tr><td><span class="strong">' + esc(a.nome) + '</span><span class="sub">' + esc(a.fac || '—') + '</span></td><td class="num">' + esc(a.login || '—') + (a.login ? ' ' + lbtn(ic('copy'), 'copy', ' data-v="' + esc(a.login) + '" aria-label="Copiar login"') : '') + '</td>'
        + '<td class="num"><span data-pw="' + esc(a.uid) + '">' + (a.senha ? '••••••••' : '—') + '</span>' + (a.senha ? ' ' + lbtn(ic('eye'), 'showPw', ' data-uid="' + esc(a.uid) + '" aria-label="Mostrar senha"') + lbtn(ic('copy'), 'copy', ' data-v="' + esc(a.senha) + '" aria-label="Copiar senha"') : '') + '</td>'
        + '<td class="act">' + lbtn(ic('edit') + 'Editar', 'editAccess', ' data-uid="' + esc(a.uid) + '"') + '</td></tr>';
    }).join('');
    return out + '<div class="groups">' + grp('acessos', 'Acessos cadastrados', '', M.access.length, 'act', '', '<div class="tbl-wrap"><table class="tbl stack"><thead><tr><th>Aluno</th><th>Login</th><th>Senha</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>') + '</div>';
  };

  /* ---------- Mensalidades ---------- */
  VIEWS['mensalidades/situacao'] = function (M) {
    var out = head('Situação dos mensalistas', M.ativos.length + ' ativos · ' + brl(M.mrr) + ' previstos por mês', btn(ic('plus') + 'Novo mensalista', 'newMensalista') + btn(ic('coin') + 'Registrar mensalidade', 'payMens', 'primary'));
    var defs = [['atraso', 'Em atraso', 'out'], ['breve', 'Vencem nos próximos 7 dias', 'warn'], ['emdia', 'Em dia', 'in'], ['semdata', 'Sem vencimento definido', 'info'], ['pausado', 'Pausados', 'mute'], ['inativo', 'Cancelados', 'mute']];
    out += '<div class="groups">';
    defs.forEach(function (d) {
      var items = M.rcl.filter(function (x) { return x.faixa === d[0]; });
      if (!items.length) return;
      var tot = items.reduce(function (t, x) { return t + (x.status === 'Ativo' ? x.cobrar : x.valor); }, 0);
      var rows = items.map(function (x) {
        var act = x.status === 'Ativo' ? lbtn(ic('coin') + 'Registrar', 'payMens', ' data-cid="' + esc(x.cid) + '"') : lbtn(ic('play') + 'Reativar', 'reactivate', ' data-uid="' + esc(x.uid) + '"');
        return '<tr class="click" data-act="cli" data-cid="' + esc(x.cid) + '" tabindex="0"><td><span class="strong">' + esc(x.nome) + '</span><span class="sub">' + esc(x.cid) + (x.dia ? ' · vence todo dia ' + x.dia : '') + '</span></td>'
          + '<td class="r num">' + (x.status === 'Ativo' && x.pagoAberto > 0 ? brl(x.cobrar) + '<span class="sub">falta · ' + brl(x.pagoAberto) + ' já adiantado de ' + brl(x.valor) + '</span>' : brl(x.valor)) + '</td><td class="hide-m num">' + (x.prox ? dbr(x.prox) : '—') + (x.status === 'Ativo' && x.dias !== null ? '<span class="sub">' + prazoTxt(x.dias) + '</span>' : '') + '</td><td class="hide-m num">' + (x.ult ? dbr(x.ult) : '—') + '</td><td class="act">' + act + '</td></tr>';
      }).join('');
      out += grp('rc-' + d[0], d[1], '', items.length, d[2], brl(tot), '<div class="tbl-wrap"><table class="tbl stack"><thead><tr><th>Mensalista</th><th class="r">Valor</th><th>Próximo vencimento</th><th>Último pagamento</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>');
    });
    if (!M.rcl.length) out += '<div class="panel">' + empty('Nenhum mensalista cadastrado', 'Cadastre um cliente como mensalista para acompanhar a cobrança.') + '</div>';
    return out + '</div>';
  };
  VIEWS['mensalidades/competencia'] = function (M) {
    var ym = uiMonth('mcomp');
    var pagos = M.rpay.filter(function (p) { return p.comp === ym; });
    var pagosCid = {}; pagos.forEach(function (p) { pagosCid[p.cid] = (pagosCid[p.cid] || 0) + p.valor; });
    var ativos = M.rcl.filter(function (x) { return x.status === 'Ativo'; });
    var falta = {}; ativos.forEach(function (x) { falta[x.cid] = M.restanteComp(x, ym); });
    var pend = ativos.filter(function (x) { return falta[x.cid] > 0; });
    var totPago = pagos.reduce(function (t, p) { return t + p.valor; }, 0), totPend = pend.reduce(function (t, x) { return t + falta[x.cid]; }, 0);
    var out = head('Competência do mês', 'Quem já pagou e quem falta pagar a mensalidade de ' + esc(CA.ymLabel(ym).toLowerCase()) + '.', monthNav('mcomp', ym));
    out += '<div class="grid" style="margin-bottom:16px"><div class="panel c4"><div class="kpi"><span class="lb">Pago nesta competência</span><span class="vl num pv in">' + brl(totPago) + '</span><span class="ft">' + pagos.length + ' pagamentos</span></div></div>'
      + '<div class="panel c4"><div class="kpi"><span class="lb">Falta receber</span><span class="vl num pv ' + (totPend ? 'warn' : '') + '">' + brl(totPend) + '</span><span class="ft">' + pend.length + ' mensalistas</span></div></div>'
      + '<div class="panel c4"><div class="kpi"><span class="lb">Adimplência</span><span class="vl num">' + (ativos.length ? Math.round((ativos.length - pend.length) / ativos.length * 100) : 0) + '%</span><span class="ft">dos mensalistas ativos</span></div></div></div>';
    var rowsP = pend.map(function (x) {
      var due = x.dia ? CA.dueIn(ym, x.dia) : '';
      return '<tr class="click" data-act="cli" data-cid="' + esc(x.cid) + '" tabindex="0"><td><span class="strong">' + esc(x.nome) + '</span><span class="sub">vence ' + (due ? dbr(due) : '—') + '</span></td><td class="r num">' + brl(falta[x.cid]) + (pagosCid[x.cid] ? '<span class="sub">' + brl(pagosCid[x.cid]) + ' já pago de ' + brl(x.valor) + '</span>' : '') + '</td><td class="act">' + lbtn(ic('coin') + 'Registrar', 'payMens', ' data-cid="' + esc(x.cid) + '" data-comp="' + ym + '"') + '</td></tr>';
    }).join('');
    var rowsOk = pagos.map(function (p) {
      return '<tr><td><span class="strong">' + esc(CA.clientName(p.cid, p.nome)) + '</span><span class="sub">pago em ' + dbr(p.data) + ' · ' + esc(p.forma) + '</span></td><td class="r num">' + brl(p.valor) + '</td><td class="act">' + lbtn(ic('undo') + 'Estornar', 'undoMens', ' data-uid="' + esc(p.uid) + '"', 'danger') + '</td></tr>';
    }).join('');
    var th = '<thead><tr><th>Mensalista</th><th class="r">Valor</th><th></th></tr></thead>';
    return out + '<div class="groups">'
      + grp('comp-pend-' + ym, 'Ainda não pagaram', '', pend.length, 'warn', brl(totPend), pend.length ? '<div class="tbl-wrap"><table class="tbl stack">' + th + '<tbody>' + rowsP + '</tbody></table></div>' : empty('Todos os mensalistas ativos pagaram esta competência'))
      + grp('comp-ok-' + ym, 'Já pagaram', '', pagos.length, 'in', brl(totPago), pagos.length ? '<div class="tbl-wrap"><table class="tbl stack">' + th + '<tbody>' + rowsOk + '</tbody></table></div>' : empty('Nenhum pagamento nesta competência'))
      + '</div>';
  };
  VIEWS['mensalidades/pagamentos'] = function (M) {
    var ym = uiMonth('mpag');
    var list = M.rpay.filter(function (p) { return p.data.slice(0, 7) === ym; });
    var tot = list.reduce(function (t, p) { return t + p.valor; }, 0);
    var out = head('Pagamentos recebidos', 'Mensalidades pelo dia em que o dinheiro entrou.', monthNav('mpag', ym) + btn(ic('coin') + 'Registrar mensalidade', 'payMens', 'primary'));
    var rows = list.map(function (p) {
      return '<tr><td class="num">' + dbr(p.data) + '</td><td><span class="strong">' + esc(CA.clientName(p.cid, p.nome)) + '</span><span class="sub">competência ' + (p.comp ? esc(CA.ymShort(p.comp).toLowerCase()) : '—') + '</span></td><td class="hide-m">' + esc(p.status) + '</td><td class="hide-m">' + esc(p.forma) + '</td><td class="r num strong">' + brl(p.valor) + '</td><td class="act">' + lbtn(ic('undo') + 'Estornar', 'undoMens', ' data-uid="' + esc(p.uid) + '"', 'danger') + '</td></tr>';
    }).join('');
    return out + '<div class="groups">' + grp('mpag-' + ym, 'Mensalidades de ' + CA.ymLabel(ym).toLowerCase(), '', list.length, 'in', brl(tot), list.length ? '<div class="tbl-wrap"><table class="tbl stack"><thead><tr><th>Data</th><th>Mensalista</th><th>Situação</th><th>Forma</th><th class="r">Valor</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' : empty('Nenhuma mensalidade recebida neste mês')) + '</div>';
  };

  /* ---------- Serviços ---------- */
  function svTable(items, mode) {
    var rows = items.map(function (s) {
      var acts = '';
      if (!s.done) acts += lbtn(ic('check') + 'Concluir', 'finish', ' data-uid="' + esc(s.uid) + '"');
      if (s.saldo > 0) acts += lbtn(ic('coin') + 'Receber', 'paySv', ' data-uid="' + esc(s.uid) + '"');
      var col3 = mode === 'done' ? (s.entregue ? dbr(s.entregue) : '—') : (s.prazo ? dbr(s.prazo) + '<span class="sub">' + prazoTxt(s.dias) + '</span>' : '—');
      return '<tr class="click" data-act="sv" data-uid="' + esc(s.uid) + '" tabindex="0"><td><span class="strong">' + esc(s.servico) + '</span><span class="sub">' + esc(s.sid) + ' · ' + esc(s.nome) + (s.extra ? ' · extra de mensalista' : '') + '</span></td>'
        + '<td class="hide-m num">' + col3 + '</td><td class="r num">' + brl(s.total) + '</td><td class="r num ' + (s.saldo > 0 ? 'warn strong' : '') + '">' + (s.saldo > 0 ? brl(s.saldo) : 'Quitado') + '</td><td class="act">' + acts + '</td></tr>';
    }).join('');
    return '<div class="tbl-wrap"><table class="tbl stack"><thead><tr><th>Serviço</th><th>' + (mode === 'done' ? 'Entregue em' : 'Prazo') + '</th><th class="r">Total</th><th class="r">Saldo</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  VIEWS['servicos/andamento'] = function (M) {
    var open = M.services.filter(function (s) { return !s.done; });
    var out = head('Serviços em andamento', open.length + ' em produção · ' + brl(open.reduce(function (t, s) { return t + s.saldo; }, 0)) + ' ainda a receber deles', btn(ic('coin') + 'Registrar recebimento', 'paySv') + btn(ic('plus') + 'Novo serviço', 'newSv', 'primary'));
    var defs = [['Atrasados', 'out', function (s) { return s.dias !== null && s.dias < 0; }], ['Entregar nos próximos 7 dias', 'warn', function (s) { return s.dias !== null && s.dias >= 0 && s.dias <= 7; }], ['Entregar depois', 'act', function (s) { return s.dias !== null && s.dias > 7; }], ['Sem prazo definido', 'mute', function (s) { return s.dias === null; }]];
    out += '<div class="groups">';
    defs.forEach(function (d) {
      var items = open.filter(d[2]).sort(function (a, b) { return (a.prazo || '9').localeCompare(b.prazo || '9'); });
      if (items.length) out += grp('sva-' + d[0], d[0], '', items.length, d[1], '', svTable(items));
    });
    if (!open.length) out += '<div class="panel">' + empty('Nenhum serviço em andamento', 'Use Novo serviço para lançar um trabalho com prazo e valor.') + '</div>';
    return out + '</div>';
  };
  VIEWS['servicos/receber'] = function (M) {
    var items = M.services.filter(function (s) { return s.saldo > 0; });
    var out = head('A receber', brl(M.aReceber) + ' em saldos de serviços', btn(ic('coin') + 'Registrar recebimento', 'paySv', 'primary'));
    var ev = items.filter(function (s) { return !s.extra; }), ex = items.filter(function (s) { return s.extra; });
    out += '<div class="groups">';
    if (ev.length) out += grp('rcv-ev', 'Serviços eventuais', '', ev.length, 'act', brl(ev.reduce(function (t, s) { return t + s.saldo; }, 0)), svTable(ev));
    if (ex.length) out += grp('rcv-ex', 'Extras de mensalistas', '', ex.length, 'warn', brl(ex.reduce(function (t, s) { return t + s.saldo; }, 0)), svTable(ex));
    if (!items.length) out += '<div class="panel">' + empty('Nenhum saldo em aberto', 'Todos os serviços estão quitados.') + '</div>';
    return out + '</div>';
  };
  VIEWS['servicos/concluidos'] = function (M) {
    var done = M.services.filter(function (s) { return s.done; });
    var by = {};
    done.forEach(function (s) { var k = (s.entregue || s.dc || '').slice(0, 7) || 'sem-data'; (by[k] = by[k] || []).push(s); });
    var out = head('Serviços concluídos', done.length + ' entregues · ' + brl(done.reduce(function (t, s) { return t + s.total; }, 0)) + ' contratados');
    out += '<div class="groups">';
    Object.keys(by).sort().reverse().forEach(function (k) {
      var items = by[k].sort(function (a, b) { return (b.entregue || '').localeCompare(a.entregue || ''); });
      out += grp('svd-' + k, k === 'sem-data' ? 'Sem data de entrega' : CA.ymLabel(k), '', items.length, 'in', brl(items.reduce(function (t, s) { return t + s.total; }, 0)), svTable(items, 'done'));
    });
    if (!done.length) out += '<div class="panel">' + empty('Nenhum serviço concluído ainda') + '</div>';
    return out + '</div>';
  };
  VIEWS['servicos/catalogo'] = function (M) {
    var out = head('Catálogo de serviços', 'Valores de referência usados ao lançar serviços.', btn(ic('plus') + 'Novo item', 'newCat', 'primary'));
    var by = {};
    M.catalog.forEach(function (c) { (by[c.cat] = by[c.cat] || []).push(c); });
    out += '<div class="groups">';
    Object.keys(by).sort().forEach(function (k) {
      var rows = by[k].map(function (c) {
        return '<tr><td><span class="strong">' + esc(c.nome) + '</span><span class="sub">' + esc(c.id) + (c.obs ? ' · ' + esc(c.obs) : '') + '</span></td><td class="r num">' + (c.valor ? brl(c.valor) : '—') + '</td><td class="r num hide-m">' + (c.promo ? brl(c.promo) : '—') + '</td><td class="r">' + (c.status === 'Ativo' ? '<span class="chip in">Ativo</span>' : '<span class="chip mute">' + esc(c.status) + '</span>') + '</td><td class="act">' + lbtn(ic('edit') + 'Editar', 'editCat', ' data-uid="' + esc(c.uid) + '"') + '</td></tr>';
      }).join('');
      out += grp('cat-' + k, k, '', by[k].length, 'act', '', '<div class="tbl-wrap"><table class="tbl stack"><thead><tr><th>Serviço</th><th class="r">Referência</th><th class="r">Promocional</th><th class="r">Status</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>');
    });
    if (!M.catalog.length) out += '<div class="panel">' + empty('Catálogo vazio') + '</div>';
    out += '</div>';
    if (M.catalogFora.length) out += '<p class="muted tbl-note" style="margin-top:14px">' + M.catalogFora.length + (M.catalogFora.length === 1 ? ' item que não é serviço ficou fora' : ' itens que não são serviços ficaram fora') + ' do catálogo (' + esc(M.catalogFora.map(function (c) { return c.nome; }).join(', ')) + '). Assinaturas e outros custos se lançam em ' + lbtn(ic('receipt') + 'Lançar despesa', 'newDesp') + '; adiantamentos de alunos, em Registrar mensalidade ou no recebimento do serviço.</p>';
    return out;
  };

  /* ---------- Financeiro ---------- */
  VIEWS['financeiro/resumo'] = function (M) {
    var ym = uiMonth('fres'), m = M.monthOf(ym), p = M.monthOf(CA.ymAdd(ym, -1));
    var desp = M.fin.filter(function (f) { return f.ym === ym && f.tipo === 'desp'; });
    var byG = {}; desp.forEach(function (f) { var g = f.grupo || 'Sem grupo'; byG[g] = (byG[g] || 0) + f.desp; });
    var accYm = { rec: 0, desp: 0 }; M.months.forEach(function (x) { if (x.ym <= ym) { accYm.rec += x.rec; accYm.desp += x.desp; } });
    var out = head('Resultado do mês', 'Receita recebida menos despesas pagas no mês.', monthNav('fres', ym) + btn(ic('receipt') + 'Lançar despesa', 'newDesp', 'primary'));
    out += '<div class="grid">';
    out += '<section class="ledger"><div><div class="lb">Receita de ' + esc(CA.MES[+ym.slice(5, 7) - 1].toLowerCase()) + '</div><div class="vl num pv">' + brl(m.rec) + '</div><div class="ft">' + (function () { var hj = CA.today(); if (ym === hj.slice(0, 7)) { var d = hj.slice(8, 10), pa = 0, py = CA.ymAdd(ym, -1); M.fin.forEach(function (f) { if (f.ym === py && f.rec > 0 && f.data.slice(8, 10) <= d) pa += f.rec; }); return pa ? delta(m.rec, pa).replace('mês anterior', 'mesmo período do mês anterior') : 'mês em andamento · ' + brl(p.rec) + ' no mês anterior'; } return delta(m.rec, p.rec) || 'sem mês anterior para comparar'; })() + '</div></div>'
      + '<div><div class="lb">Despesas</div><div class="vl sm num pv">' + brl(m.desp) + '</div><div class="ft">' + desp.length + ' lançamentos</div></div>'
      + '<div><div class="lb">Lucro líquido do mês</div><div class="vl sm num pv ' + (m.res >= 0 ? 'pos' : 'neg') + '">' + brl(m.res) + '</div><div class="ft">' + (m.rec ? 'margem de ' + Math.round(m.res / m.rec * 100) + '%' : 'sem receita no mês') + (m.pl > 0 && m.rec ? ' · antes do pró-labore ' + Math.round((m.res + m.pl) / m.rec * 100) + '%' : '') + '</div></div>'
      + '<div><div class="lb">Lucro acumulado até este mês</div><div class="vl sm num pv gold">' + brl0(accYm.rec - accYm.desp) + '</div><div class="ft">receita acumulada de ' + brl0(accYm.rec) + '</div></div></section>';
    out += '<section class="panel c6"><div class="panel-h"><h2>Composição da receita</h2></div><div class="panel-b">' + mix(m) + '</div></section>';
    var gk = Object.keys(byG).sort(function (a, b) { return byG[b] - byG[a]; });
    out += '<section class="panel c6"><div class="panel-h"><h2>Despesas por grupo</h2></div><div class="panel-b">' + (gk.length ? '<div class="mix-g">' + gk.map(function (g) { return '<div><span>' + esc(g) + '</span><span class="v num">' + brl(byG[g]) + '</span><span class="mix"><i style="width:' + Math.max(2, byG[g] / byG[gk[0]] * 100) + '%;background:var(--out)"></i></span></div>'; }).join('') + '</div>' : empty('Sem despesas neste mês')) + '</div></section>';
    out += '</div>';
    return out;
  };

  /* ---------- Evolução desde o início (v4.5.0: painel no padrão dos modelos enviados) ---------- */
  var EV = { rec: 'var(--ev-rec-1)', desp: 'var(--ev-desp-1)', luc: 'var(--ev-luc)', area: 'var(--ev-line)', avg: 'var(--ev-avg)' };
  var EV_OR = { mens: '#2FC4A0', event: '#3B9BEA', extra: '#FFB020', outro: '#F2648F' };
  var EV_RANK = ['#4CAF7D', '#F0436A', '#F57C2A', '#7F8790', '#B9C0C8'];
  function pct1(v) { return (Math.round(v * 10) / 10).toString().replace('.', ',') + '%'; }
  function evTip(sr, i, end) {
    var m = sr[i], prev = sr[i - 1];
    return CA.tipMonth(CA.ymLabel(m.ym) + (m.ym === end ? ' · em andamento' : ''), [['Receitas', brl(m.rec), 'var(--ev-rl-1)'], ['Despesas', brl(m.desp), 'var(--ev-cu-1)'], ['Lucro líquido', '<b>' + brl(m.res) + '</b>', 'var(--ev-lq)']],
      (m.rec ? 'Margem de ' + Math.round(m.res / m.rec * 100) + '%' : 'Sem receita no mês') + (prev && prev.rec ? ' · receita ' + varPct(m.rec, prev.rec) + ' sobre ' + CA.MES3[+prev.ym.slice(5, 7) - 1] : '') + '<br>Clique para ver o detalhamento do mês');
  }
  function evPanel(cls, title, sub, body, tools) {
    return '<section class="evp ' + cls + '"><div class="evp-h"><div><h2>' + esc(title) + '</h2>' + (sub ? '<span class="evp-s">' + sub + '</span>' : '') + '</div>' + (tools || '') + '</div><div class="evp-b">' + body + '</div></section>';
  }
  function evLeg(items) { return '<div class="ev-leg">' + items.map(function (x) { return '<span><i class="' + (x[2] || '') + '" style="background:' + x[1] + '"></i>' + esc(x[0]) + '</span>'; }).join('') + '</div>'; }

  VIEWS['financeiro/evolucao'] = function (M) {
    var end = M.hoje.slice(0, 7);
    if (!M.months.length) return head('Evolução desde o início') + '<div class="panel">' + empty('Ainda não há lançamentos financeiros') + '</div>';
    var start = M.months[0].ym, full = CA.monthSeries(M, start, end), ui = CA.S.ui;
    if (!full.length) return head('Evolução desde o início') + '<div class="panel">' + empty('Os lançamentos financeiros estão com data futura', 'Confira a data dos lançamentos no extrato.') + '</div>';
    var acc = 0, accArr = full.map(function (m) { acc += m.res; return Math.round(acc * 100) / 100; });
    var nFull = full.length;
    var diaHj = M.hoje.slice(8, 10), recAte = function (ym) { var t = 0; M.fin.forEach(function (f) { if (f.ym === ym && f.rec > 0 && f.data.slice(8, 10) <= diaHj) t += f.rec; }); return t; };

    // período escolhido
    var yearsAll = []; full.forEach(function (m) { var y = m.ym.slice(0, 4); if (yearsAll.indexOf(y) < 0) yearsAll.push(y); });
    var per = ui.evoPer || 'tudo'; if (per !== 'tudo' && per !== '12m' && per !== '24m' && yearsAll.indexOf(per) < 0) per = 'tudo';
    var sr = per === 'tudo' ? full : per === '12m' ? full.slice(-12) : per === '24m' ? full.slice(-24) : full.filter(function (m) { return m.ym.slice(0, 4) === per; });
    var n = sr.length, pFrom = sr[0].ym, pTo = sr[n - 1].ym, off = full.indexOf(sr[0]);
    var perLabel = per === 'tudo' ? 'desde ' + CA.ymShort(start).toLowerCase() : per === '12m' ? 'nos últimos 12 meses' : per === '24m' ? 'nos últimos 24 meses' : 'em ' + per;
    var pOpts = [['tudo', 'Desde o início'], ['12m', '12 meses'], ['24m', '24 meses']].concat(yearsAll.slice().reverse().map(function (y) { return [y, y]; }));
    var perSeg = '<div class="seg evo-per" role="group" aria-label="Período">' + pOpts.map(function (o) { return '<button type="button" data-act="evoPer" data-k="' + o[0] + '" aria-pressed="' + (per === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';

    var recP = 0, despP = 0, plP = 0, oP = { mens: 0, event: 0, extra: 0, outro: 0 }, best = sr[0];
    sr.forEach(function (m) { recP += m.rec; despP += m.desp; plP += m.pl || 0; oP.mens += m.mens || 0; oP.event += m.event || 0; oP.extra += m.extra || 0; oP.outro += m.outro || 0; if (m.rec > best.rec) best = m; });
    var resP = recP - despP, margP = recP ? resP / recP * 100 : 0;
    var firstDesp = full.filter(function (m) { return m.desp > 0; })[0];
    var out = head('Evolução desde o início', 'Desde ' + esc(CA.ymLabel(start).toLowerCase()) + ' · ' + nFull + ' meses de operação. Clique em um mês do gráfico de resultados para ver o detalhamento.', perSeg);

    /* ===== 1. Painel principal (modelo enviado) ===== */
    // desenho pequeno dentro de cada cartão: a mesma grandeza mês a mês (o mês em andamento fica de fora)
    var fechados = sr.length > 2 && sr[sr.length - 1].ym === end ? sr.slice(0, -1) : sr;
    // miniaturas dos cartões: curva suave (sem passar do valor real) e colunas em HTML, que ficam nítidas em qualquer largura
    var suave = function (P) {
      var n = P.length, d = [], t = [], i;
      for (i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
      for (i = 0; i < n; i++) t.push(!i ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
      var s = 'M' + P[0][0].toFixed(2) + ',' + P[0][1].toFixed(2);
      for (i = 0; i < n - 1; i++) { var h = (P[i + 1][0] - P[i][0]) / 3; s += 'C' + (P[i][0] + h).toFixed(2) + ',' + (P[i][1] + t[i] * h).toFixed(2) + ' ' + (P[i + 1][0] - h).toFixed(2) + ',' + (P[i + 1][1] - t[i + 1] * h).toFixed(2) + ' ' + P[i + 1][0].toFixed(2) + ',' + P[i + 1][1].toFixed(2); }
      return s;
    };
    var nK = 0, linhaK = function (vals) {
      if (vals.length < 2) return '';
      var mx = Math.max.apply(null, vals.concat([1])), mn = Math.min.apply(null, vals.concat([0])), id = 'evk' + (++nK);
      var d = suave(vals.map(function (v, i) { return [i * 100 / (vals.length - 1), 30 - (v - mn) / ((mx - mn) || 1) * 26]; }));
      return '<svg class="evk-s" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset="1" stop-color="#fff" stop-opacity=".02"/></linearGradient></defs><path d="' + d + 'L100,32L0,32Z" fill="url(#' + id + ')"/><path class="l" d="' + d + '"/></svg>';
    };
    var colsK = function () {
      var mx = Math.max.apply(null, sr.map(function (m) { return m.rec; }).concat([1]));
      return '<div class="evk-s evk-c" aria-hidden="true">' + sr.map(function (m) { return '<i' + (m === best ? ' class="b"' : '') + ' style="height:' + Math.max(6, m.rec / mx * 100).toFixed(1) + '%"></i>'; }).join('') + '</div>';
    };
    var ICK = { rec: '<path d="M4 17l5-5 4 3 7-8M15 7h5v5"/>', luc: '<path d="M12 3v18M16.5 7.5C16 6 14.4 5.2 12 5.2c-2.6 0-4.4 1.2-4.4 3.1 0 4.3 9 2.4 9 6.9 0 2.1-2 3.4-4.6 3.4-2.4 0-4.3-1-4.9-2.7"/>', desp: '<path d="M4 7l5 5 4-3 7 8M15 17h5v-5"/>', best: '<path d="M12 4l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4L4.2 9.7l5.4-.8z"/>' };
    var card = function (cls, ico, lb, vl, ft, spark) { return '<div class="evk ' + cls + '"><div class="evk-h"><span class="evk-i" aria-hidden="true"><svg viewBox="0 0 24 24">' + ICK[ico] + '</svg></span><span class="evk-l">' + lb + '</span></div><span class="evk-v num">' + vl + '</span><span class="evk-f">' + ft + '</span>' + spark + '</div>'; };
    var cards = '<div class="evd-k">'
      + card('evk-1', 'rec', 'Receita', brl(recP), 'média de ' + brl(recP / n) + ' por mês', linhaK(fechados.map(function (m) { return m.rec; })))
      + card('evk-2', 'luc', 'Lucro líquido', brl(resP), recP ? 'margem de ' + pct1(margP) : 'sem receita no período', linhaK(fechados.map(function (m) { return m.res; })))
      + card('evk-3', 'desp', 'Despesas', brl(despP), recP ? pct1(despP / recP * 100) + ' da receita' : 'sem receita no período', linhaK(fechados.map(function (m) { return m.desp; })))
      + card('evk-4', 'best', 'Melhor mês', brl(best.rec), esc(CA.ymLabel(best.ym).toLowerCase()), colsK())
      + '</div>';
    var selYm = ui.evoSel && ui.evoSel >= pFrom && ui.evoSel <= pTo ? ui.evoSel : (pTo === end && +diaHj < 8 && n > 1 ? sr[n - 2].ym : pTo), si = 0;
    sr.forEach(function (m, i) { if (m.ym === selYm) si = i; });
    var avgFull = CA.movAvg(full.map(function (m) { return m.rec; }), 3), avg = sr.map(function (m, i) { return avgFull[off + i]; });
    // Análise de resultados: por mês ou somada por trimestre
    var tri = !!ui.arTri, items, isel = si;
    if (!tri) items = sr.map(function (m) { return { ym: m.ym, rec: m.rec, desp: m.desp, res: m.res, partial: m.ym === end, ms: [m] }; });
    else {
      items = []; var gq = {};
      sr.forEach(function (m) { var q = Math.floor((+m.ym.slice(5, 7) - 1) / 3) + 1, key = m.ym.slice(0, 4) + q, it = gq[key];
        if (!it) { it = gq[key] = { lab: q + 'T' + m.ym.slice(2, 4), q: q, y: m.ym.slice(0, 4), rec: 0, desp: 0, res: 0, ms: [], partial: false }; items.push(it); }
        it.rec += m.rec; it.desp += m.desp; it.res += m.res; it.ms.push(m); if (m.ym === end) it.partial = true; });
      items.forEach(function (it, i) { it.rec = Math.round(it.rec * 100) / 100; it.desp = Math.round(it.desp * 100) / 100; it.res = Math.round(it.res * 100) / 100; if (it.ms.length < 3) it.incompleto = true; if (it.ms.some(function (m0) { return m0.ym === selYm; })) isel = i; });
    }
    var qTip = function (i) {
      var it = items[i], p = items[i - 1], nm = CA.MES3[+it.ms[0].ym.slice(5, 7) - 1] + (it.ms.length > 1 ? ' a ' + CA.MES3[+it.ms[it.ms.length - 1].ym.slice(5, 7) - 1] : '');
      return CA.tipMonth(it.q + 'º trimestre de ' + it.y + ' · ' + nm + (it.partial ? ' · em andamento' : it.incompleto ? ' · só ' + it.ms.length + (it.ms.length === 1 ? ' mês' : ' meses') + ' no período' : ''),
        [['Receitas', brl(it.rec), 'var(--ev-rl-1)'], ['Despesas', brl(it.desp), 'var(--ev-cu-1)'], ['Lucro líquido', '<b>' + brl(it.res) + '</b>', 'var(--ev-lq)']],
        (it.rec ? 'Margem de ' + Math.round(it.res / it.rec * 100) + '%' : 'Sem receita no trimestre') + (p && p.rec && !p.incompleto && !it.incompleto && !it.partial ? ' · receita ' + varPct(it.rec, p.rec) + ' sobre o trimestre anterior' : '') + '<br>Clique para ver o detalhamento do último mês');
    };
    var resChart = '<div class="evplot">' + CA.chart('evRes', { kind: 'evres', fill: true, quarters: tri, aria: 'Receitas, despesas e lucro ' + (tri ? 'por trimestre ' : 'de cada mês ') + perLabel, items: items, sel: isel,
      tip: function (i) { return tri ? qTip(i) : evTip(sr, i, end); }, onPick: function (i) { var it = items[i]; CA.S.ui.evoSel = it.ms[it.ms.length - 1].ym; CA.render(); } }) + '</div>';
    var arCtl = '<div class="ar-ctl"><button type="button" class="evsw" data-act="arTri" aria-pressed="' + tri + '" aria-label="Somar por trimestre"><i aria-hidden="true"></i>Trimestral</button><div class="ar-tabs" role="group" aria-label="Período">'
      + [['12m', '12 meses'], ['24m', '24 meses'], ['tudo', 'Máx.']].map(function (o) { return '<button type="button" data-act="evoPer" data-k="' + o[0] + '" aria-pressed="' + (per === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
    var recChart = '<div class="evplot">' + CA.chart('evRec', { kind: 'evarea', fill: true, aria: 'Evolução da receita ' + perLabel, months: sr, avg: avg, partialLast: pTo === end,
      tip: function (i) { var m = sr[i], p = sr[i - 1]; return CA.tipMonth(CA.ymLabel(m.ym) + (m.ym === end ? ' · em andamento' : ''), [['Receita', '<b>' + brl(m.rec) + '</b>', EV.area], ['Média dos últimos 3 meses', avg[i] == null ? '—' : brl(avg[i]), EV.avg]], p && p.rec ? varPct(m.rec, p.rec) + ' sobre ' + CA.ymLabel(p.ym).toLowerCase() : ''); } }) + '</div>';
    var mgTxt = recP ? 'De cada R$ 100,00 recebidos, ' + brl(Math.max(-9e9, resP / recP * 100)) + ' viraram lucro' : 'Sem receita no período';
    var mgChart = '<div class="evplot">' + CA.chart('evMg', { kind: 'evring', fill: true, aria: 'Margem líquida ' + perLabel, pct: margP,
      tip: CA.tipMonth('Margem líquida ' + perLabel, [['Receita', brl(recP), EV.rec], ['Despesas', brl(despP), EV.desp], ['Lucro líquido', '<b>' + brl(resP) + '</b>', EV.luc]], plP > 0 && recP ? 'Antes do pró-labore: ' + pct1((resP + plP) / recP * 100) : 'Lucro líquido dividido pela receita') }) + '</div>';
    var orSl = [['mens', 'Mensalidades', 'Mensalidades'], ['event', 'Serviços eventuais', 'Eventuais'], ['extra', 'Extras de mensalistas', 'Extras'], ['outro', 'Outros e consolidados', 'Outros']].map(function (t) { return { label: t[1], curto: t[2], value: Math.round(oP[t[0]] * 100) / 100, color: EV_OR[t[0]] }; });
    var orChart = '<div class="evplot">' + CA.chart('evOr', { kind: 'evdonut', fill: true, aria: 'Receita por origem ' + perLabel, slices: orSl, center: { v: brl(recP), l: 'receita' }, emptyText: 'Sem receita no período' }) + '</div>';
    var firstDet = full.filter(function (m) { return (m.mens || 0) + (m.event || 0) + (m.extra || 0) > 0; })[0];
    var orNote = oP.outro > 0 && firstDet && pFrom < firstDet.ym ? ' · até ' + esc(CA.lbl(CA.ymAdd(firstDet.ym, -1))) + ' lançada como total único' : '';
    var orLeg = '<div class="ev-leg ev-leg-v">' + orSl.filter(function (x) { return x.value > 0; }).map(function (x) { return '<span title="' + esc(x.label) + '"><i style="background:' + x.color + '"></i><em>' + esc(x.curto) + '</em><b class="num">' + pct1(x.value / (recP || 1) * 100) + '</b></span>'; }).join('') + '</div>';
    out += '<div class="evd">' + cards
      + evPanel('evd-res', 'Análise de resultados', 'Receitas, despesas e lucro ' + (tri ? 'por trimestre ' : 'mês a mês ') + esc(perLabel), '<div class="ar-leg">' + evLeg([['Receitas', 'var(--ev-rl-1)'], ['Despesas', 'var(--ev-cu-1)'], ['Lucro líquido', 'var(--ev-lq)', 'ln lq']]) + '</div>' + resChart, arCtl)
      + evPanel('evd-mg', 'Margem líquida', esc(perLabel.charAt(0).toUpperCase() + perLabel.slice(1)), mgChart + '<p class="ev-cap">' + mgTxt + '</p>')
      + evPanel('evd-rc', 'Evolução da receita', 'Total recebido em cada mês, com a média dos últimos 3 meses', recChart + evLeg([['Receita', EV.area], ['Média de 3 meses', EV.avg, 'ds']]))
      + evPanel('evd-or', 'Receita por origem', esc(perLabel.charAt(0).toUpperCase() + perLabel.slice(1)) + orNote, orChart + orLeg)
      + '</div>';
    if (firstDesp && firstDesp.ym > pFrom) out += '<div class="note info">As despesas passaram a ser lançadas em ' + esc(CA.ymLabel(firstDesp.ym).toLowerCase()) + '. Antes disso, o lucro de cada mês aparece igual à receita.</div>';

    /* ===== 2. Indicadores do negócio ===== */
    var years = {}; full.forEach(function (x) { var y = x.ym.slice(0, 4); var o = years[y] || (years[y] = { y: y, rec: 0, desp: 0, res: 0, meses: 0 }); o.rec += x.rec; o.desp += x.desp; o.res += x.res; o.meses++; });
    var ys = Object.keys(years).sort().map(function (k) { return years[k]; });
    var curY = end.slice(0, 4), curM = +end.slice(5, 7), prevY = String(+curY - 1);
    var ytd = function (y) { var t = { rec: 0, res: 0 }, lim = y + M.hoje.slice(4); M.fin.forEach(function (f) { if (f.data && f.data.slice(0, 4) === y && f.data <= lim) { t.rec += f.rec || 0; t.res += (f.rec || 0) - (f.desp || 0); } }); return t; };
    var a = ytd(curY), b = ytd(prevY), temAnt = !!years[prevY] && b.rec > 0;
    var dHj = CA.dbr(M.hoje).slice(0, 5);

    /* Crescimento: "Ano até hoje" (1º/jan até hoje contra o mesmo intervalo do ano anterior; recomeça na virada do ano)
       ou "Últimos 12 meses" (12 meses fechados contra os 12 anteriores; não zera na virada do ano). */
    var cm = ui.cresMode === '12m' ? '12m' : 'ano';
    var fech = full.filter(function (m0) { return m0.ym < end; }), u12 = fech.slice(-12), a12 = fech.length >= 24 ? fech.slice(-24, -12) : null;
    var soma = function (arr) { var t = { rec: 0, res: 0 }; (arr || []).forEach(function (m0) { t.rec += m0.rec; t.res += m0.res; }); return t; };
    var C1, C0, nm1, nm0, perTxt, bl;
    if (cm === 'ano') {
      C1 = a; C0 = temAnt ? b : null; nm1 = curY; nm0 = prevY;
      perTxt = '1º de janeiro a ' + dHj + ' de ' + curY + ' contra o mesmo intervalo de ' + prevY + '. Na virada do ano a comparação recomeça.';
      bl = years[prevY] && years[prevY].rec > 0 ? { t: 'Receita de ' + curY + ' até hoje contra ' + prevY + ' inteiro', v: a.rec, base: years[prevY].rec, l1: curY + ' até hoje', l0: prevY + ' inteiro' } : null;
    } else {
      C1 = soma(u12); C0 = a12 ? soma(a12) : null;
      nm1 = u12.length ? CA.lbl(u12[0].ym) + ' a ' + CA.lbl(u12[u12.length - 1].ym) : '—'; nm0 = a12 ? CA.lbl(a12[0].ym) + ' a ' + CA.lbl(a12[11].ym) : '—';
      perTxt = 'Os 12 últimos meses fechados (' + nm1 + ') contra os 12 anteriores (' + nm0 + '). Não zera na virada do ano.';
      bl = C0 ? { t: 'Receita dos últimos 12 meses contra os 12 anteriores', v: C1.rec, base: C0.rec, l1: nm1, l0: nm0 } : null;
    }
    var gTip = function (nmI, x, y0) { return CA.tipMonth(nmI + (cm === 'ano' ? ' · 1º/jan a ' + dHj : ' · 12 meses'), [[nm1, '<b>' + brl(x) + '</b>', EV.rec], [nm0, y0 == null ? '—' : brl(y0), 'var(--ev-gz-1)']], y0 ? (x >= y0 ? 'Cresceu ' : 'Caiu ') + pct1(Math.abs(x / y0 - 1) * 100) + ' · referência: crescer 20% ou mais' : 'Sem período anterior para comparar'); };
    var bullet = '';
    if (bl) {
      var mxb = Math.max(bl.v, bl.base) * 1.08, pc = Math.round(bl.v / bl.base * 100);
      bullet = '<div class="evb"><div class="evb-h"><span>' + esc(bl.t) + '</span><b class="num">' + pc + '%</b></div>'
        + '<div class="evb-t"><i class="evb-z" style="width:' + (bl.base / mxb * 100).toFixed(2) + '%"></i><i class="evb-v" style="width:' + (bl.v / mxb * 100).toFixed(2) + '%"></i><i class="evb-m" style="left:' + (bl.base / mxb * 100).toFixed(2) + '%"></i></div>'
        + '<div class="evb-f num"><span>' + brl(bl.v) + ' · ' + esc(bl.l1) + '</span><span>' + brl(bl.base) + ' · ' + esc(bl.l0) + '</span></div></div>';
    }
    var cSeg = '<div class="seg sm" role="group" aria-label="Forma de comparar">' + [['ano', 'Ano até hoje'], ['12m', 'Últimos 12 meses']].map(function (o) { return '<button type="button" data-act="cresMode" data-k="' + o[0] + '" aria-pressed="' + (cm === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';
    var gauges = '<div class="evg">'
      + '<div class="evg-i"><span class="evg-t">Receita</span>' + CA.chart('evG1', { kind: 'evneedle', height: 190, aria: 'Crescimento da receita', ratio: C0 && C0.rec > 0 ? C1.rec / C0.rec : null, tip: gTip('Receita', C1.rec, C0 ? C0.rec : null) }) + '</div>'
      + '<div class="evg-i"><span class="evg-t">Lucro líquido</span>' + CA.chart('evG2', { kind: 'evneedle', height: 190, aria: 'Crescimento do lucro líquido', ratio: C0 && C0.res > 0 ? C1.res / C0.res : null, tip: gTip('Lucro líquido', C1.res, C0 ? C0.res : null) }) + '</div></div>'
      + evLeg([['Caiu', 'var(--out)'], ['Cresceu até 20%', 'var(--warn)'], ['Cresceu mais de 20%', 'var(--in)']])
      + (cm === 'ano' && curM === 1 ? '<p class="ev-note">Começo de ano: com poucos dias, a comparação oscila bastante. Use "Últimos 12 meses" para uma visão estável.</p>' : '');

    /* Índices do negócio: cada um responde uma pergunta, com barra, referência, frase em reais e o cálculo no balão */
    var cl12 = u12, r12 = 0, d12 = 0;
    cl12.forEach(function (m0) { r12 += m0.rec; d12 += m0.desp; });
    var det = fech.filter(function (m0) { return (m0.mens || 0) + (m0.event || 0) + (m0.extra || 0) > 0; }).slice(-12), dm = 0, dr = 0;
    det.forEach(function (m0) { dm += m0.mens || 0; dr += m0.rec; });
    var mean = cl12.length ? r12 / cl12.length : 0, sd = cl12.length ? Math.sqrt(cl12.reduce(function (t, m0) { return t + Math.pow(m0.rec - mean, 2); }, 0) / cl12.length) : 0;
    var ini12 = cl12.length ? cl12[0].ym : end, cli = {}, cliT = 0;
    M.fin.forEach(function (f) { if (f.rec > 0 && f.ym >= ini12 && f.ym < end && f.cliente) { cli[f.cliente] = (cli[f.cliente] || 0) + f.rec; cliT += f.rec; } });
    var top = Object.keys(cli).sort(function (x, y) { return cli[y] - cli[x]; })[0], nCli = Object.keys(cli).length;
    var jan = cl12.length ? CA.lbl(cl12[0].ym) + ' a ' + CA.lbl(cl12[cl12.length - 1].ym) : '';
    var cem = function (p) { return brl(p); };
    var IND = [];
    var vD = r12 ? d12 / r12 * 100 : null;
    IND.push({ nm: 'Despesas sobre a receita', v: vD, ref: 30, menor: true, max: Math.max(60, (vD || 0) * 1.15), refTxt: 'até 30%',
      frase: vD == null ? 'Sem receita nos últimos 12 meses.' : 'De cada R$ 100,00 recebidos, ' + cem(vD) + ' foram para despesas.',
      tip: CA.tipMonth('Despesas sobre a receita', [['Despesas (12 meses)', brl(d12), EV.desp], ['Receita (12 meses)', brl(r12), EV.rec], ['Resultado', '<b>' + (vD == null ? '—' : pct1(vD)) + '</b>', EV.desp]], 'Conta: despesas ÷ receita, de ' + jan + '. Se passar de 30%, revise assinaturas e custos fixos antes de aumentar preços.') });
    var vR = dr ? dm / dr * 100 : null;
    IND.push({ nm: 'Receita de mensalidades', v: vR, ref: 40, menor: false, max: 100, refTxt: '40% ou mais',
      frase: vR == null ? 'Ainda não há meses com a origem da receita separada.' : 'De cada R$ 100,00, ' + cem(vR) + ' vêm de mensalistas: é a parte da receita que se repete todo mês.',
      tip: CA.tipMonth('Receita recorrente', [['Mensalidades', brl(dm), EV_OR.mens], ['Receita total', brl(dr), EV.rec], ['Resultado', '<b>' + (vR == null ? '—' : pct1(vR)) + '</b>', EV_OR.mens]], det.length ? 'Conta: mensalidades ÷ receita, em ' + det.length + (det.length === 1 ? ' mês' : ' meses') + ' com a origem separada (desde ' + CA.ymLabel(det[0].ym).toLowerCase() + '). Quanto maior, mais previsível o caixa: vale converter clientes avulsos em planos mensais.' : 'Sem meses com origem separada.') });
    var vC = cliT ? cli[top] / cliT * 100 : null;
    IND.push({ nm: 'Peso do maior cliente', v: vC, ref: 25, menor: true, max: Math.max(50, (vC || 0) * 1.15), refTxt: 'até 25%',
      frase: vC == null ? 'Sem recebimentos com o cliente identificado nos últimos 12 meses.' : 'O cliente que mais pagou responde por ' + pct1(vC) + ' da receita com cliente identificado (' + nCli + (nCli === 1 ? ' cliente' : ' clientes') + ').',
      tip: CA.tipMonth('Maior cliente · ' + (top || '—'), [['Pago por ele', brl(top ? cli[top] : 0), EV_OR.event], ['Receita com cliente identificado', brl(cliT), EV.rec], ['Resultado', '<b>' + (vC == null ? '—' : pct1(vC)) + '</b>', EV_OR.event]], 'Conta: o que o maior cliente pagou ÷ receita com cliente identificado, de ' + jan + '. Acima de 25%, a perda de um único cliente pesa muito no mês.') });
    var vO = mean ? sd / mean * 100 : null;
    IND.push({ nm: 'Oscilação mensal da receita', v: vO, ref: 30, menor: true, max: Math.max(60, (vO || 0) * 1.15), refTxt: 'até 30%',
      frase: vO == null ? 'Sem meses fechados para medir.' : 'Num mês comum, a receita fica cerca de ' + brl(sd) + ' acima ou abaixo da média de ' + brl(mean) + '.',
      tip: CA.tipMonth('Oscilação da receita', [['Média por mês', brl(mean), EV.area], ['Variação típica', brl(sd), EV.avg], ['Resultado', '<b>' + (vO == null ? '—' : pct1(vO)) + '</b>', EV.avg]], 'Conta: desvio padrão ÷ média da receita mensal, de ' + jan + '. Quanto menor, mais fácil planejar. Mensalidades e entradas parceladas ajudam a reduzir.') });
    var indic = CA.chart('evInd', { kind: 'evind', rows: IND });

    // receita por tipo de serviço no período
    var rt = CA.receitaPorTipo(M, pFrom + '-01', pTo + '-31'), RTN = { mensalidades: 'Mensalidades', tcc: 'TCC', relatorios: 'Relatórios', atividades: 'Atividades', outros: 'Outros serviços' };
    var rows = Object.keys(rt.grupos).filter(function (k) { return rt.grupos[k] > 0; }).sort(function (x, y) { return rt.grupos[y] - rt.grupos[x]; }).map(function (k, i) {
      var v = rt.grupos[k]; return { name: RTN[k], v: v, color: EV_RANK[i] || EV_RANK[4], tip: CA.tipMonth(RTN[k], [['Recebido', '<b>' + brl(v) + '</b>', EV_RANK[i] || EV_RANK[4]], ['Participação', pct1(v / rt.total * 100), EV_RANK[i] || EV_RANK[4]]], 'Recebimentos com o serviço identificado ' + perLabel) };
    });
    var hb = CA.chart('evTipo', { kind: 'evhbars', height: Math.max(170, Math.min(300, rows.length * 60)), aria: 'Receita por tipo de serviço', rows: rows, emptyText: 'Sem recebimentos com o serviço identificado neste período' });
    out += '<div class="evi">'
      + evPanel('evi-g', 'Crescimento', esc(perTxt), '<div class="evc-seg">' + cSeg + '</div>' + bullet + gauges)
      + evPanel('evi-r', 'Índices do negócio', esc(jan) + ' · meses fechados', indic + '<p class="ev-note">Toque em um índice para ver a conta. A marca na barra é a referência.</p>')
      + evPanel('evi-t', 'Receita por tipo de serviço', 'Recebimentos com o serviço identificado ' + esc(perLabel) + (rt.primeiraData && rt.primeiraData.slice(0, 7) > pFrom ? '. O tipo de serviço passou a ser registrado em ' + esc(CA.ymLabel(rt.primeiraData.slice(0, 7)).toLowerCase()) + '.' : ''), hb)
      + '</div>';

    /* ===== 3. Mês selecionado ===== */
    var m = sr[si], prevM = M.monthOf(CA.ymAdd(m.ym, -1)), lyM = M.monthOf(CA.ymAdd(m.ym, -12)), partial = m.ym === end;
    var nav = '<div class="mnav"><button type="button" class="btn-ghost sm" data-act="evoSel" data-k="' + CA.ymAdd(m.ym, -1) + '"' + (si === 0 ? ' disabled' : '') + ' aria-label="Mês anterior">‹</button><button type="button" class="btn-ghost sm" data-act="evoSel" data-k="' + CA.ymAdd(m.ym, 1) + '"' + (si === n - 1 ? ' disabled' : '') + ' aria-label="Próximo mês">›</button></div>';
    var dl = function (k, v, sub) { return '<div class="dt-i"><dt>' + k + '</dt><dd class="num pv">' + v + '</dd>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>'; };
    var detail = '<dl class="dt">'
      + dl('Receita', '<span class="in">' + brl(m.rec) + '</span>', partial ? (recAte(prevM.ym) ? varPct(m.rec, recAte(prevM.ym)) + ' sobre ' + CA.MES3[+prevM.ym.slice(5, 7) - 1] + ' até o dia ' + +diaHj : 'mês em andamento') : prevM.rec ? varPct(m.rec, prevM.rec) + ' sobre ' + CA.MES3[+prevM.ym.slice(5, 7) - 1] : '')
      + dl('Despesas', '<span class="out">' + brl(m.desp) + '</span>', m.rec ? pct1(m.desp / m.rec * 100) + ' da receita' : '')
      + dl('Lucro líquido', '<b>' + brl(m.res) + '</b>', (m.rec ? 'margem de ' + Math.round(m.res / m.rec * 100) + '%' : 'sem receita no mês'))
      + dl('Mesmo mês de ' + lyM.ym.slice(0, 4), lyM.ym >= start ? brl(partial ? recAte(lyM.ym) : lyM.rec) : '—', lyM.ym >= start ? (partial ? 'até o dia ' + +diaHj + (recAte(lyM.ym) ? ' · receita ' + varPct(m.rec, recAte(lyM.ym)) : '') : lyM.rec ? 'receita ' + varPct(m.rec, lyM.rec) : '') : 'sem histórico')
      + dl('Acumulado até aqui', brl(accArr[off + si] || 0), 'lucro somado desde o início')
      + '</dl>';
    var orM = [['mens', 'Mensalidades'], ['event', 'Serviços eventuais'], ['extra', 'Extras de mensalistas'], ['outro', 'Outros e consolidados']].map(function (t) { return { label: t[1], value: m[t[0]] || 0, color: EV_OR[t[0]] }; });
    var gmap = {}; M.fin.forEach(function (f) { if (f.tipo !== 'desp' || f.ym !== m.ym) return; var g = f.grupo || 'Sem grupo'; gmap[g] = (gmap[g] || 0) + f.desp; });
    var gcolors = ['#F2648F', '#FFB020', '#3B9BEA', '#2FC4A0', '#9B7BEA', '#7F8790', '#B9C0C8'];
    var gsl = Object.keys(gmap).sort(function (x, y) { return gmap[y] - gmap[x]; }).map(function (g, i) { return { label: g, value: gmap[g], color: gcolors[i] || gcolors[6] }; });
    var dleg = function (sl, t) { return t ? '<div class="ev-dl">' + sl.filter(function (x) { return x.value > 0; }).map(function (x) { return '<span class="sw" style="background:' + x.color + '"></span><span>' + esc(x.label) + '</span><span class="num">' + brl(x.value) + ' · ' + pct1(x.value / t * 100) + '</span>'; }).join('') + '</div>' : ''; };
    var mLab = esc(CA.ymLabel(m.ym));
    out += '<div class="grid evm">'
      + '<section class="evp c4"><div class="evp-h"><div><h2>' + mLab + '</h2><span class="evp-s">' + (partial ? 'Mês em andamento' : 'Detalhamento do mês') + '</span></div>' + nav + '</div><div class="evp-b">' + detail + '</div></section>'
      + evPanel('c4', 'Receita do mês por origem', mLab, CA.chart('evOrM', { kind: 'evdonut', height: 180, aria: 'Receita do mês por origem', slices: orM, center: { v: brl(m.rec), l: 'receita' }, emptyText: 'Sem receita neste mês' }) + dleg(orM, m.rec))
      + evPanel('c4', 'Despesas do mês por grupo', mLab, CA.chart('evDpM', { kind: 'evdonut', height: 180, aria: 'Despesas do mês por grupo', slices: gsl, center: { v: brl(m.desp), l: 'despesas' }, emptyText: 'Nenhuma despesa lançada neste mês' }) + dleg(gsl, m.desp))
      + '</div>';

    /* ===== 4. Ano a ano + resumo ===== */
    var closedCur = full.filter(function (x) { return x.ym.slice(0, 4) === curY && x.ym < end; }), last3 = full.filter(function (x) { return x.ym < end; }).slice(-3);
    var proj = null;
    if (years[curY] && curM < 12 && last3.length === 3) {
      var aR = last3.reduce(function (t, x) { return t + x.rec; }, 0) / 3, aD = last3.reduce(function (t, x) { return t + x.desp; }, 0) / 3, rest = 12 - closedCur.length;
      var cR = closedCur.reduce(function (t, x) { return t + x.rec; }, 0), cD = closedCur.reduce(function (t, x) { return t + x.desp; }, 0);
      proj = { y: curY, rec: Math.round(cR + aR * rest), desp: Math.round(cD + aD * rest), rest: rest, aR: aR };
      proj.res = proj.rec - proj.desp;
    }
    var bars = ys.map(function (o) { return { lab: o.y + (o.meses < 12 ? (o.y === curY ? ' (até ' + CA.MES3[curM - 1] + ')' : ' (' + o.meses + ' meses)') : ''), o: o, pj: false }; });
    if (proj) bars.push({ lab: curY + ' projetado', o: proj, pj: true });
    var yoyBars = CA.chart('evYoy', { kind: 'evcols', height: 300, valueLabels: true, labelOrder: [0, 2, 1], barMax: 150, aria: 'Receita, despesas e lucro por ano, com projeção',
      cats: bars.map(function (b0) { return b0.lab; }), proj: bars.map(function (b0) { return b0.pj; }),
      series: [{ name: 'Receitas', color: '#3CC9A7', values: bars.map(function (b0) { return b0.o.rec; }) }, { name: 'Despesas', color: '#F25C9B', values: bars.map(function (b0) { return b0.o.desp; }) }, { name: 'Lucro', color: '#F4C430', values: bars.map(function (b0) { return b0.o.res; }) }],
      tips: bars.map(function (b0) {
        var o = b0.o, p = !b0.pj && years[String(+o.y - 1)];
        if (b0.pj) return CA.tipMonth(curY + ' · projeção', [['Receitas', brl(o.rec), EV.rec], ['Despesas', brl(o.desp), EV.desp], ['Lucro líquido', '<b>' + brl(o.res) + '</b>', EV.luc]], 'Meses fechados de ' + curY + ' + ' + o.rest + (o.rest === 1 ? ' mês' : ' meses') + ' na média dos últimos 3 meses fechados (' + brl(o.aR) + ' de receita por mês). É uma estimativa, não um valor garantido.');
        return CA.tipMonth(o.y + (o.meses < 12 ? ' · ' + o.meses + ' meses' : ''), [['Receitas', brl(o.rec), EV.rec], ['Despesas', brl(o.desp), EV.desp], ['Lucro líquido', '<b>' + brl(o.res) + '</b>', EV.luc]], 'Margem ' + (o.rec ? Math.round(o.res / o.rec * 100) : 0) + '% · média de ' + brl(o.rec / o.meses) + ' por mês' + (p ? ' · receita ' + varPct(o.rec, p.rec) + ' sobre ' + p.y : ''));
      }) });
    out += '<div class="grid evs">' + evPanel('c8', 'Ano a ano', 'Receitas, despesas e lucro de cada ano' + (proj ? ', com a projeção de fechamento de ' + curY : ''), yoyBars + evLeg([['Receitas', '#3CC9A7'], ['Despesas', '#F25C9B'], ['Lucro', '#F4C430']].concat(proj ? [['Projeção', 'var(--muted)', 'pj']] : [])));
    out += '<section class="evp c4"><div class="evp-h"><div><h2>Resumo por ano</h2></div></div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Ano</th><th class="r">Receita</th><th class="r">Lucro</th><th class="r">Var.</th></tr></thead><tbody>'
      + ys.slice().reverse().map(function (o) { var p = years[String(+o.y - 1)]; return '<tr><td class="strong">' + o.y + (o.meses < 12 ? '<span class="sub">' + o.meses + ' meses</span>' : '') + '</td><td class="r num pv">' + brl(o.rec) + '</td><td class="r num pv strong">' + brl(o.res) + '</td><td class="r num"' + (o.y === curY && p ? ' title="Comparado com o mesmo período de ' + p.y + '"' : '') + '>' + (p ? (o.y === curY ? varPct(a.rec, b.rec) : varPct(o.rec, p.rec)) : '—') + '</td></tr>'; }).join('')
      + '</tbody></table></div>' + (years[prevY] && years[curY] ? '<div class="evp-b"><div class="review"><span><b>Mesmo período (1º/jan a ' + esc(dHj) + ')</b></span><span>Receita: <b class="num pv">' + brl(a.rec) + '</b> em ' + curY + ' contra <b class="num pv">' + brl(b.rec) + '</b> em ' + prevY + ' ' + varPct(a.rec, b.rec) + '</span><span>Lucro: <b class="num pv">' + brl(a.res) + '</b> contra <b class="num pv">' + brl(b.res) + '</b> ' + varPct(a.res, b.res) + '</span></div></div>' : '') + '</section></div>';

    /* ===== 5. Lucro acumulado (sem nomes de meses embaixo das colunas) + marcos ===== */
    var steps = [5000, 10000, 20000, 30000, 40000, 50000, 75000, 100000, 150000, 200000, 300000, 500000], marks = [];
    steps.forEach(function (stp) { for (var i = 0; i < nFull; i++) if (accArr[i] >= stp) { marks.push({ i: i, v: accArr[i], st: stp }); break; } });
    var nextGoal = steps.filter(function (stp) { return stp > accArr[nFull - 1]; })[0];
    var spans = []; full.forEach(function (x, i) { var y = x.ym.slice(0, 4); if (!spans.length || spans[spans.length - 1].label !== y) spans.push({ a: i, b: i, label: y }); else spans[spans.length - 1].b = i; });
    out += '<div class="grid evs">' + evPanel('c8', 'Lucro líquido acumulado', 'Somado mês a mês desde o início · passe o mouse em uma coluna para ver o mês',
      CA.chart('evAcc', { kind: 'evcols', height: 280, aria: 'Lucro líquido acumulado desde o início', spans: spans,
        series: [{ name: 'Acumulado', color: '#3CC9A7', values: accArr }],
        shades: full.map(function (x, i) { return marks.some(function (mk) { return mk.i === i; }) ? '#F4C430' : ''; }),
        tips: full.map(function (x, i) { var mk = marks.filter(function (q) { return q.i === i; }); return CA.tipMonth(CA.ymLabel(x.ym), [['Lucro do mês', brl(x.res), EV.rec], ['Acumulado até aqui', '<b>' + brl(accArr[i]) + '</b>', EV.rec]], mk.length ? 'Marco de ' + brl(mk[mk.length - 1].st) + ' alcançado neste mês' : ''); }) })
      + evLeg([['Lucro acumulado', '#3CC9A7'], ['Mês em que um marco foi alcançado', '#F4C430']]), '<b class="num ev-tot">' + brl(accArr[nFull - 1]) + '</b>');
    out += '<section class="evp c4"><div class="evp-h"><div><h2>Marcos alcançados</h2></div></div><div class="evp-b"><div class="rows">'
      + (marks.length ? marks.slice().reverse().map(function (mk) { return '<div class="row"><div class="main"><b class="num">' + brl(mk.st) + '</b></div><div class="val">' + esc(CA.ymLabel(full[mk.i].ym)) + '</div></div>'; }).join('') : empty('Nenhum marco ainda'))
      + '</div>' + (nextGoal ? '<div class="goal"><span>Próximo marco: <b class="num">' + brl(nextGoal) + '</b></span><div class="bar-o"><i style="width:' + Math.min(100, accArr[nFull - 1] / nextGoal * 100) + '%"></i></div><small class="num pv">faltam ' + brl(nextGoal - accArr[nFull - 1]) + '</small></div>' : '') + '</div></section></div>';

    /* ===== 6. Cada mês comparado com os anos anteriores ===== */
    var metric = ui.yoyMetric || 'rec', MET = { rec: 'Receita', res: 'Lucro líquido', desp: 'Despesas' };
    var palette = ['#B9C0C8', '#FFB020', '#3B9BEA', '#3CC9A7'];
    var yk = ys.map(function (o) { return o.y; }), colors = yk.map(function (y, i) { return palette[Math.max(0, palette.length - yk.length + i)] || palette[0]; });
    var yv = yk.map(function (y) { var arr = []; for (var mm = 1; mm <= 12; mm++) { var ym = y + '-' + (mm < 10 ? '0' : '') + mm; arr.push(ym < start || ym > end ? null : M.monthOf(ym)[metric]); } return arr; });
    out += '<div class="grid evs">' + evPanel('c12', 'Cada mês comparado com os anos anteriores', esc(MET[metric]) + ' de janeiro a dezembro, uma coluna por ano',
      CA.chart('evYm', { kind: 'evcols', height: 300, aria: 'Comparação mensal entre anos', cats: CA.MES3.map(function (x) { return x.toUpperCase(); }),
        series: yk.map(function (y, k) { return { name: y, color: colors[k], values: yv[k].map(function (v) { return v > 0 ? v : 0; }) }; }),
        tips: CA.MES3.map(function (x, i) { var emAnd = curY + '-' + (i < 9 ? '0' : '') + (i + 1) === end; return CA.tipMonth(CA.MES[i] + (emAnd ? ' · em andamento' : ''), yk.map(function (y, k) { var v = yv[k][i]; return [y, v == null ? '—' : brl(v), colors[k]]; }).reverse(), emAnd ? 'Mês ainda em andamento: o valor vai crescer até o fim do mês' : yk.length > 1 && yv[yk.length - 1][i] != null && yv[yk.length - 2][i] ? yk[yk.length - 1] + ' ' + varPct(yv[yk.length - 1][i], yv[yk.length - 2][i]) + ' sobre ' + yk[yk.length - 2] : ''); }) })
      + evLeg(yk.map(function (y, k) { return [y, colors[k]]; })),
      '<div class="seg" role="group" aria-label="Indicador">' + ['rec', 'res', 'desp'].map(function (k) { return '<button type="button" data-act="yoyMetric" data-k="' + k + '" aria-pressed="' + (metric === k) + '">' + MET[k] + '</button>'; }).join('') + '</div>') + '</div>';
    return out;
  };
  VIEWS['financeiro/extrato'] = function (M) {
    var ym = uiMonth('fext'), list = M.fin.filter(function (f) { return f.ym === ym; });
    var ins = list.filter(function (f) { return f.tipo !== 'desp' && f.rec > 0; }), outs = list.filter(function (f) { return f.tipo === 'desp'; });
    var out = head('Extrato', 'Todas as entradas e saídas do mês, da mais recente para a mais antiga.', monthNav('fext', ym));
    function tbl(items, saida) {
      if (!items.length) return empty(saida ? 'Nenhuma despesa neste mês' : 'Nenhuma entrada neste mês');
      return '<div class="tbl-wrap"><table class="tbl stack"><thead><tr><th>Data</th><th>Descrição</th><th>Forma</th><th class="r">Valor</th><th></th></tr></thead><tbody>' + items.map(function (f) {
        var sub = saida ? (f.grupo || 'Despesa') : (TIPO[f.tipo] ? TIPO[f.tipo][0] : 'Recebimento');
        var undo = saida ? (f.link ? '' : lbtn(ic('undo') + 'Estornar', 'undoDesp', ' data-uid="' + esc(f.uid) + '"', 'danger'))
          : f.link === 'recurringPayments' ? lbtn(ic('undo') + 'Estornar', 'undoMens', ' data-uid="' + esc(f.linkUid) + '"', 'danger')
            : f.link === 'servicePayments' ? lbtn(ic('undo') + 'Estornar', 'undoSvPay', ' data-uid="' + esc(f.linkUid) + '"', 'danger') : '';
        return '<tr><td class="num">' + dbr(f.data) + '</td><td><span class="strong">' + esc(saida ? f.desc : (f.cliente || f.desc)) + '</span><span class="sub">' + esc(sub) + (saida ? '' : ' · ' + esc(f.desc)) + '</span></td><td class="hide-m">' + esc(f.forma) + '</td><td class="r num strong ' + (saida ? 'out' : 'in') + '">' + (saida ? '− ' + brl(f.desp) : brl(f.rec)) + '</td><td class="act">' + undo + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    }
    var tIn = ins.reduce(function (t, f) { return t + f.rec; }, 0), tOut = outs.reduce(function (t, f) { return t + f.desp; }, 0);
    out += '<div class="grid" style="margin-bottom:16px"><div class="panel c4"><div class="kpi"><span class="lb">Entradas</span><span class="vl num pv in">' + brl(tIn) + '</span></div></div><div class="panel c4"><div class="kpi"><span class="lb">Saídas</span><span class="vl num pv out">' + brl(tOut) + '</span></div></div><div class="panel c4"><div class="kpi"><span class="lb">Saldo do mês</span><span class="vl num pv">' + brl(tIn - tOut) + '</span></div></div></div>';
    return out + '<div class="groups">' + grp('ext-in-' + ym, 'Entradas', '', ins.length, 'in', brl(tIn), tbl(ins)) + grp('ext-out-' + ym, 'Saídas', '', outs.length, 'out', '− ' + brl(tOut), tbl(outs, true)) + '</div>';
  };
  VIEWS['financeiro/despesas'] = function (M) {
    var desp = M.fin.filter(function (f) { return f.tipo === 'desp'; });
    var by = {}; desp.forEach(function (f) { (by[f.ym] = by[f.ym] || []).push(f); });
    var out = head('Despesas', 'Ferramentas, assinaturas e demais custos da consultoria.', btn(ic('receipt') + 'Lançar despesa', 'newDesp', 'primary'));
    out += '<div class="groups">';
    Object.keys(by).sort().reverse().forEach(function (k) {
      var items = by[k], tot = items.reduce(function (t, f) { return t + f.desp; }, 0);
      var rows = items.map(function (f) {
        return '<tr><td class="num">' + dbr(f.data) + '</td><td><span class="strong">' + esc(f.desc) + '</span><span class="sub">' + esc(f.grupo || 'Sem grupo') + '</span></td><td class="hide-m">' + esc(f.forma) + '</td><td class="r num strong out">− ' + brl(f.desp) + '</td><td class="act">' + (f.link ? '' : lbtn(ic('undo') + 'Estornar', 'undoDesp', ' data-uid="' + esc(f.uid) + '"', 'danger')) + '</td></tr>';
      }).join('');
      out += grp('desp-' + k, CA.ymLabel(k), '', items.length, 'out', '− ' + brl(tot), '<div class="tbl-wrap"><table class="tbl stack"><thead><tr><th>Data</th><th>Despesa</th><th>Forma</th><th class="r">Valor</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>');
    });
    if (!desp.length) out += '<div class="panel">' + empty('Nenhuma despesa lançada') + '</div>';
    return out + '</div>';
  };
  VIEWS['financeiro/anual'] = function (M) {
    var out = head('Ano a ano', 'Receita, despesas e lucro líquido de cada mês, com o acumulado desde o início.');
    var acc = 0, by = {};
    M.months.forEach(function (m) { acc += m.res; m.acc = Math.round(acc * 100) / 100; (by[m.ym.slice(0, 4)] = by[m.ym.slice(0, 4)] || []).push(m); });
    out += '<div class="groups">';
    Object.keys(by).sort().reverse().forEach(function (y) {
      var ms = by[y], tr = 0, td = 0;
      ms.forEach(function (m) { tr += m.rec; td += m.desp; });
      var rows = ms.slice().reverse().map(function (m) {
        return '<tr><td class="strong">' + esc(CA.MES[+m.ym.slice(5, 7) - 1]) + '</td><td class="r num in">' + brl(m.rec) + '</td><td class="r num out">' + brl(m.desp) + '</td><td class="r num strong">' + brl(m.res) + '</td><td class="r num hide-m">' + brl(m.acc) + '</td></tr>';
      }).join('');
      var tbl = '<div class="tbl-wrap"><table class="tbl stack"><thead><tr><th>Mês</th><th class="r">Receita</th><th class="r">Despesas</th><th class="r">Lucro líquido</th><th class="r">Acumulado</th></tr></thead><tbody>' + rows + '<tr><td class="strong">Total de ' + y + '</td><td class="r num strong in">' + brl(tr) + '</td><td class="r num strong out">' + brl(td) + '</td><td class="r num strong">' + brl(tr - td) + '</td><td class="hide-m"></td></tr></tbody></table></div>';
      out += grp('ano-' + y, String(y), '', ms.length + ' meses', 'act', brl(tr - td), tbl);
    });
    if (!M.months.length) out += '<div class="panel">' + empty('Sem lançamentos financeiros') + '</div>';
    return out + '</div>';
  };

  /* ---------- Agenda ---------- */
  VIEWS['agenda/prazos'] = function (M) {
    var out = head('Prazos de entrega', M.prazos.length + ' entregas em aberto', btn(ic('plus') + 'Novo serviço', 'newSv', 'primary'));
    var defs = [['Atrasados', 'out', function (p) { return p.dias !== null && p.dias < 0; }], ['Hoje e próximos 7 dias', 'warn', function (p) { return p.dias !== null && p.dias >= 0 && p.dias <= 7; }], ['Mais adiante', 'act', function (p) { return p.dias !== null && p.dias > 7; }], ['Sem prazo', 'mute', function (p) { return p.dias === null; }]];
    out += '<div class="groups">';
    defs.forEach(function (d) {
      var items = M.prazos.filter(d[2]);
      if (items.length) out += grp('pz-' + d[0], d[0], '', items.length, d[1], '', '<div class="panel-b"><div class="rows">' + items.map(prazoRow).join('') + '</div></div>');
    });
    if (!M.prazos.length) out += '<div class="panel">' + empty('Nenhuma entrega pendente') + '</div>';
    return out + '</div>';
  };
  VIEWS['agenda/agendamentos'] = function (M) {
    var open = M.schedules.filter(function (s) { return s.open; }), done = M.schedules.filter(function (s) { return !s.open; }).reverse();
    var out = head('Agendamentos', 'Provas, trabalhos e compromissos com data marcada.', btn(ic('plus') + 'Novo agendamento', 'newSch', 'primary'));
    return out + '<div class="groups">'
      + grp('sch-open', 'Pendentes', '', open.length, open.some(function (s) { return s.dias !== null && s.dias < 0; }) ? 'out' : 'warn', '', open.length ? '<div class="panel-b"><div class="rows">' + open.map(schRow).join('') + '</div></div>' : empty('Nenhum agendamento pendente'))
      + grp('sch-done', 'Resolvidos', '', done.length, 'in', '', done.length ? '<div class="panel-b"><div class="rows">' + done.map(schRow).join('') + '</div></div>' : empty('Nenhum agendamento resolvido'))
      + '</div>';
  };

  /* ---------- CRM ---------- */
  var FUNIL = CA.FUNIL = ['Novo contato', 'Em negociação', 'Aguardando retorno', 'Convertido/Fechado', 'Perdido'];
  VIEWS['crm/funil'] = function (M) {
    var hoje = M.hoje, abertos = ['Novo contato', 'Em negociação', 'Aguardando retorno'];
    var etapa = function (c) { return FUNIL.indexOf(c.status) < 0 ? 'Novo contato' : c.status; };
    var por = {}; FUNIL.forEach(function (f) { por[f] = []; }); M.crm.forEach(function (c) { por[etapa(c)].push(c); });
    var soma = function (L) { return L.reduce(function (t, c) { return t + c.valor; }, 0); };
    var open = abertos.reduce(function (a, f) { return a.concat(por[f]); }, []), fech = por['Convertido/Fechado'], perd = por['Perdido'];
    var decid = fech.length + perd.length, conv = decid ? Math.round(fech.length / decid * 100) : null;
    var atras = open.filter(function (c) { return c.follow && c.follow < hoje; }), hojeF = open.filter(function (c) { return c.follow === hoje; });
    var TOM = { 'Novo contato': 'var(--c-sky)', 'Em negociação': 'var(--c-blue)', 'Aguardando retorno': 'var(--c-yellow)', 'Convertido/Fechado': 'var(--c-green)', 'Perdido': '#94A3B8' };
    var NOME = { 'Convertido/Fechado': 'Fechados', 'Perdido': 'Perdidos' };
    var out = head('Funil comercial', M.crm.length + (M.crm.length === 1 ? ' contato registrado' : ' contatos registrados'), btn(ic('plus') + 'Novo contato', 'newLead', 'primary'));
    if (!M.crm.length) return out + '<div class="panel">' + empty('Nenhum contato no CRM', 'Registre o primeiro contato comercial para acompanhar o funil.') + '</div>';

    /* indicadores */
    var k = function (lb, vl, ft, tom) { return '<div class="fn-k' + (tom ? ' ' + tom : '') + '"><span>' + lb + '</span><b class="num">' + vl + '</b><small>' + ft + '</small></div>'; };
    out += '<div class="fn-ks">'
      + k('Negociações abertas', String(open.length), '<b class="num pv">' + brl(soma(open)) + '</b> em potencial')
      + k('Fechados', String(fech.length), '<b class="num pv">' + brl(soma(fech)) + '</b> negociados', 'in')
      + k('Taxa de conversão', conv == null ? '—' : conv + '%', decid ? fech.length + ' de ' + decid + ' negociações decididas' : 'nenhuma negociação decidida')
      + k('Retornos atrasados', String(atras.length), atras.length ? 'contatos aguardando seu retorno' : hojeF.length ? hojeF.length + ' para hoje' : 'agenda de retornos em dia', atras.length ? 'out' : '')
      + '</div>';

    /* etapas do funil */
    var etapas = abertos.concat(['Convertido/Fechado']), maxN = Math.max.apply(null, etapas.map(function (f) { return por[f].length; }).concat([1]));
    out += '<section class="panel fn-pipe"><div class="fn-steps">' + etapas.map(function (f, i) {
      var L = por[f], pct = M.crm.length ? Math.round(L.length / M.crm.length * 100) : 0;
      return '<div class="fn-st" style="--t:' + TOM[f] + '"><div class="fn-st-h"><i>' + (i + 1) + '</i><span>' + esc(NOME[f] || f) + '</span></div><b class="num">' + L.length + '</b><small>' + (L.length ? brl(soma(L)) : 'sem contatos') + '</small><div class="fn-st-bar"><em style="width:' + Math.max(L.length ? 4 : 0, L.length / maxN * 100) + '%"></em></div><span class="fn-st-p">' + pct + '% do total</span></div>';
    }).join('<span class="fn-arrow" aria-hidden="true">' + ic('chev') + '</span>') + '</div>'
      + (perd.length ? '<p class="fn-lost">' + perd.length + (perd.length === 1 ? ' negociação perdida' : ' negociações perdidas') + ' · ' + brl(soma(perd)) + ' · <a href="#/crm/contatos">ver contatos</a></p>' : '') + '</section>';

    /* quadro das negociações abertas + fechamentos recentes */
    var card = function (c) {
      var fl = c.follow ? (c.follow < hoje ? 'late' : c.follow === hoje ? 'today' : '') : '';
      return '<button type="button" class="fn-card" data-act="lead" data-uid="' + esc(c.uid) + '"><span class="fn-card-h"><b>' + esc(c.nome) + '</b>' + (c.valor ? '<span class="num">' + brl(c.valor) + '</span>' : '') + '</span>'
        + '<span class="fn-card-s">' + esc(c.servico || 'Interesse não informado') + '</span>'
        + '<span class="fn-card-f">' + (c.nivel ? '<span class="fn-lv ' + esc(CA.normS(c.nivel).split(' ')[0]) + '">' + esc(c.nivel) + '</span>' : '<span></span>')
        + (c.follow ? '<span class="fn-fu ' + fl + '">' + ic('cal') + (fl === 'late' ? 'atrasado · ' : fl === 'today' ? 'hoje · ' : '') + CA.dshort(c.follow) + '</span>' : c.contato ? '<span class="fn-fu">desde ' + CA.dshort(c.contato) + '</span>' : '') + '</span></button>';
    };
    out += '<div class="fn-wrap"><div class="fn-board">' + abertos.map(function (f) {
      var L = por[f].slice().sort(function (a, b) { return (a.follow || '9999').localeCompare(b.follow || '9999'); });
      return '<section class="fn-col" style="--t:' + TOM[f] + '"><header><span>' + esc(f) + '</span><em>' + L.length + '</em><small class="num">' + (L.length ? brl(soma(L)) : '') + '</small></header>'
        + (L.length ? L.map(card).join('') : '<div class="fn-empty">Nenhum contato nesta etapa</div>') + '</section>';
    }).join('') + '</div>';
    var rec = fech.slice().sort(function (a, b) { return String(b.r['Data de fechamento'] || b.contato || '').localeCompare(String(a.r['Data de fechamento'] || a.contato || '')); }).slice(0, 7);
    out += '<section class="panel fn-rec"><div class="panel-h"><h2>Fechamentos recentes</h2><a class="btn-ghost sm" href="#/crm/contatos">Todos</a></div><div class="panel-b">'
      + (rec.length ? rec.map(function (c) { var df = CA.normDate(c.r['Data de fechamento']) || c.contato; return '<button type="button" class="fn-ri" data-act="lead" data-uid="' + esc(c.uid) + '"><span class="m"><b>' + esc(c.nome) + '</b><small>' + esc(c.servico || '—') + (df ? ' · ' + CA.dshort(df) : '') + '</small></span><span class="num">' + (c.valor ? brl(c.valor) : '—') + '</span></button>'; }).join('') : '<div class="fn-empty">Nenhum fechamento ainda</div>')
      + '</div></section></div>';
    return out;
  };
  VIEWS['crm/contatos'] = function (M) {
    var out = head('Contatos comerciais', M.crm.length + ' registros no CRM', btn(ic('plus') + 'Novo contato', 'newLead', 'primary'));
    out += '<div class="groups">';
    FUNIL.forEach(function (st) {
      var items = M.crm.filter(function (c) { return st === 'Novo contato' ? (c.status === st || FUNIL.indexOf(c.status) < 0) : c.status === st; });
      if (!items.length) return;
      var rows = items.map(function (c) {
        return '<tr class="click" data-act="lead" data-uid="' + esc(c.uid) + '" tabindex="0"><td><span class="strong">' + esc(c.nome) + '</span><span class="sub">' + esc(c.servico || '—') + '</span></td><td class="hide-m num">' + (c.contato ? dbr(c.contato) : '—') + '</td><td class="hide-m">' + esc(c.nivel || '—') + '</td><td class="r num">' + (c.valor ? brl(c.valor) : '—') + '</td></tr>';
      }).join('');
      out += grp('crm-' + st, st, '', items.length, st === 'Convertido/Fechado' ? 'in' : st === 'Perdido' ? 'mute' : 'act', brl(items.reduce(function (t, c) { return t + c.valor; }, 0)), '<div class="tbl-wrap"><table class="tbl stack"><thead><tr><th>Contato</th><th>Data do contato</th><th>Interesse</th><th class="r">Valor potencial</th></tr></thead><tbody>' + rows + '</tbody></table></div>');
    });
    if (!M.crm.length) out += '<div class="panel">' + empty('Nenhum contato no CRM') + '</div>';
    return out + '</div>';
  };

  /* ---------- Eventos da tela ---------- */
  function bindView() {
    var v = $('view');
    var cq = $('cq');
    if (cq) {
      var t;
      cq.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { CA.S.ui.cq = cq.value; var pos = cq.selectionStart; CA.render(); var n = $('cq'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} }, 180); });
    }
    var cf = $('cf');
    if (cf) cf.addEventListener('change', function () { CA.S.ui.cf = cf.value; CA.render(); });
    v.onclick = function (e) {
      var el = e.target.closest('[data-act],[data-go]');
      if (!el || !v.contains(el)) return;
      if (el.tagName === 'SUMMARY') return;
      e.stopPropagation();
      if (el.hasAttribute('data-go') && !el.hasAttribute('data-act')) { var g = el.getAttribute('data-go').split('/'); CA.go(g[0], g[1]); return; }
      CA.action(el.getAttribute('data-act'), el);
    };
    v.onkeydown = function (e) {
      if (e.key === 'Enter' && e.target.matches('tr[data-act]')) { e.preventDefault(); CA.action(e.target.getAttribute('data-act'), e.target); }
    };
  }
  CA.monthShift = function (key, d) { CA.S.ui[key] = CA.ymAdd(uiMonth(key), d); CA.render(); };
  CA.views = { when: when, prazoRow: prazoRow, empty: empty, lbtn: lbtn, finRow: finRow };
})(window.CA);
