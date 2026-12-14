"""Botão "Enviar teste" das notificações: cada resposta do servidor leva à ação e à mensagem certas.
O serviço de push (Google/Apple) e a função do servidor são simulados no navegador; nada sai do aparelho.

Cenários: chega normal; aparelho fora da base (grava de novo e repete); inscrição expirada no serviço de push
(cria inscrição nova e repete); serviço recusa sempre (mostra a causa, sem falar de internet); sem resposta do
servidor; sessão vencida; enviado mas não apareceu. Uso: ambiente de dev no ar; python3 tests/sistema/push_teste.py
"""
import sys
from playwright.sync_api import sync_playwright

DEV = 'http://127.0.0.1:8099'
res = []
def ok(c, nome): res.append((bool(c), nome)); print(('ok  ' if c else 'FALHA ') + nome)

FAKE_SW = r"""
(() => {
  const et = new EventTarget(); let n = 0;
  const mkSub = () => { const id = 'ep' + (++n); return { endpoint: 'https://fcm.googleapis.com/fcm/send/' + id, options: {}, toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'p', auth: 'a' } }; }, unsubscribe: async () => { if (window.__sub && window.__sub.endpoint === this.endpoint) window.__sub = null; window.__log.push('unsub'); return true; } }; };
  window.__log = []; window.__sub = mkSub();
  const reg = { active: {}, installing: null, waiting: null, scope: location.origin + '/', update() {},
    pushManager: { getSubscription: async () => window.__sub, subscribe: async () => { window.__sub = mkSub(); window.__log.push('sub:' + window.__sub.endpoint.slice(-3)); return window.__sub; } } };
  const sw = { controller: null, register: async () => reg, getRegistration: async () => reg, getRegistrations: async () => [reg], ready: Promise.resolve(reg),
    startMessages() {}, addEventListener: (...a) => et.addEventListener(...a), removeEventListener: (...a) => et.removeEventListener(...a),
    _msg(d) { const e = new MessageEvent('message', { data: d }); et.dispatchEvent(e); } };
  Object.defineProperty(navigator, 'serviceWorker', { get: () => sw, configurable: true });
  try { Object.defineProperty(Notification, 'permission', { get: () => 'granted', configurable: true }); } catch (e) {}
})();
"""

def preparar(pg, roteiro):
    # roteiro: lista de respostas da função, em ordem; cada uma: 'ok' | 'naoinscrito' | 'gone' | 'rede' | '401' | 'semchegar'
    pg.evaluate("""(rot) => {
      window.__rot = rot.slice(); window.__upserts = []; window.__invocacoes = 0;
      const sb = CA.api.sb || (CA.api.sb = {});
      sb.functions = { invoke: async (nome, o) => {
        window.__invocacoes++; const r = window.__rot.length > 1 ? window.__rot.shift() : window.__rot[0];
        window.__log.push('inv:' + r + ':' + o.body.endpoint.slice(-3));
        const http = (st, b) => ({ data: null, error: Object.assign(new Error('Edge Function returned a non-2xx status code'), { name: 'FunctionsHttpError', context: new Response(JSON.stringify(b), { status: st }) }) });
        if (r === 'rede') return { data: null, error: Object.assign(new Error('Failed to send a request to the Edge Function'), { name: 'FunctionsFetchError', context: {} }) };
        if (r === '401') return http(401, { error: 'sessão inválida' });
        if (r === 'naoinscrito') return http(404, { error: 'aparelho não inscrito' });
        if (r === 'gone') return { data: { ok: 0, fail: 1, gone: 1, erros: [{ code: 410, body: 'expired', host: 'fcm.googleapis.com' }] }, error: null };
        if (r === 'ok') setTimeout(() => navigator.serviceWorker._msg({ type: 'ca-push', tag: 'teste', title: 'teste' }), 300);
        return { data: { ok: 1, fail: 0, gone: 0, erros: [] }, error: null };
      } };
      const from0 = sb.from ? sb.from.bind(sb) : () => ({});
      sb.from = (t) => t !== 'push_subscriptions' ? from0(t) : ({ upsert: async (row) => { window.__upserts.push(row.endpoint.slice(-3)); return { error: null }; }, delete: () => ({ eq: async () => ({ error: null }) }) });
    }""", roteiro)

def testar(pg):
    pg.evaluate("document.querySelectorAll('.toast').forEach(t => t.remove())")
    pg.evaluate("CA.abrirNotificacoes()"); pg.wait_for_selector('#notifPanel [data-np="test"]')
    pg.click('#notifPanel [data-np="test"]')
    pg.wait_for_selector('#notifPanel [data-np="test"]:not([disabled])', timeout=60000)
    pg.wait_for_selector('.toast', timeout=5000)
    t = pg.inner_text('.toast'); err = pg.evaluate("document.querySelector('.toast').classList.contains('err')")
    return t, err

with sync_playwright() as p:
    n = p.chromium.launch()
    c = n.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    c.add_init_script(FAKE_SW)
    pg = c.new_page(); erros = []
    pg.on('pageerror', lambda e: erros.append(str(e)))
    pg.goto(DEV + '/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
    pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden"); pg.wait_for_timeout(800)
    pg.add_style_tag(content='.nt-alert{display:none!important}')
    pg.wait_for_function("CA.push && CA.push.sub")

    preparar(pg, ['ok']); t, e = testar(pg)
    ok(not e and 'recebido' in t, '1. aviso chega: "Aviso de teste recebido." (%s)' % t)

    preparar(pg, ['naoinscrito', 'ok']); t, e = testar(pg)
    up = pg.evaluate("window.__upserts")
    ok(not e and len(up) >= 1, '2. aparelho fora da base: grava a inscrição de novo, repete e funciona (%s)' % t)

    ep0 = pg.evaluate("window.__sub.endpoint")
    preparar(pg, ['gone', 'ok']); t, e = testar(pg)
    ep1 = pg.evaluate("window.__sub.endpoint")
    ok(not e and ep1 != ep0 and pg.evaluate("window.__upserts.length") >= 1, '3. inscrição expirada no serviço de push: cria inscrição nova, grava e funciona (%s)' % t)

    preparar(pg, ['gone']); t, e = testar(pg)
    ok(e and 'recusou este aparelho' in t and '410' in t and 'internet' not in t, '4. serviço recusa sempre: mostra a causa com o código, sem culpar a internet (%s)' % t)
    ok(pg.evaluate("window.__invocacoes") <= 3, '4b. no máximo 3 tentativas, sem laço (%d)' % pg.evaluate("window.__invocacoes"))

    pg.wait_for_function("CA.push.sub")
    preparar(pg, ['rede']); t, e = testar(pg)
    ok(e and 'servidor de avisos' in t and 'Confira a internet' not in t, '5. servidor não alcançado com o aparelho online: mensagem própria (%s)' % t)

    preparar(pg, ['401']); t, e = testar(pg)
    ok(e and 'sessão expirou' in t, '6. sessão vencida: pede para entrar de novo (%s)' % t)

    preparar(pg, ['semchegar']); t, e = testar(pg)
    ok(e and 'não apareceu' in t and pg.evaluate("window.__invocacoes") == 2, '7. enviado mas não apareceu: refaz a inscrição uma vez e explica onde conferir (%s)' % t)

    # o navegador troca a inscrição sozinho: o aplicativo grava a nova
    pg.evaluate("window.__upserts = []; window.__sub = Object.assign({}, window.__sub, { endpoint: 'https://fcm.googleapis.com/fcm/send/novaZ' }); navigator.serviceWorker._msg({ type: 'ca-pushsub' })")
    pg.wait_for_timeout(800)
    ok(pg.evaluate("window.__upserts").count('vaZ') >= 1, '8. inscrição trocada pelo navegador: a nova é gravada sozinha')
    ok(not erros, 'sem erros de JavaScript' + (': ' + '; '.join(erros[:2]) if erros else ''))
    n.close()

f = [r for r in res if not r[0]]
print('\n%d de %d verificações passaram.' % (len(res) - len(f), len(res)))
sys.exit(1 if f else 0)
