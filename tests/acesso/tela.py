"""Login em dois fatores, recuperação e inatividade pela tela, com a biblioteca real do Supabase. Roda preparar.sh a cada cenário."""
import json, subprocess, sys, urllib.request, numpy as np, cv2, zxingcpp
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8098'; ok = bad = 0; OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/prints'
subprocess.run(['mkdir', '-p', OUT])
def g(p, b=None):
    r = urllib.request.Request(B + p, data=None if b is None else json.dumps(b).encode(), headers={'content-type': 'application/json'}); return json.loads(urllib.request.urlopen(r).read())
sql = lambda s: g('/__sql', {'sql': s})
preparar = lambda: subprocess.run(['bash', 'tests/acesso/preparar.sh'], check=True, capture_output=True)
def passar_minuto(): sql("update auth.users set reauthentication_sent_at = reauthentication_sent_at - interval '61 seconds'")
AXE = open('/tmp/lint/node_modules/axe-core/axe.min.js').read()
with sync_playwright() as pw:
    nav = pw.chromium.launch()
    for larg, alt, tema in ((412, 915, 'light'), (1440, 900, 'dark'), (360, 640, 'dark'), (1366, 768, 'light')):
        preparar(); tag = f'[{larg}/{tema}]'
        def chk(n, c, d=''):
            global ok, bad
            if c: ok += 1
            else: bad += 1
            print(('ok   ' if c else 'FALHA'), tag, n, '' if c else d)
        def novo(rel=False):
            ctx = nav.new_context(viewport={'width': larg, 'height': alt}, has_touch=larg < 500, bypass_csp=False)
            ctx.add_init_script(f"try{{localStorage.setItem('ca2_theme','{tema}')}}catch(e){{}}")
            pg = ctx.new_page(); pg.erros = []
            pg.on('pageerror', lambda e: pg.erros.append(str(e))); pg.on('console', lambda m: pg.erros.append(m.text) if 'Content Security' in m.text else None)
            if rel: pg.clock.install()
            pg.goto(B); return pg
        def senha(pg, s='senha-teste'):
            pg.wait_for_selector('#loginForm:visible'); pg.fill('#lgEmail', 'oficial@exemplo.dev'); pg.fill('#lgPass', s); pg.click('#lgBtn')
        titulo = lambda pg, t: pg.wait_for_function('t => { const h = document.getElementById("mfaT"); return h && h.textContent === t }', arg=t, timeout=8000)
        dentro = lambda pg: pg.wait_for_selector('#app:visible', timeout=9000)
        erro = lambda pg: (pg.wait_for_selector('#mfaErr:visible'), pg.inner_text('#mfaErr'))[1]
        def cabe(pg, n):
            r = pg.evaluate('() => { const c = document.getElementById("mfaForm"), b = document.getElementById("mfaBtn").getBoundingClientRect(); return [document.documentElement.scrollWidth - innerWidth, c.scrollWidth - c.clientWidth, Math.min(...[...c.querySelectorAll("button,a")].map(x => x.getBoundingClientRect().height))] }')
            chk(n + ': sem corte lateral e alvos de toque ≥ 40 px', r[0] <= 0 and r[1] <= 0 and r[2] >= 40, r)
        def axe(pg, n):
            pg.wait_for_timeout(900); pg.evaluate(AXE)
            v = pg.evaluate("async () => (await axe.run('#mfaForm')).violations.map(x => x.id + ': ' + x.nodes.map(n => n.target + ' ' + (n.any[0] ? n.any[0].message : '')).join(' | '))"); chk(n + ': acessibilidade', not v, v)

        pg = novo(); senha(pg, 'errada-123'); pg.wait_for_selector('#lgErr:visible'); chk('senha errada', 'incorretos' in pg.inner_text('#lgErr'))
        senha(pg); titulo(pg, 'Ativar a verificação em duas etapas')
        chk('base não é carregada antes do segundo fator', pg.evaluate('CA.S.data === null')); cabe(pg, 'convite'); axe(pg, 'convite'); pg.screenshot(path=f'{OUT}/mfa_convite_{larg}.png')
        g('/__modo?falha=smtp'); pg.click('#mfaBtn'); chk('e-mail fora do ar: avisa e não trava', 'não pôde ser enviado' in erro(pg)); g('/__modo?falha=limite'); pg.click('#mfaBtn'); pg.wait_for_function("() => document.getElementById('mfaErr').textContent.includes('limita')"); chk('limite do serviço de e-mail explicado', True); g('/__modo?falha=')
        pg.click('[data-mfa=depois]'); dentro(pg); chk('antes da 1ª ativação dá para adiar (e-mail falhou, ninguém fica preso)', True)
        pg.evaluate('CA.sairDaConta()'); sql("delete from private.mfa_evento"); senha(pg); titulo(pg, 'Ativar a verificação em duas etapas')
        pg.click('#mfaBtn'); titulo(pg, 'Código do e-mail'); cabe(pg, 'e-mail'); axe(pg, 'e-mail'); pg.screenshot(path=f'{OUT}/mfa_email_{larg}.png')
        chk('reenvio espera 60 s', pg.is_disabled('[data-mfa=reenviar]'))
        pg.fill('#mfaCod', '11111111'); pg.click('#mfaBtn'); chk('código do e-mail errado', 'Restam 4' in erro(pg))
        pg.fill('#mfaCod', ''); pg.type('#mfaCod', ' '.join(g('/__caixa')[-1]['codigo'])); pg.click('#mfaBtn'); titulo(pg, 'Leia o QR Code'); pg.wait_for_timeout(900)
        cabe(pg, 'QR'); axe(pg, 'QR'); pg.screenshot(path=f'{OUT}/mfa_qr_{larg}.png', full_page=True)
        img = cv2.imdecode(np.frombuffer(pg.locator('.mfa-qr').screenshot(scale='device'), np.uint8), 1)
        lido = zxingcpp.read_barcodes(cv2.copyMakeBorder(img, 9, 9, 9, 9, cv2.BORDER_CONSTANT, value=(255, 255, 255))); uri = lido[0].text if lido else ''
        # como a câmera vê: menor, borrado e girado
        foto = cv2.GaussianBlur(cv2.warpAffine(cv2.resize(img, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC), cv2.getRotationMatrix2D((255, 255), 7, .85), (510, 510), borderValue=(255, 255, 255)), (5, 5), 1)
        chk('QR Code lido também torto e borrado, como numa foto', any(x.text == uri for x in zxingcpp.read_barcodes(foto))); qs = parse_qs(urlparse(uri).query); seg = pg.inner_text('#mfaChave').replace(' ', '')
        chk('QR Code da tela é lido e traz a mesma chave', qs.get('secret') == [seg] and qs.get('issuer') == ['Consultoria Acadêmica'], uri)
        chk('atalho para quem está no próprio celular', pg.get_attribute('a.mfa-sec', 'href').startswith('otpauth://totp/'))
        cod = lambda d=0: g(f'/__totp?s={seg}&d={d}')
        pg.fill('#mfaCod', '000000' if cod() != '000000' else '000001'); chk('código do app errado', 'Código incorreto' in erro(pg))
        pg.fill('#mfaCod', cod()); dentro(pg); chk('ativou e entrou', sql('select exigido from private.mfa_config')[0]['exigido'])
        pg.wait_for_function('() => document.getElementById("login").hidden || document.getElementById("login").classList.contains("revela")', timeout=9000) # some antes de o sistema ser revelado
        chk('chave e QR somem da página', pg.evaluate("document.getElementById('mfaForm').innerHTML") == '' and seg not in pg.content())
        pg.reload(); dentro(pg); chk('recarregar não pede código de novo', True)
        p2 = pg.context.new_page(); p2.goto(B); dentro(p2); chk('outra aba da mesma sessão entra direto', True); p2.close()

        pg.evaluate('CA.sairDaConta()'); senha(pg); titulo(pg, 'Código de verificação'); chk('sem opção de pular', pg.locator('[data-mfa=depois]').count() == 0)
        cabe(pg, 'código'); axe(pg, 'código'); pg.screenshot(path=f'{OUT}/mfa_codigo_{larg}.png')
        pg.reload(); titulo(pg, 'Código de verificação'); chk('recarregar não pula o segundo fator', pg.evaluate('CA.S.data === null'))
        pg.evaluate("try{sessionStorage.setItem('ca2_mfa', JSON.parse(atob(JSON.parse(localStorage.getItem('ca2_auth')).access_token.split('.')[1])).session_id)}catch(e){}"); pg.reload(); titulo(pg, 'Código de verificação')
        chk('mexer no navegador não libera', pg.evaluate("CA.api.pull(null).then(()=>'abriu', ()=>'negado')") == 'negado')
        pg.reload(); titulo(pg, 'Código de verificação'); pg.click('[data-mfa=sair]'); pg.wait_for_selector('#loginForm:visible'); chk('voltar ao login', True)
        senha(pg); titulo(pg, 'Código de verificação'); pg.type('#mfaCod', cod()); dentro(pg); chk('senha + código entra', True)

        velho = pg; n = novo(); passar_minuto(); sql('delete from private.mfa_evento'); senha(n); titulo(n, 'Código de verificação'); n.click('[data-mfa=perdi]'); titulo(n, 'Recuperar o acesso'); cabe(n, 'recuperar'); n.screenshot(path=f'{OUT}/mfa_recuperar_{larg}.png')
        n.click('#mfaBtn'); titulo(n, 'Código do e-mail'); n.fill('#mfaCod', g('/__caixa')[-1]['codigo']); n.click('#mfaBtn'); titulo(n, 'Leia o QR Code')
        n.reload(); titulo(n, 'Leia o QR Code'); chk('recarregar no meio da recuperação continua de onde parou', True)
        novo_seg = n.inner_text('#mfaChave').replace(' ', ''); n.fill('#mfaCod', g('/__totp?s=' + novo_seg)); dentro(n); chk('recuperou com novo autenticador', novo_seg != seg)
        velho.evaluate('CA.pull(true).catch(()=>{})'); velho.wait_for_selector('#login:visible', timeout=9000); chk('aparelho perdido foi desconectado', True)
        chk('sem erro de JavaScript nem de CSP', not velho.erros and not n.erros, velho.erros + n.erros)

        # dois aparelhos na tela do código: confirmar em um encerra o login incompleto do outro (regra do Supabase)
        x = novo(); senha(x); titulo(x, 'Código de verificação'); y = novo(); senha(y); titulo(y, 'Código de verificação')
        z = lambda: g('/__totp?s=' + novo_seg)
        y.fill('#mfaCod', z()); dentro(y)  # envia sozinho no sexto dígito
        x.fill('#mfaCod', z()); x.wait_for_selector('#login:visible', timeout=9000); x.wait_for_selector('#lgErr:visible', timeout=3000)
        chk('aparelho que ficou esperando volta ao login com explicação', 'outro aparelho' in x.inner_text('#lgErr'), x.inner_text('#lgErr'))
        chk('e o e-mail continua preenchido', x.input_value('#lgEmail') == 'oficial@exemplo.dev', x.input_value('#lgEmail'))
        senha(x); titulo(x, 'Código de verificação'); chk('e consegue recomeçar', True); chk('o outro aparelho segue dentro', y.is_visible('#app')); x.context.close(); y.context.close()

        # inatividade com relógio controlado
        seg = novo_seg; i = novo(True); senha(i); titulo(i, 'Código de verificação'); i.fill('#mfaCod', cod()); dentro(i); r0 = g('/__modo')['renovacoes']
        chk('padrão é 2 horas', i.evaluate('CA.idle.minutos()') == 120)
        def andar(m):
            for _ in range(m // 5): i.clock.run_for(5 * 60000)
            i.wait_for_timeout(150)
        visivel = lambda: i.is_visible('#app')
        andar(115); chk('115 min parado: segue aberto', visivel())
        i.keyboard.press('Shift'); andar(115); chk('uma tecla reinicia a contagem', visivel())
        i.mouse.click(5, alt - 5); andar(115); chk('um clique reinicia a contagem', visivel())
        i.evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'a'})); document.body.click(); CA.pull(true)"); i.clock.run_for(4 * 60000 + 30000); i.wait_for_timeout(200)
        chk('aviso no último minuto', i.is_visible('#idleWarn')); i.clock.run_for(40000); i.wait_for_selector('#login:visible', timeout=5000)
        chk('2 h sem uso encerra; atualização automática e evento de código não contaram', '2 horas' in i.inner_text('#lgErr') and i.evaluate('CA.S.data === null'), i.inner_text('#lgErr'))
        chk('acesso guardado foi apagado', not i.evaluate("localStorage.getItem('ca2_auth')"))
        senha(i); titulo(i, 'Código de verificação'); chk('depois da inatividade pede os dois fatores', True)
        i.context.close(); n.context.close(); velho.context.close()
    nav.close()
print(f'tela: {ok}/{ok + bad}'); sys.exit(bad > 0)
