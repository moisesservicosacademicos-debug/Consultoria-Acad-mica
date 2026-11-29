-- Reversão da Produtividade Operacional (v3.6.0). Remove gatilho, rotina e funções;
-- o esquema "produtividade" (registro histórico) é preservado de propósito. Para apagá-lo também,
-- desative antes os gatilhos de proteção e rode: drop schema produtividade cascade;
drop trigger if exists trg_produtividade_sincronizar on public.app_workspace;
select cron.unschedule('produtividade-diaria') where exists (select 1 from cron.job where jobname = 'produtividade-diaria');
drop function if exists public.produtividade_dados();
drop function if exists public.produtividade_salvar_config(jsonb, text);
drop function if exists public.produtividade_servico_dados();
drop function if exists public.produtividade_gravar_snapshots(jsonb);
