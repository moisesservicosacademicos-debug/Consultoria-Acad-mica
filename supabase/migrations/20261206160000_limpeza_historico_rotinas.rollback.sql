select cron.unschedule('limpeza-historico-rotinas') where exists (select 1 from cron.job where jobname = 'limpeza-historico-rotinas');
