-- PENDENTE DE AUTORIZAÇÃO (não aplicada).
-- Prevenção: o histórico das rotinas automáticas (pg_cron) cresce ~100 linhas por dia sem limite.
--    Limpeza diária às 04:40 UTC (01:40 em Brasília), mantendo os últimos 30 dias.
select cron.schedule('limpeza-historico-rotinas', '40 4 * * *', $$ delete from cron.job_run_details where end_time < now() - interval '30 days' $$);
