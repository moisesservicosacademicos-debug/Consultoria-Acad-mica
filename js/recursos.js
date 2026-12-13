/* Central de Recursos: atalhos para as plataformas, ferramentas e serviços externos usados na consultoria.
   Os dados ficam no conjunto "resources" da base oficial, gravados pelo mesmo motor das outras seções:
   um registro por recurso { tipo: 'recurso', nome, url, categoria (_uid da categoria), favorito }
   e um por categoria { tipo: 'categoria', nome }.
   Ícones: o sistema tenta o favicon do próprio site (sem serviço de terceiros); se não carregar, ficam as
   iniciais do nome. O resultado de cada site fica guardado no aparelho para a tela não piscar. */
'use strict';
(function (CA) {
  var esc = CA.esc, ic = CA.icon, $ = CA.$;
  var DS = 'resources', CAT_PADRAO = 'Horas Complementares';

  CA.ICONS.grid = '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>';
  CA.ICONS.star = '<path d="m12 3.6 2.55 5.17 5.7.83-4.13 4.02.98 5.68L12 16.62l-5.1 2.68.98-5.68L3.75 9.6l5.7-.83z"/>';
  CA.ICONS.ext = '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>';
  CA.ICONS.tag = '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1 1 0 0 1 0 1.4l-7.3 7.3a1 1 0 0 1-1.4 0z"/><circle cx="8" cy="8" r="1.4"/>';

  if (!CA.AREAS.some(function (a) { return a.id === 'recursos'; })) CA.AREAS.push({ id: 'recursos', label: 'Recursos', icon: 'grid', subs: [['central', 'Central de Recursos']] });

  /* ---------- Dados ---------- */
  function arr(d) { return d && Array.isArray(d[DS]) ? d[DS] : []; }
  var cmp = function (a, b) { return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }); };
  function safeUrl(u) {
    u = String(u || '').trim(); if (!u || /\s/.test(u)) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
    try { var x = new URL(u); return /^https?:$/.test(x.protocol) && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(x.hostname) && !x.username && !x.password ? x.href : ''; } catch (e) { return ''; }
  }
  function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
  function ler(d) {
    var all = arr(d), cats = [], byCat = {};
    all.forEach(function (r) { if (r && r.tipo === 'categoria' && r._uid) cats.push({ uid: r._uid, nome: String(r.nome || '').trim() || 'Sem nome' }); });
    cats.sort(cmp);
    var ok = {}; cats.forEach(function (c) { ok[c.uid] = c; byCat[c.uid] = []; });
    var recs = all.filter(function (r) { return r && r.tipo !== 'categoria' && r._uid; }).map(function (r) {
      var url = safeUrl(r.url);
      return { uid: r._uid, nome: String(r.nome || '').trim() || host(url) || 'Recurso', url: url, host: host(url), cat: ok[r.categoria] ? r.categoria : '', fav: r.favorito === true };
    }).sort(cmp);
    var sem = [];
    recs.forEach(function (r) { (r.cat ? byCat[r.cat] : sem).push(r); });
    return { cats: cats, recs: recs, byCat: byCat, semCat: sem, porUid: function (u) { return recs.filter(function (r) { return r.uid === u; })[0]; } };
  }
  CA.RC = function () { return ler(CA.S.data); };

  /* ---------- Ícone: favicon do site ou iniciais ---------- */
  var IK = 'ca_rc_icones', DIA = 86400000, icones = {};
  try { icones = JSON.parse(localStorage.getItem(IK) || '{}') || {}; } catch (e) { icones = {}; }
  function guardar() { try { localStorage.setItem(IK, JSON.stringify(icones)); } catch (e) {} }
  function candidatos(h) {
    var l = ['https://' + h + '/favicon.ico', 'https://' + h + '/apple-touch-icon.png'], p = h.split('.');
    // subdomínio (ava.faculdade.edu.br): tenta também o site principal
    if (p.length > 2) { var raiz = p.slice(-(/^(com|edu|gov|org|net)$/.test(p[p.length - 2]) && p[p.length - 1].length === 2 ? 3 : 2)).join('.'); if (raiz !== h) l.push('https://' + raiz + '/favicon.ico'); }
    return l;
  }
  var PEQ = { de: 1, da: 1, do: 1, das: 1, dos: 1, e: 1, a: 1, o: 1, para: 1, em: 1 };
  function iniciais(nome) {
    var w = String(nome || '').replace(/[^\p{L}\p{N} ]+/gu, ' ').split(/\s+/).filter(function (x) { return x && !PEQ[x.toLowerCase()]; });
    if (!w.length) return '?';
    return (w.length === 1 ? w[0].slice(0, 2) : w[0][0] + w[1][0]).toUpperCase();
  }
  var TONS = ['--c-blue', '--c-violet', '--c-green', '--c-sky', '--c-orange'];
  function tom(nome) { var h = 0, s = CA.normS(nome); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return TONS[h % TONS.length]; }
  function tile(nome, url, cls) {
    var h = host(url), c = h && icones[h], img = '';
    if (h && c && c.u) img = '<img class="rc-fimg ok" src="' + esc(c.u) + '" alt="" referrerpolicy="no-referrer" decoding="async" data-h="' + esc(h) + '">';
    else if (h && !(c && c.t && Date.now() - c.t < 7 * DIA)) { img = '<img class="rc-fimg" alt="" data-h="' + esc(h) + '" data-pend="1">'; agendarIcones(); }
    return '<span class="rc-ic' + (cls ? ' ' + cls : '') + '" style="--rc:var(' + tom(nome) + ')" aria-hidden="true"><span class="rc-ini">' + esc(iniciais(nome)) + '</span>' + img + '</span>';
  }
  /* A sondagem do ícone é feita fora da tela, uma vez por site (new Image): a tela pode ser redesenhada à vontade
     sem cancelar o carregamento nem repetir pedidos. Quando termina, o ícone entra em todas as cópias na tela. */
  var sondando = {}, tIc = null;
  function agendarIcones() { if (!tIc) tIc = setTimeout(function () { tIc = null; pendentes(); }, 0); }
  function pendentes() { document.querySelectorAll('img.rc-fimg[data-pend]').forEach(function (im) { var h = im.getAttribute('data-h'); if (icones[h] && icones[h].t && (icones[h].u || Date.now() - icones[h].t < 7 * DIA)) aplicar(h); else sondar(h); }); }
  function aplicar(h) {
    var c = icones[h];
    document.querySelectorAll('img.rc-fimg[data-pend]').forEach(function (im) {
      if (im.getAttribute('data-h') !== h) return;
      if (c && c.u) { im.removeAttribute('data-pend'); im.setAttribute('referrerpolicy', 'no-referrer'); im.src = c.u; im.classList.add('ok'); } else im.remove();
    });
  }
  function sondar(h) {
    if (sondando[h]) return; sondando[h] = 1;
    var l = candidatos(h), i = 0;
    (function tenta() {
      if (i >= l.length) { if (navigator.onLine !== false) { icones[h] = { u: '', t: Date.now() }; guardar(); } delete sondando[h]; return aplicar(h); } // sem ícone: iniciais; nova tentativa em 7 dias
      var im = new Image(); im.referrerPolicy = 'no-referrer';
      im.onload = function () { if (im.naturalWidth < 8) { i++; return tenta(); } icones[h] = { u: l[i], t: Date.now() }; guardar(); delete sondando[h]; aplicar(h); };
      im.onerror = function () { i++; tenta(); };
      im.src = l[i];
    })();
  }
  // ícone já conhecido que não abriu agora (sem internet): fica com as iniciais nesta tela, sem apagar o guardado
  document.addEventListener('error', function (e) { var im = e.target; if (im && im.classList && im.classList.contains('rc-fimg') && !im.hasAttribute('data-pend')) im.remove(); }, true);

  /* ---------- Tela ---------- */
  function cartao(r) {
    var n = esc(r.nome);
    return '<div class="rc-card" data-uid="' + esc(r.uid) + '">' + tile(r.nome, r.url)
      + '<div class="rc-main"><b title="' + n + '">' + n + '</b><span>' + esc(r.host) + '</span></div>'
      + '<button type="button" class="rc-star' + (r.fav ? ' on' : '') + '" data-act="rcFav" data-uid="' + esc(r.uid) + '" aria-pressed="' + r.fav + '" aria-label="' + (r.fav ? 'Tirar ' + n + ' dos favoritos' : 'Marcar ' + n + ' como favorito') + '" title="' + (r.fav ? 'Tirar dos favoritos' : 'Marcar como favorito') + '">' + ic('star') + '</button>'
      + '<button type="button" class="rc-more" data-act="rcMenu" data-uid="' + esc(r.uid) + '" aria-haspopup="menu" aria-expanded="false" aria-label="Mais opções de ' + n + '" title="Mais opções">' + ic('more') + '</button>'
      + (r.url ? '<a class="btn sm rc-go" href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer" aria-label="Acessar ' + n + ' (abre em outra aba)">' + ic('ext') + '<span>Acessar</span></a>' : '<span class="chip mute">Link inválido</span>')
      + '</div>';
  }
  CA.VIEWS['recursos/central'] = function () {
    var R = CA.RC(), ui = CA.S.ui, q = CA.normS(ui.rq || '').trim(), f = ui.rf || '';
    if (f && f !== '_sem' && !R.byCat[f]) f = '';
    var qtd = R.recs.length, nc = R.cats.length;
    var out = '<div class="page-head"><div><h1>Central de Recursos</h1><p>' + (qtd ? qtd + (qtd === 1 ? ' recurso' : ' recursos') + ' em ' + Math.max(nc, 1) + (Math.max(nc, 1) === 1 ? ' categoria' : ' categorias') : 'Atalhos para as plataformas e ferramentas usadas na consultoria') + '.</p></div>'
      + '<div class="page-actions"><button type="button" class="btn" data-act="rcCats">' + ic('tag') + 'Categorias</button><button type="button" class="btn primary" data-act="rcNew">' + ic('plus') + 'Novo recurso</button></div></div>';
    if (!qtd) return out + '<div class="panel">' + CA.views.empty('Nenhum recurso cadastrado', 'Use Novo recurso para guardar o link de uma plataforma. Ele fica aqui, pronto para abrir com um toque.') + '</div>';
    var favs = R.recs.filter(function (r) { return r.fav && r.url; });
    if (favs.length) out += '<section class="rc-favs" aria-labelledby="rcFavT"><h2 id="rcFavT">' + ic('star') + 'Favoritos</h2><div class="rc-fav-list">' + favs.map(function (r) {
      return '<a class="rc-fav" href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer" title="Acessar ' + esc(r.nome) + ' (abre em outra aba)">' + tile(r.nome, r.url, 'sm') + '<span>' + esc(r.nome) + '</span></a>';
    }).join('') + '</div></section>';
    out += '<div class="toolbar"><div class="search">' + ic('search') + '<input type="search" id="rq" placeholder="Buscar recurso pelo nome" value="' + esc(ui.rq || '') + '" aria-label="Buscar recurso pelo nome" autocomplete="off"></div>'
      + '<select id="rf" aria-label="Filtrar por categoria"><option value="">Todas as categorias</option>' + R.cats.map(function (c) { return '<option value="' + esc(c.uid) + '"' + (c.uid === f ? ' selected' : '') + '>' + esc(c.nome) + '</option>'; }).join('')
      + (R.semCat.length ? '<option value="_sem"' + (f === '_sem' ? ' selected' : '') + '>Sem categoria</option>' : '') + '</select></div>';
    var bate = function (r) { return !q || CA.normS(r.nome).indexOf(q) >= 0; };
    var grupos = R.cats.map(function (c) { return [c.uid, c.nome, R.byCat[c.uid]]; });
    if (R.semCat.length) grupos.push(['_sem', 'Sem categoria', R.semCat]);
    var corpo = '';
    grupos.forEach(function (g) {
      if (f && g[0] !== f) return;
      var it = g[2].filter(bate); if (!it.length) return;
      corpo += '<section class="rc-grp" aria-label="' + esc(g[1]) + '"><h2>' + esc(g[1]) + '<span class="count">' + it.length + '</span></h2><div class="rc-grid">' + it.map(cartao).join('') + '</div></section>';
    });
    out += corpo || '<div class="panel">' + CA.views.empty('Nenhum recurso encontrado', q ? 'Nada com "' + esc(ui.rq) + '"' + (f ? ' nesta categoria' : '') + '. Confira a grafia ou limpe a busca.' : 'Esta categoria ainda não tem recursos.') + '</div>';
    return out;
  };

  // busca (com pausa curta enquanto digita) e filtro: o redesenho mantém o cursor no campo
  var tq;
  document.addEventListener('input', function (e) {
    if (!e.target || e.target.id !== 'rq' || !$('view').contains(e.target)) return;
    var v = e.target.value; clearTimeout(tq); tq = setTimeout(function () { CA.S.ui.rq = v; CA.render(); }, 160);
  });
  document.addEventListener('change', function (e) {
    if (!e.target || e.target.id !== 'rf' || !$('view').contains(e.target)) return;
    CA.S.ui.rf = e.target.value; CA.render();
  });

  /* ---------- Menu de três pontos ---------- */
  var pop = null;
  function fecharMenu(volta) {
    if (!pop) return;
    var b = pop._btn; pop.remove(); pop = null;
    document.removeEventListener('pointerdown', fora, true); window.removeEventListener('resize', fecharMenu); window.removeEventListener('scroll', posicionar, true);
    if (window.visualViewport) visualViewport.removeEventListener('resize', posicionar);
    if (b && b.isConnected) { b.setAttribute('aria-expanded', 'false'); if (volta) try { b.focus({ preventScroll: true }); } catch (e) {} }
  }
  /* Posição do menu: abre para a esquerda, com a borda direita alinhada à do botão de três pontos, e embaixo dele
     (em cima, se faltar espaço). A área permitida é a parte visível da tela (visualViewport), não a largura da página:
     se algo deixar a página mais larga que a tela, innerWidth cresce e o menu ia parar fora da vista.
     Depois de posicionado, o retângulo real é medido e corrigido: qualquer deslocamento de contêiner é compensado.
     A rolagem acompanha o botão; o menu só fecha se o botão sair da tela. */
  var MARGEM = 8;
  function areaVisivel() {
    var vv = window.visualViewport, de = document.documentElement;
    var l = vv ? vv.offsetLeft : 0, t = vv ? vv.offsetTop : 0;
    var w = vv ? vv.width : de.clientWidth || innerWidth, h = vv ? vv.height : de.clientHeight || innerHeight;
    return { l: l + MARGEM, r: l + Math.min(w, de.clientWidth || w) - MARGEM, t: t + MARGEM, b: t + h - MARGEM };
  }
  function posicionar() {
    if (!pop) return;
    if (!pop.isConnected || !pop._btn.isConnected) return fecharMenu();
    var r = pop._btn.getBoundingClientRect(), A = areaVisivel();
    if (r.bottom < A.t - MARGEM || r.top > A.b + MARGEM) return fecharMenu();
    pop.style.maxWidth = Math.max(140, A.r - A.l) + 'px';
    var w = pop.offsetWidth, h = pop.offsetHeight;
    var left = Math.max(A.l, Math.min(A.r - w, r.right - w));
    var top = r.bottom + 6 + h <= A.b ? r.bottom + 6 : Math.max(A.t, r.top - h - 6);
    pop.style.left = left + 'px'; pop.style.top = top + 'px';
    var q = pop.getBoundingClientRect(), dx = 0, dy = 0;
    if (q.right > A.r) dx = A.r - q.right; if (q.left + dx < A.l) dx = A.l - q.left;
    if (q.bottom > A.b) dy = A.b - q.bottom; if (q.top + dy < A.t) dy = A.t - q.top;
    if (dx || dy) { pop.style.left = (left + dx) + 'px'; pop.style.top = (top + dy) + 'px'; }
  }
  function fora(e) { if (pop && !pop.contains(e.target) && !(pop._btn && pop._btn.contains(e.target))) fecharMenu(); }
  function abrirMenu(btn) {
    var uid = btn.getAttribute('data-uid'), aberto = pop && pop._btn === btn;
    fecharMenu(); if (aberto) return;
    pop = document.createElement('div');
    pop.className = 'rc-pop'; pop.setAttribute('role', 'menu'); pop._btn = btn;
    pop.innerHTML = '<button type="button" role="menuitem" data-k="edit">' + ic('edit') + 'Editar</button><button type="button" role="menuitem" data-k="del" class="danger">' + ic('trash') + 'Excluir</button>';
    $('view').appendChild(pop); // dentro da área principal (leitores de tela) e some junto se a tela for redesenhada
    // camada superior do navegador (popover): nenhum contêiner, corte (overflow) ou transformação afeta o menu
    if (typeof pop.showPopover === 'function') { pop.setAttribute('popover', 'manual'); try { pop.showPopover(); } catch (e) {} }
    posicionar();
    btn.setAttribute('aria-expanded', 'true');
    pop.addEventListener('click', function (e) {
      var it = e.target.closest('[data-k]'); if (!it) return;
      var k = it.getAttribute('data-k'); fecharMenu();
      if (k === 'edit') formRecurso(uid); else excluir(uid);
    });
    pop.addEventListener('keydown', function (e) {
      var its = [].slice.call(pop.querySelectorAll('[role=menuitem]')), i = its.indexOf(document.activeElement);
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); fecharMenu(true); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); its[(i + (e.key === 'ArrowDown' ? 1 : its.length - 1)) % its.length].focus(); }
    });
    setTimeout(function () { document.addEventListener('pointerdown', fora, true); }, 0);
    window.addEventListener('resize', fecharMenu); window.addEventListener('scroll', posicionar, true);
    if (window.visualViewport) visualViewport.addEventListener('resize', posicionar);
    pop.querySelector('[role=menuitem]').focus({ preventScroll: true });
  }

  /* ---------- Formulários ---------- */
  function field(id, label, input, cls, hint) { return '<div class="field ' + (cls || '') + '"><label for="' + id + '">' + esc(label) + '</label>' + input + (hint ? '<small>' + hint + '</small>' : '') + '</div>'; }
  function val(m, id) { var el = m.querySelector('#' + id); return el ? el.value.trim() : ''; }
  var ERR = '<p class="form-err" role="alert" hidden></p>';
  function fail(msg) { throw new Error(msg); }
  function rec(d, uid) { return arr(d).filter(function (x) { return x && x._uid === uid; })[0]; }
  function catPorNome(d, nome) { var k = CA.normS(nome).trim(); return arr(d).filter(function (x) { return x && x.tipo === 'categoria' && CA.normS(x.nome).trim() === k; })[0]; }
  function novaCat(nome, ts) { return Object.assign({ _uid: 'resources_cat_' + CA.slug(nome) + '_' + CA.rnd(6), tipo: 'categoria', nome: nome, _createdAt: ts, _editedAt: ts }, CA.creator()); }
  function limpaNome(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }

  function formRecurso(uid) {
    var R = CA.RC(), r = uid ? R.porUid(uid) : null;
    if (uid && !r) return CA.toast('Este recurso não existe mais. A tela foi atualizada.', true);
    var cats = R.cats.length ? R.cats : [{ uid: '_padrao', nome: CAT_PADRAO }];
    var sel = r ? r.cat : (CA.S.ui.rf && CA.S.ui.rf !== '_sem' && R.byCat[CA.S.ui.rf] ? CA.S.ui.rf : cats[0].uid);
    var body = '<div class="form-grid">'
      + '<div class="field full rc-fnome"><label for="rcN">Nome do recurso</label><div class="rc-fprev"><span id="rcPrev">' + tile(r ? r.nome : '', r ? r.url : '') + '</span><input id="rcN" type="text" maxlength="80" autocomplete="off" value="' + esc(r ? r.nome : '') + '" placeholder="Ex.: Plataforma de cursos livres"></div></div>'
      + field('rcU', 'Link de acesso', '<input id="rcU" type="url" inputmode="url" autocomplete="off" spellcheck="false" value="' + esc(r ? r.url : '') + '" placeholder="https://…">', 'full', 'O ícone do site aparece sozinho quando estiver disponível; se não, ficam as iniciais do nome.')
      + field('rcC', 'Categoria', '<select id="rcC">' + cats.map(function (c) { return '<option value="' + esc(c.uid) + '"' + (c.uid === sel ? ' selected' : '') + '>' + esc(c.nome) + '</option>'; }).join('') + '<option value="_nova">Nova categoria…</option></select>', 'full')
      + '<div class="field full" id="rcNovaBox" hidden><label for="rcNova">Nome da nova categoria</label><input id="rcNova" type="text" maxlength="40" autocomplete="off"></div>'
      + '</div>' + ERR;
    CA.modal({
      title: r ? 'Editar recurso' : 'Novo recurso', sub: r ? r.nome : 'Guarde o link de uma plataforma para abrir em um toque.', body: body,
      foot: [{ label: 'Cancelar', id: 'rcNo' }, { label: r ? 'Salvar' : 'Adicionar recurso', cls: 'primary', id: 'rcOk' }],
      mount: function (m) {
        m.querySelector('#rcNo').onclick = CA.closeModal;
        var cs = m.querySelector('#rcC'), box = m.querySelector('#rcNovaBox'), t;
        cs.onchange = function () { box.hidden = cs.value !== '_nova'; if (!box.hidden) m.querySelector('#rcNova').focus(); };
        var prev = function () { clearTimeout(t); t = setTimeout(function () { var pv = m.querySelector('#rcPrev'); if (pv && pv.isConnected) pv.innerHTML = tile(val(m, 'rcN'), safeUrl(val(m, 'rcU'))); }, 350); };
        m.querySelector('#rcN').addEventListener('input', prev); m.querySelector('#rcU').addEventListener('input', prev);
        m.querySelector('#rcU').addEventListener('blur', function () { var u = safeUrl(val(m, 'rcU')); if (u) m.querySelector('#rcU').value = u; });
        var ok = m.querySelector('#rcOk');
        m.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); ok.click(); } });
        ok.onclick = function () {
          CA.run(ok, m.querySelector('.form-err'), async function () {
            var nome = limpaNome(val(m, 'rcN')), urlRaw = val(m, 'rcU'), url = safeUrl(urlRaw), c = cs.value, nova = limpaNome(val(m, 'rcNova'));
            if (nome.length < 2) fail('Informe o nome do recurso.');
            if (!urlRaw) fail('Informe o link de acesso.');
            if (!url) fail('Link inválido. Use o endereço completo do site, por exemplo https://plataforma.com.br');
            if (c === '_nova' && nova.length < 2) fail('Informe o nome da nova categoria.');
            var data = await CA.fresh(), ts = CA.ts(), ops = [], catUid = c;
            if (c === '_nova' || c === '_padrao') {
              var nomeCat = c === '_nova' ? nova : CAT_PADRAO, ex = catPorNome(data, nomeCat);
              if (ex) catUid = ex._uid;
              else { var nc = novaCat(nomeCat, ts); catUid = nc._uid; ops.push({ type: 'upsert', dataset: DS, uid: nc._uid, record: nc }); }
            } else if (!rec(data, c)) fail('Esta categoria foi excluída. Escolha outra.');
            var reg;
            if (r) {
              reg = rec(data, r.uid); if (!reg) fail('Este recurso não existe mais na base. Atualize a tela.');
              reg = Object.assign({}, reg, { nome: nome, url: url, categoria: catUid }, CA.editor(ts));
            } else reg = Object.assign({ _uid: 'resources_web_' + CA.slug(nome) + '_' + CA.rnd(6), tipo: 'recurso', nome: nome, url: url, categoria: catUid, favorito: false, _createdAt: ts, _editedAt: ts }, CA.creator());
            ops.push({ type: 'upsert', dataset: DS, uid: reg._uid, record: reg });
            await CA.commit(ops, r ? 'recurso-edicao' : 'recurso-novo', r ? 'Recurso atualizado.' : nome + ' adicionado à Central de Recursos.');
            CA.closeLayers();
          });
        };
      }
    });
  }

  async function excluir(uid) {
    var r = CA.RC().porUid(uid); if (!r) return;
    var sim = await CA.confirm('Excluir recurso', 'O recurso <b>' + esc(r.nome) + '</b> sai da Central de Recursos. Esta ação não pode ser desfeita.', 'Excluir recurso', true);
    if (!sim) return;
    try {
      var data = await CA.fresh(); if (!rec(data, uid)) return CA.toast('Este recurso já tinha sido excluído.');
      await CA.commit([{ type: 'delete', dataset: DS, uid: uid }], 'recurso-exclusao', 'Recurso excluído.');
    } catch (e) { CA.toast(CA.errMsg(e), true); }
  }

  var favEm = {};
  async function favorito(btn) {
    var uid = btn.getAttribute('data-uid'); if (favEm[uid]) return;
    if (CA.S.busy) return CA.toast('Aguarde a gravação anterior terminar.');
    favEm[uid] = 1; btn.disabled = true;
    try {
      var data = await CA.fresh(), reg = rec(data, uid); if (!reg) return CA.toast('Este recurso não existe mais.', true);
      var novo = reg.favorito !== true;
      await CA.commit([{ type: 'upsert', dataset: DS, uid: uid, record: Object.assign({}, reg, { favorito: novo }, CA.editor(CA.ts())) }], 'recurso-favorito', novo ? 'Adicionado aos favoritos.' : 'Removido dos favoritos.');
    } catch (e) { CA.toast(CA.errMsg(e), true); }
    finally { delete favEm[uid]; if (btn.isConnected) btn.disabled = false; }
  }

  /* ---------- Categorias ---------- */
  function formCategorias() {
    var corpo = function () {
      var R = CA.RC();
      var lista = R.cats.length ? R.cats.map(function (c) {
        var n = R.byCat[c.uid].length;
        return '<div class="rc-cat" data-uid="' + esc(c.uid) + '"><div class="rc-cat-v"><b>' + esc(c.nome) + '</b><span>' + (n ? n + (n === 1 ? ' recurso' : ' recursos') : 'Sem recursos') + '</span></div>'
          + '<button type="button" class="btn-ghost sm" data-k="ren" aria-label="Renomear ' + esc(c.nome) + '">' + ic('edit') + 'Renomear</button>'
          + '<button type="button" class="btn-ghost sm" data-k="del"' + (n ? ' disabled title="Mova ou exclua os recursos desta categoria antes"' : '') + ' aria-label="Excluir ' + esc(c.nome) + '">' + ic('trash') + 'Excluir</button></div>';
      }).join('') : '<p class="rc-cat-vazio">Nenhuma categoria criada ainda. A primeira, ' + CAT_PADRAO + ', é criada junto com o primeiro recurso, ou adicione abaixo.</p>';
      return '<div class="rc-cats">' + lista + '</div><div class="rc-cat-add"><label for="rcCatN">Nova categoria</label><div class="rc-cat-row"><input id="rcCatN" type="text" maxlength="40" autocomplete="off" placeholder="' + (R.cats.length ? 'Ex.: Revisão de textos' : CAT_PADRAO) + '"><button type="button" class="btn" data-k="add">' + ic('plus') + 'Adicionar</button></div></div>'
        + '<p class="rc-cat-dica">Uma categoria só pode ser excluída quando estiver vazia.</p>' + ERR;
    };
    CA.modal({
      title: 'Categorias', sub: 'Organize os recursos por assunto.', body: '<div id="rcCatBody">' + corpo() + '</div>', foot: [{ label: 'Fechar', id: 'rcCatX', cls: 'primary' }],
      mount: function (m) {
        m.querySelector('#rcCatX').onclick = CA.closeModal;
        var redesenha = function () { var b = m.querySelector('#rcCatBody'); if (b) b.innerHTML = corpo(); };
        var erro = function (e) { var el = m.querySelector('.form-err'); if (el) { el.textContent = CA.errMsg(e); el.hidden = false; } };
        var gravar = async function (fn) {
          var el = m.querySelector('.form-err'); if (el) el.hidden = true;
          m.querySelectorAll('#rcCatBody button').forEach(function (b) { b.disabled = true; });
          try { await fn(); redesenha(); } catch (e) { redesenha(); erro(e); }
        };
        m.addEventListener('keydown', function (e) {
          if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
          e.preventDefault(); var b = e.target.closest('.rc-cat') ? e.target.closest('.rc-cat').querySelector('[data-k="salvar"]') : m.querySelector('[data-k="add"]'); if (b) b.click();
        });
        m.addEventListener('click', function (e) {
          var b = e.target.closest('#rcCatBody [data-k]'); if (!b || b.disabled) return;
          var k = b.getAttribute('data-k'), row = b.closest('.rc-cat'), uid = row && row.getAttribute('data-uid');
          if (k === 'ren') {
            var nm = row.querySelector('b').textContent;
            row.innerHTML = '<div class="rc-cat-row"><input type="text" maxlength="40" value="' + esc(nm) + '" aria-label="Novo nome da categoria"><button type="button" class="btn primary sm" data-k="salvar">Salvar</button><button type="button" class="btn-ghost sm" data-k="cancel">Cancelar</button></div>';
            var i = row.querySelector('input'); i.focus(); i.select(); return;
          }
          if (k === 'cancel') return redesenha();
          if (k === 'add' || k === 'salvar') {
            var nome = limpaNome((k === 'add' ? m.querySelector('#rcCatN') : row.querySelector('input')).value);
            return gravar(async function () {
              if (nome.length < 2) fail('Informe o nome da categoria.');
              var data = await CA.fresh(), ex = catPorNome(data, nome), ts = CA.ts();
              if (ex && ex._uid !== uid) fail('Já existe a categoria ' + ex.nome + '.');
              if (k === 'add') { var nc = novaCat(nome, ts); await CA.commit([{ type: 'upsert', dataset: DS, uid: nc._uid, record: nc }], 'recurso-categoria', 'Categoria ' + nome + ' criada.'); return; }
              var reg = rec(data, uid); if (!reg) fail('Esta categoria não existe mais.');
              if (reg.nome === nome) return;
              await CA.commit([{ type: 'upsert', dataset: DS, uid: uid, record: Object.assign({}, reg, { nome: nome }, CA.editor(ts)) }], 'recurso-categoria', 'Categoria renomeada.');
            });
          }
          if (k === 'del') {
            var nomeDel = row.querySelector('b').textContent;
            row.innerHTML = '<div class="rc-cat-v"><b>Excluir ' + esc(nomeDel) + '?</b><span>A categoria está vazia.</span></div><button type="button" class="btn danger sm" data-k="delok">Excluir</button><button type="button" class="btn-ghost sm" data-k="cancel">Cancelar</button>';
            row.querySelector('[data-k="cancel"]').focus(); return;
          }
          if (k === 'delok') return gravar(async function () {
            var data = await CA.fresh();
            if (!rec(data, uid)) return;
            if (arr(data).some(function (x) { return x && x.tipo !== 'categoria' && x.categoria === uid; })) fail('Esta categoria ganhou recursos e não pode ser excluída.');
            if (CA.S.ui.rf === uid) CA.S.ui.rf = '';
            await CA.commit([{ type: 'delete', dataset: DS, uid: uid }], 'recurso-categoria', 'Categoria excluída.');
          });
        });
      }
    });
  }

  /* ---------- Ações ---------- */
  var act0 = CA.action;
  CA.action = function (act, el) {
    if (act === 'rcNew') return formRecurso(null);
    if (act === 'rcCats') return formCategorias();
    if (act === 'rcFav') return favorito(el);
    if (act === 'rcMenu') return abrirMenu(el);
    return act0.apply(this, arguments);
  };
  window.addEventListener('hashchange', function () { fecharMenu(); });
  CA._rc = { safeUrl: safeUrl, iniciais: iniciais, candidatos: candidatos, host: host }; // usado pelos testes
})(window.CA);
