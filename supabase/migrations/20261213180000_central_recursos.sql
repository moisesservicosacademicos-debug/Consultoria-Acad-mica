-- Central de Recursos (4.23.0): libera o conjunto "resources" no motor oficial de gravação.
-- Alteração única e não destrutiva: acrescenta 'resources' à lista de conjuntos aceitos pela função
-- public.consultoria_workspace_mutate_v496. Nenhuma tabela, política (RLS), permissão ou dado existente muda.
-- A função é reescrita a partir da definição atual, com conferência por md5: se ela tiver mudado desde a
-- revisão (md5 f09bfac4622dd982a5e0f95c87b76b5a), nada é aplicado.
-- Desfazer: 20261213180000_central_recursos.rollback.sql (os registros já gravados em "resources" ficam
-- na base, só deixam de aceitar novas gravações).
do $$
declare
  v_oid oid := 'public.consultoria_workspace_mutate_v496(text,jsonb,text,text)'::regprocedure;
  v_def text := pg_get_functiondef(v_oid);
  v_de  constant text := $q$'financeEntries','whatsappManualHistory','portals'
  ];$q$;
  v_para constant text := $q$'financeEntries','whatsappManualHistory','portals','resources'
  ];$q$;
begin
  if md5(v_def) <> 'f09bfac4622dd982a5e0f95c87b76b5a' then
    raise exception 'consultoria_workspace_mutate_v496 mudou desde a revisão (md5 %). Nada foi aplicado.', md5(v_def);
  end if;
  if (length(v_def) - length(replace(v_def, v_de, ''))) / length(v_de) <> 1 then
    raise exception 'Lista de conjuntos não encontrada exatamente uma vez. Nada foi aplicado.';
  end if;
  execute replace(v_def, v_de, v_para);
end $$;
