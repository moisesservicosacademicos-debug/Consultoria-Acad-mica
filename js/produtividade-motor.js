/* Motor do Índice de Produtividade Operacional (IPO).
   Puro cálculo, sem tela: o mesmo arquivo roda no navegador (sistema) e no servidor (fotografia diária),
   para que painel, gráficos, detalhamentos e histórico usem exatamente as mesmas regras.

   Regras (resumo auditável):
   - Obrigação = serviço, prazo avulso, agendamento, atividade/trabalho de portal (categoria Serviços)
     ou ciclo de conferência de portal (categoria Portais). Canceladas e removidas não entram no cálculo.
   - Prazo efetivo: o prazo original vale até ser alterado. Uma alteração só muda o prazo se feita até o dia do
     vencimento e antes da conclusão; alterações depois do vencimento ficam registradas mas não apagam o atraso.
   - Cumprimento dos prazos (por período [a, b]): obrigações com prazo efetivo no período e já vencidas
     (ou entregues no prazo). Nota = concluídas até o prazo / avaliáveis.
   - Controle das pendências: obrigações vencidas sem entrega no prazo, com vencimento no período ou ainda abertas
     no início dele. Nota = regularizadas até o fim do período / pendências.
   - Cada obrigação conta uma única vez em cada componente e período. Prazo ainda não vencido não penaliza.
   - Componente ou categoria sem obrigações tem o peso redistribuído; sem nada avaliável = "Sem demanda".
   - Períodos são calculados direto dos registros das obrigações (nunca por média de percentuais diários). */
(function (root) {
  'use strict';

  /* ---------- Datas (AAAA-MM-DD, sem fuso: o dia operacional já vem resolvido) ---------- */
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var isISO = function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); };
  var utc = function (s) { return Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)); };
  var fromUtc = function (t) { var d = new Date(t); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
  var add = function (s, n) { return fromUtc(utc(s) + n * 86400000); };
  var diff = function (a, b) { return Math.round((utc(b) - utc(a)) / 86400000); };
  var dmin = function (a, b) { return a < b ? a : b; };
  var dmax = function (a, b) { return a > b ? a : b; };
  var lastDay = function (y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }; // m: 1..12
  function d10(v) { v = String(v == null ? '' : v).slice(0, 10); return isISO(v) ? v : null; }
  var VAZIAS = { de: 1, da: 1, do: 1, das: 1, dos: 1, e: 1, a: 1, o: 1, em: 1, para: 1, com: 1, ao: 1, na: 1, no: 1 };
  function semelhanca(x, y) {
    var tk = function (t) { var r = {}; norm(t).replace(/[^a-z0-9 ]/g, ' ').split(' ').forEach(function (w) { if (w.length > 1 && !VAZIAS[w]) r[w] = 1; }); return r; };
    var A = tk(x), B = tk(y), i = 0, u = 0, k;
    for (k in A) { u++; if (B[k]) i++; } for (k in B) if (!A[k]) u++;
    return u ? i / u : 0;
  }
  function norm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }

  /* ---------- Configuração ---------- */
  var PADRAO = {
    pesos: { servicos: 70, portais: 30 },
    componentes: { prazos: 80, pendencias: 20 },
    meta: 90,
    faixas: [{ min: 95, nome: 'Excelente' }, { min: 85, nome: 'Bom' }, { min: 70, nome: 'Precisa melhorar' }, { min: 50, nome: 'Insatisfatório' }, { min: 0, nome: 'Crítico' }],
    tendencia: { limiar_pp: 3, min_obrigacoes: 5, min_periodos: 3 },
    duplicidade: { janela_prova_dias: 7 }
  };
  function mergeCfg(p) {
    p = p || {};
    var c = JSON.parse(JSON.stringify(PADRAO));
    ['pesos', 'componentes', 'tendencia', 'duplicidade'].forEach(function (k) { if (p[k] && typeof p[k] === 'object') Object.keys(p[k]).forEach(function (j) { var v = Number(p[k][j]); if (isFinite(v)) c[k][j] = v; }); });
    if (isFinite(Number(p.meta))) c.meta = Number(p.meta);
    if (Array.isArray(p.faixas) && p.faixas.length >= 2) c.faixas = p.faixas.map(function (f) { return { min: Number(f.min) || 0, nome: String(f.nome || '') }; });
    c.faixas.sort(function (a, b) { return b.min - a.min; });
    return c;
  }
  function classe(cfg, pct) {
    if (pct == null) return { nome: 'Sem demanda', tom: 'none' };
    var f = cfg.faixas, i;
    for (i = 0; i < f.length; i++) if (pct >= f[i].min - 1e-9) return { nome: f[i].nome, tom: ['exc', 'bom', 'mel', 'ins', 'cri'][Math.min(i, 4)], idx: i };
    return { nome: f[f.length - 1].nome, tom: 'cri', idx: f.length - 1 };
  }

  /* ---------- Preparação das obrigações ---------- */
  var PRIOR = { servico: 1, prazo: 2, agendamento: 3, evento_portal: 4, conferencia_portal: 9 };
  var ORIGEM_NOME = { servico: 'Serviço', prazo: 'Prazo avulso', agendamento: 'Agendamento', evento_portal: 'Atividade do portal', conferencia_portal: 'Conferência de portal' };

  function prazoEfetivo(o) {
    var D = o.prazoOrig || null, hist = [];
    var ch = (o.prazos || []).map(function (c) { return { em: d10(c.em), de: d10(c.de), para: d10(c.para), fonte: c.fonte || '' }; })
      .filter(function (c) { return c.em && c.para; }).sort(function (a, b) { return a.em.localeCompare(b.em); });
    if (!D && ch.length) D = ch[0].de || null;
    ch.forEach(function (c) {
      if (!D) { D = c.para; hist.push(Object.assign({ aplicada: true }, c)); return; }
      var aplica = c.em <= D && (!o.conc || c.em <= o.conc);
      if (aplica) D = c.para;
      hist.push(Object.assign({ aplicada: aplica, motivo: aplica ? '' : (o.conc && c.em > o.conc ? 'após a conclusão' : 'após o vencimento') }, c));
    });
    if (!ch.length && !D) D = o.prazoAtual || null;
    return { D: D, hist: hist };
  }

  function preparar(pacote, opcoes) {
    opcoes = opcoes || {};
    var hoje = d10(opcoes.hoje || pacote.hoje);
    var configs = (pacote.configs || []).map(function (c) { return { versao: c.versao, desde: d10(c.vigente_desde) || '2020-01-01', criada: c.criada_em, por: c.criada_por, obs: c.observacao, p: mergeCfg(c.parametros) }; })
      .sort(function (a, b) { return a.desde.localeCompare(b.desde) || a.versao - b.versao; });
    if (!configs.length) configs = [{ versao: 0, desde: '2020-01-01', p: mergeCfg({}) }];
    var cfgAt = function (dia) { var r = configs[0]; configs.forEach(function (c) { if (c.desde <= dia) r = c; }); return r; };
    var atual = cfgAt(hoje);

    var evByK = {};
    (pacote.eventos || []).forEach(function (e) { (evByK[e.chave] = evByK[e.chave] || []).push(e); });

    var L = (pacote.obrigacoes || []).map(function (r) {
      var dados = r.dados || {};
      var o = {
        k: r.chave, cat: r.categoria === 'portais' ? 'pt' : 'sv', origem: r.origem, origemNome: ORIGEM_NOME[r.origem] || r.origem,
        cid: r.cliente_id || '', cliente: r.cliente_nome || '', inst: r.instituicao || '', portal: r.portal_uid || '',
        tipo: r.tipo || '', titulo: r.titulo || r.tipo || '', codigo: dados.codigo || '', vinculo: dados.vinculo || '',
        criada: d10(r.criada_em), prazoOrig: d10(r.prazo_original), prazoAtual: d10(r.prazo_atual), prazos: r.prazos || [],
        conc: r.situacao === 'concluida' ? d10(r.concluida_em) : null, sit: r.situacao, sitEm: d10(r.situacao_em),
        registro: r.registro, eventos: evByK[r.chave] || [], dados: dados
      };
      var pe = prazoEfetivo(o); o.D = pe.D; o.histPrazo = pe.hist;
      o.excl = r.situacao === 'cancelada' ? 'Cancelada' : r.situacao === 'removida' ? 'Removida da base' : !o.D ? 'Sem prazo definido' : '';
      if (r.situacao === 'concluida' && !o.conc) o.excl = 'Concluída sem data';
      return o;
    });

    /* Duplicidade: a mesma obrigação registrada em módulos diferentes conta uma vez só.
       Mesmo aluno + mesmo prazo em fontes diferentes; provas do mesmo aluno em fontes diferentes dentro da janela. */
    var janela = atual.p.duplicidade.janela_prova_dias || 0;
    var grupos = {};
    L.forEach(function (o) {
      if (o.excl || o.cat !== 'sv') return;
      var who = o.cid || ('n:' + norm(o.cliente)); if (who === 'n:') return;
      (grupos[who + '|' + o.D] = grupos[who + '|' + o.D] || []).push(o);
    });
    Object.keys(grupos).forEach(function (g) {
      var G = grupos[g]; if (G.length < 2) return;
      var por = {}; G.forEach(function (o) { (por[o.origem] = por[o.origem] || []).push(o); });
      var orig = Object.keys(por).sort(function (a, b) { return PRIOR[a] - PRIOR[b]; });
      if (orig.length < 2) return;
      // cada registro de módulo menos prioritário é associado ao registro mais parecido (pelo título) ainda sem par
      var kept = por[orig[0]].slice();
      orig.slice(1).forEach(function (og) {
        var livres = kept.slice();
        por[og].map(function (o) { return { o: o, best: null, sc: -1 }; }).forEach(function (x) {
          livres.forEach(function (k) { var sc = semelhanca(x.o.titulo + ' ' + x.o.tipo, k.titulo + ' ' + k.tipo); if (sc > x.sc) { x.sc = sc; x.best = k; } });
          if (x.best) { x.o.dup = x.best.k; x.o.dupDe = x.best; livres.splice(livres.indexOf(x.best), 1); } else kept.push(x.o);
        });
      });
    });
    if (janela > 0) {
      var provas = L.filter(function (o) { return !o.excl && !o.dup && o.cat === 'sv' && /prova|avalia|exame/i.test(o.tipo + ' ' + o.titulo); })
        .sort(function (a, b) { return PRIOR[a.origem] - PRIOR[b.origem] || a.D.localeCompare(b.D); });
      var usado = {};
      provas.forEach(function (o, i) {
        if (o.dup) return;
        for (var j = 0; j < i; j++) {
          var p = provas[j];
          if (p.dup || usado[p.k] || p.origem === o.origem || PRIOR[p.origem] >= PRIOR[o.origem]) continue;
          var mesmo = (o.cid && p.cid === o.cid) || (!o.cid && norm(o.cliente) && norm(o.cliente) === norm(p.cliente));
          if (mesmo && Math.abs(diff(p.D, o.D)) <= janela) { o.dup = p.k; o.dupDe = p; usado[p.k] = 1; break; }
        }
      });
    }
    L.forEach(function (o) { o.aval = !o.excl && !o.dup; o.registros = []; });
    L.forEach(function (o) { if (o.dup && o.dupDe) { var r = o.dupDe; while (r.dup && r.dupDe) r = r.dupDe; r.registros.push(o); } });

    var portais = {};
    L.forEach(function (o) { if (o.cat === 'pt' && o.portal) { var p = portais[o.portal] || (portais[o.portal] = { uid: o.portal, cliente: o.cliente, cid: o.cid, inst: o.inst }); p.cliente = o.cliente || p.cliente; } });

    var datas = L.filter(function (o) { return o.aval; }).map(function (o) { return o.D; }).concat(L.filter(function (o) { return o.aval && o.conc; }).map(function (o) { return o.conc; })).sort();
    return {
      hoje: hoje, lista: L, configs: configs, cfgAt: cfgAt, cfg: atual, portais: portais,
      inicio: datas.length ? datas[0] : hoje,
      snapshots: (pacote.snapshots || []).slice(),
      geradoEm: pacote.gerado_em, ultimaSinc: pacote.ultima_sincronizacao, falhas: pacote.falhas_30d || 0
    };
  }

  /* ---------- Filtros ---------- */
  function filtrar(M, f) {
    f = f || {};
    return M.lista.filter(function (o) {
      if (f.cid && o.cid !== f.cid) return false;
      if (f.inst && norm(o.inst) !== norm(f.inst)) return false;
      if (f.portal && o.portal !== f.portal) return false;
      if (f.tipo && norm(o.tipo) !== norm(f.tipo)) return false;
      if (f.origem && o.origem !== f.origem) return false;
      if (f.cat && o.cat !== f.cat) return false;
      if (f.situacao === 'abertas' && (o.conc || o.excl)) return false;
      if (f.situacao === 'concluidas' && !o.conc) return false;
      if (f.situacao === 'regularizadas' && !(o.conc && o.D && o.conc > o.D)) return false;
      if (f.pontualidade) { var p = pontualidade(o, M.hoje); if (p !== f.pontualidade) return false; }
      return true;
    });
  }
  /* Situação de pontualidade da obrigação hoje */
  function pontualidade(o, hoje) {
    if (!o.aval) return 'fora';
    if (o.conc) return o.conc < o.D ? 'antecipada' : o.conc === o.D ? 'no_prazo' : 'atraso';
    return o.D < hoje ? 'vencida' : 'a_vencer';
  }

  /* ---------- Avaliação de um período ---------- */
  function avaliar(M, lista, a, b, cfgP) {
    var hoje = M.hoje, cfg = cfgP || M.cfg.p;
    if (b > hoje) b = hoje;
    var Lim = b < hoje ? b : add(hoje, -1); // último dia encerrado considerado
    var ref = b < hoje ? b : hoje;
    var R = { a: a, b: b, lim: Lim, cats: {}, itens: { cump: [], pend: [], previstas: [], realizadas: [], antecipadas: [], no_prazo: [], atraso: [], vencidas: [], abertasFim: [], regularizadas: [], futuras: [] } };
    var I = R.itens;
    ['sv', 'pt'].forEach(function (c) { R.cats[c] = { cumpOk: 0, cumpN: 0, pendReg: 0, pendN: 0, prev: 0, real: 0, ant: 0, noPrazo: 0, atr: 0, venc: 0, abertas: 0, regPer: 0, somaAtraso: 0, nAtraso: 0, diasAbertas: 0 }; });
    lista.forEach(function (o) {
      if (!o.aval) return;
      var C = R.cats[o.cat], D = o.D, cc = o.conc, ok = !!cc && cc <= D;
      if (D >= a && D <= b) {
        C.prev++; I.previstas.push(o);
        if (D <= Lim || ok) { C.cumpN++; I.cump.push(o); if (ok) C.cumpOk++; }
        else I.futuras.push(o);
        if (cc && cc <= b) {
          if (cc < D) { C.ant++; I.antecipadas.push(o); } else if (cc === D) { C.noPrazo++; I.no_prazo.push(o); } else { C.atr++; I.atraso.push(o); }
        } else if (D <= Lim) { C.venc++; I.vencidas.push(o); }
      }
      if (cc && cc >= a && cc <= b) {
        C.real++; I.realizadas.push(o);
        if (cc > D) { C.regPer++; I.regularizadas.push(o); C.somaAtraso += diff(D, cc); C.nAtraso++; }
      }
      if (!ok && D <= Lim && (D >= a || !cc || cc >= a)) {
        C.pendN++; I.pend.push(o);
        if (cc && cc <= b) C.pendReg++;
      }
      if (D <= Lim && (!cc || cc > b)) { C.abertas++; C.diasAbertas += diff(D, ref); I.abertasFim.push(o); }
    });
    var wP = cfg.componentes.prazos, wR = cfg.componentes.pendencias, num = 0, den = 0;
    ['sv', 'pt'].forEach(function (c) {
      var C = R.cats[c];
      C.cump = C.cumpN ? C.cumpOk / C.cumpN * 100 : null;
      C.reg = C.pendN ? C.pendReg / C.pendN * 100 : null;
      var n = 0, d = 0;
      if (C.cump != null) { n += wP * C.cump; d += wP; }
      if (C.reg != null) { n += wR * C.reg; d += wR; }
      C.ipo = d ? n / d : null;
      C.peso = c === 'sv' ? cfg.pesos.servicos : cfg.pesos.portais;
      if (C.ipo != null) { num += C.peso * C.ipo; den += C.peso; }
      C.atrasoMedio = C.nAtraso ? C.somaAtraso / C.nAtraso : null;
    });
    R.ipo = den ? num / den : null;
    R.classe = classe(cfg, R.ipo);
    R.n = R.cats.sv.cumpN + R.cats.sv.pendN + R.cats.pt.cumpN + R.cats.pt.pendN; // obrigações-componente avaliadas
    var T = R.tot = {};
    ['cumpOk', 'cumpN', 'pendReg', 'pendN', 'prev', 'real', 'ant', 'noPrazo', 'atr', 'venc', 'abertas', 'regPer', 'somaAtraso', 'nAtraso', 'diasAbertas'].forEach(function (k) { T[k] = R.cats.sv[k] + R.cats.pt[k]; });
    T.cump = T.cumpN ? T.cumpOk / T.cumpN * 100 : null;
    T.atrasoMedio = T.nAtraso ? T.somaAtraso / T.nAtraso : null;
    R.meta = cfg.meta;
    R.distMeta = R.ipo == null ? null : R.ipo - cfg.meta;
    return R;
  }

  /* ---------- Períodos ---------- */
  function inicioSemana(d) { var w = new Date(utc(d)).getUTCDay(); return add(d, -((w + 6) % 7)); } // segunda-feira
  function periodo(tipo, ref) {
    var y = +ref.slice(0, 4), m = +ref.slice(5, 7), a, b;
    if (tipo === 'dia') { a = b = ref; }
    else if (tipo === 'semana') { a = inicioSemana(ref); b = add(a, 6); }
    else if (tipo === 'mes') { a = ref.slice(0, 8) + '01'; b = ref.slice(0, 8) + pad(lastDay(y, m)); }
    else if (tipo === 'trimestre') { var q = Math.floor((m - 1) / 3) * 3 + 1; a = y + '-' + pad(q) + '-01'; b = y + '-' + pad(q + 2) + '-' + pad(lastDay(y, q + 2)); }
    else if (tipo === 'semestre') { var s = m <= 6 ? 1 : 7; a = y + '-' + pad(s) + '-01'; b = y + '-' + pad(s + 5) + '-' + pad(lastDay(y, s + 5)); }
    else { a = y + '-01-01'; b = y + '-12-31'; }
    return { a: a, b: b };
  }
  /* Volta n unidades a partir de uma data, preservando a posição dentro do período */
  function voltar(tipo, d, n) {
    if (tipo === 'dia') return add(d, -n);
    if (tipo === 'semana') return add(d, -7 * n);
    var meses = tipo === 'mes' ? 1 : tipo === 'trimestre' ? 3 : tipo === 'semestre' ? 6 : 12;
    var y = +d.slice(0, 4), m = +d.slice(5, 7) - 1 - meses * n, dd = +d.slice(8, 10);
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + pad(m + 1) + '-' + pad(Math.min(dd, lastDay(y, m + 1)));
  }
  /* Período atual (até hoje) e anterior equivalente: período em andamento compara o mesmo trecho do anterior */
  function comparar(M, lista, tipo, ref, cfgP) {
    ref = ref || M.hoje;
    var P = periodo(tipo, ref), emAndamento = P.b >= M.hoje;
    var bAtual = emAndamento ? M.hoje : P.b;
    var aAnt = periodo(tipo, voltar(tipo, P.a, 1)).a, bAntFim = periodo(tipo, voltar(tipo, P.a, 1)).b;
    var bAnt = emAndamento ? dmin(voltar(tipo, bAtual, 1), bAntFim) : bAntFim;
    var atual = avaliar(M, lista, P.a, bAtual, cfgP), ant = avaliar(M, lista, aAnt, bAnt, cfgP);
    return { tipo: tipo, atual: atual, anterior: ant, emAndamento: emAndamento, periodoCompleto: P, dif: variacao(atual.ipo, ant.ipo) };
  }
  function variacao(x, y) {
    if (x == null || y == null) return null;
    return { pp: x - y, rel: y ? (x - y) / y * 100 : null };
  }

  /* Série temporal do índice por unidade (dia, semana, mês, trimestre, semestre ou ano) */
  function serie(M, lista, tipo, de, ate, cfgP) {
    var out = [], d = periodo(tipo, de).a, guard = 0;
    ate = dmin(ate || M.hoje, M.hoje);
    while (d <= ate && guard++ < 4000) {
      var P = periodo(tipo, d), r = avaliar(M, lista, P.a, dmin(P.b, ate), cfgP);
      r.parcial = P.b > ate; r.rotA = P.a; r.rotB = P.b;
      out.push(r);
      d = add(P.b, 1);
    }
    return out;
  }

  /* Pendências abertas ao fim de cada dia (para o gráfico de evolução das pendências) */
  function pendenciasPorDia(M, lista, de, ate) {
    var out = [], d = de; ate = dmin(ate, M.hoje);
    var av = lista.filter(function (o) { return o.aval; });
    var g = 0;
    while (d <= ate && g++ < 4000) {
      var lim = d < M.hoje ? d : add(M.hoje, -1), n = 0, nPt = 0;
      av.forEach(function (o) { if (o.D <= lim && (!o.conc || o.conc > o.D) && (!o.conc || o.conc > d)) { if (o.cat === 'pt') nPt++; else n++; } });
      out.push({ d: d, sv: n, pt: nPt, total: n + nPt });
      d = add(d, 1);
    }
    return out;
  }

  /* ---------- Tendência ---------- */
  function tendencia(M, lista, cfgP) {
    var cfg = cfgP || M.cfg.p, T = cfg.tendencia;
    var fim = M.hoje, ini = voltar('mes', periodo('mes', fim).a, 5);
    var meses = serie(M, lista, 'mes', ini, fim, cfg).filter(function (r) { return r.ipo != null && r.n >= T.min_obrigacoes; });
    if (meses.length < T.min_periodos) return { estado: 'insuficiente', texto: 'Ainda não há dados suficientes para uma tendência confiável', meses: meses.length, minimo: T.min_periodos };
    // regressão linear ponderada pelo número de obrigações avaliadas (meses com pouca demanda pesam menos)
    var xs = meses.map(function (r) { var y = +r.a.slice(0, 4), m = +r.a.slice(5, 7); return y * 12 + m; });
    var sw = 0, sx = 0, sy = 0; meses.forEach(function (r, i) { sw += r.n; sx += r.n * xs[i]; sy += r.n * r.ipo; });
    var mx = sx / sw, my = sy / sw, num = 0, den = 0;
    meses.forEach(function (r, i) { num += r.n * (xs[i] - mx) * (r.ipo - my); den += r.n * (xs[i] - mx) * (xs[i] - mx); });
    var slope = den ? num / den : 0, span = xs[xs.length - 1] - xs[0], total = slope * span;
    // oscilação natural (desvio dos meses em torno da reta): a mudança só conta se superar o limiar e o ruído
    var rs = 0; meses.forEach(function (r, i) { var e = r.ipo - (my + slope * (xs[i] - mx)); rs += r.n * e * e; });
    var ruido = Math.sqrt(rs / sw), corte = Math.max(T.limiar_pp, ruido);
    var estado = total >= corte ? 'crescente' : total <= -corte ? 'decrescente' : 'estavel';
    return { estado: estado, texto: estado === 'crescente' ? 'Tendência crescente' : estado === 'decrescente' ? 'Tendência decrescente' : 'Tendência estável', inclinacao: slope, variacao: total, ruido: ruido, meses: meses.length, de: meses[0].a, ate: meses[meses.length - 1].b, limiar: T.limiar_pp };
  }

  /* ---------- Portais: regularidade por portal ---------- */
  function porPortal(M, lista) {
    var out = {};
    lista.forEach(function (o) {
      if (o.cat !== 'pt' || !o.portal) return;
      var p = out[o.portal] || (out[o.portal] = { uid: o.portal, cliente: o.cliente, inst: o.inst, previstas: 0, realizadas: 0, noPrazo: 0, atrasadas: 0, vencidas: 0, regularizadas: 0, aVencer: 0, proxima: null, itens: [] });
      p.itens.push(o);
      if (!o.aval) return;
      var pt = pontualidade(o, M.hoje);
      if (o.D <= M.hoje || o.conc) p.previstas++;
      if (o.conc) p.realizadas++;
      if (pt === 'antecipada' || pt === 'no_prazo') p.noPrazo++;
      if (pt === 'atraso') { p.atrasadas++; p.regularizadas++; }
      if (pt === 'vencida') p.vencidas++;
      if (pt === 'a_vencer') { p.aVencer++; p.proxima = p.proxima ? dmin(p.proxima, o.D) : o.D; }
    });
    Object.keys(out).forEach(function (k) { var p = out[k], n = p.noPrazo + p.atrasadas + p.vencidas; p.avaliadas = n; p.taxa = n ? p.noPrazo / n * 100 : null; p.descumprimento = n ? (p.atrasadas + p.vencidas) / n * 100 : null; });
    return Object.keys(out).map(function (k) { return out[k]; });
  }

  /* ---------- Diagnóstico (somente com base nos dados) ---------- */
  function fmt1(v) { return (Math.round(v * 10) / 10).toString().replace('.', ','); }
  function pp(v) { return (v > 0 ? '+' : '') + fmt1(v) + ' p.p.'; }
  function diagnostico(M, lista, cfgP) {
    var cfg = cfgP || M.cfg.p, out = { resumo: [], causas: [], melhorias: [], pontos: [], recomendacoes: [], dados: {} };
    var cm = comparar(M, lista, 'mes', M.hoje, cfg), A = cm.atual, B = cm.anterior;
    var nome = cm.emAndamento ? 'mês atual (até hoje)' : 'mês';
    if (A.ipo == null && B.ipo == null) { out.resumo.push('Ainda não há obrigações vencidas para avaliar no mês atual nem no mês anterior.'); }
    else if (A.ipo == null) out.resumo.push('Sem demanda avaliável no ' + nome + '. No mesmo trecho do mês anterior o índice foi ' + fmt1(B.ipo) + '%.');
    else if (B.ipo == null) out.resumo.push('Índice do ' + nome + ': ' + fmt1(A.ipo) + '% (' + A.classe.nome.toLowerCase() + '). O mesmo trecho do mês anterior não teve demanda avaliável para comparação.');
    else {
      var dv = A.ipo - B.ipo;
      out.resumo.push('Índice do ' + nome + ': ' + fmt1(A.ipo) + '% (' + A.classe.nome.toLowerCase() + '), ' + (Math.abs(dv) < 0.05 ? 'igual ao' : (dv > 0 ? 'alta de ' : 'queda de ') + fmt1(Math.abs(dv)) + ' p.p. em relação ao') + ' mesmo trecho do mês anterior (' + fmt1(B.ipo) + '%).');
      // fatores: variação de cada componente ponderada pelo peso efetivo
      var fat = [];
      [['sv', 'serviços'], ['pt', 'portais']].forEach(function (c) {
        var a = A.cats[c[0]], b = B.cats[c[0]];
        if (a.cump != null && b.cump != null && Math.abs(a.cump - b.cump) >= 1) fat.push({ v: a.cump - b.cump, t: 'cumprimento dos prazos dos ' + c[1] + ' (' + fmt1(b.cump) + '% → ' + fmt1(a.cump) + '%)' });
        if (a.reg != null && b.reg != null && Math.abs(a.reg - b.reg) >= 1) fat.push({ v: (a.reg - b.reg) * cfg.componentes.pendencias / 100, t: 'regularização das pendências de ' + c[1] + ' (' + fmt1(b.reg) + '% → ' + fmt1(a.reg) + '%)' });
      });
      if (A.tot.venc !== B.tot.venc) fat.push({ v: (B.tot.venc - A.tot.venc), t: 'obrigações vencidas sem entrega no período (' + B.tot.venc + ' → ' + A.tot.venc + ')' });
      if (A.cats.pt.venc + A.cats.pt.atr !== B.cats.pt.venc + B.cats.pt.atr) fat.push({ v: (B.cats.pt.venc + B.cats.pt.atr) - (A.cats.pt.venc + A.cats.pt.atr), t: 'conferências de portal fora do prazo (' + (B.cats.pt.venc + B.cats.pt.atr) + ' → ' + (A.cats.pt.venc + A.cats.pt.atr) + ')' });
      fat.sort(function (x, y) { return Math.abs(y.v) - Math.abs(x.v); });
      fat.forEach(function (f) { (f.v < 0 ? out.causas : out.melhorias).push(f.t.charAt(0).toUpperCase() + f.t.slice(1) + '.'); });
    }

    // últimos 90 dias
    var a90 = add(M.hoje, -89), R90 = avaliar(M, lista, a90, M.hoje, cfg);
    var entregues = R90.tot.ant + R90.tot.noPrazo + R90.tot.atr;
    if (entregues + R90.tot.venc) {
      var fr = (R90.tot.atr + R90.tot.venc) / (entregues + R90.tot.venc) * 100;
      out.pontos.push('Frequência de atrasos nos últimos 90 dias: ' + fmt1(fr) + '% das obrigações vencidas (' + (R90.tot.atr + R90.tot.venc) + ' de ' + (entregues + R90.tot.venc) + ').');
      out.dados.freqAtraso = fr;
    }
    if (R90.tot.nAtraso) out.pontos.push('Atraso médio das entregas feitas fora do prazo: ' + fmt1(R90.tot.atrasoMedio) + (R90.tot.atrasoMedio >= 1.95 || R90.tot.atrasoMedio < 1 ? ' dias.' : ' dia.'));

    // recorrência por aluno
    var porCli = {};
    lista.forEach(function (o) { if (!o.aval || o.cat !== 'sv' || o.D < a90 || o.D > M.hoje) return; var pt = pontualidade(o, M.hoje); if (pt === 'atraso' || pt === 'vencida') { var k = o.cliente || o.cid; porCli[k] = (porCli[k] || 0) + 1; } });
    var rec = Object.keys(porCli).filter(function (k) { return porCli[k] >= 2; }).sort(function (x, y) { return porCli[y] - porCli[x]; });
    if (rec.length) out.pontos.push('Atrasos recorrentes (2 ou mais em 90 dias): ' + rec.slice(0, 4).map(function (k) { return k + ' (' + porCli[k] + ')'; }).join(', ') + '.');

    // acúmulo de pendências
    var abertas = lista.filter(function (o) { return o.aval && !o.conc && o.D < M.hoje; }).sort(function (x, y) { return x.D.localeCompare(y.D); });
    out.dados.abertas = abertas.length;
    if (abertas.length) {
      var velha = abertas[0];
      out.pontos.push(abertas.length + (abertas.length === 1 ? ' obrigação vencida continua aberta' : ' obrigações vencidas continuam abertas') + '; a mais antiga é ' + velha.titulo + (velha.cliente ? ' (' + velha.cliente + ')' : '') + ', vencida há ' + diff(velha.D, M.hoje) + (diff(velha.D, M.hoje) === 1 ? ' dia.' : ' dias.'));
      out.recomendacoes.push('Regularize primeiro as pendências mais antigas: cada dia em aberto continua reduzindo o índice atual.');
    } else out.melhorias.push('Nenhuma obrigação vencida em aberto neste momento.');

    // capacidade de regularização (todo o histórico)
    var tard = lista.filter(function (o) { return o.aval && o.D < M.hoje && !(o.conc && o.conc <= o.D); });
    if (tard.length) {
      var reg = tard.filter(function (o) { return o.conc; }), dias = reg.map(function (o) { return diff(o.D, o.conc); }).sort(function (x, y) { return x - y; });
      var med = dias.length ? (dias.length % 2 ? dias[(dias.length - 1) / 2] : (dias[dias.length / 2 - 1] + dias[dias.length / 2]) / 2) : null;
      out.pontos.push('Capacidade de regularização: ' + reg.length + ' de ' + tard.length + ' obrigações atrasadas já foram regularizadas' + (med != null ? ', em mediana ' + fmt1(med) + (med === 1 ? ' dia' : ' dias') + ' após o vencimento.' : '.'));
      out.dados.regularizacao = reg.length / tard.length * 100;
    }

    // portais com conferências frequentemente atrasadas
    var pts = porPortal(M, lista).filter(function (p) { return p.avaliadas >= 2 && p.descumprimento >= 50; }).sort(function (x, y) { return y.descumprimento - x.descumprimento; });
    if (pts.length) {
      out.pontos.push('Portais com conferências frequentemente fora do prazo: ' + pts.slice(0, 4).map(function (p) { return p.cliente + ' · ' + p.inst + ' (' + Math.round(p.descumprimento) + '%)'; }).join(', ') + '.');
      out.recomendacoes.push('Reveja a periodicidade dos portais com conferências atrasadas ou reserve um horário fixo para conferi-los.');
    }
    var ptVenc = lista.filter(function (o) { return o.aval && o.cat === 'pt' && !o.conc && o.D < M.hoje; });
    if (ptVenc.length) out.recomendacoes.push('Faça as ' + ptVenc.length + (ptVenc.length === 1 ? ' conferência de portal vencida' : ' conferências de portal vencidas') + ' para que o índice de portais volte a subir.');

    // melhores e piores meses
    var ms = serie(M, lista, 'mes', M.inicio, M.hoje, cfg).filter(function (r) { return r.ipo != null && r.n >= cfg.tendencia.min_obrigacoes; });
    if (ms.length >= 2) {
      var best = ms.slice().sort(function (x, y) { return y.ipo - x.ipo; })[0], worst = ms.slice().sort(function (x, y) { return x.ipo - y.ipo; })[0];
      out.pontos.push('Maior produtividade mensal: ' + mesNome(best.a) + ' (' + fmt1(best.ipo) + '%). Menor: ' + mesNome(worst.a) + ' (' + fmt1(worst.ipo) + '%).');
    }
    if (A.cats.sv.cump != null && A.cats.sv.cump < cfg.meta) out.recomendacoes.push('O cumprimento dos prazos dos serviços (' + fmt1(A.cats.sv.cump) + '%) está abaixo da meta: combine prazos com folga e confira a agenda da semana toda segunda-feira.');
    if (A.ipo != null && A.ipo >= cfg.meta && !abertas.length) out.recomendacoes.push('Índice acima da meta e sem pendências: mantenha a rotina atual de entregas e conferências.');
    var t = tendencia(M, lista, cfg); out.tendencia = t;
    if (t.estado === 'decrescente') out.recomendacoes.push('A tendência dos últimos meses é de queda (' + pp(t.variacao) + '): avalie se o volume de serviços aceitos está acima da capacidade de entrega.');
    out.mes = cm;
    return out;
  }
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function mesNome(iso) { return MESES[+iso.slice(5, 7) - 1] + '/' + iso.slice(0, 4); }

  /* ---------- Fotografia diária (gravada no histórico permanente) ---------- */
  function fotografia(M, dia) {
    var cv = M.cfgAt(dia), R = avaliar(M, M.lista, dia, dia, cv.p);
    var resumo = function (C) { return { ipo: r1(C.ipo), cumprimento: r1(C.cump), regularizacao: r1(C.reg), avaliadas: C.cumpN, cumpridas: C.cumpOk, pendencias: C.pendN, regularizadas: C.pendReg, previstas: C.prev, realizadas: C.real, antecipadas: C.ant, no_prazo: C.noPrazo, com_atraso: C.atr, vencidas: C.venc, abertas_fim: C.abertas }; };
    return {
      dia: dia, config_versao: cv.versao,
      resultado: {
        ipo: r1(R.ipo), classe: R.classe.nome, meta: cv.p.meta, servicos: resumo(R.cats.sv), portais: resumo(R.cats.pt),
        pendencias_abertas: R.itens.abertasFim.map(function (o) { return { chave: o.k, titulo: o.titulo, cliente: o.cliente, prazo: o.D, dias: diff(o.D, dia) }; }),
        regras: 'motor v1'
      }
    };
  }
  function r1(v) { return v == null ? null : Math.round(v * 10) / 10; }

  var API = {
    versao: '1.1.0', PADRAO: PADRAO, mergeCfg: mergeCfg, classe: classe, preparar: preparar, filtrar: filtrar, avaliar: avaliar,
    periodo: periodo, voltar: voltar, comparar: comparar, variacao: variacao, serie: serie, pendenciasPorDia: pendenciasPorDia,
    tendencia: tendencia, porPortal: porPortal, diagnostico: diagnostico, fotografia: fotografia, pontualidade: pontualidade,
    prazoEfetivo: prazoEfetivo, datas: { add: add, diff: diff, isISO: isISO, inicioSemana: inicioSemana }, ORIGEM_NOME: ORIGEM_NOME
  };
  root.IPO = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
