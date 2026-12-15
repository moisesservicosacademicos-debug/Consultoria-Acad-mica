"""Auditoria visual medida (v4.26.0). Percorre todas as telas, abre fichas/formulários e mede:
 - textos dos gráficos que se sobrepõem ou saem da área do gráfico;
 - elementos que saem da tela na horizontal (rolagem indevida) e textos cortados sem reticências;
 - tamanhos de fonte por papel (títulos, rótulos, valores, botões) para achar fora do padrão;
 - textos menores que 11 px.
Modo "extremo": nomes muito longos e valores muito altos nos dados fictícios.
Uso: servidor de testes ligado (porta 8099); python3 tests/sistema/auditoria_visual.py [extremo] [json_saida]"""
import sys, json, collections
from playwright.sync_api import sync_playwright
EXT = 'extremo' in sys.argv[1:]
SAIDA = next((a for a in sys.argv[1:] if a.endswith('.json')), None)
MEDE = r'''() => {
  const out = { sobre: [], fora: [], hscroll: [], pequenas: [], cortes: [], fontes: {} };
  const vis = e => { const r = e.getBoundingClientRect(); if (!r.width || !r.height) return null; const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity === 0) return null; return r; };
  const nome = e => (e.closest('[data-chart]') || {}).getAttribute ? e.closest('[data-chart]').getAttribute('data-chart') : '';
  // 1) textos de gráfico
  document.querySelectorAll('#view .chart-box svg, #drawer .chart-box svg, #modal .chart-box svg').forEach(svg => {
    const sb = svg.getBoundingClientRect(); if (!sb.width) return;
    const ts = [...svg.querySelectorAll('text')].map(t => ({ t, r: vis(t), s: t.textContent.trim() })).filter(x => x.r && x.s);
    ts.forEach(x => { if (x.r.left < sb.left - 1.5 || x.r.right > sb.right + 1.5 || x.r.top < sb.top - 2 || x.r.bottom > sb.bottom + 2) out.fora.push([nome(svg), x.s.slice(0, 30), Math.round(x.r.left - sb.left), Math.round(sb.right - x.r.right)]); });
    for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) {
      const a = ts[i].r, b = ts[j].r, w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 1.5 && h > 2.5) out.sobre.push([nome(svg), ts[i].s.slice(0, 24), ts[j].s.slice(0, 24), Math.round(w), Math.round(h)]);
    }
  });
  // 2) saindo da tela / cortes
  const W = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > W + 1) out.hscroll.push(['página', document.documentElement.scrollWidth - W]);
  document.querySelectorAll('#view *, #drawer *, #modal *, .topbar *, .bottomnav *').forEach(e => {
    const r = vis(e); if (!r) return; const cs = getComputedStyle(e);
    if (cs.position === 'fixed') return;
    let p = e.parentElement, rolavel = false;
    while (p && p !== document.body) { const pc = getComputedStyle(p); if (/(auto|scroll)/.test(pc.overflowX) || pc.overflowX === 'hidden' && p.scrollWidth > p.clientWidth + 1) { rolavel = true; break; } p = p.parentElement; }
    if (!rolavel && (r.right > W + 1 || r.left < -1) && e.children.length === 0) out.hscroll.push([e.className.toString().slice(0, 40) || e.tagName, Math.round(r.right - W)]);
    // texto cortado sem reticências (só elementos de texto puro)
    if (e.children.length === 0 && e.textContent.trim() && cs.overflow === 'hidden' && cs.textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 2 && cs.whiteSpace === 'nowrap') out.cortes.push([e.className.toString().slice(0, 40), e.textContent.trim().slice(0, 30)]);
    // tamanhos de fonte por papel
    if (e.children.length === 0 && e.textContent.trim() && !e.closest('svg')) {
      const fs = parseFloat(cs.fontSize), fw = cs.fontWeight;
      const papel = e.closest('h1,h2,h3,h4') ? (e.closest('h1,h2,h3,h4').tagName) : e.closest('button,.btn,a.btn') ? 'botão' : e.closest('label') ? 'rótulo' : e.closest('th') ? 'cabeçalho-tabela' : e.closest('td') ? 'célula' : e.closest('.chip,.badge,.tag') ? 'etiqueta' : 'texto';
      const k = papel + ' ' + fs + 'px/' + fw; out.fontes[k] = (out.fontes[k] || 0) + 1;
      if (fs < 11 && !e.closest('.sr,.sr-only')) out.pequenas.push([e.className.toString().slice(0, 30) || e.tagName, e.textContent.trim().slice(0, 20), fs]);
    }
  });
  document.querySelectorAll('#view svg text, #drawer svg text').forEach(t => { const r = vis(t); if (!r) return; const fs = parseFloat(getComputedStyle(t).fontSize); const k = 'gráfico ' + fs + 'px'; out.fontes[k] = (out.fontes[k] || 0) + 1; if (fs < 10) out.pequenas.push(['svg ' + (t.getAttribute('class') || ''), t.textContent.trim().slice(0, 20), fs]); });
  return out;
}'''
EXTREMO = r'''() => { const d = CA.S.data; let n = 0;
  const longo = 'Maria Aparecida dos Santos Albuquerque de Oliveira Fictícia';
  (d.clients || []).slice(0, 6).forEach(c => { c.Nome = longo + ' ' + (++n); });
  const mapa = {}; (d.clients || []).forEach(c => { mapa[c['ID Cliente']] = c.Nome; });
  ['services', 'financeEntries', 'schedules', 'deadlines', 'crm', 'recurringClients', 'recurringPayments', 'servicePayments'].forEach(k => (d[k] || []).forEach(r => {
    for (const f of ['Cliente', 'Cliente/Aluno', 'Nome']) if (r[f] && Object.values(mapa).length) { r[f] = longo + ' ' + (1 + (n++ % 6)); }
    for (const f of ['Serviço/Projeto', 'Descrição', 'Descrição / Etapa', 'Serviço']) if (typeof r[f] === 'string') r[f] = 'Trabalho de Conclusão de Curso completo com revisão ABNT, slides e ensaio da banca';
    for (const f of ['Valor', 'Valor Total', 'Valor Recebido', 'Valor Mensal', 'Valor Mensal Previsto', 'Saldo a Receber', 'Valor potencial']) if (r[f] != null && r[f] !== '') r[f] = 987654.32;
  }));
  CA.invalidate && CA.invalidate(); CA._M = null; CA.render(true); return n; }'''
res = collections.OrderedDict(); fontes = collections.Counter()
with sync_playwright() as p:
    b = p.chromium.launch(); erros = []
    for w, h, mob in ((390, 844, True), (768, 1024, True), (1024, 768, False), (1440, 900, False)):
        for tema in ('light', 'dark'):
            if tema == 'dark' and w in (768, 1024): continue
            c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob)
            c.add_init_script(f"localStorage.setItem('ca2_theme','{tema}')")
            pg = c.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)[:160]))
            pg.on('console', lambda m: m.type == 'error' and 'fetching the script' not in m.text and 'Failed to load resource' not in m.text and erros.append(m.text[:160]))  # ícones de sites fictícios da Central de Recursos não carregam no ambiente de teste
            pg.goto('http://127.0.0.1:8099/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
            pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden && document.getElementById('splash').hidden")
            pg.add_style_tag(content='.nt-alert{display:none!important}')
            if EXT: pg.evaluate(EXTREMO)
            rotas = pg.evaluate("CA.AREAS.flatMap(a=>a.subs.map(s=>a.id+'/'+s[0]))")
            for r in rotas:
                pg.evaluate(f"location.hash='#/{r}'"); pg.wait_for_timeout(650)
                # grupos recolhidos abertos: mede também as listas
                pg.evaluate("document.querySelectorAll('#view details').forEach(d => d.open = true)"); pg.wait_for_timeout(250)
                m = pg.evaluate(MEDE)
                for k, v in m['fontes'].items(): fontes[k] += v
                chave = f'{w}{tema[0]} {r}'
                ach = {k: m[k] for k in ('sobre', 'fora', 'hscroll', 'pequenas', 'cortes') if m[k]}
                if ach: res[chave] = ach
            # fichas e formulários (uma de cada)
            for rota, sel in (('clientes/lista', '[data-act="cli"]'), ('servicos/lista', '[data-act="sv"]')):
                pg.evaluate(f"location.hash='#/{rota}'"); pg.wait_for_timeout(500)
                el = pg.locator('#view ' + sel).first
                if el.count():
                    try:
                        el.click(timeout=1500); pg.wait_for_timeout(500)
                        m = pg.evaluate(MEDE); ach = {k: m[k] for k in ('sobre', 'fora', 'hscroll', 'pequenas', 'cortes') if m[k]}
                        if ach: res[f'{w}{tema[0]} ficha {rota}'] = ach
                        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
                    except Exception as e: pass
            pg.evaluate("document.getElementById('btnLaunch').click()"); pg.wait_for_timeout(400)
            m = pg.evaluate(MEDE); ach = {k: m[k] for k in ('sobre', 'fora', 'hscroll', 'pequenas', 'cortes') if m[k]}
            if ach: res[f'{w}{tema[0]} lançar'] = ach
            c.close()
    b.close()
tot = collections.Counter()
for k, v in res.items():
    for t, l in v.items(): tot[t] += len(l)
print('modo', 'EXTREMO' if EXT else 'normal', '| telas com achados:', len(res), '| totais:', dict(tot), '| erros JS:', erros[:3])
for k, v in list(res.items())[:400]:
    print(k, json.dumps(v, ensure_ascii=False)[:900])
if SAIDA: json.dump({'res': res, 'fontes': fontes, 'erros': erros}, open(SAIDA, 'w'), ensure_ascii=False, indent=1)
print('\nFONTES (papel tamanho/peso: quantidade):')
for k, v in sorted(fontes.items(), key=lambda x: (x[0].split()[0], float(x[0].split()[1].split('px')[0]))): print(' ', k, v)

graves = sum(tot[k] for k in ('sobre', 'fora', 'hscroll', 'cortes'))
print(f'auditoria_visual: {"OK" if not graves and not erros else "FALHOU"} ({graves} problemas de sobreposição/corte/transbordo, {len(erros)} erros JS)')
sys.exit(1 if graves or erros else 0)
