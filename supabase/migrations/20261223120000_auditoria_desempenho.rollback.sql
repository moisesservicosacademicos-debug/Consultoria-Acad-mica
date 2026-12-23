-- Volta ao comportamento anterior: espelho regravado por inteiro e planilha sempre chamada.
do $$
declare v text := pg_get_functiondef('consultoria_dashboard.sync_finance_entries_from_workspace(text)'::regprocedure);
begin
  execute replace(v, $a$
    and not exists (select 1 from consultoria_dashboard.finance_entries d where d.uid = j->>'_uid' and d.raw_payload = j)$a$, '');
end $$;
create or replace function consultoria_dashboard.trg_sync_finance_entries_from_workspace() returns trigger
language plpgsql set search_path to 'pg_catalog', 'public', 'consultoria_dashboard', 'pg_temp' as $$
begin
  if new.id = 'nova_empresa_main' and old.data->'financeEntries' is distinct from new.data->'financeEntries' then
    perform consultoria_dashboard.sync_finance_entries_from_workspace(new.id);
  end if;
  return new;
end $$;
create or replace function private.enqueue_consultoria_sheet_sync() returns trigger
language plpgsql security definer set search_path to 'pg_catalog' as $$
declare sync_token text;
begin
  select decrypted_secret into sync_token from vault.decrypted_secrets where name = 'consultoria_sheet_sync_token' limit 1;
  if coalesce(sync_token, '') = '' then return new; end if;
  perform net.http_post(url := 'https://teemhlpfcnhfwveedmym.supabase.co/functions/v1/sync-consultoria-sheets',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-token', sync_token), body := '{}'::jsonb, timeout_milliseconds := 120000);
  return new;
exception when others then raise warning 'enqueue_consultoria_sheet_sync failed: %', sqlerrm; return new;
end $$;
select cron.alter_job(j.jobid, command := replace(j.command, ' where exists (select 1 from private.sheet_sync_state s where s.enabled)', '')) from cron.job j where j.jobname = 'consultoria_sheet_sync_hourly';
