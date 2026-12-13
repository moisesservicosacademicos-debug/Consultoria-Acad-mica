-- Desfaz 20261213180000_central_recursos.sql: tira 'resources' da lista de conjuntos aceitos
-- e devolve a função exatamente à definição anterior (md5 f09bfac4622dd982a5e0f95c87b76b5a).
do $$
declare
  v_oid oid := 'public.consultoria_workspace_mutate_v496(text,jsonb,text,text)'::regprocedure;
  v_def text := pg_get_functiondef(v_oid);
  v_de  constant text := $q$'financeEntries','whatsappManualHistory','portals','resources'
  ];$q$;
  v_para constant text := $q$'financeEntries','whatsappManualHistory','portals'
  ];$q$;
begin
  if position(v_de in v_def) = 0 then
    raise notice 'A lista já está sem "resources". Nada a desfazer.';
    return;
  end if;
  execute replace(v_def, v_de, v_para);
  if md5(pg_get_functiondef(v_oid)) <> 'f09bfac4622dd982a5e0f95c87b76b5a' then
    raise exception 'A função não voltou à definição original. Reversão cancelada.';
  end if;
end $$;
