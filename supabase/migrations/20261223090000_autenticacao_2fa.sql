-- Autenticação em dois fatores (2FA) exigida pelo banco.
-- Um autenticador só vale depois de ligado à conta com três provas na mesma sessão: senha, código enviado ao
-- e-mail oficial e código do aplicativo. A exigência liga sozinha quando a primeira ativação termina, ou seja,
-- só depois de o e-mail de recuperação e o autenticador terem funcionado de verdade: não há como ficar trancado
-- para fora por um e-mail que nunca chegou. Reverter na hora: update private.mfa_config set exigido = false;

create schema if not exists private;

create table private.mfa_config (
  unico boolean primary key default true check (unico),
  exigido boolean not null default false,
  ativado_em timestamptz
);
insert into private.mfa_config default values;

create table private.mfa_fator (          -- autenticadores aceitos
  factor_id uuid primary key,
  user_id uuid not null,
  criado_em timestamptz not null default now()
);
create table private.mfa_prova (          -- sessões que confirmaram o código do e-mail
  session_id uuid primary key,
  user_id uuid not null,
  em timestamptz not null default now()
);
create table private.mfa_evento (         -- limites de tentativas e histórico
  id bigint generated always as identity primary key,
  user_id uuid not null,
  tipo text not null check (tipo in ('pedido', 'erro', 'confirmado', 'ativado')),
  em timestamptz not null default now()
);
create index mfa_evento_usuario on private.mfa_evento (user_id, em desc);
alter table private.mfa_config enable row level security;
alter table private.mfa_fator enable row level security;
alter table private.mfa_prova enable row level security;
alter table private.mfa_evento enable row level security;
revoke all on private.mfa_config, private.mfa_fator, private.mfa_prova, private.mfa_evento from public, anon, authenticated;

-- A sessão passou pelos dois fatores? Confere a sessão viva, não só o que está escrito no token: sair da conta
-- ou trocar o autenticador derruba o acesso na hora, mesmo com o token ainda dentro da validade.
create or replace function private.mfa_confiavel() returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce(auth.jwt()->>'aal', '') = 'aal2' and exists (
    select 1 from auth.sessions s
      join auth.mfa_factors f on f.id = s.factor_id and f.user_id = s.user_id and f.status::text = 'verified'
      join private.mfa_fator t on t.factor_id = f.id and t.user_id = s.user_id
     where s.id = nullif(auth.jwt()->>'session_id', '')::uuid and s.user_id = auth.uid() and s.aal::text = 'aal2')
$$;

-- Exigência em vigor. session_user = postgres é a conexão direta do dono do projeto (painel e integrações do
-- próprio Supabase), que já tem acesso total; o que vem do navegador chega sempre como "authenticator".
create or replace function private.mfa_sessao_ok() returns boolean
language sql stable security definer set search_path to '' as $$
  select session_user = 'postgres'
      or not coalesce((select c.exigido from private.mfa_config c), true)
      or private.mfa_confiavel()
$$;

-- Ponto único de autorização: leitura da base (RLS), gravação, ponto, produtividade e avisos passam por aqui.
create or replace function private.is_app_admin() returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null
     and exists (select 1 from public.app_admins a where a.active = true and a.user_id = auth.uid())
     and private.mfa_sessao_ok()
$$;

-- Quem pode configurar ou recuperar: administrador, com sessão viva aberta por senha (link mágico não serve).
create or replace function private.mfa_dono() returns uuid
language plpgsql stable security definer set search_path to '' as $$
declare u uuid := auth.uid(); s uuid := nullif(auth.jwt()->>'session_id', '')::uuid;
begin
  if u is null or s is null
     or not exists (select 1 from public.app_admins a join auth.users x on x.id = a.user_id
                     where a.active and a.user_id = u and lower(a.email) = lower(x.email))
     or not exists (select 1 from auth.sessions x join auth.mfa_amr_claims m on m.session_id = x.id
                     where x.id = s and x.user_id = u and m.authentication_method = 'password') then
    raise exception using errcode = '42501', message = 'Entre com e-mail e senha para continuar.';
  end if;
  return u;
end $$;

-- 10 códigos errados em 24 h bloqueiam a recuperação até o mais antigo completar 24 h.
create or replace function private.mfa_bloqueio(p_user uuid) returns timestamptz
language sql stable security definer set search_path to '' as $$
  select min(e.em) + interval '24 hours' from (
    select em from private.mfa_evento where user_id = p_user and tipo = 'erro' and em > now() - interval '24 hours'
     order by em desc limit 10) e having count(*) >= 10
$$;

create or replace function public.acesso_situacao() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare u uuid := private.mfa_dono();
begin
  return jsonb_build_object(
    'exigido', coalesce((select c.exigido from private.mfa_config c), true),
    'liberado', private.mfa_confiavel(),
    'fator', (select f.id from auth.mfa_factors f join private.mfa_fator t on t.factor_id = f.id
               where f.user_id = u and f.status::text = 'verified' order by t.criado_em desc limit 1),
    'prova', exists (select 1 from private.mfa_prova p where p.user_id = u
                      and p.session_id = (auth.jwt()->>'session_id')::uuid and p.em > now() - interval '15 minutes'),
    'email', (select regexp_replace(x.email, '^(.{2})[^@]*', '\1•••') from auth.users x where x.id = u));
end $$;

-- Autoriza um novo envio (o e-mail em si sai pelo serviço de login do Supabase): 3 por hora.
create or replace function public.acesso_pedir_codigo() returns jsonb
language plpgsql security definer set search_path to '' as $$
declare u uuid := private.mfa_dono(); b timestamptz; n int; v timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('mfa:' || u, 0));
  b := private.mfa_bloqueio(u);
  if b is not null then return jsonb_build_object('ok', false, 'motivo', 'bloqueado', 'ate', b); end if;
  select count(*), min(em) + interval '1 hour' into n, v from private.mfa_evento
   where user_id = u and tipo = 'pedido' and em > now() - interval '1 hour';
  if n >= 3 then return jsonb_build_object('ok', false, 'motivo', 'pedidos', 'ate', v); end if;
  insert into private.mfa_evento (user_id, tipo) values (u, 'pedido');
  return jsonb_build_object('ok', true);
end $$;

-- Confere o código do e-mail: 10 minutos de validade, 5 tentativas por código, uso único.
-- Certo: retira o autenticador antigo, encerra as outras sessões e autoriza ESTA sessão a cadastrar um novo.
create or replace function public.acesso_confirmar_codigo(p_codigo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare u uuid := private.mfa_dono(); s uuid := (auth.jwt()->>'session_id')::uuid; x record; b timestamptz; n int;
begin
  perform pg_advisory_xact_lock(hashtextextended('mfa:' || u, 0));
  b := private.mfa_bloqueio(u);
  if b is not null then return jsonb_build_object('ok', false, 'motivo', 'bloqueado', 'ate', b); end if;
  select email, coalesce(reauthentication_token, '') as tk, reauthentication_sent_at as em into x from auth.users where id = u for update;
  if x.tk = '' or x.em is null or x.em < now() - interval '10 minutes' then
    return jsonb_build_object('ok', false, 'motivo', 'vencido');
  end if;
  if encode(extensions.digest(x.email || regexp_replace(coalesce(p_codigo, ''), '\D', '', 'g'), 'sha224'), 'hex') <> x.tk then
    insert into private.mfa_evento (user_id, tipo) values (u, 'erro');
    select count(*) into n from private.mfa_evento where user_id = u and tipo = 'erro' and em >= x.em;
    if n >= 5 then
      update auth.users set reauthentication_token = '' where id = u;
      delete from auth.one_time_tokens where user_id = u and token_type::text = 'reauthentication_token';
    end if;
    return jsonb_build_object('ok', false, 'motivo', case when n >= 5 then 'vencido' else 'errado' end, 'restam', greatest(0, 5 - n));
  end if;
  update auth.users set reauthentication_token = '' where id = u;
  delete from auth.one_time_tokens where user_id = u and token_type::text = 'reauthentication_token';
  delete from auth.mfa_factors where user_id = u;
  delete from private.mfa_fator where user_id = u;
  delete from auth.sessions where user_id = u and id <> s;
  delete from private.mfa_prova where user_id = u;
  insert into private.mfa_prova (session_id, user_id) values (s, u);
  insert into private.mfa_evento (user_id, tipo) values (u, 'confirmado');
  return jsonb_build_object('ok', true);
end $$;

-- Último passo: aceita o autenticador recém-validado nesta sessão e liga a exigência.
create or replace function public.acesso_ativar() returns jsonb
language plpgsql security definer set search_path to '' as $$
declare u uuid := private.mfa_dono(); s uuid := (auth.jwt()->>'session_id')::uuid; f uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('mfa:' || u, 0));
  select x.factor_id into f from auth.sessions x
    join auth.mfa_factors m on m.id = x.factor_id and m.user_id = u and m.status::text = 'verified' and m.factor_type::text = 'totp'
    join private.mfa_prova p on p.session_id = x.id and p.user_id = u and p.em > now() - interval '15 minutes'
   where x.id = s and x.user_id = u and x.aal::text = 'aal2';
  if f is null then return jsonb_build_object('ok', false, 'motivo', 'vencido'); end if;
  insert into private.mfa_fator (factor_id, user_id) values (f, u);
  delete from private.mfa_prova where user_id = u;
  insert into private.mfa_evento (user_id, tipo) values (u, 'ativado');
  update private.mfa_config set exigido = true, ativado_em = coalesce(ativado_em, now()) where unico; -- o Supabase recusa update sem filtro vindo do navegador
  return jsonb_build_object('ok', true);
end $$;

revoke all on function private.mfa_confiavel(), private.mfa_sessao_ok(), private.mfa_dono(), private.mfa_bloqueio(uuid),
  public.acesso_situacao(), public.acesso_pedir_codigo(), public.acesso_confirmar_codigo(text), public.acesso_ativar()
  from public, anon, authenticated;
grant execute on function private.mfa_sessao_ok(), public.acesso_situacao(), public.acesso_pedir_codigo(),
  public.acesso_confirmar_codigo(text), public.acesso_ativar() to authenticated;

-- O perfil da conta também passa a exigir a sessão completa.
drop policy if exists app_profiles_read_own_v473 on public.app_profiles;
create policy app_profiles_read_own_v473 on public.app_profiles for select to authenticated
  using (id = (select auth.uid()) and (select private.mfa_sessao_ok()));
