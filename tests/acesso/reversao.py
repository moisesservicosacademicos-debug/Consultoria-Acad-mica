"""Tela nova com o banco ainda sem o 2FA (ordem de publicação) e reversão completa. """
import json, os, subprocess, sys, urllib.request
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8098'; ruim = 0
def chk(n, c):
    global ruim; ruim += not c; print('ok   ' if c else 'FALHA', n)
def entra(nav, esperado):
    pg = nav.new_context().new_page(); pg.goto(B); pg.fill('#lgEmail', 'oficial@exemplo.dev'); pg.fill('#lgPass', 'senha-teste'); pg.click('#lgBtn')
    try: pg.wait_for_selector(esperado, timeout=8000); return True
    except Exception: return False
psql = lambda *a: subprocess.run(['psql', '-qAt', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'acesso_dev', *a], capture_output=True, text=True, env={**os.environ, 'PGPASSWORD': 'pg'})
with sync_playwright() as p:
    nav = p.chromium.launch()
    subprocess.run(['bash', 'tests/acesso/preparar.sh'], check=True, capture_output=True, env={**os.environ, 'SEM_2FA': '1'})
    base = psql('-c', 'select md5(data::text) from app_workspace').stdout
    chk('tela nova sem a migração: entra só com a senha', entra(nav, '#app:visible'))
    r = psql('--single-transaction', '-f', 'supabase/migrations/20261223090000_autenticacao_2fa.sql'); chk('migração aplica', r.returncode == 0)
    chk('com a migração: pede a ativação', entra(nav, '#mfaForm:visible'))
    psql('-c', 'update private.mfa_config set exigido=true')
    r = psql('--single-transaction', '-f', 'supabase/migrations/20261223090000_autenticacao_2fa.rollback.sql'); chk('reversão aplica', r.returncode == 0); print(r.stderr[:300])
    chk('depois da reversão: entra só com a senha', entra(nav, '#app:visible'))
    chk('nada do 2FA sobra no banco', psql('-c', "select count(*) from pg_proc where proname like 'mfa\\_%' and pronamespace='private'::regnamespace or proname like 'acesso\\_%'").stdout.strip() == '0')
    chk('dados do sistema intactos', psql('-c', 'select md5(data::text) from app_workspace').stdout == base)
    r = psql('--single-transaction', '-f', 'supabase/migrations/20261223090000_autenticacao_2fa.sql'); chk('dá para aplicar de novo', r.returncode == 0)
sys.exit(ruim > 0)
