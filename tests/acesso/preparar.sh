#!/bin/bash
# Banco local do teste de login: migrações reais do serviço de login + base fictícia + migração do 2FA.
# AUTH_REPO = cópia de https://github.com/supabase/auth na tag v2.200.0; PG_MODULOS = pasta com o pacote "pg".
set -e
cd "$(dirname "$0")/../.."; export PGPASSWORD=pg; P="psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres"; D=acesso_dev
pkill -f tests/acesso/servidor.js || true; sleep .5
$P -d postgres -c "drop database if exists $D with (force)" -c "create database $D"
$P -d postgres -c "do \$\$ declare r text; begin foreach r in array array['anon','authenticated','service_role','supabase_auth_admin','dashboard_user'] loop if not exists(select 1 from pg_roles where rolname=r) then execute 'create role '||r||' nologin'; end if; end loop; if not exists(select 1 from pg_roles where rolname='authenticator') then create role authenticator login noinherit password 'pg'; end if; grant anon, authenticated to authenticator; end \$\$"
$P -d $D -f tests/ponto/ambiente.sql >/dev/null 2>&1
$P -d $D -c "create schema extensions; create extension pgcrypto schema extensions; grant usage on schema extensions to authenticated"
for f in "$AUTH_REPO"/migrations/*.up.sql; do
  sed -E 's/\{\{ *index +\.Options +"Namespace" *\}\}/auth/g' "$f" | (echo 'set search_path=auth,public,extensions;'; cat) | $P -d $D >/dev/null 2>/tmp/mig.err || { echo "falhou $f"; head -3 /tmp/mig.err; exit 1; }
done
$P -d $D <<'S'
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub','')::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
grant execute on all functions in schema auth to authenticated, anon; grant usage on schema private to authenticated;
grant execute on function private.is_app_admin() to authenticated;
update public.app_admins set email = 'oficial@exemplo.dev';
insert into auth.users(id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
  select x::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', e, extensions.crypt('senha-teste', extensions.gen_salt('bf', 4)), now(), now(), now()
  from (values ('11111111-1111-1111-1111-111111111111','oficial@exemplo.dev'), ('22222222-2222-2222-2222-222222222222','intruso@exemplo.dev')) v(x, e);
create table public.app_profiles (id uuid primary key, email text); insert into public.app_profiles select id, email from auth.users;
alter table public.app_profiles enable row level security; alter table public.app_workspace enable row level security;
create policy app_profiles_read_own_v473 on public.app_profiles for select to authenticated using (id = (select auth.uid()));
create policy app_workspace_read_admin_v601 on public.app_workspace for select to authenticated using (id = 'nova_empresa_main' and (select private.is_app_admin()));
grant select on public.app_profiles, public.app_workspace to authenticated;
-- mesmas portas de produção, com a mesma checagem
create function public.consultoria_workspace_pull_v500(p_workspace_id text, p_after_revision bigint default null) returns jsonb language plpgsql security definer as $$
declare w public.app_workspace; begin
  if not (select private.is_app_admin()) then raise exception using errcode='42501', message='Acesso administrativo não autorizado.'; end if;
  select * into w from public.app_workspace where id = p_workspace_id;
  if p_after_revision is not null and w.revision <= p_after_revision then return jsonb_build_object('ok',true,'changed',false,'revision',w.revision); end if;
  return jsonb_build_object('ok',true,'changed',true,'workspace',to_jsonb(w)); end $$;
create function public.consultoria_workspace_mutate_v500(p_workspace_id text, p_operations jsonb, p_mutation_id text, p_device_id text default null) returns jsonb language plpgsql security definer as $$
declare w public.app_workspace; o jsonb; c jsonb := '[]'; begin
  if not (select private.is_app_admin()) then raise exception using errcode='42501', message='Acesso administrativo não autorizado.'; end if;
  for o in select * from jsonb_array_elements(p_operations) loop
    update public.app_workspace set data = jsonb_set(data, array[o->>'dataset'], coalesce((select jsonb_agg(x) from jsonb_array_elements(data->(o->>'dataset')) x where x->>'_uid' <> o->>'uid'),'[]') || jsonb_build_array(o->'record')) where id = p_workspace_id;
    c := c || jsonb_build_array(jsonb_build_object('type','upsert','dataset',o->>'dataset','uid',o->>'uid','record',o->'record'));
  end loop;
  update public.app_workspace set revision = revision + 1, updated_at = now() where id = p_workspace_id returning * into w;
  return jsonb_build_object('ok',true,'confirmed',true,'checks_ok',true,'revision',w.revision,'updated_at',w.updated_at,'confirmations',c); end $$;
grant execute on function public.consultoria_workspace_pull_v500, public.consultoria_workspace_mutate_v500 to authenticated;
S
if [ -z "$SEM_2FA" ]; then $P -d $D --single-transaction -f supabase/migrations/20261223090000_autenticacao_2fa.sql; fi
NODE_PATH="$PG_MODULOS" nohup node tests/acesso/servidor.js > /tmp/acesso.log 2>&1 &
sleep 1.5; cat /tmp/acesso.log
