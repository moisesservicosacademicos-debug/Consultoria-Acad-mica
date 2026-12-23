"""Sequência da abertura (v4.34.0, livro animado). Registra o estado da abertura em TODOS os quadros desde o primeiro
e confere: a página nasce só com o monograma (igual à tela do Android); a cena nunca aparece no
caminho do login ou com movimento reduzido; quando aparece, roda inteira e sai com o livro aberto e o texto completo;
nada pisca. Cenários: abertura a frio, recarga, reabertura do app, base rápida/lenta, login digitado, sem rede.
Uso: servidor de testes ligado (porta 8099); python3 tests/sistema/abertura.py"""
import sys
from playwright.sync_api import sync_playwright
URL = 'http://127.0.0.1:8099/'
ok = falhas = 0
def chk(nome, cond, extra=''):
    global ok, falhas
    if cond: ok += 1
    else: falhas += 1; print('FALHOU:', nome, extra)

# registro por quadro + atraso artificial nas chamadas à base (fetch fora dos arquivos estáticos)
INIT = r'''(() => {
  const f0 = window.fetch;
  window.fetch = function (u, o) {
    const atraso = +(sessionStorage.getItem('teste_atraso') || 0), semRede = sessionStorage.getItem('teste_semrede') === '1';
    const url = String(u && u.url || u);
    const estat = /\.(js|css|html|webp|png|svg|woff2?|webmanifest|ico)(\?|$)/.test(url) || url.endsWith('/');
    if (estat) return f0.apply(this, arguments);
    if (semRede) return new Promise((_, rej) => setTimeout(() => rej(new TypeError('Failed to fetch')), 30));
    return new Promise(r => setTimeout(r, atraso)).then(() => f0(u, o));
  };
  window.__q = [];
  const passo = () => {
    const s = document.getElementById('splash');
    if (s && document.getElementById('app') && document.getElementById('login')) {
      const cn = s.querySelector('.sp-cn'), m = s.querySelector('.sp-m');
      const visCena = cn && getComputedStyle(cn.parentNode).visibility === 'visible' && getComputedStyle(cn.parentNode).display !== 'none' ? +getComputedStyle(cn).opacity : 0;
      const mo = m ? +getComputedStyle(m).opacity : 0;
      // na saída: lê o desenho e confere monograma na página esquerda e fim da última linha
      let fim = null;
      if (s.classList.contains('sai') && !window.__lido) { window.__lido = 1; const cv = cn && cn.querySelector('canvas');
        if (cv && s.classList.contains('cena')) { const e = cv.width / 290, x = document.createElement('canvas'); x.width = cv.width; x.height = cv.height; const g = x.getContext('2d'); g.drawImage(cv, 0, 0);
          const p = (u, v) => Array.from(g.getImageData(Math.round((u + 24) * e), Math.round((v + 50) * e), 1, 1).data), l = p(140, 100.5), f = p(158, 100.5), pg_ = p(60, 120);
          const azul = k => k[0] > 120 && k[0] < 165 && k[2] > 170; fim = azul(l) && azul(f) && pg_[0] > 235; } }
      __q.push({ t: performance.now(), oculto: s.hidden, sai: s.classList.contains('sai'), cena: s.classList.contains('cena'), visCena, fim,
        mw: m ? m.getBoundingClientRect().width : 0, mo,
        app: !document.getElementById('app').hidden, login: !document.getElementById('login').hidden });
    }
    requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
})();'''

def analisar(q):
    """inícios e fins da cena visível, e se ela piscou (apareceu e sumiu antes de uma passada)"""
    vis = [x for x in q if x['visCena'] > .02 and not x['oculto']]
    if not vis: return {'cena': False}
    t_ini = vis[0]['t']; ativos = [x for x in q if x['cena']]
    fim = max(x['t'] for x in vis)
    sai = [x for x in q if x['sai']]
    t_sai = sai[0]['t'] if sai else None
    lp_sai = any(x['fim'] for x in sai)
    return {'cena': True, 'dur': (t_sai or fim) - t_ini, 'lpSai': lp_sai, 't_ini': t_ini}

def completo(v): return v is True

with sync_playwright() as p:
    b = p.chromium.launch()
    erros = []
    def ctx(w=390, h=844, mob=True, red=False, app=True):
        c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob, reduced_motion='reduce' if red else 'no-preference')
        if app: c.add_init_script("new MutationObserver((m, o) => { if (document.documentElement) { document.documentElement.classList.add('app'); o.disconnect(); } }).observe(document, { childList: true })")
        c.add_init_script(INIT); return c
    def pagina(c):
        pg = c.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); return pg
    def logar(pg):
        pg.goto(URL); pg.wait_for_function("!document.getElementById('login').hidden", timeout=20000)
        pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
        pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden && document.getElementById('splash').hidden", timeout=20000)
    def ate_fim(pg, alvo):
        pg.wait_for_function(f"document.getElementById('splash').hidden && !document.getElementById('{alvo}').hidden", timeout=30000)
        pg.wait_for_timeout(200)
        return pg.evaluate('__q')

    # 1) abertura a frio sem sessão: só monograma, nunca a cena, segue para o login
    for w, h, mob, nome in ((390, 844, True, 'celular'), (768, 1024, True, 'tablet'), (1440, 900, False, 'computador')):
        c = ctx(w, h, mob, app=mob); pg = pagina(c); pg.goto(URL); q = ate_fim(pg, 'login')
        r = analisar(q)
        chk(f'{nome} sem sessão: cena nunca aparece', not r['cena'], str(r))
        chk(f'{nome} sem sessão: primeiro quadro só com o monograma grande', q and q[0]['mw'] >= 90, str(q[:1]))
        c.close()

    # 2) com sessão: recarga com base rápida, média e lenta; reabertura (nova aba); login digitado
    c = ctx(); pg = pagina(c); logar(pg)
    GRANDE = pg.evaluate("document.documentElement.classList.contains('app') ? 140 : 90")
    print('html:', pg.evaluate("document.documentElement.className"))
    for atraso in (0, 400, 1500, 5000):
        pg.evaluate(f"sessionStorage.setItem('teste_atraso','{atraso}')")
        pg.reload(); q = ate_fim(pg, 'app'); r = analisar(q)
        primeiro = q[0] if q else {}
        chk(f'recarga atraso {atraso}: primeiro quadro só monograma grande', primeiro.get('mw', 0) >= GRANDE and primeiro.get('visCena', 1) == 0, str(primeiro))
        chk(f'recarga atraso {atraso}: monograma aceso desde o primeiro quadro (continua a tela do Android)', primeiro.get('mo', 0) > .99, str(primeiro.get('mo')))
        if r['cena']:
            chk(f'recarga atraso {atraso}: cena roda uma passada inteira (≥ 4,2 s)', r['dur'] >= 4200, '%.0f ms' % r['dur'])
            chk(f'recarga atraso {atraso}: sai com o livro aberto e o texto completo', completo(r['lpSai']), r['lpSai'])
            chk(f'recarga atraso {atraso}: cena começa depois da tela do Android (≥ 280 ms)', r['t_ini'] >= 280, '%.0f' % r['t_ini'])
        else:
            chk(f'recarga atraso {atraso}: base pronta antes da cena, sem cena', atraso < 300, 'base lenta sem cena')
        # nenhuma piscada: depois que a cena fica visível, ela não some e volta
        vis = [x['visCena'] > .02 for x in q if not x['sai'] and not x['oculto']]
        trocas = sum(1 for a_, b_ in zip(vis, vis[1:]) if a_ != b_)
        chk(f'recarga atraso {atraso}: sem piscadas', trocas <= 1, str(trocas))
        if atraso >= 1500: chk(f'recarga atraso {atraso}: cena mostrada', r['cena'])
    # reabertura do app: outra aba com a sessão salva
    pg.evaluate("sessionStorage.setItem('teste_atraso','800')")
    pg2 = pagina(c); pg2.add_init_script("sessionStorage.setItem('teste_atraso','800')"); pg2.goto(URL); q = ate_fim(pg2, 'app'); r = analisar(q)
    chk('reabertura: cena com passada inteira', r['cena'] and r['dur'] >= 4200 and completo(r['lpSai']), str(r))
    pg2.close()
    # login digitado: abertura cobre o carregamento sem piscar
    pg.evaluate("CA.api.signOut()"); pg.evaluate("sessionStorage.setItem('teste_atraso','600')"); pg.reload()
    pg.wait_for_function("!document.getElementById('login').hidden && document.getElementById('splash').hidden", timeout=20000)
    pg.evaluate("__q.length = 0; window.__lido = 0")
    pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn'); q = ate_fim(pg, 'app'); r = analisar(q)
    chk('login digitado: cena com passada inteira e texto completo', r['cena'] and r['dur'] >= 4200 and completo(r['lpSai']), str(r))
    # sem rede com sessão: vai para o aviso, sem cena pela metade
    pg.evaluate("sessionStorage.setItem('teste_semrede','1')"); pg.reload(); q = ate_fim(pg, 'login'); r = analisar(q)
    msg = pg.evaluate("document.getElementById('login').textContent")
    chk('sem rede: avisa a falta de conexão', 'conexão' in msg.lower(), msg[:120])
    chk('sem rede: cena não aparece pela metade', (not r['cena']) or (r['dur'] >= 4200 and completo(r['lpSai'])), str(r))
    # tentativas automáticas de reconexão não abrem a abertura
    pg.evaluate("__q.length = 0; window.__lido = 0"); pg.wait_for_timeout(5000)
    q = pg.evaluate('__q'); chk('reconexão em segundo plano não reabre a abertura', not any(not x['oculto'] for x in q), str(sum(1 for x in q if not x['oculto'])))
    pg.evaluate("sessionStorage.removeItem('teste_semrede')")
    c.close()

    # 3) computador e tablet com sessão: a mesma cena; movimento reduzido: nunca; sem Worker gráfico: o mesmo desenho na página
    for nome, kw, sem in (('computador', dict(w=1440, h=900, mob=False, app=False), ''), ('tablet', dict(w=768, h=1024), ''), ('sem worker', dict(), 'delete HTMLCanvasElement.prototype.transferControlToOffscreen'), ('worker falha', dict(), 'window.Worker = function () { throw new Error("x") }')):
        c = ctx(**kw); sem and c.add_init_script(sem); pg = pagina(c); logar(pg); pg.evaluate("sessionStorage.setItem('teste_atraso','1500')")
        pg.reload(); q = ate_fim(pg, 'app'); r = analisar(q); chk(f'{nome}: cena inteira', r['cena'] and r['dur'] >= 4200 and completo(r['lpSai']), str(r)); c.close()
    # motor indisponível: entra direto, sem cena e sem travar
    c = ctx(); pg = pagina(c); logar(pg); c.route('**/abertura-livro.js*', lambda r_: r_.abort()); pg.evaluate("sessionStorage.setItem('teste_atraso','1500')")
    pg.reload(); q = ate_fim(pg, 'app'); chk('motor indisponível: entra sem cena', not analisar(q)['cena']); c.close()
    for nome, kw in (('reduzido', dict(red=True)),):
        c = ctx(**kw); pg = pagina(c); logar(pg); pg.evaluate("sessionStorage.setItem('teste_atraso','1500')")
        pg.reload(); q = ate_fim(pg, 'app'); r = analisar(q)
        chk(f'{nome}: sem cena', not r['cena'], str(r))
        c.close()
    chk('sem erros de JavaScript', not erros, str(erros[:3]))
    b.close()
print(f'abertura: {ok}/{ok + falhas}')
sys.exit(1 if falhas else 0)
