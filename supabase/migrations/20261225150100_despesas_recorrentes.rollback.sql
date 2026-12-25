-- Desfaz 20261225150100_despesas_recorrentes.sql: desliga o agendamento e apaga a função.
-- Lançamentos já feitos são despesas comuns do financeiro e continuam na base (cada um pode ser desfeito pelo sistema).
select cron.unschedule('consultoria_despesas_recorrentes') where exists (select 1 from cron.job where jobname = 'consultoria_despesas_recorrentes');
drop function if exists private.lancar_despesas_recorrentes(date);
