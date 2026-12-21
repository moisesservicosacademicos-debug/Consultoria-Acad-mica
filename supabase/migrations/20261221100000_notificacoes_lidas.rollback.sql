-- Desfaz 20261221100000_notificacoes_lidas.sql: tira 'notificationReads' da lista de conjuntos aceitos
-- e devolve a função exatamente à definição anterior (md5 3e6f980c420bdc1fbcc148eee855f043).
do $$
declare
  v_oid oid := 'public.consultoria_workspace_mutate_v496(text,jsonb,text,text)'::regprocedure;
  v_def text := pg_get_functiondef(v_oid);
  v_de  constant text := $q$'financeEntries','whatsappManualHistory','portals','resources','notificationReads'
  ];$q$;
  v_para constant text := $q$'financeEntries','whatsappManualHistory','portals','resources'
  ];$q$;
begin
  if position(v_de in v_def) = 0 then
    raise notice 'A lista já está sem "notificationReads". Nada a desfazer.';
    return;
  end if;
  execute replace(v_def, v_de, v_para);
  if md5(pg_get_functiondef(v_oid)) <> '3e6f980c420bdc1fbcc148eee855f043' then
    raise exception 'A função não voltou à definição original. Reversão cancelada.';
  end if;
end $$;
