-- APLICADA em produção em 25/12/2026, com autorização do proprietário.
-- Despesas recorrentes (4.41.0): rotina do banco que lança cada despesa no dia do vencimento, com o aplicativo fechado.
-- Cria uma função interna e um agendamento. Não altera tabelas, políticas (RLS) nem funções existentes.
--
-- Por que não duplica: cada competência tem um identificador fixo (financeEntries_rec_<recorrência>_<AAAAMM>). A rotina não lança quando
--   1) esse lançamento já existe;  2) ele foi desfeito (o motor guarda só o identificador do registro excluído, sem valores);
--   3) já existe despesa com o mesmo nome no mês, lançada à mão.
-- A linha da base fica travada durante a execução, a mesma trava do motor de gravação: rotina e aparelhos entram um depois do outro.
-- Se uma execução falhar, a seguinte (6 horas depois) recupera, inclusive meses anteriores ainda não lançados.
create or replace function private.lancar_despesas_recorrentes(p_hoje date default (now() at time zone 'America/Sao_Paulo')::date)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog'
as $$
declare
  v_ws public.app_workspace%rowtype;
  v_fin jsonb; v_mortos jsonb; r jsonb; v_uid text; v_nome text; v_valor numeric; v_dia int; v_desde date; v_fim date;
  v_mes date; v_venc date; v_id bigint; v_n int := 0; v_erros jsonb := '[]'::jsonb; v_lanc jsonb := '[]'::jsonb;
  v_agora timestamptz := clock_timestamp(); v_ts text; v_mut text; v_data jsonb;
  v_meses constant text[] := array['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
begin
  -- sem recorrência ativa não há o que fazer: sai sem travar a base
  if not exists (select 1 from public.app_workspace w, jsonb_array_elements(case when jsonb_typeof(w.data->'recurringExpenses') = 'array' then w.data->'recurringExpenses' else '[]'::jsonb end) x
                  where w.id = 'nova_empresa_main' and x->>'situacao' = 'ativa') then
    return jsonb_build_object('ok', true, 'lancadas', 0);
  end if;
  select * into v_ws from public.app_workspace where id = 'nova_empresa_main' for update;
  v_fin := case when jsonb_typeof(v_ws.data->'financeEntries') = 'array' then v_ws.data->'financeEntries' else '[]'::jsonb end;
  v_mortos := coalesce(v_ws.data#>'{meta,deletedRecordsV496}', '{}'::jsonb) || coalesce(v_ws.data#>'{meta,deletedRecordsV470}', '{}'::jsonb);
  v_ts := to_char(v_agora at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  select coalesce(max((x->>'ID')::bigint), 0) into v_id from jsonb_array_elements(v_fin) x where x->>'ID' ~ '^\d{1,12}$';

  for r in select value from jsonb_array_elements(v_ws.data->'recurringExpenses') loop
    continue when r->>'situacao' is distinct from 'ativa';
    begin -- um cadastro com problema não impede os demais
      v_nome := btrim(regexp_replace(coalesce(r->>'nome', ''), '\s+', ' ', 'g'));
      v_valor := round((r->>'valor')::numeric, 2); v_dia := (r->>'dia')::int;
      v_desde := greatest((r->>'inicio')::date, nullif(r->>'retomada', '')::date);
      v_fim := nullif(r->>'fim', '')::date;
      if v_nome = '' or v_valor is null or v_valor <= 0 or v_dia is null or v_dia not between 1 and 31 or v_desde is null or coalesce(r->>'_uid', '') = '' then
        raise exception 'cadastro incompleto';
      end if;
      v_mes := greatest(date_trunc('month', v_desde)::date, (date_trunc('month', p_hoje) - interval '11 months')::date);
      while v_mes <= p_hoje loop
        v_venc := least(v_mes + (v_dia - 1), (v_mes + interval '1 month' - interval '1 day')::date);
        v_uid := 'financeEntries_rec_' || (r->>'_uid') || '_' || to_char(v_mes, 'YYYYMM');
        if v_venc >= v_desde and v_venc <= p_hoje and (v_fim is null or v_venc <= v_fim)
           and not (v_mortos ? ('financeEntries:' || v_uid))
           and not exists (select 1 from jsonb_array_elements(v_fin) x where x->>'_uid' = v_uid
                or (left(coalesce(x->>'Data', ''), 7) = to_char(v_mes, 'YYYY-MM')
                    and private.crm_norm(x->>'Serviço') = private.crm_norm(v_nome)
                    and coalesce(x->>'Despesa/Custo', '') not in ('', '0') and coalesce(x->>'_linkDs', '') = '')) then
          v_id := v_id + 1; v_n := v_n + 1;
          v_fin := v_fin || jsonb_build_array(jsonb_build_object(
            '_uid', v_uid, 'ID', v_id, 'Ano', extract(year from v_venc)::int, 'Data', to_char(v_venc, 'YYYY-MM-DD'),
            'Mês', v_meses[extract(month from v_venc)::int], 'Mês Nº', extract(month from v_venc)::int,
            'Status', 'Lançado automaticamente', 'Serviço', v_nome, 'Despesa/Custo', v_valor, 'Valor Líquido', -v_valor,
            'Receita Recebida', 0, 'Taxas/Descontos', 0, 'Tipo da Despesa', 'Fixa',
            'Grupo da Despesa', coalesce(nullif(r->>'grupo', ''), 'Operacional'), 'Forma de Pagamento', coalesce(nullif(r->>'forma', ''), 'Outro'),
            'Observações', 'Despesa recorrente lançada automaticamente no vencimento. Não confirma o pagamento no banco.',
            'Considerar no DRE?', 1, 'Natureza do Movimento', 'Operacional', 'Classificação Financeira', 'Despesa operacional')
            || jsonb_build_object('_autoRecorrente', '1', '_recorrenciaUid', r->>'_uid', '_competencia', to_char(v_mes, 'YYYY-MM'),
            '_createdAt', v_ts, '_editedAt', v_ts, '_createdBy', 'Rotina automática', '_createdByName', 'Rotina automática', '_createdByRole', 'system'));
          v_lanc := v_lanc || to_jsonb(v_uid);
        end if;
        v_mes := (v_mes + interval '1 month')::date;
      end loop;
    exception when others then
      v_erros := v_erros || jsonb_build_object('recorrencia', r->>'_uid', 'erro', sqlerrm);
      raise warning 'Despesa recorrente % não lançada: %', r->>'_uid', sqlerrm;
    end;
  end loop;

  if v_n > 0 then
    v_data := jsonb_set(v_ws.data, '{financeEntries}', v_fin, true);
    v_mut := 'rotina-recorrentes-' || to_char(v_agora, 'YYYYMMDDHH24MISSMS');
    perform set_config('app.consultoria_write_engine', 'v496', true);
    update public.app_workspace set data = v_data, revision = coalesce(revision, 0) + 1, updated_at = v_agora, content_hash = md5(v_data::text),
           updated_by_device = 'rotina-despesas-recorrentes', last_mutation_id = v_mut, last_mutation_hash = md5(v_lanc::text)
     where id = 'nova_empresa_main';
  end if;
  return jsonb_build_object('ok', jsonb_array_length(v_erros) = 0, 'lancadas', v_n, 'registros', v_lanc, 'erros', v_erros);
end;
$$;
revoke all on function private.lancar_despesas_recorrentes(date) from public, anon, authenticated;

-- 00:07, 06:07, 12:07 e 18:07 em Brasília (o banco agenda em UTC). As três últimas só recuperam o que a primeira não tiver feito.
select cron.schedule('consultoria_despesas_recorrentes', '7 3,9,15,21 * * *', $$select private.lancar_despesas_recorrentes()$$);
