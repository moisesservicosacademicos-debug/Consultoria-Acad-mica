-- Ambiente local de desenvolvimento: imita o mínimo do Supabase (auth.uid, papéis, administrador e base oficial)
-- para testar a migração do ponto sem tocar no banco de produção. Dados 100% fictícios.
drop schema if exists ponto cascade;
drop schema if exists auth cascade;
drop schema if exists private cascade;
drop table if exists public.app_workspace, public.app_admins cascade;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('teste.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
create table public.app_admins (user_id uuid primary key, email text, active boolean default true);
create table public.app_workspace (id text primary key, data jsonb not null, revision bigint not null default 1, updated_at timestamptz default now());
create schema private;
create function private.is_app_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from public.app_admins a where a.active and a.user_id = auth.uid()) $$;
insert into public.app_admins values ('11111111-1111-1111-1111-111111111111', 'teste@exemplo.dev', true);
insert into public.app_workspace (id, data) values ('nova_empresa_main', jsonb_build_object(
  'clients', jsonb_build_array(
    jsonb_build_object('_uid', 'c1', 'ID Cliente', 'CR-901', 'Nome', 'Aluna Fictícia Um', 'WhatsApp', '11900000001', 'Tipo', 'Cliente não recorrente'),
    jsonb_build_object('_uid', 'c2', 'ID Cliente', 'CR-902', 'Nome', 'Aluno Fictício Dois', 'WhatsApp', '11900000002', 'Tipo', 'Cliente não recorrente')),
  'serviceCatalog', jsonb_build_array(
    jsonb_build_object('_uid', 'cat-tcc', 'ID Serviço Catálogo', 'CAT-001', 'Serviço', 'TCC', 'Categoria', 'Acadêmico', 'Valor Referência', '900', 'Status', 'Ativo'),
    jsonb_build_object('_uid', 'cat-slide', 'ID Serviço Catálogo', 'CAT-002', 'Serviço', 'Slides', 'Categoria', 'Acadêmico', 'Valor Referência', '120', 'Status', 'Ativo')),
  'services', jsonb_build_array(
    jsonb_build_object('_uid', 'sv1', 'ID Serviço', 'SV-901', '_clientId', 'CR-901', 'Cliente', 'Aluna Fictícia Um', 'Serviço/Projeto', 'TCC', 'Valor Total Contratado', '900', 'Total Recebido', '600', 'Status Entrega', 'Em produção', 'Data Contratação', '2026-11-20', 'Data Entrega Prevista', '2026-12-20'),
    jsonb_build_object('_uid', 'sv2', 'ID Serviço', 'SV-902', '_clientId', 'CR-902', 'Cliente', 'Aluno Fictício Dois', 'Serviço/Projeto', 'Slides', 'Valor Total Contratado', '120', 'Total Recebido', '120', 'Status Entrega', 'Concluído', 'Data Contratação', '2026-11-25', 'Data Entrega Prevista', '2026-12-01', 'Data Entrega Real', '2026-12-01')),
  'servicePayments', jsonb_build_array(
    jsonb_build_object('_uid', 'sp1', 'ID Serviço', 'SV-901', '_clientId', 'CR-901', 'Cliente', 'Aluna Fictícia Um', 'Serviço/Projeto', 'TCC', 'Valor Recebido', '600', 'Data Recebimento', '2026-12-02', 'Forma Pagamento', 'Pix', 'Tipo Parcela', 'Entrada'),
    jsonb_build_object('_uid', 'sp2', 'ID Serviço', 'SV-902', '_clientId', 'CR-902', 'Cliente', 'Aluno Fictício Dois', 'Serviço/Projeto', 'Slides', 'Valor Recebido', '120', 'Data Recebimento', '2026-12-01', 'Forma Pagamento', 'Pix', 'Tipo Parcela', 'Integral')),
  'financeEntries', jsonb_build_array(
    jsonb_build_object('_uid', 'f1', 'ID', 'FIN-1', 'Data', '2026-12-02', 'Receita Recebida', '600', 'Cliente', 'Aluna Fictícia Um', 'Serviço', 'TCC · SV-901', '_linkDs', 'servicePayments', '_linkUid', 'sp1'),
    jsonb_build_object('_uid', 'f2', 'ID', 'FIN-2', 'Data', '2026-12-01', 'Receita Recebida', '120', 'Cliente', 'Aluno Fictício Dois', 'Serviço', 'Slides · SV-902', '_linkDs', 'servicePayments', '_linkUid', 'sp2')),
  'recurringClients', '[]'::jsonb, 'recurringPayments', '[]'::jsonb, 'deadlines', '[]'::jsonb, 'schedules', '[]'::jsonb, 'crm', '[]'::jsonb, 'access', '[]'::jsonb, 'meta', '{}'::jsonb));
