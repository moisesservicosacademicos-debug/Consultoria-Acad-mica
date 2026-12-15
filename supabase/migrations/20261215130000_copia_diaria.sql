-- Cópia diária automática da base da consultoria (v4.25.2).
-- Incremental e não destrutiva: usa a tabela de cópias que já existe (private.workspace_backup),
-- não altera tabelas, permissões, RLS nem as regras de gravação. Guarda uma cópia por dia, só quando a
-- base mudou desde a última cópia automática, e mantém as automáticas dos últimos 45 dias.
-- As cópias manuais (feitas antes de correções) nunca são apagadas por esta rotina.
create or replace function private.copia_diaria_workspace()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rev bigint;
  v_ultima bigint;
begin
  select w.revision into v_rev from public.app_workspace w where w.id = 'nova_empresa_main';
  if v_rev is null then return; end if;
  select b.revision into v_ultima from private.workspace_backup b
   where b.motivo = 'cópia diária automática' order by b.criado_em desc limit 1;
  if v_ultima is distinct from v_rev then
    insert into private.workspace_backup (motivo, revision, data)
    select 'cópia diária automática', w.revision, w.data from public.app_workspace w where w.id = 'nova_empresa_main';
  end if;
  delete from private.workspace_backup b
   where b.motivo = 'cópia diária automática' and b.criado_em < now() - interval '45 days';
end;
$$;
revoke all on function private.copia_diaria_workspace() from public, anon, authenticated;

-- 03:41 em Brasília (06:41 UTC), fora do horário de uso
select cron.schedule('consultoria_copia_diaria', '41 6 * * *', $$select private.copia_diaria_workspace()$$);
-- primeira cópia já na aplicação
select private.copia_diaria_workspace();
