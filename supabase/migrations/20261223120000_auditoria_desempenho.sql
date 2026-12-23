-- Pente-fino de dezembro/2026: gravação mais leve, sem mudar regra de negócio nem dado oficial.

-- 1) Espelho financeiro do painel (consultoria_dashboard.finance_entries): cada gravação reescrevia todas as linhas.
--    Agora só entram as novas e as que mudaram.
do $$
declare v text := pg_get_functiondef('consultoria_dashboard.sync_finance_entries_from_workspace(text)'::regprocedure); n text;
begin
  n := replace(v, $a$  where coalesce(j->>'_uid','') <> ''
  on conflict$a$, $a$  where coalesce(j->>'_uid','') <> ''
    and not exists (select 1 from consultoria_dashboard.finance_entries d where d.uid = j->>'_uid' and d.raw_payload = j)
  on conflict$a$);
  if n = v and v not like '%d.raw_payload = j%' then raise exception 'Trecho esperado não encontrado: nada foi alterado.'; end if;
  execute n;
end $$;

-- O espelho nunca pode impedir a gravação oficial: um valor que ele não saiba converter vira aviso no log.
create or replace function consultoria_dashboard.trg_sync_finance_entries_from_workspace() returns trigger
language plpgsql set search_path to 'pg_catalog', 'public', 'consultoria_dashboard', 'pg_temp' as $$
begin
  if new.id = 'nova_empresa_main' and old.data->'financeEntries' is distinct from new.data->'financeEntries' then
    begin
      perform consultoria_dashboard.sync_finance_entries_from_workspace(new.id);
    exception when others then
      raise warning 'espelho financeiro não atualizado na revisão %: %', new.revision, sqlerrm;
    end;
  end if;
  return new;
end $$;

-- 2) Planilha Google: desativada (private.sheet_sync_state.enabled = false), mas cada gravação e cada hora ainda
--    chamavam a função na nuvem só para ouvir "desativada". Reativar é ligar enabled = true: tudo volta a chamar.
create or replace function private.enqueue_consultoria_sheet_sync() returns trigger
language plpgsql security definer set search_path to 'pg_catalog' as $$
declare sync_token text;
begin
  if not exists (select 1 from private.sheet_sync_state s where s.workspace_id = new.id and s.enabled) then return new; end if;
  select decrypted_secret into sync_token from vault.decrypted_secrets where name = 'consultoria_sheet_sync_token' limit 1;
  if coalesce(sync_token, '') = '' then return new; end if;
  perform net.http_post(
    url := 'https://teemhlpfcnhfwveedmym.supabase.co/functions/v1/sync-consultoria-sheets',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-token', sync_token),
    body := '{}'::jsonb, timeout_milliseconds := 120000);
  return new;
exception when others then
  raise warning 'enqueue_consultoria_sheet_sync failed: %', sqlerrm;
  return new;
end $$;

select cron.alter_job(j.jobid, command := replace(j.command, E'120000\n  );', E'120000\n  ) where exists (select 1 from private.sheet_sync_state s where s.enabled);'))
  from cron.job j where j.jobname = 'consultoria_sheet_sync_hourly';
do $$ begin
  if not exists (select 1 from cron.job where jobname = 'consultoria_sheet_sync_hourly' and command like '%where s.enabled)%') then raise exception 'Agendamento da planilha não foi ajustado: nada foi alterado.'; end if;
end $$;
