-- Reversão completa do 2FA no banco: volta a valer só e-mail e senha. Nenhum dado do sistema é tocado.
-- Só desligar a exigência, mantendo o resto: update private.mfa_config set exigido = false;
create or replace function private.is_app_admin() returns boolean
language sql stable security definer set search_path to '' as $$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (
       SELECT 1
       FROM public.app_admins a
       WHERE a.active = true
         AND a.user_id = auth.uid()
     );
$$;
drop policy if exists app_profiles_read_own_v473 on public.app_profiles;
create policy app_profiles_read_own_v473 on public.app_profiles for select to authenticated using (id = (select auth.uid()));
drop function if exists public.acesso_situacao(), public.acesso_pedir_codigo(), public.acesso_confirmar_codigo(text), public.acesso_ativar();
drop function if exists private.mfa_dono(), private.mfa_bloqueio(uuid), private.mfa_sessao_ok(), private.mfa_confiavel();
delete from auth.mfa_factors f using private.mfa_fator t where f.id = t.factor_id;
drop table if exists private.mfa_config, private.mfa_fator, private.mfa_prova, private.mfa_evento;
