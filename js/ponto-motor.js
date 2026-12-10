/* Ponto e Horas · motor de cálculo (sem tela, sem gravação).
   Recebe as jornadas devolvidas pelo banco (ponto_dados) e calcula totais, fechamento do mês e ficha do trabalho.
   Regras:
   - Horas líquidas = soma dos trechos de trabalho. Pausas não entram.
   - Cada trecho conta no período em que foi trabalhado (recorte por mês no fuso de Brasília, UTC−3).
   - Ponto pendente (aberto desde um dia anterior, ou encerrado em outro dia sem confirmação do horário real)
     fica fora dos totais até ser confirmado ou corrigido: a madrugada nunca entra sozinha.
   - As visões por atividade, por tipo de serviço e por trabalho são recortes das MESMAS horas: não se somam entre si.
   Usado no navegador (window.PONTO) e nos testes (node tests/ponto/motor.test.js). */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.PONTO = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var FUSO_MS = -3 * 3600 * 1000; // Brasília sem horário de verão desde 2019
  var ATIVIDADES = [
    ['execucao', 'Execução'], ['portais', 'Conferência de portais'], ['revisao', 'Revisão'], ['ajustes', 'Ajustes após entrega'],
    ['whatsapp', 'Atendimento pelo WhatsApp'], ['gestao', 'Gestão/comercial'], ['outro', 'Outro']
  ];
  var ATV = {}; ATIVIDADES.forEach(function (a) { ATV[a[0]] = a[1]; });

  function ms(v) { return v == null ? null : new Date(v).getTime(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  /* dia e hora no fuso de Brasília */
  function diaBR(t) { var d = new Date(ms(t) + FUSO_MS); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function horaBR(t) { var d = new Date(ms(t) + FUSO_MS); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); }
  function inicioDiaBR(dia) { return Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8, 10)) - FUSO_MS; }
  function limitesMes(ym) {
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7);
    return { a: Date.UTC(y, m - 1, 1) - FUSO_MS, b: Date.UTC(y, m, 1) - FUSO_MS };
  }
  /* "2026-12-06T09:15" (campo do formulário, hora de Brasília) <-> instante */
  function deLocal(v) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(v || ''))) return null;
    return new Date(Date.UTC(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10), +v.slice(11, 13), +v.slice(14, 16)) - FUSO_MS).toISOString();
  }
  function paraLocal(t) { if (t == null) return ''; var d = new Date(ms(t) + FUSO_MS); return d.toISOString().slice(0, 16); }

  /* Duração legível: 1h35, 2h, 35min, 0min */
  function dur(m) {
    var min = Math.round((m || 0) / 60000), h = Math.floor(min / 60), r = min % 60;
    if (!h) return r + 'min';
    return h + 'h' + (r ? pad(r) : '');
  }
  function horasDec(m) { return (m || 0) / 3600000; }

  /* ---------- Pendências ---------- */
  function pendencia(j, agora) {
    if (!j) return null;
    var hoje = diaBR(agora);
    if (j.fim == null) return diaBR(j.inicio) < hoje ? 'aberta_virou_dia' : null;
    if (j.conferida_em) return null;
    // encerrado em outro dia (fim exatamente à meia-noite conta como o mesmo dia)
    return diaBR(j.inicio) !== diaBR(ms(j.fim) - 1) ? 'encerrada_outro_dia' : null;
  }

  /* ---------- Trechos ---------- */
  function trechos(dados, agora) {
    var out = [];
    (dados && dados.jornadas || []).forEach(function (j) {
      var pend = pendencia(j, agora);
      (j.blocos || []).forEach(function (b) {
        var a = ms(b.inicio), f = b.fim == null ? ms(agora) : ms(b.fim);
        if (!(f > a)) return;
        out.push({ j: j, b: b, a: a, f: f, aberto: b.fim == null, pend: pend, trabalho: b.tipo === 'trabalho' });
      });
    });
    return out;
  }
  function semClass(b) { return !b.vinculo || !b.atividade; }
  function chaveAtividade(b) { return b.atividade ? (b.atividade === 'outro' ? 'outro:' + (b.atividade_desc || '') : b.atividade) : '_'; }
  function nomeAtividade(b) { return !b.atividade ? 'Sem atividade definida' : b.atividade === 'outro' ? 'Outro: ' + (b.atividade_desc || '') : ATV[b.atividade] || b.atividade; }
  /* agendamentos e prazos avulsos em aberto são gravados como "outro", com o prefixo no texto */
  function daAgenda(b) { var m = b.vinculo === 'outro' && /^(Agendamento|Prazo): /.exec(b.outro_desc || ''); return m ? m[1] : null; }
  function chaveTipo(b) { return !b.vinculo ? '_' : b.vinculo === 'sem' ? '_sem' : daAgenda(b) ? '_ag:' + daAgenda(b) : b.vinculo === 'outro' ? '_outro' : 't:' + String(b.tipo_nome || '').toLowerCase(); }
  function nomeTipo(b) { return !b.vinculo ? 'Sem serviço definido' : b.vinculo === 'sem' ? 'Sem vínculo' : daAgenda(b) ? (daAgenda(b) === 'Prazo' ? 'Prazos avulsos' : 'Agendamentos') : b.vinculo === 'outro' ? 'Outro' : (b.tipo_nome || 'Serviço'); }
  function chaveTrabalho(b) { return b.vinculo === 'servico' ? 's:' + b.ref_uid : b.vinculo === 'tipo' ? 'c:' + b.ref_uid : b.vinculo === 'outro' ? 'o:' + (b.outro_desc || '') : b.vinculo === 'sem' ? '_sem' : '_'; }
  function nomeTrabalho(b) {
    if (b.vinculo === 'servico') return (b.ref_nome || 'Serviço') + (b.cliente_nome ? ' · ' + b.cliente_nome : '') + (b.servico_codigo ? ' · ' + b.servico_codigo : '');
    if (b.vinculo === 'tipo') return (b.ref_nome || 'Tipo') + ' (sem trabalho específico)';
    if (b.vinculo === 'outro') return (daAgenda(b) ? '' : 'Outro: ') + (b.outro_desc || '');
    if (b.vinculo === 'sem') return 'Sem vínculo';
    return 'Sem serviço definido';
  }
  function somar(mapa, k, nome, m, extra) {
    var it = mapa[k] || (mapa[k] = { chave: k, nome: nome, ms: 0 });
    it.ms += m; if (extra) Object.keys(extra).forEach(function (x) { if (it[x] == null) it[x] = extra[x]; });
  }
  function lista(mapa, total) {
    return Object.keys(mapa).map(function (k) { var it = mapa[k]; it.pct = total ? it.ms / total : 0; return it; })
      .sort(function (x, y) { return y.ms - x.ms || x.nome.localeCompare(y.nome, 'pt-BR'); });
  }

  /* ---------- Fechamento do mês ----------
     recebido: total de recebimentos registrados no financeiro no mesmo mês. */
  function fechamento(dados, ym, recebido, agora) {
    var L = limitesMes(ym), T = trechos(dados, agora);
    var total = 0, pausas = 0, atv = {}, tip = {}, trb = {}, semCl = 0, pend = {}, nPend = 0;
    T.forEach(function (t) {
      var a = Math.max(t.a, L.a), f = Math.min(t.f, L.b);
      if (!(f > a)) return;
      var m = f - a;
      if (t.pend) { if (!pend[t.j.id]) { pend[t.j.id] = { jornada: t.j, motivo: t.pend, ms: 0 }; nPend++; } if (t.trabalho) pend[t.j.id].ms += m; return; }
      if (!t.trabalho) { pausas += m; return; }
      total += m;
      if (semClass(t.b)) semCl += m;
      somar(atv, chaveAtividade(t.b), nomeAtividade(t.b), m, { codigo: t.b.atividade || null });
      somar(tip, chaveTipo(t.b), nomeTipo(t.b), m);
      somar(trb, chaveTrabalho(t.b), nomeTrabalho(t.b), m, { ref_uid: t.b.vinculo === 'servico' ? t.b.ref_uid : null });
    });
    var h = horasDec(total);
    return {
      ym: ym, ms: total, pausasMs: pausas, horas: h,
      recebido: recebido || 0,
      porHora: h >= 1 ? (recebido || 0) / h : null,          // só a partir de 1h: com poucos minutos o valor fica absurdo; recebimento por hora trabalhada (não é lucro)
      porAtividade: lista(atv, total), porTipo: lista(tip, total), porTrabalho: lista(trb, total),
      semClassificacaoMs: semCl,
      pendentes: Object.keys(pend).map(function (k) { return pend[k]; }), nPendentes: nPend
    };
  }

  /* ---------- Ficha de um trabalho (todas as horas desde o início, em qualquer mês) ---------- */
  function trabalho(dados, uid, recebido, agora, entregueEm) {
    var T = trechos(dados, agora).filter(function (t) { return t.trabalho && t.b.vinculo === 'servico' && t.b.ref_uid === uid; });
    var total = 0, pendMs = 0, atv = {}, dias = {}, antes = 0, depois = 0;
    var corte = entregueEm ? inicioDiaBR(entregueEm) + 86400000 : null; // depois do dia da entrega = ajustes posteriores
    T.forEach(function (t) {
      var m = t.f - t.a;
      if (t.pend) { pendMs += m; return; }
      total += m;
      somar(atv, chaveAtividade(t.b), nomeAtividade(t.b), m);
      var d = diaBR(t.a), k = d + '|' + chaveAtividade(t.b);
      somar(dias, k, nomeAtividade(t.b), m, { dia: d, aberto: t.aberto });
      if (corte != null) { if (t.a >= corte) depois += m; else antes += m; }
    });
    var etapas = Object.keys(dias).map(function (k) { return dias[k]; }).sort(function (x, y) { return x.dia.localeCompare(y.dia) || y.ms - x.ms; });
    var h = horasDec(total);
    return {
      ms: total, horas: h, pendenteMs: pendMs, recebido: recebido || 0,
      porHora: h >= 1 && recebido > 0 ? recebido / h : null,   // recebido no trabalho ÷ TODAS as horas dele
      porAtividade: lista(atv, total), etapas: etapas,
      antesEntregaMs: corte != null ? antes : null, depoisEntregaMs: corte != null ? depois : null
    };
  }

  /* Horas líquidas entre dois instantes (sem pontos pendentes de confirmação) */
  function entre(dados, a, b, agora) {
    return trechos(dados, agora).reduce(function (t, x) { var i = Math.max(x.a, a), f = Math.min(x.f, b); return t + (x.trabalho && !x.pend && f > i ? f - i : 0); }, 0);
  }

  /* ---------- Totais da jornada (tela de hoje e registros) ---------- */
  function totalJornada(j, agora) {
    var t = 0, p = 0;
    (j.blocos || []).forEach(function (b) {
      var a = ms(b.inicio), f = b.fim == null ? ms(agora) : ms(b.fim);
      if (f > a) { if (b.tipo === 'trabalho') t += f - a; else p += f - a; }
    });
    return { trabalho: t, pausa: p };
  }
  function blocoAtual(j) { return j && (j.blocos || []).filter(function (b) { return b.fim == null; })[0] || null; }
  function ultimoTrabalho(j) { var bs = (j && j.blocos || []).filter(function (b) { return b.tipo === 'trabalho'; }); return bs[bs.length - 1] || null; }

  /* ---------- Sobreposição (aviso antes de salvar) ----------
     blocos: [{inicio, fim}] do formulário; outras: jornadas já registradas (menos a editada). */
  function sobreposicoes(blocos, outras, idEditada, agora) {
    var probs = [], bs = blocos.map(function (b, i) { return { i: i, a: ms(b.inicio), f: b.fim ? ms(b.fim) : ms(agora) }; })
      .filter(function (b) { return isFinite(b.a); }).sort(function (x, y) { return x.a - y.a; });
    for (var i = 1; i < bs.length; i++) if (bs[i].a < bs[i - 1].f) probs.push({ tipo: 'interna', i: bs[i].i, j: bs[i - 1].i });
    if (bs.length) {
      var a = bs[0].a, f = Math.max.apply(null, bs.map(function (b) { return b.f; }));
      (outras || []).forEach(function (o) {
        if (o.id === idEditada) return;
        var oa = ms(o.inicio), of = o.fim == null ? ms(agora) : ms(o.fim);
        if (oa < f && of > a) probs.push({ tipo: 'outra', jornada: o });
      });
    }
    return probs;
  }

  return {
    ATIVIDADES: ATIVIDADES, ATV: ATV, diaBR: diaBR, horaBR: horaBR, limitesMes: limitesMes, deLocal: deLocal, paraLocal: paraLocal,
    dur: dur, horasDec: horasDec, pendencia: pendencia, fechamento: fechamento, trabalho: trabalho, totalJornada: totalJornada,
    blocoAtual: blocoAtual, ultimoTrabalho: ultimoTrabalho, sobreposicoes: sobreposicoes, nomeAtividade: nomeAtividade,
    nomeTipo: nomeTipo, nomeTrabalho: nomeTrabalho, semClass: semClass, entre: entre, inicioDiaBR: inicioDiaBR
  };
});
