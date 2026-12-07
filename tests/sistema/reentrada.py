"""Regressão: sair e entrar de novo não pode deixar o aviso de atraso vazio (só a borda, a "linha" na tela).
Uso: ambiente de dev no ar e  python3 tests/sistema/reentrada.py out"""
import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch()
    for w,h in [(390,844),(1536,864)]:
        c=b.new_context(viewport={'width':w,'height':h}); pg=c.new_page()
        def entrar():
            pg.fill('#lgEmail','a@b.c'); pg.fill('#lgPass','senha-teste'); pg.click('#lgBtn'); pg.wait_for_function("CA.S.data && !document.getElementById('app').hidden"); pg.wait_for_timeout(1800)
        st=lambda: pg.evaluate("(()=>{const a=document.getElementById('notifAlert');const r=a.getBoundingClientRect();return {oculto:a.hidden, altura:Math.round(r.height), filhos:a.children.length}})()")
        pg.goto('http://127.0.0.1:8099/'); entrar(); s1=st()
        pg.click('#btnMenu'); pg.click('[data-m="'+sys.argv[1]+'"]'); pg.wait_for_selector('#loginForm', state='visible'); entrar(); s2=st()
        print(w, '1ª entrada', s1, '| 2ª entrada', s2, '| caixa vazia visível:', (not s2['oculto']) and s2['filhos']==0)
        c.close()
