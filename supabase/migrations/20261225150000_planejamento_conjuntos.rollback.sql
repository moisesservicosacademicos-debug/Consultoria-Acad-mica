-- Desfaz 20261225150000_planejamento_conjuntos.sql: devolve a função exatamente à definição anterior.
-- Os registros já gravados em "recurringExpenses" e "strategy" ficam na base; só deixam de aceitar novas gravações.
do $$
declare
  v_oid oid := 'public.consultoria_workspace_mutate_v496(text,jsonb,text,text)'::regprocedure;
  v_def text := pg_get_functiondef(v_oid);
  v_de  constant text := $q$'resources','notificationReads','recurringExpenses','strategy'
  ];$q$;
  v_para constant text := $q$'resources','notificationReads'
  ];$q$;
begin
  if position(v_de in v_def) = 0 then raise notice 'Os conjuntos já estão fora da lista. Nada a desfazer.'; return; end if;
  execute replace(v_def, v_de, v_para);
  if md5(pg_get_functiondef(v_oid)) <> '6263f95384500f9584ad12d63867ebc3' then
    raise exception 'A função não voltou à definição original. Reversão cancelada.';
  end if;
end $$;
