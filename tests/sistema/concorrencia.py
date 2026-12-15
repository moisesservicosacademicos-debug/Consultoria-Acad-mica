"""Dois aparelhos gravando ao mesmo tempo (mesma conta, celular e computador): cada um grava 12 registros
fictícios de agendamento em paralelo com o outro, e os dois também alteram o MESMO registro.
Confere que nenhuma gravação se perde, que os dois aparelhos terminam com a mesma base e a mesma
revisão, e que não há erro na tela. Uso: servidor de testes ligado (porta 8099)."""
import sys, time
from playwright.sync_api import sync_playwright
ok = falhas = 0
def chk(nome, cond, extra=''):
    global ok, falhas
    if cond: ok += 1
    else: falhas += 1
    print(('ok   ' if cond else 'FALHA ') + nome, extra)
TRABALHO = r'''([tag, inicio]) => { window.__fim = null; window.__erros = [];
  const esperar = Math.max(0, inicio - Date.now());
  setTimeout(async () => {
    try {
      for (let i = 0; i < 12; i++) {
        const uid = 'teste-conc-' + tag + '-' + i;
        await CA.fresh();
        await CA.commit([{ type: 'upsert', dataset: 'schedules', uid, record: { _uid: uid, ID: 'TC-' + tag + i, 'Cliente/Aluno': 'Aluno Fictício ' + tag, 'Descrição': 'concorrência ' + i, 'Data agendada': '2026-12-20', Status: 'Aberto' } }], 'teste');
        if (i === 5) { await CA.fresh(); await CA.commit([{ type: 'upsert', dataset: 'schedules', uid: 'teste-conc-mesmo', record: { _uid: 'teste-conc-mesmo', ID: 'TC-M', 'Cliente/Aluno': 'Aluno Fictício', 'Descrição': 'editado por ' + tag, 'Data agendada': '2026-12-21', Status: 'Aberto' } }], 'teste'); }
      }
    } catch (e) { __erros.push(String(e && e.message || e)); }
    window.__fim = Date.now();
  }, esperar);
  return esperar; }'''
with sync_playwright() as p:
    b = p.chromium.launch(); pgs = []; erros = []
    for nome, kw in (('computador', dict(viewport={'width': 1440, 'height': 900})), ('celular', dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True))):
        c = b.new_context(**kw); pg = c.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.goto('http://127.0.0.1:8099/'); pg.fill('#lgEmail', 't@e.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
        pg.wait_for_function("window.CA && CA.S.data && !document.getElementById('app').hidden && document.getElementById('splash').hidden", timeout=20000)
        pgs.append((nome, pg))
    inicio = int(time.time() * 1000) + 1500
    for nome, pg in pgs: pg.evaluate(TRABALHO, [nome[:3], inicio])
    for nome, pg in pgs: pg.wait_for_function("window.__fim", timeout=120000)
    for nome, pg in pgs:
        e = pg.evaluate("__erros"); chk(f'{nome}: todas as gravações confirmadas pelo banco', not e, str(e[:2]))
    for nome, pg in pgs: pg.evaluate("CA.fresh()")
    estados = [pg.evaluate("[CA.S.revision, CA.S.data.schedules.filter(x => /^teste-conc-/.test(x._uid)).map(x => x._uid).sort()]") for _, pg in pgs]
    servidor = pgs[0][1].evaluate("fetch('/__teste/sql',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({sql:\"select revision, (select count(*) from jsonb_array_elements(data->'schedules') e where e->>'_uid' like 'teste-conc-%') n from public.app_workspace where id='nova_empresa_main'\"})}).then(r=>r.json())")
    n_serv = int(servidor['rows'][0]['n'])
    chk('nenhuma gravação perdida no banco (24 + 1 registros)', n_serv == 25, str(n_serv))
    chk('os dois aparelhos terminam com a mesma base', estados[0][1] == estados[1][1] and len(estados[0][1]) == 25, f'{len(estados[0][1])} / {len(estados[1][1])}')
    chk('os dois aparelhos terminam na mesma revisão do banco', estados[0][0] == estados[1][0] == int(servidor['rows'][0]['revision']), f'{estados[0][0]} {estados[1][0]} {servidor["rows"][0]["revision"]}')
    mesmo = [pg.evaluate("(CA.S.data.schedules.find(x => x._uid === 'teste-conc-mesmo') || {})['Descrição']") for _, pg in pgs]
    chk('registro editado pelos dois: mesma versão final nos dois aparelhos', mesmo[0] == mesmo[1] and mesmo[0], str(mesmo))
    # o outro aparelho recebe as mudanças sozinho (conferência periódica), sem recarregar
    pgs[0][1].evaluate("CA.fresh().then(() => CA.commit([{ type: 'upsert', dataset: 'schedules', uid: 'teste-conc-aviso', record: { _uid: 'teste-conc-aviso', ID: 'TC-A', 'Cliente/Aluno': 'Aluno Fictício', 'Descrição': 'chega no outro', 'Data agendada': '2026-12-22', Status: 'Aberto' } }], 'teste'))")
    pgs[1][1].wait_for_timeout(500); pgs[1][1].evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    try:
        pgs[1][1].wait_for_function("CA.S.data.schedules.some(x => x._uid === 'teste-conc-aviso')", timeout=40000); chk('o outro aparelho recebe a mudança sem recarregar', True)
    except Exception: chk('o outro aparelho recebe a mudança sem recarregar', False)
    chk('sem erros de JavaScript', not erros, str(erros[:2]))
    b.close()
print(f'concorrencia: {ok}/{ok + falhas}')
sys.exit(1 if falhas else 0)
