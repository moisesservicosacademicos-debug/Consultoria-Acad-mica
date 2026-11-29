/* Produtividade Operacional: painel do Índice de Produtividade Operacional (IPO), obrigações auditáveis,
   regularidade dos portais e critérios versionados. Os números vêm do registro permanente no banco
   (produtividade.obrigacao), alimentado automaticamente a cada gravação na base, e o cálculo é feito pelo
   motor único (js/produtividade-motor.js), o mesmo usado na fotografia diária gravada pelo servidor. */
'use strict';
(function (CA) {
  var esc = CA.esc, ic = CA.icon, $ = CA.$, IPO = window.IPO, DT = IPO.datas;

  CA.ICONS.gauge = '<path d="M3.5 17a8.5 8.5 0 1 1 17 0"/><path d="m12 17 4.2-5.6"/><circle cx="12" cy="17" r="1.4"/><path d="M7 8.6l1 1M17 8.6l-1 1M12 6.5V8"/>';
  var ia = CA.AREAS.map(function (a) { return a.id; }).indexOf('agenda');
  if (!CA.AREAS.some(function (a) { return a.id === 'produtividade'; })) CA.AREAS.splice(ia + 1, 0, { id: 'produtividade', label: 'Produtividade', icon: 'gauge', subs: [['painel', 'Painel do índice'], ['obrigacoes', 'Obrigações'], ['portais', 'Regularidade dos portais'], ['criterios', 'Critérios e histórico']] });

  /* ---------- Dados ---------- */
  var ST = CA.PRD = { pacote: null, M: null, carregando: false, erro: '', rev: null, em: 0 };
  function carregar(forcar) {
    if (ST.carregando || !CA.api) return;
    var fresco = ST.pacote && ST.rev === CA.S.revision && Date.now() - ST.em < 10 * 60 * 1000 && ST.M && ST.M.hoje === CA.hojeBA();
    if (!forcar && fresco) return;
    ST.carregando = true;
    var revPedida = CA.S.revision;
    CA.api.sb.rpc('produtividade_dados').then(function (r) {
      if (r.error) throw r.error;
      ST.pacote = r.data; ST.M = IPO.preparar(r.data); ST.rev = revPedida; ST.em = Date.now(); ST.erro = '';
    }).catch(function (e) { ST.erro = CA.errMsg(e); }).then(function () {
      ST.carregando = false;
      if (CA.S.route.area === 'produtividade' && CA.$('drawer').hidden && CA.$('modal').hidden) CA.render();
    });
  }
  CA.carregarProdutividade = carregar;

  function U() {
    var u = CA.S.ui.prd || (CA.S.ui.prd = { per: 'mes', ref: '', de: '', ate: '', gran: 'mes', f: {}, filtros: false, q: '', obF: 'todas', ca: '', cb: '', cc: '', cd: '' });
    return u;
  }

  /* ---------- Formatação ---------- */
  function n1(v) { return (Math.round(v * 10) / 10).toString().replace('.', ','); }
  function pct(v) { return v == null ? '—' : n1(v) + '%'; }
  function ppT(v) { return v == null ? '—' : (v > 0.049 ? '+' : v < -0.049 ? '−' : '') + n1(Math.abs(v)) + ' p.p.'; }
  function dd(iso) { return iso ? CA.dbr(iso) : '—'; }
  function ds(iso) { return iso ? CA.dshort(iso).replace(' ', '/') : '—'; }
  function faixaTxt(a, b) { return a === b ? CA.dbr(a) : ds(a) + ' a ' + (a.slice(0, 4) === b.slice(0, 4) ? ds(b) : dd(b)) + (a.slice(0, 4) === b.slice(0, 4) ? '/' + a.slice(0, 4) : ''); }
  var TOM = { exc: 'var(--c-green)', bom: '#14A89A', mel: 'var(--c-yellow)', ins: 'var(--c-orange)', cri: 'var(--c-red)', none: 'var(--muted)' };
  function cor(cl) { return TOM[cl && cl.tom] || TOM.none; }
  function chipClasse(cl) { return '<span class="pr-cl" style="--t:' + cor(cl) + '">' + esc(cl.nome) + '</span>'; }
  function delta(v, inverso) {
    if (!v) return '<span class="pr-d none">sem base de comparação</span>';
    var up = v.pp > 0.049, dn = v.pp < -0.049, good = inverso ? dn : up, bad = inverso ? up : dn;
    return '<span class="pr-d ' + (good ? 'up' : bad ? 'dn' : 'eq') + '">' + (up ? '▲ ' : dn ? '▼ ' : '= ') + ppT(v.pp) + (v.rel != null && (up || dn) ? ' <small>(' + (v.rel > 0 ? '+' : '−') + n1(Math.abs(v.rel)) + '%)</small>' : '') + '</span>';
  }
  var PER = [['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês'], ['trimestre', 'Trimestre'], ['semestre', 'Semestre'], ['ano', 'Ano']];
  var PER_NOME = { dia: 'dia', semana: 'semana', mes: 'mês', trimestre: 'trimestre', semestre: 'semestre', ano: 'ano', custom: 'período' };
  var PT_NOME = { antecipada: 'Antecipada', no_prazo: 'No prazo', atraso: 'Entregue com atraso', vencida: 'Vencida em aberto', a_vencer: 'A vencer', fora: 'Fora do cálculo' };
  var PT_CLS = { antecipada: 'in', no_prazo: 'in', atraso: 'warn', vencida: 'out', a_vencer: 'info', fora: 'mute' };
  function chipPont(o, M) { var p = IPO.pontualidade(o, M.hoje); return '<span class="chip ' + PT_CLS[p] + '">' + PT_NOME[p] + '</span>'; }

  /* ---------- Período escolhido ---------- */
  function janela(M) {
    var u = U();
    if (u.per === 'custom' && DT.isISO(u.de) && DT.isISO(u.ate) && u.de <= u.ate) return { a: u.de, b: u.ate < M.hoje ? u.ate : M.hoje, tipo: 'custom' };
    var P = IPO.periodo(u.per === 'custom' ? 'mes' : u.per, u.ref && u.ref <= M.hoje ? u.ref : M.hoje);
    return { a: P.a, b: P.b < M.hoje ? P.b : M.hoje, tipo: u.per === 'custom' ? 'mes' : u.per, fimP: P.b };
  }
  function comparacao(M, lista, J) {
    if (J.tipo === 'custom') {
      var len = DT.diff(J.a, J.b), bA = DT.add(J.a, -1), aA = DT.add(bA, -len);
      var at = IPO.avaliar(M, lista, J.a, J.b), an = IPO.avaliar(M, lista, aA, bA);
      return { atual: at, anterior: an, dif: IPO.variacao(at.ipo, an.ipo), emAndamento: false };
    }
    return IPO.comparar(M, lista, J.tipo, J.a);
  }

  /* ---------- Peças visuais ---------- */
  function anel(R, cfg) {
    var v = R.ipo, r = 54, c = 2 * Math.PI * r, p = v == null ? 0 : Math.max(0, Math.min(100, v));
    var ang = (cfg.meta / 100) * 2 * Math.PI - Math.PI / 2, mx = 70 + (r + 9) * Math.cos(ang), my = 70 + (r + 9) * Math.sin(ang), mx2 = 70 + (r - 9) * Math.cos(ang), my2 = 70 + (r - 9) * Math.sin(ang);
    return '<div class="pr-ring" style="--t:' + cor(R.classe) + '"><svg viewBox="0 0 140 140" aria-hidden="true"><circle class="tr" cx="70" cy="70" r="' + r + '"/>'
      + '<circle class="vl" cx="70" cy="70" r="' + r + '" stroke-dasharray="' + (c * p / 100) + ' ' + c + '" transform="rotate(-90 70 70)"/>'
      + '<line class="mt" x1="' + mx2.toFixed(1) + '" y1="' + my2.toFixed(1) + '" x2="' + mx.toFixed(1) + '" y2="' + my.toFixed(1) + '"/></svg>'
      + '<div class="pr-ring-c"><b class="num">' + (v == null ? '—' : n1(v) + '<small>%</small>') + '</b><span>' + (v == null ? 'sem demanda' : 'meta ' + cfg.meta + '%') + '</span></div></div>';
  }
  function barra(v, meta, tom) {
    return '<div class="pr-bar"><i style="width:' + (v == null ? 0 : Math.max(0, Math.min(100, v))) + '%;background:' + tom + '"></i>' + (meta != null ? '<em style="left:' + meta + '%"></em>' : '') + '</div>';
  }
  function kp(rot, val, sub, det, tom, dica) {
    return '<button type="button" class="pr-k' + (tom ? ' ' + tom : '') + '" data-prd="det" data-k="' + esc(det) + '"' + (dica ? ' title="' + esc(dica) + '"' : '') + '><span class="l">' + esc(rot) + '</span><b class="num">' + val + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</button>';
  }
  function sec(t, extra, body, cls) { return '<section class="ec pr-sec' + (cls ? ' ' + cls : '') + '"><div class="eh"><h2>' + t + '</h2>' + (extra || '') + '</div>' + body + '</section>'; }
  function seg(nome, atual, ops) { return '<div class="seg es" role="group">' + ops.map(function (o) { return '<button type="button" data-prd="' + nome + '" data-v="' + o[0] + '" aria-pressed="' + (atual === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>'; }
  function aguarde() {
    if (ST.erro && !ST.M) return '<div class="page-head"><div><h1>Produtividade operacional</h1></div></div><div class="panel"><div class="empty"><b>Não foi possível carregar o registro de produtividade</b>' + esc(ST.erro) + '<br><button type="button" class="btn sm" data-prd="recarregar">Tentar de novo</button></div></div>';
    return '<div class="page-head"><div><h1>Produtividade operacional</h1><p>Carregando o registro de obrigações…</p></div></div><div class="pr-skel"><i></i><i></i><i></i><i></i></div>';
  }

  /* ---------- Filtros ---------- */
  function opcoes(M) {
    var al = {}, inst = {}, tipos = {}, pts = {};
    M.lista.forEach(function (o) {
      if (o.cid || o.cliente) al[o.cid || o.cliente] = o.cliente || o.cid;
      if (o.inst) inst[o.inst] = 1;
      if (o.cat === 'sv' && o.tipo) tipos[o.tipo] = 1;
      if (o.portal) pts[o.portal] = (o.cliente || '') + ' · ' + (o.inst || 'portal');
    });
    var ord = function (obj, val) { return Object.keys(obj).map(function (k) { return [k, val ? obj[k] : k]; }).sort(function (a, b) { return String(a[1]).localeCompare(String(b[1]), 'pt-BR'); }); };
    return { al: ord(al, true), inst: ord(inst), tipos: ord(tipos), pts: ord(pts, true) };
  }
  function sel(campo, rot, ops, atual) {
    return '<label class="pr-f"><span>' + rot + '</span><select data-prdf="' + campo + '"><option value="">Todos</option>' + ops.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(atual || '') === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>';
  }
  function barraFiltros(M, J, semPer) {
    var u = U(), f = u.f, O = opcoes(M), n = Object.keys(f).filter(function (k) { return f[k]; }).length;
    var per = '<div class="pr-per">' + (semPer ? '' : seg('per', u.per, PER.concat([['custom', 'Personalizado']])) + (u.per === 'custom'
      ? '<span class="pr-cust"><input type="date" data-prdd="de" value="' + esc(u.de) + '" max="' + M.hoje + '" aria-label="Início"><span>a</span><input type="date" data-prdd="ate" value="' + esc(u.ate) + '" max="' + M.hoje + '" aria-label="Fim"></span>'
      : '<span class="pr-nav"><button type="button" data-prd="nav" data-v="-1" aria-label="Período anterior">' + ic('left') + '</button><b>' + esc(rotuloPer(J, M)) + '</b><button type="button" data-prd="nav" data-v="1" aria-label="Próximo período"' + (J.fimP >= M.hoje ? ' disabled' : '') + '>' + ic('chev') + '</button></span>'))
      + '<button type="button" class="btn sm' + (n ? ' primary' : '') + '" data-prd="filtros" aria-expanded="' + !!u.filtros + '">' + ic('search') + 'Filtros' + (n ? ' (' + n + ')' : '') + '</button></div>';
    var box = u.filtros ? '<div class="pr-filtros">' + sel('cid', 'Acadêmico', O.al, f.cid) + sel('inst', 'Instituição', O.inst.map(function (x) { return [x[0], x[0]]; }), f.inst) + sel('portal', 'Portal acadêmico', O.pts, f.portal)
      + sel('tipo', 'Tipo de serviço', O.tipos.map(function (x) { return [x[0], x[0]]; }), f.tipo)
      + sel('cat', 'Categoria', [['sv', 'Serviços acadêmicos'], ['pt', 'Conferências de portais']], f.cat)
      + sel('situacao', 'Situação', [['abertas', 'Pendentes (em aberto)'], ['concluidas', 'Concluídas'], ['regularizadas', 'Regularizadas após atraso']], f.situacao)
      + sel('pontualidade', 'Pontualidade', [['antecipada', 'Antecipadas'], ['no_prazo', 'No prazo'], ['atraso', 'Entregues com atraso'], ['vencida', 'Vencidas em aberto'], ['a_vencer', 'A vencer']], f.pontualidade)
      + '<button type="button" class="btn-ghost sm" data-prd="limpar"' + (n ? '' : ' disabled') + '>Limpar filtros</button></div>' : '';
    return per + box;
  }
  function rotuloPer(J, M) {
    var t = J.tipo, a = J.a;
    if (t === 'dia') return a === M.hoje ? 'Hoje, ' + CA.dbr(a) : CA.dbr(a);
    if (t === 'semana') return 'Semana de ' + faixaTxt(a, IPO.periodo('semana', a).b);
    if (t === 'mes') return CA.ymLabel(a.slice(0, 7));
    if (t === 'trimestre') return (Math.floor((+a.slice(5, 7) - 1) / 3) + 1) + 'º trimestre de ' + a.slice(0, 4);
    if (t === 'semestre') return (+a.slice(5, 7) <= 6 ? '1º' : '2º') + ' semestre de ' + a.slice(0, 4);
    return 'Ano de ' + a.slice(0, 4);
  }

  /* ================= TELA: Painel do índice ================= */
  CA.VIEWS['produtividade/painel'] = function () {
    carregar();
    var M = ST.M; if (!M) return aguarde();
    var u = U(), cfg = M.cfg.p, lista = IPO.filtrar(M, u.f), J = janela(M), C = comparacao(M, lista, J), R = C.atual, T = IPO.tendencia(M, lista);
    var filtrado = Object.keys(u.f).some(function (k) { return u.f[k]; });
    var out = '<div class="page-head"><div><h1>Produtividade operacional</h1><p>' + (filtrado ? '<b>Análise filtrada.</b> ' : '') + 'Índice calculado com os registros reais das obrigações · atualizado ' + atualizadoTxt() + (ST.carregando ? ' · <span class="pr-sync">sincronizando…</span>' : '') + '</p></div></div>';
    out += '<div class="pr-top">' + barraFiltros(M, J) + '</div>';
    out += '<div class="pr-grid">';

    // Índice principal
    var dist = R.distMeta, ant = C.anterior;
    out += '<section class="ec pr-hero"><div class="pr-hero-in">' + anel(R, cfg)
      + '<div class="pr-hero-t"><span class="pr-eyebrow">Índice de Produtividade Operacional · ' + esc(PER_NOME[J.tipo] === 'período' ? 'período escolhido' : PER_NOME[J.tipo]) + '</span>'
      + '<div class="pr-hero-v">' + chipClasse(R.classe) + (T.estado !== 'insuficiente' ? '<span class="pr-tend ' + T.estado + '" title="Regressão dos últimos meses ponderada pelo volume (variação ' + ppT(T.variacao) + ', ruído ' + n1(T.ruido) + ' p.p.)">' + (T.estado === 'crescente' ? '↗' : T.estado === 'decrescente' ? '↘' : '→') + ' ' + esc(T.texto) + '</span>' : '<span class="pr-tend ins" title="Mínimo de ' + T.minimo + ' meses com demanda">' + esc(T.texto) + '</span>') + '</div>'
      + '<dl class="pr-hero-d"><div><dt>Meta</dt><dd>' + cfg.meta + '% · ' + (dist == null ? 'sem demanda avaliável' : dist >= 0 ? '<b class="ok">' + n1(dist) + ' p.p. acima</b>' : '<b class="bad">faltam ' + n1(-dist) + ' p.p.</b>') + '</dd></div>'
      + '<div><dt>' + (C.emAndamento ? 'Mesmo trecho do anterior' : 'Período anterior') + '</dt><dd>' + pct(ant.ipo) + ' <small>(' + faixaTxt(ant.a, ant.b) + ')</small> ' + delta(C.dif) + '</dd></div>'
      + '<div><dt>Período avaliado</dt><dd>' + faixaTxt(R.a, R.b) + (C.emAndamento ? ' <small>(em andamento)</small>' : '') + '</dd></div></dl>'
      + '<div class="pr-comp">' + [['sv', 'Serviços acadêmicos', cfg.pesos.servicos], ['pt', 'Conferências de portais', cfg.pesos.portais]].map(function (c) {
        var X = R.cats[c[0]];
        return '<button type="button" class="pr-comp-i" data-prd="det" data-k="cump:' + c[0] + '"><span><b>' + c[1] + '</b><small>peso ' + c[2] + '%' + (X.ipo == null ? ' · sem demanda (peso redistribuído)' : ' · prazos ' + pct(X.cump) + ' · pendências ' + pct(X.reg)) + '</small></span><b class="num">' + pct(X.ipo) + '</b>' + barra(X.ipo, cfg.meta, X.ipo == null ? 'var(--line-strong)' : cor(IPO.classe(cfg, X.ipo))) + '</button>';
      }).join('') + '</div></div></div></section>';

    // Faixa de períodos (dia → ano), sempre do momento atual
    out += '<section class="ec pr-strip">' + PER.map(function (p) {
      var c = IPO.comparar(M, lista, p[0], M.hoje), x = c.atual;
      return '<button type="button" class="pr-pc' + (J.tipo === p[0] && (!u.ref || u.ref === M.hoje || IPO.periodo(p[0], u.ref).a === IPO.periodo(p[0], M.hoje).a) ? ' on' : '') + '" data-prd="per" data-v="' + p[0] + '" data-hoje="1"><span class="l">' + p[1] + '</span><b class="num" style="color:' + cor(x.classe) + '">' + pct(x.ipo) + '</b><small>' + delta(c.dif) + '</small></button>';
    }).join('') + '</section>';

    // Indicadores operacionais
    var S = R.cats.sv, P = R.cats.pt;
    out += sec('Serviços acadêmicos <small class="pr-h-s">' + faixaTxt(R.a, R.b) + '</small>', '', '<div class="pr-ks k4">'
      + kp('Previstos', S.prev, 'prazo no período', 'previstas:sv')
      + kp('Realizados', S.real, 'concluídos no período', 'realizadas:sv', 'act', 'Produção efetiva: conclusões no período, inclusive antecipadas e regularizações.')
      + kp('No prazo', S.noPrazo + S.ant, S.ant + ' antecipados', 'noprazo:sv', 'in')
      + kp('Antecipados', S.ant, 'antes do prazo', 'antecipadas:sv', 'in')
      + kp('Com atraso', S.atr, S.atrasoMedio != null ? 'atraso médio ' + n1(S.atrasoMedio) + ' d' : 'entregues após o prazo', 'atraso:sv', S.atr ? 'warn' : '')
      + kp('Vencidos sem entrega', S.venc, 'no fim do período', 'vencidas:sv', S.venc ? 'out' : '')
      + kp('Cumprimento', pct(S.cump), S.cumpOk + ' de ' + S.cumpN + ' avaliados', 'cump:sv', S.cump != null && S.cump < cfg.meta ? 'warn' : 'in')
      + kp('Atraso médio', R.tot.atrasoMedio == null ? '—' : n1(R.tot.atrasoMedio) + ' d', 'das regularizações no período', 'regularizadas:all')
      + '</div>');
    out += sec('Pendências', '', '<div class="pr-ks pr-ks3">'
      + kp('Abertas', R.tot.abertas, R.tot.abertas ? R.tot.diasAbertas + ' dias de atraso somados' : 'nenhuma vencida em aberto', 'abertas:all', R.tot.abertas ? 'out' : 'in')
      + kp('Regularizadas', R.tot.regPer, 'concluídas após o prazo no período', 'regularizadas:all', R.tot.regPer ? 'act' : '')
      + kp('Controle das pendências', pct(R.tot.pendN ? (S.pendReg + P.pendReg) / R.tot.pendN * 100 : null), (S.pendReg + P.pendReg) + ' de ' + R.tot.pendN + ' regularizadas', 'pend:all', '')
      + '</div>' + listaAbertas(M, R));
    out += sec('Conferências de portais <small class="pr-h-s">' + faixaTxt(R.a, R.b) + '</small>', '<a class="eh-m" href="#/produtividade/portais" aria-label="Regularidade por portal">' + ic('chev') + '</a>', '<div class="pr-ks k6">'
      + kp('Previstas', P.prev, 'vencimento no período', 'previstas:pt')
      + kp('Realizadas', P.real, 'conferências feitas', 'realizadas:pt', 'act')
      + kp('No prazo', P.noPrazo + P.ant, P.ant + ' antecipadas', 'noprazo:pt', 'in')
      + kp('Atrasadas', P.atr, 'feitas após a data', 'atraso:pt', P.atr ? 'warn' : '')
      + kp('Vencidas sem conferir', P.venc, 'no fim do período', 'vencidas:pt', P.venc ? 'out' : '')
      + kp('Cumprimento', pct(P.cump), P.cumpOk + ' de ' + P.cumpN + ' avaliadas', 'cump:pt', P.cump != null && P.cump < cfg.meta ? 'warn' : 'in')
      + '</div>');

    // Gráficos
    var gran = u.gran, sr = serieGran(M, lista, gran), lab = sr.map(function (r) { return r.a; });
    var tipSerie = function (i) {
      var r = sr[i];
      return CA.tipMonth(rotSerie(r, gran) + (r.parcial ? ' · parcial' : ''), [['Índice', '<b>' + pct(r.ipo) + '</b>', cor(r.classe)], ['Meta', cfg.meta + '%', 'var(--muted)'], ['Prazos cumpridos', r.tot.cumpOk + ' de ' + r.tot.cumpN, 'var(--in)'], ['Pendências regularizadas', (r.cats.sv.pendReg + r.cats.pt.pendReg) + ' de ' + (r.cats.sv.pendN + r.cats.pt.pendN), 'var(--warn)']], r.ipo == null ? 'Sem demanda avaliável' : r.classe.nome);
    };
    var gseg = seg('gran', gran, [['dia', 'Dias'], ['semana', 'Semanas'], ['mes', 'Meses'], ['ano', 'Anos']]);
    out += sec('Evolução da produtividade', gseg, CA.chart('prdEvo', { height: 260, labels: lab, series: [{ key: 'ipo', label: 'Índice', color: 'var(--c-blue)', type: 'line', values: sr.map(function (r) { return r.ipo; }) }], hlines: [{ v: cfg.meta, label: 'Meta ' + cfg.meta + '%' }], yfmt: function (v) { return Math.round(v) + '%'; }, ticks: function (i, ev) { return i % ev === 0 ? tick(sr[i], gran) : ''; }, tip: tipSerie, onPick: function (i) { abrirPeriodo(M, lista, sr[i].a, sr[i].b); }, aria: 'Evolução do índice' })
      + '<p class="pr-note">Clique em um ponto para ver as obrigações daquele ' + ({ dia: 'dia', semana: 'semana', mes: 'mês', ano: 'ano' })[gran] + '. Linha tracejada: meta.</p>', 'pr-w8');
    var cats = [['Antecipadas', R.tot.ant, 'var(--c-green)', 'antecipadas:all'], ['No prazo', R.tot.noPrazo, '#14A89A', 'noprazo_exato:all'], ['Com atraso', R.tot.atr, 'var(--c-orange)', 'atraso:all'], ['Vencidas em aberto', R.tot.venc, 'var(--c-red)', 'vencidas:all']];
    var totP = cats.reduce(function (t, c) { return t + c[1]; }, 0);
    out += sec('Pontualidade das entregas', '', '<div class="pr-dn">' + CA.chart('prdPont', { kind: 'donut', size: 170, slices: cats.map(function (c) { return { label: c[0], value: c[1], color: c[2] }; }), center: { v: String(totP), l: 'obrigações' }, fmt: function (v) { return v + (v === 1 ? ' obrigação' : ' obrigações'); }, emptyText: 'Nenhum prazo vencido no período', aria: 'Pontualidade' })
      + '<ul class="pr-leg">' + cats.map(function (c) { return '<li><button type="button" data-prd="det" data-k="' + c[3] + '"><i style="background:' + c[2] + '"></i><span>' + c[0] + '</span><b class="num">' + c[1] + '</b><small>' + (totP ? Math.round(c[1] / totP * 100) : 0) + '%</small></button></li>'; }).join('') + '</ul></div>', 'pr-w4');
    var prodS = sr;
    out += sec('Produção efetiva', '<span class="pr-leg-i"><i style="background:var(--c-sky)"></i>previstas <i style="background:var(--c-green)"></i>realizadas</span>', CA.chart('prdProd', { kind: 'gbars', height: 230, labels: prodS.map(function (r) { return r.a; }), series: [{ name: 'Previstas', color: 'var(--c-sky)', values: prodS.map(function (r) { return r.tot.prev; }) }, { name: 'Realizadas', color: 'var(--c-green)', values: prodS.map(function (r) { return r.tot.real; }) }], yfmt: function (v) { return String(Math.round(v)); }, vfmt: function (v) { return String(v); }, valueLabels: prodS.length <= 14 ? 'all' : 'none', ticks: function (i, ev) { return i % ev === 0 ? tick(prodS[i], gran) : ''; }, tip: function (i) { var r = prodS[i]; return CA.tipMonth(rotSerie(r, gran), [['Previstas', String(r.tot.prev), 'var(--c-sky)'], ['Realizadas', String(r.tot.real), 'var(--c-green)'], ['Regularizações', String(r.tot.regPer), 'var(--c-orange)']], 'Realizadas incluem entregas antecipadas e regularizações'); }, onPick: function (i) { abrirPeriodo(M, lista, prodS[i].a, prodS[i].b); }, pickWord: 'período', aria: 'Previstas e realizadas' }), 'pr-w6');
    var pdA = DT.diff(R.a, R.b) >= 20 ? R.a : DT.add(R.b, -59), pd = IPO.pendenciasPorDia(M, lista, pdA < M.inicio ? M.inicio : pdA, R.b);
    out += sec('Evolução das pendências', '<small class="pr-h-s">abertas ao fim de cada dia</small>', CA.chart('prdPend', { height: 230, labels: pd.map(function (x) { return x.d; }), series: [{ key: 'sv', label: 'Serviços', color: 'var(--c-orange)', type: 'area', values: pd.map(function (x) { return x.sv; }) }, { key: 'pt', label: 'Portais', color: 'var(--c-violet)', type: 'line', values: pd.map(function (x) { return x.pt; }) }], yfmt: function (v) { return String(Math.round(v)); }, ticks: function (i, ev) { return i % ev === 0 ? ds(pd[i].d) : ''; }, tip: function (i) { var x = pd[i]; return CA.tipMonth(CA.dbr(x.d), [['Serviços', String(x.sv), 'var(--c-orange)'], ['Portais', String(x.pt), 'var(--c-violet)']], x.total ? x.total + ' pendente(s) no fim do dia' : 'Nenhuma pendência'); }, onPick: function (i) { abrirAbertasEm(M, lista, pd[i].d); }, aria: 'Pendências abertas por dia' }), 'pr-w6');
    var PP = IPO.porPortal(M, lista).sort(function (a, b) { return (a.taxa == null) - (b.taxa == null) || (a.taxa || 0) - (b.taxa || 0); });
    var ppAval = PP.filter(function (p) { return p.avaliadas; });
    out += sec('Regularidade dos portais', '<a class="eh-m" href="#/produtividade/portais" aria-label="Ver por portal">' + ic('chev') + '</a>', ppAval.length
      ? CA.chart('prdPort', { kind: 'gbars', height: 230, labels: ppAval.map(function (p) { return p.uid; }), series: [{ name: 'No prazo', color: 'var(--c-green)', values: ppAval.map(function (p) { return p.taxa; }) }], yfmt: function (v) { return Math.round(v) + '%'; }, vfmt: function (v) { return Math.round(v) + '%'; }, valueLabels: 'all', ticks: function (i) { return String(ppAval[i].cliente || '').split(' ')[0]; }, tip: function (i) { var p = ppAval[i]; return CA.tipMonth(p.cliente + ' · ' + p.inst, [['No prazo', String(p.noPrazo), 'var(--c-green)'], ['Atrasadas', String(p.atrasadas), 'var(--c-orange)'], ['Vencidas sem conferir', String(p.vencidas), 'var(--c-red)']], 'Cumprimento ' + pct(p.taxa)); }, onPick: function (i) { abrirPortal(M, ppAval[i].uid); }, pickWord: 'portal', aria: 'Cumprimento por portal' })
      : '<div class="pr-empty"><b>' + PP.length + (PP.length === 1 ? ' portal acompanhado' : ' portais acompanhados') + '</b>Nenhuma conferência venceu ainda. A regularidade aparece a partir da primeira data programada' + (PP.length ? ' (' + ds(PP.map(function (p) { return p.proxima; }).filter(Boolean).sort()[0]) + ')' : '') + '.</div>', 'pr-w6');
    out += anual(M, lista, cfg);

    // Comparações e diagnóstico
    out += comparacoes(M, lista);
    out += diagnosticoHTML(M, lista);
    out += '</div>';
    out += '<p class="pr-foot">Critérios da versão ' + M.cfg.versao + ' (pesos: serviços ' + cfg.pesos.servicos + '%, portais ' + cfg.pesos.portais + '%; prazos ' + cfg.componentes.prazos + '%, pendências ' + cfg.componentes.pendencias + '%). Todos os períodos usam os mesmos critérios para comparação justa; o registro diário guarda o resultado com os critérios de cada época. Dados desde ' + dd(M.inicio) + '. <a href="#/produtividade/criterios">Ver fórmulas e critérios</a></p>';
    return out;
  };

  function atualizadoTxt() {
    var d = ST.em ? new Date(ST.em) : null;
    return d ? 'às ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) : '';
  }
  function serieGran(M, lista, gran) {
    var de = gran === 'dia' ? DT.add(M.hoje, -29) : gran === 'semana' ? DT.add(M.hoje, -7 * 15) : M.inicio;
    if (de < M.inicio && gran !== 'ano') de = gran === 'dia' ? de : M.inicio;
    return IPO.serie(M, lista, gran, de, M.hoje);
  }
  function tick(r, gran) {
    if (gran === 'dia') return ds(r.a);
    if (gran === 'semana') return ds(r.a);
    if (gran === 'mes') return CA.MES3[+r.a.slice(5, 7) - 1] + '/' + r.a.slice(2, 4);
    return r.a.slice(0, 4);
  }
  function rotSerie(r, gran) {
    if (gran === 'dia') return CA.dbr(r.a);
    if (gran === 'semana') return 'Semana de ' + faixaTxt(r.a, r.rotB || r.b);
    if (gran === 'mes') return CA.ymLabel(r.a.slice(0, 7));
    return 'Ano de ' + r.a.slice(0, 4);
  }
  function listaAbertas(M, R) {
    var L = R.itens.abertasFim.slice().sort(function (a, b) { return a.D.localeCompare(b.D); });
    if (!L.length) return '';
    var ref = R.b < M.hoje ? R.b : M.hoje;
    return '<div class="pr-rows">' + L.slice(0, 5).map(function (o) { var d = DT.diff(o.D, ref); return '<button type="button" class="pr-row" data-prd="ob" data-k="' + esc(o.k) + '"><span class="pr-dias out">' + d + '<small>' + (d === 1 ? 'dia' : 'dias') + '</small></span><span class="m"><b>' + esc(o.titulo) + '</b><small>' + esc(o.cliente) + ' · ' + esc(o.origemNome) + ' · venceu ' + ds(o.D) + '</small></span></button>'; }).join('')
      + (L.length > 5 ? '<button type="button" class="lnk" data-prd="det" data-k="abertas:all">e mais ' + (L.length - 5) + '</button>' : '') + '</div>';
  }
  function anual(M, lista, cfg) {
    var anos = IPO.serie(M, lista, 'ano', M.inicio, M.hoje), hoje = M.hoje;
    var mesmo = anos.map(function (r) { var a = r.a, b = a.slice(0, 4) + hoje.slice(4); if (b > r.rotB) b = r.rotB; return IPO.avaliar(M, lista, a, b < hoje ? b : hoje); });
    var body = CA.chart('prdAno', { kind: 'gbars', height: 210, labels: anos.map(function (r) { return r.a.slice(0, 4); }), series: [{ name: 'Ano', color: 'var(--c-blue)', values: anos.map(function (r) { return r.ipo; }) }, { name: 'Até ' + ds(hoje).split('/').reverse().join('/'), color: 'var(--c-violet)', values: mesmo.map(function (r) { return r.ipo; }) }], yfmt: function (v) { return Math.round(v) + '%'; }, vfmt: function (v) { return n1(v) + '%'; }, valueLabels: 'all', barMax: 44, tip: function (i) { return CA.tipMonth('Ano de ' + anos[i].a.slice(0, 4) + (anos[i].parcial ? ' · em andamento' : ''), [['Índice do ano', '<b>' + pct(anos[i].ipo) + '</b>', 'var(--c-blue)'], ['Até ' + ds(hoje) + ' (período equivalente)', pct(mesmo[i].ipo), 'var(--c-violet)'], ['Obrigações avaliadas', String(anos[i].tot.cumpN), 'transparent']], anos[i].classe.nome); }, onPick: function (i) { abrirPeriodo(M, lista, anos[i].a, anos[i].b); }, pickWord: 'ano', aria: 'Índice por ano' });
    var nota = anos.length < 2 ? '<p class="pr-note">O histórico operacional começa em ' + dd(M.inicio) + '. A comparação entre anos aparece automaticamente a partir de ' + (+hoje.slice(0, 4) + 1) + '.</p>' : '<p class="pr-note">Barras lilases comparam o mesmo trecho de cada ano (1º/jan até ' + ds(hoje) + '), sem confrontar ano incompleto com ano completo.</p>';
    return sec('Evolução histórica anual', '', body + nota, 'pr-w6');
  }
  function comparacoes(M, lista) {
    var u = U();
    var linhas = PER.map(function (p) {
      var c = IPO.comparar(M, lista, p[0], M.hoje);
      return '<tr><th>' + p[1] + '</th><td><b>' + pct(c.atual.ipo) + '</b><small>' + faixaTxt(c.atual.a, c.atual.b) + '</small></td><td>' + pct(c.anterior.ipo) + '<small>' + faixaTxt(c.anterior.a, c.anterior.b) + '</small></td><td>' + delta(c.dif) + '</td></tr>';
    }).join('');
    var cust = '';
    if (DT.isISO(u.ca) && DT.isISO(u.cb) && DT.isISO(u.cc) && DT.isISO(u.cd) && u.ca <= u.cb && u.cc <= u.cd) {
      var A = IPO.avaliar(M, lista, u.ca, u.cb), B = IPO.avaliar(M, lista, u.cc, u.cd);
      cust = '<tr class="pr-cust-r"><th>Personalizado</th><td><b>' + pct(A.ipo) + '</b><small>' + faixaTxt(A.a, A.b) + '</small></td><td>' + pct(B.ipo) + '<small>' + faixaTxt(B.a, B.b) + '</small></td><td>' + delta(IPO.variacao(A.ipo, B.ipo)) + '</td></tr>';
    }
    var form = '<div class="pr-cmpf"><span>Comparar</span><input type="date" data-prdc="ca" value="' + esc(u.ca) + '" aria-label="Período A, início"><span>a</span><input type="date" data-prdc="cb" value="' + esc(u.cb) + '" aria-label="Período A, fim"><span>com</span><input type="date" data-prdc="cc" value="' + esc(u.cc) + '" aria-label="Período B, início"><span>a</span><input type="date" data-prdc="cd" value="' + esc(u.cd) + '" aria-label="Período B, fim"></div>';
    return sec('Comparações automáticas', '', '<div class="pr-tw"><table class="pr-t"><thead><tr><th></th><th>Atual</th><th>Anterior equivalente</th><th>Diferença</th></tr></thead><tbody>' + linhas + cust + '</tbody></table></div>' + form
      + '<p class="pr-note">Período em andamento é comparado com o mesmo trecho do período anterior (ex.: 1º a ' + ds(M.hoje) + ' com o mesmo intervalo do mês passado). Diferença em pontos percentuais; entre parênteses, a variação relativa.</p>', 'pr-w6');
  }
  function diagnosticoHTML(M, lista) {
    var g = IPO.diagnostico(M, lista);
    var bloco = function (t, arr, cls) { return arr.length ? '<div class="pr-dg ' + cls + '"><h3>' + t + '</h3><ul>' + arr.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' : ''; };
    var body = '<p class="pr-dg-r">' + g.resumo.map(esc).join(' ') + '</p>'
      + bloco('Causas de queda', g.causas, 'out') + bloco('Fatores de melhoria', g.melhorias, 'in') + bloco('Pontos de atenção', g.pontos, 'info') + bloco('Recomendações e prioridades', g.recomendacoes, 'act')
      + '<p class="pr-note">Diagnóstico gerado automaticamente a partir das obrigações registradas; nenhum dado é estimado.' + (g.tendencia && g.tendencia.estado !== 'insuficiente' ? ' Tendência: ' + esc(g.tendencia.texto.toLowerCase()) + ' (' + ppT(g.tendencia.variacao) + ' em ' + g.tendencia.meses + ' meses; oscilações menores que ' + n1(Math.max(g.tendencia.limiar, g.tendencia.ruido)) + ' p.p. são tratadas como estabilidade).' : '') + '</p>';
    return sec('Diagnóstico da produtividade', '', body, 'pr-w6 pr-diag');
  }

  /* ---------- Detalhamentos ---------- */
  function linhaOb(o, M, extra) {
    var D = o.D, mudou = o.histPrazo && o.histPrazo.length;
    return '<button type="button" class="pr-ob" data-prd="ob" data-k="' + esc(o.k) + '">'
      + '<span class="pr-ob-d"><b>' + (D ? D.slice(8, 10) : '–') + '</b><small>' + (D ? CA.MES3[+D.slice(5, 7) - 1] + '/' + D.slice(2, 4) : 'sem prazo') + '</small></span>'
      + '<span class="m"><b>' + esc(o.titulo) + '</b><small>' + esc(o.cliente || '—') + ' · ' + esc(o.origemNome) + (o.codigo ? ' ' + esc(o.codigo) : '') + (o.conc ? ' · concluída ' + ds(o.conc) : '') + (mudou ? ' · prazo alterado' : '') + (o.dup ? ' · registro repetido' : '') + (extra ? ' · ' + extra : '') + '</small></span>'
      + (o.dup ? '<span class="chip mute">Duplicada</span>' : o.excl ? '<span class="chip mute">' + esc(o.excl) + '</span>' : chipPont(o, M)) + '</button>';
  }
  function abrirLista(titulo, sub, L, M, nota) {
    L = L.slice().sort(function (a, b) { return String(a.D || '9').localeCompare(String(b.D || '9')); });
    CA.drawer({ title: titulo, sub: sub, body: (nota ? '<p class="pr-note" style="margin-top:0">' + nota + '</p>' : '') + (L.length ? '<div class="pr-obs">' + L.map(function (o) { return linhaOb(o, M); }).join('') + '</div>' : '<div class="empty"><b>Nenhuma obrigação</b>Não há registros nesta seleção.</div>') });
  }
  var DET = {
    previstas: ['Obrigações previstas', 'Prazo efetivo dentro do período.'],
    realizadas: ['Obrigações realizadas', 'Concluídas no período (produção efetiva), inclusive antecipadas e regularizações.'],
    noprazo: ['Concluídas no prazo', 'Entregues até a data do prazo (inclui antecipadas).'],
    noprazo_exato: ['Concluídas no dia do prazo', ''],
    antecipadas: ['Concluídas antes do prazo', ''],
    atraso: ['Concluídas com atraso', 'O atraso continua registrado mesmo após a regularização.'],
    vencidas: ['Vencidas sem entrega', 'Prazo vencido e sem conclusão até o fim do período.'],
    cump: ['Cumprimento dos prazos', 'Base do componente de prazos: obrigações avaliáveis com prazo vencido no período (ou já entregues no prazo).'],
    pend: ['Controle das pendências', 'Obrigações vencidas fora do prazo, do período ou ainda abertas no início dele. Cada uma conta uma vez.'],
    abertas: ['Pendências abertas', 'Vencidas e ainda não concluídas no fim do período.'],
    regularizadas: ['Pendências regularizadas', 'Concluídas no período depois do prazo.']
  };
  function detalhe(k) {
    var M = ST.M; if (!M) return;
    var u = U(), lista = IPO.filtrar(M, u.f), J = janela(M), R = IPO.avaliar(M, lista, J.a, J.b), p = k.split(':'), tipo = p[0], cat = p[1];
    var mapa = { previstas: R.itens.previstas, realizadas: R.itens.realizadas, noprazo: R.itens.antecipadas.concat(R.itens.no_prazo), noprazo_exato: R.itens.no_prazo, antecipadas: R.itens.antecipadas, atraso: R.itens.atraso, vencidas: R.itens.vencidas, cump: R.itens.cump, pend: R.itens.pend, abertas: R.itens.abertasFim, regularizadas: R.itens.regularizadas };
    var L = (mapa[tipo] || []).filter(function (o) { return cat === 'all' || !cat || o.cat === cat; });
    var d = DET[tipo] || ['Obrigações', ''];
    abrirLista(d[0] + (cat === 'sv' ? ' · serviços' : cat === 'pt' ? ' · portais' : ''), faixaTxt(R.a, R.b) + ' · ' + L.length + (L.length === 1 ? ' registro' : ' registros'), L, M, d[1]);
  }
  function abrirPeriodo(M, lista, a, b) {
    var R = IPO.avaliar(M, lista, a, b);
    var vistos = {}, L = [];
    [R.itens.cump, R.itens.pend, R.itens.realizadas, R.itens.futuras].forEach(function (arr) { arr.forEach(function (o) { if (!vistos[o.k]) { vistos[o.k] = 1; L.push(o); } }); });
    abrirLista('Índice: ' + pct(R.ipo) + ' · ' + R.classe.nome, faixaTxt(a, b < M.hoje ? b : M.hoje) + ' · prazos ' + R.tot.cumpOk + '/' + R.tot.cumpN + ' · pendências ' + (R.cats.sv.pendReg + R.cats.pt.pendReg) + '/' + (R.cats.sv.pendN + R.cats.pt.pendN) + ' · ' + R.tot.real + ' realizadas', L, M, 'Todas as obrigações que entraram no cálculo deste período ou foram concluídas nele.');
  }
  function abrirAbertasEm(M, lista, d) {
    var lim = d < M.hoje ? d : DT.add(M.hoje, -1);
    var L = lista.filter(function (o) { return o.aval && o.D <= lim && (!o.conc || o.conc > o.D) && (!o.conc || o.conc > d); });
    abrirLista('Pendências abertas em ' + CA.dbr(d), L.length + (L.length === 1 ? ' pendência' : ' pendências') + ' no fim do dia', L, M);
  }
  function abrirPortal(M, uid) {
    var L = M.lista.filter(function (o) { return o.portal === uid; }), p = M.portais[uid] || {};
    abrirLista((p.cliente || 'Portal') + ' · ' + (p.inst || ''), 'Conferências e atividades registradas', L, M, 'Conferências (obrigação de conferir) e atividades identificadas no portal (obrigação de realizar) são contadas separadamente.');
  }
  var EV_NOME = { reconstituida: 'Reconstituída dos registros existentes', criada: 'Registrada', prazo_alterado: 'Prazo alterado', concluida: 'Concluída', reaberta: 'Reaberta', cancelada: 'Cancelada', removida: 'Removida da base', restaurada: 'Restaurada', conclusao_alterada: 'Data de conclusão alterada' };
  function abrirOb(k) {
    var M = ST.M; if (!M) return;
    var o = M.lista.filter(function (x) { return x.k === k; })[0]; if (!o) return;
    var hist = (o.histPrazo || []).map(function (c) { return '<li><b>' + dd(c.em) + '</b> · de ' + dd(c.de) + ' para ' + dd(c.para) + (c.aplicada ? '' : ' <span class="chip warn">não altera o atraso (' + esc(c.motivo) + ')</span>') + (c.fonte ? ' <small>' + esc(c.fonte) + '</small>' : '') + '</li>'; }).join('');
    var evs = o.eventos.map(function (e) { var dep = e.depois || {}, ant = e.antes || {}; return '<li><b>' + dd(String(e.dia || e.em).slice(0, 10)) + '</b> · ' + esc(EV_NOME[e.tipo] || e.tipo) + (e.tipo === 'prazo_alterado' ? ': ' + dd(ant.prazo) + ' → ' + dd(dep.prazo) : dep.concluida_em && e.tipo !== 'removida' ? ' (conclusão ' + dd(dep.concluida_em) + ')' : '') + '</li>'; }).join('');
    var pt = IPO.pontualidade(o, M.hoje), atraso = o.conc && o.D && o.conc > o.D ? DT.diff(o.D, o.conc) : !o.conc && o.D && o.D < M.hoje ? DT.diff(o.D, M.hoje) : 0;
    var f = function (l, v) { return '<div><dt>' + l + '</dt><dd>' + v + '</dd></div>'; };
    var body = '<dl class="pr-dl">' + f('Situação', o.dup ? 'Registro repetido de outra obrigação (não conta em dobro)' : o.excl ? esc(o.excl) + ' (fora do cálculo)' : PT_NOME[pt]) + f('Aluno', esc(o.cliente || '—') + (o.cid ? ' · ' + esc(o.cid) : '')) + f('Origem', esc(o.origemNome) + (o.codigo ? ' · ' + esc(o.codigo) : '') + (o.vinculo ? ' · ' + esc(o.vinculo) : ''))
      + f('Instituição', esc(o.inst || '—')) + f('Registrada em', dd(o.criada)) + f('Prazo original', dd(o.prazoOrig)) + f('Prazo efetivo', dd(o.D)) + f('Prazo atual no cadastro', dd(o.prazoAtual)) + f('Conclusão', dd(o.conc))
      + (atraso ? f(o.conc ? 'Atraso na entrega' : 'Dias em atraso', atraso + (atraso === 1 ? ' dia' : ' dias')) : '') + f('Registro', o.registro === 'reconstituido' ? 'Reconstituído na implantação (dados anteriores ao módulo)' : 'Monitorado desde o início') + '</dl>'
      + (o.dup && o.dupDe ? '<p class="pr-note">Contada uma única vez como <button type="button" class="lnk" data-prd="ob" data-k="' + esc(o.dup) + '">' + esc(o.dupDe.titulo) + ' (' + esc(o.dupDe.origemNome) + ')</button>: mesmo aluno e mesmo prazo registrados em outro módulo.</p>' : '')
      + '<h3 class="pr-h3">Alterações de prazo</h3>' + (hist ? '<ul class="pr-hist">' + hist + '</ul>' : '<p class="pr-note">Nenhuma alteração registrada.</p>')
      + '<h3 class="pr-h3">Histórico</h3>' + (evs ? '<ul class="pr-hist">' + evs + '</ul>' : '<p class="pr-note">Sem eventos.</p>');
    CA.drawer({ key: 'prd-' + k, title: o.titulo, sub: (o.cat === 'pt' ? 'Conferência de portal' : 'Obrigação de serviço') + ' · ' + (o.cliente || ''), body: body });
  }

  /* ================= TELA: Obrigações (registro auditável) ================= */
  CA.VIEWS['produtividade/obrigacoes'] = function () {
    carregar();
    var M = ST.M; if (!M) return aguarde();
    var u = U(), base = IPO.filtrar(M, u.f), q = CA.normS(u.q || '');
    var grupos = [['todas', 'Todas'], ['abertas', 'Em aberto'], ['vencidas', 'Vencidas'], ['atraso', 'Com atraso'], ['prazo', 'No prazo'], ['fora', 'Fora do cálculo']];
    var filtro = function (o) {
      var p = IPO.pontualidade(o, M.hoje);
      if (u.obF === 'abertas' && (o.conc || !o.aval)) return false;
      if (u.obF === 'vencidas' && p !== 'vencida') return false;
      if (u.obF === 'atraso' && p !== 'atraso') return false;
      if (u.obF === 'prazo' && p !== 'antecipada' && p !== 'no_prazo') return false;
      if (u.obF === 'fora' && o.aval) return false;
      if (q && CA.normS(o.titulo + ' ' + o.cliente + ' ' + o.codigo + ' ' + o.inst + ' ' + o.tipo).indexOf(q) < 0) return false;
      return true;
    };
    var L = base.filter(filtro).sort(function (a, b) { return String(b.D || '0').localeCompare(String(a.D || '0')); });
    var cont = function (g) { var s = u.obF; u.obF = g; var n = base.filter(filtro).length; u.obF = s; return n; };
    var out = '<div class="page-head"><div><h1>Registro de obrigações</h1><p>' + M.lista.length + ' obrigações no registro permanente (serviços, prazos, agendamentos, atividades e conferências de portais). Clique para ver o histórico completo.</p></div></div>';
    out += '<div class="pr-top">' + barraFiltros(M, janela(M), true) + '</div>';
    out += '<div class="pr-obbar"><div class="seg es">' + grupos.map(function (g) { return '<button type="button" data-prd="obF" data-v="' + g[0] + '" aria-pressed="' + (u.obF === g[0]) + '">' + g[1] + ' <small>' + cont(g[0]) + '</small></button>'; }).join('') + '</div>'
      + '<input type="search" class="pr-q" id="prdQ" placeholder="Buscar obrigação, aluno ou código" value="' + esc(u.q || '') + '"></div>';
    out += '<section class="ec pr-sec">' + (L.length ? '<div class="pr-obs">' + L.slice(0, 400).map(function (o) { return linhaOb(o, M); }).join('') + '</div>' + (L.length > 400 ? '<p class="pr-note">Mostrando 400 de ' + L.length + '. Refine com os filtros.</p>' : '') : '<div class="empty"><b>Nenhuma obrigação</b>Ajuste os filtros.</div>') + '</section>';
    return out;
  };

  /* ================= TELA: Regularidade dos portais ================= */
  CA.VIEWS['produtividade/portais'] = function () {
    carregar();
    var M = ST.M; if (!M) return aguarde();
    var lista = IPO.filtrar(M, U().f), PP = IPO.porPortal(M, lista).sort(function (a, b) { return String(a.cliente).localeCompare(String(b.cliente), 'pt-BR'); });
    var out = '<div class="page-head"><div><h1>Regularidade dos portais</h1><p>Cada portal é avaliado pela própria periodicidade: a obrigação vence na data programada na conferência anterior. Conferência atrasada pesa no índice até ser feita.</p></div></div>';
    if (!PP.length) return out + '<section class="ec pr-sec"><div class="empty"><b>Nenhum portal acompanhado</b>Cadastre portais em Agenda › Portais acadêmicos.</div></section>';
    out += '<section class="ec pr-sec"><div class="pr-tw"><table class="pr-t pr-tp"><thead><tr><th>Portal</th><th>Avaliadas</th><th>No prazo</th><th>Atrasadas</th><th>Vencidas</th><th>Cumprimento</th><th>Descumprimento</th><th>Atividades identificadas</th><th>Próxima</th></tr></thead><tbody>'
      + PP.map(function (p) {
        var at = M.lista.filter(function (o) { return o.portal === p.uid && o.origem === 'evento_portal'; }), atOk = at.filter(function (o) { var t = IPO.pontualidade(o, M.hoje); return t === 'antecipada' || t === 'no_prazo'; }).length, atLate = at.filter(function (o) { var t = IPO.pontualidade(o, M.hoje); return t === 'atraso' || t === 'vencida'; }).length;
        return '<tr data-prd="portal" data-k="' + esc(p.uid) + '" tabindex="0"><th><b>' + esc(p.cliente) + '</b><small>' + esc(p.inst) + '</small></th><td>' + p.avaliadas + '</td><td class="in">' + p.noPrazo + '</td><td class="' + (p.atrasadas ? 'warn' : '') + '">' + p.atrasadas + '</td><td class="' + (p.vencidas ? 'out' : '') + '">' + p.vencidas + '</td><td><b>' + pct(p.taxa) + '</b></td><td>' + pct(p.descumprimento) + '</td><td>' + at.length + (at.length ? ' <small>(' + atOk + ' no prazo, ' + atLate + ' fora)</small>' : '') + '</td><td>' + (p.proxima ? ds(p.proxima) : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div><p class="pr-note">“Atrasadas” foram conferidas depois da data (regularizadas após atraso). “Vencidas” ainda não foram conferidas. Atividades do portal registradas também como agendamento ou prazo contam uma vez só.</p></section>';
    return out;
  };

  /* ================= TELA: Critérios e histórico ================= */
  CA.VIEWS['produtividade/criterios'] = function () {
    carregar();
    var M = ST.M; if (!M) return aguarde();
    var c = M.cfg.p, v = M.cfg;
    var num = function (id, lb, val, min, max, suf) { return '<label class="pr-f"><span>' + lb + '</span><span class="pr-in"><input type="number" id="' + id + '" value="' + val + '" min="' + min + '" max="' + max + '" step="1"><em>' + (suf || '%') + '</em></span></label>'; };
    var out = '<div class="page-head"><div><h1>Critérios e histórico</h1><p>Pesos, meta e faixas são versionados: cada alteração cria uma nova versão, e as anteriores ficam preservadas com a data em que valeram.</p></div></div><div class="pr-grid">';
    out += sec('Critérios em vigor <small class="pr-h-s">versão ' + v.versao + ' · desde ' + dd(v.desde) + '</small>', '', '<div class="pr-form">'
      + '<fieldset><legend>Peso das categorias no índice</legend>' + num('cPs', 'Serviços acadêmicos', c.pesos.servicos, 0, 100) + num('cPp', 'Conferências de portais', c.pesos.portais, 0, 100) + '</fieldset>'
      + '<fieldset><legend>Dentro de cada categoria</legend>' + num('cCp', 'Cumprimento dos prazos', c.componentes.prazos, 0, 100) + num('cCr', 'Controle das pendências', c.componentes.pendencias, 0, 100) + '</fieldset>'
      + '<fieldset><legend>Meta e tendência</legend>' + num('cMeta', 'Meta de produtividade', c.meta, 1, 100) + num('cTl', 'Mudança mínima para tendência', c.tendencia.limiar_pp, 1, 30, 'p.p.') + num('cTo', 'Obrigações mínimas por mês', c.tendencia.min_obrigacoes, 1, 50, 'obr.') + num('cTm', 'Meses mínimos de histórico', c.tendencia.min_periodos, 2, 12, 'meses') + '</fieldset>'
      + '<fieldset><legend>Faixas de classificação (a partir de)</legend>' + c.faixas.map(function (f, i) { return '<label class="pr-f"><span><i class="pr-sw" style="background:' + cor(IPO.classe(c, f.min)) + '"></i><input type="text" class="pr-fx-n" data-i="' + i + '" value="' + esc(f.nome) + '" aria-label="Nome da faixa"></span><span class="pr-in"><input type="number" class="pr-fx-m" data-i="' + i + '" value="' + f.min + '" min="0" max="100"' + (i === c.faixas.length - 1 ? ' readonly' : '') + '><em>%</em></span></label>'; }).join('') + '</fieldset>'
      + '<fieldset><legend>Duplicidade entre módulos</legend>' + num('cJp', 'Janela para a mesma prova', c.duplicidade.janela_prova_dias, 0, 30, 'dias') + '</fieldset>'
      + '<label class="pr-f pr-full"><span>Motivo da alteração (opcional)</span><input type="text" id="cObs" maxlength="200" placeholder="Ex.: meta revisada para 2027"></label>'
      + '<p class="form-err" role="alert" hidden></p><div class="pr-full"><button type="button" class="btn primary" data-prd="salvarCfg">Salvar como nova versão</button></div></div>', 'pr-w6');
    out += sec('Fórmulas adotadas', '', '<ol class="pr-formulas">'
      + '<li><b>Prazo efetivo.</b> Vale o prazo original; uma alteração só o substitui se feita até o dia do vencimento e antes da conclusão. Alterações depois disso ficam registradas, mas não apagam o atraso.</li>'
      + '<li><b>Cumprimento dos prazos</b> = obrigações concluídas até o prazo ÷ obrigações com prazo vencido no período (prazo do dia corrente só entra se já entregue).</li>'
      + '<li><b>Controle das pendências</b> = pendências regularizadas até o fim do período ÷ pendências do período (vencidas sem entrega no prazo, com vencimento no período ou ainda abertas no início dele). Cada pendência conta uma vez por período, mesmo que fique aberta vários dias.</li>'
      + '<li><b>Índice da categoria</b> = ' + c.componentes.prazos + '% × cumprimento + ' + c.componentes.pendencias + '% × controle. Componente sem obrigações tem o peso redistribuído.</li>'
      + '<li><b>IPO</b> = ' + c.pesos.servicos + '% × serviços + ' + c.pesos.portais + '% × portais, redistribuindo o peso de categoria sem demanda. Sem nada avaliável: “Sem demanda”.</li>'
      + '<li><b>Produção efetiva</b> = conclusões no período, inclusive antecipadas e regularizações (nunca penalizam antes do prazo).</li>'
      + '<li><b>Períodos</b> (semana, mês, ano…) são calculados direto das obrigações, nunca pela média dos dias.</li>'
      + '<li><b>Tendência</b>: regressão dos últimos 6 meses ponderada pelo volume; só é crescente ou decrescente se a mudança superar o limiar e a oscilação natural dos meses.</li>'
      + '<li><b>Fora do cálculo</b>: canceladas, removidas da base (estorno/exclusão), sem prazo e registros repetidos (mesmo aluno e prazo em módulos diferentes; provas do mesmo aluno dentro da janela). Tudo fica no registro para auditoria.</li></ol>', 'pr-w6');
    var vers = M.configs.slice().reverse();
    out += sec('Versões dos critérios', '', '<div class="pr-tw"><table class="pr-t"><thead><tr><th>Versão</th><th>Vigente desde</th><th>Pesos</th><th>Meta</th><th>Registrada por</th></tr></thead><tbody>' + vers.map(function (x) { return '<tr><th>' + x.versao + '</th><td>' + dd(x.desde) + '</td><td>S ' + x.p.pesos.servicos + ' / P ' + x.p.pesos.portais + ' · prazos ' + x.p.componentes.prazos + ' / pend. ' + x.p.componentes.pendencias + '</td><td>' + x.p.meta + '%</td><td>' + esc(x.por || '—') + (x.obs ? '<small>' + esc(x.obs) + '</small>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div>', 'pr-w6');
    var sn = M.snapshots.slice().reverse();
    out += sec('Registro diário <small class="pr-h-s">fotografia gravada após cada dia, com os critérios da época</small>', '', sn.length ? '<div class="pr-tw pr-snap"><table class="pr-t"><thead><tr><th>Dia</th><th>Índice</th><th>Serviços</th><th>Portais</th><th>Pendências abertas</th><th>Versão</th><th>Origem</th></tr></thead><tbody>' + sn.slice(0, 120).map(function (s) {
      var r = s.resultado || {}, cl = IPO.classe(M.cfg.p, r.ipo);
      return '<tr><th>' + dd(String(s.dia).slice(0, 10)) + '</th><td><b style="color:' + cor(cl) + '">' + pct(r.ipo) + '</b> <small>' + esc(r.classe || '') + '</small></td><td>' + pct(r.servicos && r.servicos.ipo) + '</td><td>' + pct(r.portais && r.portais.ipo) + '</td><td>' + ((r.pendencias_abertas || []).length) + '</td><td>' + s.config_versao + '</td><td>' + (s.origem === 'diario' ? 'Diário' : 'Reconstituído') + '</td></tr>';
    }).join('') + '</tbody></table></div>' + (sn.length > 120 ? '<p class="pr-note">Mostrando os últimos 120 dias de ' + sn.length + '.</p>' : '') : '<div class="pr-empty"><b>Nenhuma fotografia ainda</b>A primeira é gravada automaticamente logo após a meia-noite.</div>', 'pr-w12');
    out += '<p class="pr-foot">Registro sincronizado com a base a cada gravação' + (M.ultimaSinc ? ' (última: ' + new Date(M.ultimaSinc).toLocaleString('pt-BR') + ')' : '') + '. ' + (M.falhas ? '<b>' + M.falhas + ' falha(s) de sincronização nos últimos 30 dias.</b>' : 'Nenhuma falha de sincronização nos últimos 30 dias.') + ' Obrigações anteriores à implantação foram reconstituídas a partir dos registros existentes; alterações de prazo feitas antes dela não ficaram registradas na base e por isso não aparecem.</p>';
    return out + '</div>';
  };

  function salvarCfg(btn) {
    var M = ST.M, m = $('view'), g = function (id) { var el = m.querySelector('#' + id); return el ? Number(el.value) : NaN; };
    var err = m.querySelector('.pr-form .form-err');
    CA.run(btn, err, async function () {
      var faixas = [].map.call(m.querySelectorAll('.pr-fx-m'), function (el) { var i = +el.getAttribute('data-i'); return { min: Number(el.value), nome: String(m.querySelector('.pr-fx-n[data-i="' + i + '"]').value || '').trim() }; });
      var p = { pesos: { servicos: g('cPs'), portais: g('cPp') }, componentes: { prazos: g('cCp'), pendencias: g('cCr') }, meta: g('cMeta'), faixas: faixas, tendencia: { limiar_pp: g('cTl'), min_obrigacoes: g('cTo'), min_periodos: g('cTm') }, duplicidade: { janela_prova_dias: g('cJp') } };
      if (p.pesos.servicos + p.pesos.portais !== 100) throw new Error('Os pesos de serviços e portais devem somar 100%.');
      if (p.componentes.prazos + p.componentes.pendencias !== 100) throw new Error('Os pesos de prazos e pendências devem somar 100%.');
      if (!(p.meta >= 1 && p.meta <= 100)) throw new Error('A meta deve ficar entre 1% e 100%.');
      if (faixas.some(function (f) { return !f.nome || !(f.min >= 0 && f.min <= 100); })) throw new Error('Confira o nome e o limite de cada faixa.');
      for (var i = 1; i < faixas.length; i++) if (faixas[i].min >= faixas[i - 1].min) throw new Error('Cada faixa deve começar abaixo da anterior.');
      if (JSON.stringify(IPO.mergeCfg(p)) === JSON.stringify(M.cfg.p)) throw new Error('Nenhum critério foi alterado.');
      var r = await CA.api.sb.rpc('produtividade_salvar_config', { p_parametros: p, p_observacao: (m.querySelector('#cObs') || {}).value || '' });
      if (r.error) throw new Error(r.error.message);
      CA.toast('Critérios salvos como versão ' + r.data.versao + '.');
      carregar(true);
    });
  }

  /* ---------- Eventos ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-prd]'); if (!b || !b.closest('#view,#drawer')) return;
    var k = b.getAttribute('data-prd'), v = b.getAttribute('data-v'), u = U(), M = ST.M;
    e.preventDefault();
    if (k === 'det') return detalhe(b.getAttribute('data-k'));
    if (k === 'ob') return abrirOb(b.getAttribute('data-k'));
    if (k === 'portal') return M && abrirPortal(M, b.getAttribute('data-k'));
    if (k === 'recarregar') { carregar(true); return CA.render(); }
    if (k === 'salvarCfg') return salvarCfg(b);
    if (k === 'per') { u.per = v; if (b.hasAttribute('data-hoje') || v !== 'custom') u.ref = ''; if (v === 'custom' && !u.de && M) { var J = janela(M); u.de = J.a; u.ate = J.b; } }
    else if (k === 'nav' && M) { var J2 = janela(M), ref = IPO.voltar(J2.tipo, J2.a, -Number(v)); if (ref > M.hoje) return; u.ref = ref; }
    else if (k === 'gran') u.gran = v;
    else if (k === 'filtros') u.filtros = !u.filtros;
    else if (k === 'limpar') u.f = {};
    else if (k === 'obF') u.obF = v;
    else return;
    CA.render();
  });
  document.addEventListener('change', function (e) {
    var t = e.target; if (!t.closest || !t.closest('#view')) return;
    var u = U();
    if (t.hasAttribute('data-prdf')) { u.f[t.getAttribute('data-prdf')] = t.value; CA.render(); }
    else if (t.hasAttribute('data-prdd')) { u[t.getAttribute('data-prdd')] = t.value; CA.render(); }
    else if (t.hasAttribute('data-prdc')) { u[t.getAttribute('data-prdc')] = t.value; CA.render(); }
  });
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('tr[data-prd]')) { e.preventDefault(); e.target.click(); }
  });
  var qT;
  document.addEventListener('input', function (e) {
    if (e.target.id !== 'prdQ') return;
    clearTimeout(qT); var el = e.target;
    qT = setTimeout(function () { U().q = el.value; var pos = el.selectionStart; CA.render(); var n = $('prdQ'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (x) {} } }, 200);
  });

  /* Mantém o painel em dia: recarrega quando a base muda (qualquer gravação) e na virada do dia */
  var pull0 = CA.pull;
  CA.pull = function () {
    var antes = CA.S.revision;
    return pull0.apply(this, arguments).then(function (v) { if (CA.S.revision !== antes && CA.S.route.area === 'produtividade') carregar(true); return v; });
  };
  setInterval(function () { if (CA.S.route && CA.S.route.area === 'produtividade' && ST.M && ST.M.hoje !== CA.hojeBA()) carregar(true); }, 60 * 1000);
})(window.CA);
