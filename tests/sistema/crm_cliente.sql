-- Integração CRM → clientes (migração 20261222230000). Base local, dados fictícios, tudo desfeito no fim.
-- psql -v ON_ERROR_STOP=1 -d <base de teste vazia> -f tests/sistema/crm_cliente.sql
begin;
create table public.app_workspace (id text primary key, data jsonb, revision bigint, updated_at timestamptz, content_hash text);
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
insert into public.app_workspace values ('nova_empresa_main', '{
 "clients":[
  {"_uid":"c1","ID Cliente":"CR-001","Nome":"Ana Teste","WhatsApp":"(11) 9 1111-1111","Tipo":"Cliente recorrente","_clientKey":"ana teste|11911111111"},
  {"_uid":"c2","ID Cliente":"CL-002","Nome":"Bia Teste","WhatsApp":"","Tipo":"Contato comercial"},
  {"_uid":"c3","ID Cliente":"CR-003","Nome":"Caio","WhatsApp":"(11) 9 3333-3333"},
  {"_uid":"c4","ID Cliente":"CR-004","Nome":"Caio","WhatsApp":"(11) 9 4444-4444"}],
 "services":[{"_uid":"s1","_clientId":"CR-009"}], "financeEntries":[{"_uid":"f1"}], "servicePayments":[], "recurringClients":[{"_uid":"r1","_clientId":"CR-001"}],
 "meta":{"deletedClientKeys":["davi teste|11922222222","outro|semfone"]},
 "crm":[
  {"_uid":"l1","Nome":"Ana  Teste","WhatsApp":"+55 11 91111-1111","Status comercial":"Convertido/Fechado"},
  {"_uid":"l2","Nome":"bia teste","WhatsApp":"(11) 9 5555-5555","Status comercial":"Convertido/Fechado"},
  {"_uid":"l3","Nome":"Davi Teste","WhatsApp":"(11) 9 2222-2222","Status comercial":"Convertido/Fechado","Data de fechamento":"2026-12-01","_createdBy":"t@e.dev"},
  {"_uid":"l4","Nome":"Davi Teste","WhatsApp":"11922222222","Status comercial":"","Etapa do funil":"Fechado"},
  {"_uid":"l5","Nome":"Eva Teste","Status comercial":"Em negociação","Etapa do funil":"Negociação"}]
}', 1, now(), md5('x'));
\i supabase/migrations/20261222230000_crm_cliente_automatico.sql

create function pg_temp.d() returns jsonb language sql as $$ select data from public.app_workspace $$;
create function pg_temp.lead(u text) returns jsonb language sql as $$ select x from jsonb_array_elements(pg_temp.d()->'crm') x where x->>'_uid'=u $$;
create function pg_temp.n(k text) returns int language sql as $$ select jsonb_array_length(pg_temp.d()->k) $$;
create function pg_temp.ok(c boolean, t text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FALHA: %', t; end if; raise notice 'ok  %', t; end $$;
create function pg_temp.salvar(lead jsonb) returns void language sql as $$
  update public.app_workspace set data = jsonb_set(data,'{crm}', coalesce((select jsonb_agg(x) from jsonb_array_elements(data->'crm') x where x->>'_uid' <> lead->>'_uid'),'[]') || jsonb_build_array(lead)), revision=revision+1, updated_at=now() $$;

select pg_temp.ok(pg_temp.n('clients')=5, 'retroativo cria só um cadastro (Davi), mesmo com dois contatos dele');
select pg_temp.ok(pg_temp.lead('l1')->>'_clientId'='CR-001', 'mensalista reaproveitado pelo WhatsApp com +55');
select pg_temp.ok(pg_temp.lead('l2')->>'_clientId'='CL-002', 'nome igual e cadastro sem telefone: reaproveita');
select pg_temp.ok((select x->>'Tipo'='Cliente não recorrente' and x->>'WhatsApp'='(11) 9 5555-5555' from jsonb_array_elements(pg_temp.d()->'clients') x where x->>'ID Cliente'='CL-002'), 'contato comercial vira cliente e ganha o telefone');
select pg_temp.ok(pg_temp.lead('l3')->>'_clientId'='CR-010' and pg_temp.lead('l4')->>'_clientId'='CR-010', 'número novo não reaproveita o de históricos (CR-009)');
select pg_temp.ok((select x->>'Data Cadastro'='2026-12-01' and x->>'_createdBy'='t@e.dev' and x->>'Tipo'='Cliente não recorrente' from jsonb_array_elements(pg_temp.d()->'clients') x where x->>'ID Cliente'='CR-010'), 'dados do CRM reaproveitados');
select pg_temp.ok(pg_temp.d()#>'{meta,deletedClientKeys}' = '["outro|semfone"]', 'sai da lista de excluídos');
select pg_temp.ok(pg_temp.lead('l5')->>'_clientId' is null, 'contato não convertido não vira cliente');
select pg_temp.ok(pg_temp.n('services')=1 and pg_temp.n('financeEntries')=1 and pg_temp.n('servicePayments')=0 and pg_temp.n('recurringClients')=1, 'nenhum serviço ou lançamento criado');
select pg_temp.ok((select content_hash = md5(data::text) and revision=2 from public.app_workspace), 'revisão e hash atualizados');

select pg_temp.salvar(pg_temp.lead('l5') || '{"Status comercial":"Convertido/Fechado","Etapa do funil":"Fechado"}');
select pg_temp.ok(pg_temp.n('clients')=6 and pg_temp.lead('l5')->>'_clientId'='CR-011', 'converter pela tela cria o cliente na mesma gravação');
select pg_temp.salvar(pg_temp.lead('l5') || '{"Observações":"de novo"}');
select pg_temp.ok(pg_temp.n('clients')=6, 'salvar de novo não duplica');
select pg_temp.salvar(pg_temp.lead('l5') || '{"Nome":"Eva Teste Silva"}');
select pg_temp.ok(pg_temp.n('clients')=6 and pg_temp.lead('l5')->>'_clientId'='CR-011', 'completar o nome do contato mantém o mesmo cadastro');
update public.app_workspace set data = jsonb_set(data,'{clients}', (select jsonb_agg(x) from jsonb_array_elements(data->'clients') x where x->>'ID Cliente'<>'CR-010'));
select pg_temp.salvar('{"_uid":"l6","Nome":"Fabi","Status comercial":"Perdido"}');
select pg_temp.ok(pg_temp.n('clients')=5, 'cliente excluído não volta sozinho');
do $$ begin
  perform pg_temp.salvar('{"_uid":"l7","Nome":"Caio","Status comercial":"Convertido/Fechado"}');
  raise exception 'FALHA: homônimo sem telefone deveria pedir o WhatsApp';
exception when raise_exception then
  if sqlerrm not like 'Há mais de um%' then raise; end if; raise notice 'ok  homônimo sem telefone pede o WhatsApp';
end $$;
select pg_temp.ok(not has_function_privilege('authenticated','private.crm_vincular_clientes(jsonb,jsonb)','execute') and not has_function_privilege('anon','private.crm_vincular_clientes(jsonb,jsonb)','execute'), 'função não é chamável pelo site');
rollback;
