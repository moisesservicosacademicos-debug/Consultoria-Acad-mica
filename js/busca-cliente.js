/* Busca de cliente (v4.20.0): componente único para escolher um cliente já cadastrado nos formulários
   (novo serviço, agendamento, acesso de portal). Substitui a lista de opções sem pesquisa.

   - Acha pelo nome completo ou parcial (qualquer palavra, em qualquer ordem, sem acento e sem maiúscula),
     pelo telefone em qualquer formato (com ou sem DDD, +55, parênteses, traços ou espaços) e pelo ID.
   - Se nada bater exatamente, tolera um erro de digitação por palavra ("marai" acha "Maria").
   - Índice montado uma vez por carga da base (guardado no próprio modelo) e filtro a cada tecla, no
     máximo uma vez por quadro; mostra até 50 resultados de cada vez: rápido com milhares de clientes.
   - Acessível: combobox com lista (setas, Enter, Esc), nomes para leitor de tela e alvos de toque grandes.
   O valor escolhido fica num campo oculto com o id de sempre (ex.: #sC), que dispara "change": os
   formulários continuam lendo e validando exatamente como antes. */
'use strict';
(function (CA) {
  var esc = CA.esc, LIMITE = 50;

  function norm(t) { return CA.normS(t).replace(/[^a-z0-9]+/g, ' ').trim(); }
  function digitos(t) { return String(t || '').replace(/\D/g, ''); }
  /* telefone digitado → formas que podem estar no cadastro: sem +55/55, sem 0 de operadora */
  function formasTel(d) {
    var f = [d];
    if (d.length > 11 && d.slice(0, 2) === '55') f.push(d.slice(2));
    if (d.charAt(0) === '0') f.push(d.replace(/^0+/, ''));
    return f;
  }

  function indice(M) {
    if (M._ixCli && M._ixCli.n === M.clients.length) return M._ixCli.l;
    var l = M.clients.map(function (c) {
      var n = norm(c.nome);
      return { c: c, n: n, p: n.split(' '), nn: CA.normS(c.nome), t: CA.telDig(c.tel), id: String(c.id || '').toLowerCase() };
    });
    M._ixCli = { n: M.clients.length, l: l };
    return l;
  }

  /* distância de edição limitada, com a troca de duas letras vizinhas contando como um erro ("Alnuo" → "Aluno") */
  function perto(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return false;
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) {
      var menor = Infinity;
      for (j = 1; j <= b.length; j++) {
        var cst = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cst);
        if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        if (d[i][j] < menor) menor = d[i][j];
      }
      if (menor > max) return false;
    }
    return d[a.length][b.length] <= max;
  }

  /* Pontuação de um cliente para a busca (0 = não entra). Palavras do nome e dígitos do telefone podem vir juntos. */
  function pontuar(x, q) {
    var s = 0;
    // palavras com letras: todas precisam estar no nome (início de palavra vale mais) ou no ID
    if (q.pal.length) {
      var todasInicio = true, ok = q.pal.every(function (w) {
        if (x.p.some(function (tk) { return tk.indexOf(w) === 0; })) return true;
        todasInicio = false;
        return x.n.indexOf(w) >= 0 || x.id.indexOf(w) >= 0;
      });
      if (!ok) return 0;
      s += x.n === q.txt ? 100 : x.n.indexOf(q.txt) === 0 ? 92 : todasInicio ? (x.n.indexOf(q.txt) >= 0 ? 84 : 76) : 58;
    }
    // números: telefone (a partir de 4 dígitos, em qualquer formato) ou número que faz parte do nome / do ID
    if (q.dig) {
      var best = 0, t = x.t;
      if (t && q.dig.length >= 4) q.tels.forEach(function (d) {
        if (t === d) best = Math.max(best, 100);
        else if (t.slice(-d.length) === d) best = Math.max(best, 92); // digitou sem DDD ou só o final
        else if (t.indexOf(d) === 0) best = Math.max(best, 88);
        else if (t.indexOf(d) >= 0) best = Math.max(best, 70);
      });
      q.nums.forEach(function (nm) {
        if (x.p.indexOf(nm) >= 0) best = Math.max(best, 86);
        else if (x.p.some(function (tk) { return tk.indexOf(nm) === 0 && /^\d/.test(tk); })) best = Math.max(best, 74);
        var idd = digitos(x.id); if (idd && idd.replace(/^0+/, '') === nm.replace(/^0+/, '')) best = Math.max(best, 80);
      });
      if (!best) return 0;
      s += best;
    }
    return s;
  }

  function preparar(texto) {
    var txt = norm(texto), dig = digitos(texto);
    var pal = txt.split(' ').filter(function (w) { return w && !/^\d+$/.test(w); });
    var nums = txt.split(' ').filter(function (w) { return /^\d+$/.test(w); });
    return { txt: pal.join(' '), pal: pal, nums: nums, dig: dig, tels: dig ? formasTel(dig) : [] };
  }

  /* busca pura (também usada nos testes): devolve { lista, total, aproximada } */
  function filtrar(M, texto, filtro) {
    var ix = indice(M), q = preparar(texto), res = [];
    if (filtro) ix = ix.filter(function (x) { return filtro(x.c); });
    if (!q.pal.length && !q.dig) return { lista: ix.slice(0, LIMITE).map(function (x) { return x.c; }), total: ix.length, vazia: true };
    ix.forEach(function (x) { var s = pontuar(x, q); if (s) res.push({ x: x, s: s }); });
    var aprox = false;
    if (!res.length && q.pal.length && !q.dig) { // nenhuma exata: tolera um erro por palavra (dois em palavras longas)
      aprox = true;
      ix.forEach(function (x) {
        if (q.pal.every(function (w) { return w.length >= 3 && x.p.some(function (tk) { return perto(w, tk.slice(0, Math.max(w.length, Math.min(tk.length, w.length + 1))), w.length >= 7 ? 2 : 1); }); })) res.push({ x: x, s: 1 });
      });
    }
    res.sort(function (a, b) { return b.s - a.s || a.x.c.nome.localeCompare(b.x.c.nome, 'pt-BR'); });
    return { lista: res.slice(0, LIMITE).map(function (r) { return r.x.c; }), total: res.length, aproximada: aprox };
  }

  /* destaca no nome as palavras buscadas (sem mexer em acentos do original) */
  function marcar(c, q) {
    var nome = c.nome, nn = CA.normS(nome), faixas = [];
    if (nn.length !== nome.length) return esc(nome);
    q.pal.concat(q.nums || []).forEach(function (w) {
      var re = new RegExp('(^|[^a-z0-9])(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')'), m = re.exec(nn), i;
      if (m) i = m.index + m[1].length; else i = nn.indexOf(w);
      if (i >= 0) faixas.push([i, i + w.length]);
    });
    if (!faixas.length) return esc(nome);
    faixas.sort(function (a, b) { return a[0] - b[0]; });
    var out = '', p = 0;
    faixas.forEach(function (f) { if (f[0] < p) return; out += esc(nome.slice(p, f[0])) + '<mark>' + esc(nome.slice(f[0], f[1])) + '</mark>'; p = f[1]; });
    return out + esc(nome.slice(p));
  }
  function iniciais(nome) { var p = String(nome || '').trim().split(/\s+/); return ((p[0] || '').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase(); }
  function detalhe(M, c) {
    var rc = M.rcByCid && M.rcByCid[c.id], partes = [];
    if (c.tel) partes.push(CA.telFmt(c.tel));
    if (c.id) partes.push(c.id);
    if (rc) partes.push(rc.status === 'Ativo' ? 'Mensalista' : 'Mensalista ' + String(rc.status).toLowerCase());
    if (c.status && c.status !== 'Ativo') partes.push(c.status);
    return partes.map(esc).join(' · ');
  }

  var SVG_LUPA = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
  var SVG_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

  /* HTML do campo. id = id do valor (ex.: 'sC'); o rótulo do formulário deve apontar para id + '_q'. */
  function html(id, M, selId) {
    var c = selId && M.cById[selId];
    return '<div class="cbusca" data-cb="' + esc(id) + '">'
      + '<input type="hidden" id="' + esc(id) + '" value="' + esc(c ? c.id : '') + '">'
      + '<div class="cb-campo"' + (c ? ' hidden' : '') + '>' + SVG_LUPA
      + '<input type="text" id="' + esc(id) + '_q" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="' + esc(id) + '_l"'
      + ' autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" placeholder="Nome, parte do nome ou telefone">'
      + '<button type="button" class="cb-limpar" aria-label="Limpar a busca" hidden>' + SVG_X + '</button></div>'
      + '<div class="cb-sel"' + (c ? '' : ' hidden') + '>' + (c ? selHTML(M, c) : '') + '</div>'
      + '<ul class="cb-lista" id="' + esc(id) + '_l" role="listbox" aria-label="Clientes encontrados" hidden></ul>'
      + '<p class="cb-info" aria-live="polite"></p></div>';
  }
  function selHTML(M, c) {
    return '<span class="cb-av" aria-hidden="true">' + esc(iniciais(c.nome)) + '</span><span class="cb-tx"><b>' + esc(c.nome) + '</b><small>' + detalhe(M, c) + '</small></span>'
      + '<button type="button" class="btn sm cb-trocar">Trocar</button>';
  }

  /* liga o comportamento. opc.filtro(c) limita quem aparece; opc.vazio = texto extra quando nada é encontrado */
  function ligar(root, id, M, opc) {
    opc = opc || {};
    var box = root.querySelector('.cbusca[data-cb="' + id + '"]'); if (!box) return null;
    var oculto = box.querySelector('#' + id), campo = box.querySelector('.cb-campo'), q = box.querySelector('#' + id + '_q');
    var limpar = box.querySelector('.cb-limpar'), sel = box.querySelector('.cb-sel'), lista = box.querySelector('.cb-lista'), info = box.querySelector('.cb-info');
    var atual = [], ativo = -1, raf = 0, aberta = false;

    function abrir(v) { aberta = v; lista.hidden = !v; q.setAttribute('aria-expanded', String(v)); if (!v) { q.removeAttribute('aria-activedescendant'); info.textContent = ''; } }
    function destacar(i) {
      var itens = lista.children; if (!itens.length) return;
      if (ativo >= 0 && itens[ativo]) itens[ativo].setAttribute('aria-selected', 'false');
      ativo = Math.max(0, Math.min(itens.length - 1, i));
      itens[ativo].setAttribute('aria-selected', 'true'); q.setAttribute('aria-activedescendant', itens[ativo].id);
      itens[ativo].scrollIntoView({ block: 'nearest' });
    }
    function desenhar() {
      raf = 0;
      var r = filtrar(M, q.value, opc.filtro), qq = preparar(q.value);
      atual = r.lista; ativo = -1;
      lista.innerHTML = atual.map(function (c, i) {
        return '<li role="option" id="' + esc(id) + '_o' + i + '" aria-selected="false" data-i="' + i + '"><span class="cb-av" aria-hidden="true">' + esc(iniciais(c.nome)) + '</span>'
          + '<span class="cb-tx"><b>' + marcar(c, qq) + '</b><small>' + detalhe(M, c) + '</small></span></li>';
      }).join('');
      limpar.hidden = !q.value;
      if (r.vazia) info.textContent = r.total > LIMITE ? 'Digite para buscar entre ' + r.total + ' clientes.' : '';
      else if (!r.total) info.innerHTML = 'Nenhum cliente encontrado para “' + esc(q.value.trim()) + '”.' + (opc.vazio ? ' ' + opc.vazio : '');
      else info.textContent = (r.aproximada ? 'Nenhum nome exato; parecidos: ' : '') + (r.total > LIMITE ? 'Mostrando ' + LIMITE + ' de ' + r.total + '. Continue digitando para refinar.' : r.total === 1 ? '1 cliente encontrado.' : r.total + ' clientes encontrados.');
      abrir(true);
      if (atual.length && (qq.pal.length || qq.dig)) destacar(0);
    }
    function agendar() { if (!raf) raf = requestAnimationFrame(desenhar); }
    function escolher(c) {
      oculto.value = c ? c.id : '';
      sel.innerHTML = c ? selHTML(M, c) : ''; sel.hidden = !c; campo.hidden = !!c;
      abrir(false); q.value = ''; limpar.hidden = true;
      oculto.dispatchEvent(new Event('change', { bubbles: true }));
      if (c) { var t = sel.querySelector('.cb-trocar'); if (t) t.focus({ preventScroll: true }); }
    }

    q.addEventListener('input', agendar);
    q.addEventListener('focus', function () { if (!aberta) agendar(); });
    q.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (!aberta) desenhar(); destacar(ativo + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); destacar(ativo - 1); }
      else if (e.key === 'Enter') { if (aberta && atual[ativo]) { e.preventDefault(); escolher(atual[ativo]); } }
      else if (e.key === 'Escape') { if (aberta) { e.preventDefault(); e.stopPropagation(); abrir(false); } }
    });
    // escolher no "pointerdown" impede que o campo perca o foco antes do toque terminar (lista não some no meio)
    lista.addEventListener('pointerdown', function (e) { if (e.target.closest('li[data-i]')) e.preventDefault(); });
    lista.addEventListener('click', function (e) { var li = e.target.closest('li[data-i]'); if (li) escolher(atual[+li.getAttribute('data-i')]); });
    limpar.addEventListener('click', function () { q.value = ''; q.focus(); desenhar(); });
    sel.addEventListener('click', function (e) {
      if (!e.target.closest('.cb-trocar')) return;
      oculto.value = ''; oculto.dispatchEvent(new Event('change', { bubbles: true }));
      sel.hidden = true; campo.hidden = false; q.focus(); desenhar();
    });
    box.addEventListener('focusout', function (e) { if (!box.contains(e.relatedTarget)) setTimeout(function () { if (!box.contains(document.activeElement)) abrir(false); }, 0); });
    return { escolher: function (cid) { escolher(M.cById[cid] || null); } };
  }

  CA.buscaCliente = { html: html, ligar: ligar, filtrar: filtrar };
})(window.CA);
