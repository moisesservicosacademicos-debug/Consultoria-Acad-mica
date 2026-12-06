-- Reversão da revisão de segurança (só a função nova; a retirada da permissão pública não precisa voltar).
drop function if exists public.produtividade_cron_segredo();
