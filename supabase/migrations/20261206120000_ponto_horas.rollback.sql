-- Reversão do Ponto e Horas (v4.10.0). Remove só as funções públicas: o sistema volta a funcionar como antes
-- e a tela de ponto avisa que o módulo não está instalado. O esquema "ponto" (seus registros de horas) é
-- preservado de propósito. Para apagá-lo também: drop schema ponto cascade;
drop function if exists public.ponto_dados();
drop function if exists public.ponto_comando(text, text, jsonb);
drop function if exists public.ponto_salvar(text, jsonb, boolean);
drop function if exists public.ponto_excluir(text, uuid);
