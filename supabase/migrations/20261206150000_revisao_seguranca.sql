-- Revisão de segurança (v4.10.0). Alteração aditiva e de reforço; nenhuma regra de negócio muda.
-- 1) Funções internas da Produtividade: tira a permissão padrão de execução pública. Hoje elas já são
--    inalcançáveis (o esquema é fechado), mas uma delas devolve o histórico inteiro: fica fechada também.
--    Gatilhos não precisam dessa permissão para rodar.
revoke execute on all functions in schema produtividade from public, anon, authenticated;
-- 2) Segredo da rotina diária lido sozinho, para a função conferir a autorização antes de qualquer trabalho.
create or replace function public.produtividade_cron_segredo() returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'produtividade_cron_secret' $$;
revoke all on function public.produtividade_cron_segredo() from public, anon, authenticated;
grant execute on function public.produtividade_cron_segredo() to service_role;
