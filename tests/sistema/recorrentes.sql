-- Rotina das despesas recorrentes (migração 20261225150100). Base local, dados fictícios, tudo desfeito no fim.
-- psql -v ON_ERROR_STOP=1 -d <base de teste vazia> -f tests/sistema/recorrentes.sql
begin;
create table public.app_workspace (id text primary key, data jsonb, revision bigint, updated_at timestamptz, content_hash text, updated_by_device text, last_mutation_id text, last_mutation_hash text);
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
create schema if not exists private; create schema cron;
create table cron.job (jobname text, schedule text, command text);
create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.job values (a,b,c); select 1::bigint $$;
create function cron.unschedule(a text) returns boolean language sql as $$ delete from cron.job where jobname=a; select true $$;
create function private.crm_norm(p text) returns text language sql immutable as $$ select btrim(regexp_replace(translate(lower(coalesce(p,'')),'áàâãäéèêëíìîïóòôõöúùûüçñ','aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+', ' ', 'g')) $$;
insert into public.app_workspace values ('nova_empresa_main', '{"meta":{},"financeEntries":[
  {"_uid":"m1","ID":7,"Data":"2026-12-10","Serviço":"Ferramenta A","Despesa/Custo":50,"Receita Recebida":0},
  {"_uid":"m2","ID":"FIN-0009","Data":"2027-01-05","Serviço":"Ferramenta A","Receita Recebida":80,"_linkDs":"servicePayments"}],
 "recurringExpenses":[
  {"_uid":"ra","nome":"Ferramenta A","valor":50,"dia":10,"inicio":"2027-01-10","situacao":"ativa","forma":"Pix","grupo":"Ferramentas e sistemas"},
  {"_uid":"rb","nome":"Férramenta  B","valor":"95.99","dia":31,"inicio":"2027-01-31","situacao":"ativa"},
  {"_uid":"rx","nome":"Quebrada","valor":"abc","dia":5,"inicio":"2027-01-01","situacao":"ativa"},
  {"_uid":"rs","nome":"Suspensa","valor":10,"dia":1,"inicio":"2027-01-01","situacao":"suspensa"}]}', 1, now(), '');
\i supabase/migrations/20261225150100_despesas_recorrentes.sql

create function pg_temp.r(d date) returns jsonb language sql as $$ select private.lancar_despesas_recorrentes(d) $$;
create function pg_temp.f(u text) returns jsonb language sql as $$ select x from public.app_workspace, jsonb_array_elements(data->'financeEntries') x where x->>'_uid'=u $$;
create function pg_temp.n() returns int language sql as $$ select jsonb_array_length(data->'financeEntries') from public.app_workspace $$;
create function pg_temp.rev() returns bigint language sql as $$ select revision from public.app_workspace $$;
create function pg_temp.set(p text[], v jsonb) returns void language sql as $$ update public.app_workspace set data = jsonb_set(data, p, v) $$;
create function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FALHA: %', t; end if; raise notice 'ok  %', t; end $$;

select pg_temp.ok((pg_temp.r('2026-12-31')->>'lancadas')::int = 0 and pg_temp.n() = 2 and pg_temp.rev() = 1, 'antes do início nada é lançado (dezembro manual não duplica) e a base não muda');
select pg_temp.ok((pg_temp.r('2027-01-09')->>'lancadas')::int = 0, 'véspera do vencimento: nada');
select pg_temp.ok((pg_temp.r('2027-01-10')->>'lancadas')::int = 1, 'no vencimento lança, mesmo com cadastro quebrado ao lado; recebimento com o mesmo nome não conta como despesa');
select pg_temp.ok(f->>'Data' = '2027-01-10' and (f->>'Despesa/Custo')::numeric = 50 and (f->>'Valor Líquido')::numeric = -50 and f->>'ID' = '8' and f->>'Mês' = 'Janeiro' and f->>'_autoRecorrente' = '1' and f->>'Status' <> 'Pago', 'registro completo, marcado como automático e não como pago') from pg_temp.f('financeEntries_rec_ra_202701') f;
select pg_temp.ok(pg_temp.rev() = 2, 'uma gravação, uma revisão');
select pg_temp.ok((pg_temp.r('2027-01-10')->>'lancadas')::int = 0 and pg_temp.rev() = 2, 'reprocessar não duplica nem mexe na revisão');
select pg_temp.ok((pg_temp.r('2027-01-10')->'erros'->0->>'recorrencia') = 'rx', 'cadastro com problema é informado');
select pg_temp.ok((pg_temp.r('2027-02-28')->>'lancadas')::int = 3 and pg_temp.f('financeEntries_rec_rb_202702')->>'Data' = '2027-02-28' and pg_temp.f('financeEntries_rec_rb_202701')->>'Data' = '2027-01-31', 'rotina parada: recupera os meses; dia 31 vira o último dia de fevereiro');
-- desfazer: o motor apaga o registro e guarda só o identificador
select pg_temp.set('{financeEntries}', (select jsonb_agg(x) from public.app_workspace, jsonb_array_elements(data->'financeEntries') x where x->>'_uid' <> 'financeEntries_rec_ra_202702'));
select pg_temp.set('{meta,deletedRecordsV496}', '{"financeEntries:financeEntries_rec_ra_202702":{"dataset":"financeEntries","uid":"financeEntries_rec_ra_202702"}}');
select pg_temp.ok((pg_temp.r('2027-03-09')->>'lancadas')::int = 0 and pg_temp.f('financeEntries_rec_ra_202702') is null, 'competência desfeita não volta');
select pg_temp.ok((pg_temp.r('2027-03-10')->>'lancadas')::int = 1, 'o mês seguinte ao desfeito é lançado normalmente');
-- lançamento manual do mesmo mês
select pg_temp.set('{financeEntries}', (select data->'financeEntries' from public.app_workspace) || '[{"_uid":"m3","ID":90,"Data":"2027-03-02","Serviço":"ferramenta b","Despesa/Custo":"99.9"}]');
select pg_temp.ok((pg_temp.r('2027-03-31')->>'lancadas')::int = 0, 'despesa manual com o mesmo nome no mês impede o lançamento (acentos, caixa e valor diferentes)');
-- suspender e reativar: o período suspenso não é cobrado depois
select pg_temp.set('{recurringExpenses,0,situacao}', '"suspensa"');
select pg_temp.ok((pg_temp.r('2027-04-20')->>'lancadas')::int = 0, 'suspensa não lança');
select pg_temp.set('{recurringExpenses,0,situacao}', '"ativa"'); select pg_temp.set('{recurringExpenses,0,retomada}', '"2027-05-15"');
select pg_temp.ok((pg_temp.r('2027-05-20')->'registros') = '["financeEntries_rec_rb_202704"]', 'reativada em 15/05: abril e maio da suspensa não são lançados');
select pg_temp.ok(pg_temp.r('2027-06-10')->'registros' ? 'financeEntries_rec_ra_202706', 'volta no vencimento seguinte');
-- edição de valor vale só daqui para frente
select pg_temp.set('{recurringExpenses,0,valor}', '60');
select pg_temp.ok((pg_temp.r('2027-07-10')->>'lancadas')::int >= 1 and (pg_temp.f('financeEntries_rec_ra_202707')->>'Despesa/Custo')::numeric = 60 and (pg_temp.f('financeEntries_rec_ra_202706')->>'Despesa/Custo')::numeric = 50, 'novo valor só nos próximos');
select pg_temp.set('{recurringExpenses,0,dia}', '5');
select pg_temp.ok(not (pg_temp.r('2027-07-20')->'registros' ? 'financeEntries_rec_ra_202707'), 'mudar o dia não repete o mês já lançado');
select pg_temp.set('{recurringExpenses,1,fim}', '"2027-08-15"');
select pg_temp.ok(not (pg_temp.r('2027-09-30')->'registros' ? 'financeEntries_rec_rb_202708'), 'data final respeitada');
select pg_temp.ok(not has_function_privilege('authenticated', 'private.lancar_despesas_recorrentes(date)', 'execute') and not has_function_privilege('anon', 'private.lancar_despesas_recorrentes(date)', 'execute'), 'nenhum usuário do site pode chamar a rotina');
select pg_temp.ok((select count(*) = 1 from cron.job where schedule = '7 3,9,15,21 * * *'), 'agendamento criado');
select pg_temp.ok((select count(*) = count(distinct x->>'_uid') from public.app_workspace, jsonb_array_elements(data->'financeEntries') x), 'nenhum identificador repetido');
\i supabase/migrations/20261225150100_despesas_recorrentes.rollback.sql
select pg_temp.ok(to_regprocedure('private.lancar_despesas_recorrentes(date)') is null and not exists (select 1 from cron.job), 'reversão remove função e agendamento');
rollback;
