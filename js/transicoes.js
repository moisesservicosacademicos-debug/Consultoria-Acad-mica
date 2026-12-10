/* Transições do celular (até 900 px), no ritmo do sistema do aparelho (HyperOS):
   - trocar de área pela barra de baixo: a tela atual some e a nova surge crescendo um pouco (troca de aba);
   - trocar de seção dentro da área: deslize curto para o lado da aba escolhida;
   - abrir algo de dentro da tela: a nova entra pela direita e a anterior recua escurecendo; Voltar faz o inverso;
   - fichas entram pela direita e saem para a direita; formulários sobem do rodapé e descem ao fechar.
   Nada disso roda no computador nem com "reduzir movimento" ligado no aparelho. */
(function (CA) {
  'use strict';
  var mqTela = matchMedia('(max-width: 900px)'), mqCalmo = matchMedia('(prefers-reduced-motion: reduce)');
  var DUR = 400; // ms, o mesmo ritmo das telas do sistema
  var ativo = function () { return mqTela.matches && !mqCalmo.matches && !document.hidden; };
  var mov = CA.mov = { ativo: ativo, DUR: DUR };

  /* De onde veio o toque que mudou de tela: barra de baixo, abas da seção, menu ou um link dentro da página */
  var origem = null;
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null; if (!t) return;
    var o = t.closest('.bottomnav') ? 'aba' : t.closest('#subtabs') ? 'secao' : t.closest('.menu,.sidebar,.areas,.brand') ? 'aba' : t.closest('a[href^="#/"],[data-go],[data-act]') ? 'link' : null;
    if (o) origem = { o: o, t: Date.now() };
  }, true);

  var pilha = [];      // caminho percorrido por links de dentro das telas, para o Voltar desfazer o mesmo gesto
  var antes = null;    // rota anterior

  function tipo(nova, atual) {
    var h = location.hash, o = origem && Date.now() - origem.t < 1200 ? origem.o : null; origem = null;
    var a = antes || (atual ? { area: atual.area, sub: atual.sub, h: '#/' + atual.area + '/' + atual.sub } : null); antes = { area: nova.area, sub: nova.sub, h: h };
    if (!a || a.area === nova.area && a.sub === nova.sub) return null;
    if (pilha.length > 1 && pilha[pilha.length - 2] === h && o !== 'aba' && o !== 'secao') { pilha.pop(); return 'volta'; }
    if (o === 'link') { if (!pilha.length) pilha.push(a.h); pilha.push(h); if (pilha.length > 20) pilha.shift(); return 'entra'; }
    pilha = [];
    if (a.area === nova.area) {
      var ar = (CA.AREAS || []).filter(function (x) { return x.id === nova.area; })[0], ix = function (s) { return ar ? ar.subs.map(function (q) { return q[0]; }).indexOf(s) : 0; };
      return ix(nova.sub) < ix(a.sub) ? 'lado-esq' : 'lado-dir';
    }
    return 'aba';
  }

  /* Troca de tela com View Transitions: o navegador fotografa a tela antes e depois e anima as duas fotos;
     o cabeçalho, as abas e a barra de baixo ficam parados. Sem suporte, fica o esmaecer simples de antes. */
  var rodando = null, pend = [];
  // trabalho que pode esperar o fim do movimento (gráficos fora da tela)
  mov.depois = function (f) { if (rodando) pend.push(f); else setTimeout(f, 0); };
  mov.trocar = function (aplicar) {
    if (!CA.S || !CA.S.route) { aplicar(); return; }
    var ant = CA.S.route; CA.parseRoute(); var nova = CA.S.route; CA.S.route = ant;
    var k = tipo(nova, ant);
    if (!k || !ativo() || !document.startViewTransition || CA.layerOpen && CA.layerOpen()) { aplicar(); return; }
    if (rodando) try { rodando.skipTransition(); } catch (e) {}
    var html = document.documentElement;
    html.classList.add('vt', 'vt-' + k); mov.emCurso = true;
    var tr;
    try { tr = document.startViewTransition(function () { aplicar(); }); }
    catch (e) { html.classList.remove('vt', 'vt-' + k); mov.emCurso = false; aplicar(); return; }
    rodando = tr;
    // um toque novo interrompe o movimento anterior: isso é esperado e não é erro
    var calar = function () {}; if (tr.ready) tr.ready.catch(calar); if (tr.updateCallbackDone) tr.updateCallbackDone.catch(calar);
    var fim = function () {
      if (rodando === tr) { rodando = null; mov.emCurso = false; }
      html.classList.remove('vt', 'vt-' + k);
      var fs = pend; pend = []; fs.forEach(function (f) { try { f(); } catch (e) { if (window.console) console.error(e); } });
    };
    tr.finished.then(fim, fim);
  };

  /* Cópia da janela que está fechando, só para a animação de saída. A janela de verdade já foi fechada:
     a cópia não tem ids, não recebe toques e some sozinha quando a animação termina. */
  mov.fantasma = function (el, cls) {
    if (!el || el.hidden || !ativo()) return;
    var r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    var g = el.cloneNode(true);
    g.removeAttribute('id'); g.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id'); });
    g.removeAttribute('role'); g.removeAttribute('aria-modal'); g.setAttribute('aria-hidden', 'true'); g.inert = true;
    var sc = el.querySelector('.drawer-b,.modal-b'), gs = g.querySelector('.drawer-b,.modal-b');
    g.classList.add('mv-fant', cls);
    document.body.appendChild(g);
    if (sc && gs) gs.scrollTop = sc.scrollTop;
    var tira = function () { if (g.parentNode) g.parentNode.removeChild(g); };
    g.addEventListener('animationend', function (e) { if (e.target === g) tira(); });
    setTimeout(tira, mov.DUR + 900); // reserva: aparelho lento pode atrasar o fim da animação
  };
  /* Um elemento que sai de cena já fora do documento lógico (a ficha anterior quando outra entra por cima) */
  mov.sair = function (el, cls) {
    el.removeAttribute('id'); el.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id'); });
    el.removeAttribute('role'); el.removeAttribute('aria-modal'); el.setAttribute('aria-hidden', 'true'); el.inert = true;
    el.classList.add('mv-fant', cls);
    var tira = function () { if (el.parentNode) el.parentNode.removeChild(el); };
    el.addEventListener('animationend', function (e) { if (e.target === el) tira(); });
    setTimeout(tira, mov.DUR + 900);
  };
})(window.CA);
