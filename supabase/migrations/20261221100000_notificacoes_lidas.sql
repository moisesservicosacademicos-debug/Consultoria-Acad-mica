-- Notificações lidas (4.30.0): libera o conjunto "notificationReads" no motor oficial de gravação, para que a
-- marcação de lida valha em todos os aparelhos. Mesmo formato da migração da Central de Recursos.
-- Alteração única e não destrutiva: acrescenta 'notificationReads' à lista de conjuntos aceitos pela função
-- public.consultoria_workspace_mutate_v496. Nenhuma tabela, política (RLS), permissão ou dado existente muda.
-- Conferência por md5: se a função tiver mudado desde a revisão (md5 3e6f980c420bdc1fbcc148eee855f043), nada é aplicado.
-- Desfazer: 20261221100000_notificacoes_lidas.rollback.sql (as marcações já gravadas ficam na base,
-- só deixam de aceitar novas gravações; o sistema volta a guardá-las só no aparelho).
do $$
declare
  v_oid oid := 'public.consultoria_workspace_mutate_v496(text,jsonb,text,text)'::regprocedure;
  v_def text := pg_get_functiondef(v_oid);
  v_de  constant text := $q$'financeEntries','whatsappManualHistory','portals','resources'
  ];$q$;
  v_para constant text := $q$'financeEntries','whatsappManualHistory','portals','resources','notificationReads'
  ];$q$;
begin
  if md5(v_def) <> '3e6f980c420bdc1fbcc148eee855f043' then
    raise exception 'consultoria_workspace_mutate_v496 mudou desde a revisão (md5 %). Nada foi aplicado.', md5(v_def);
  end if;
  if (length(v_def) - length(replace(v_def, v_de, ''))) / length(v_de) <> 1 then
    raise exception 'Lista de conjuntos não encontrada exatamente uma vez. Nada foi aplicado.';
  end if;
  execute replace(v_def, v_de, v_para);
end $$;
