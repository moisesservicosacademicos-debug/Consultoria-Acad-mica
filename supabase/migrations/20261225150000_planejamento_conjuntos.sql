-- APLICADA em produção em 25/12/2026, com autorização do proprietário.
-- Planejamento Estratégico e despesas recorrentes (4.41.0): libera os conjuntos "recurringExpenses" e "strategy"
-- no motor oficial de gravação. Alteração única e não destrutiva: acrescenta os dois nomes à lista de conjuntos aceitos por
-- public.consultoria_workspace_mutate_v496. Nenhuma tabela, política (RLS), permissão ou dado existente muda.
-- A função é reescrita a partir da definição atual, com conferência por md5: se ela tiver mudado desde a revisão, nada é aplicado.
-- Desfazer: 20261225150000_planejamento_conjuntos.rollback.sql
do $$
declare
  v_oid oid := 'public.consultoria_workspace_mutate_v496(text,jsonb,text,text)'::regprocedure;
  v_def text := pg_get_functiondef(v_oid);
  v_de  constant text := $q$'resources','notificationReads'
  ];$q$;
  v_para constant text := $q$'resources','notificationReads','recurringExpenses','strategy'
  ];$q$;
begin
  if md5(v_def) <> '6263f95384500f9584ad12d63867ebc3' then
    raise exception 'consultoria_workspace_mutate_v496 mudou desde a revisão (md5 %). Nada foi aplicado.', md5(v_def);
  end if;
  if (length(v_def) - length(replace(v_def, v_de, ''))) / length(v_de) <> 1 then
    raise exception 'Lista de conjuntos não encontrada exatamente uma vez. Nada foi aplicado.';
  end if;
  execute replace(v_def, v_de, v_para);
end $$;
