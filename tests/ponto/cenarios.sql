-- Cenários do ponto no banco local de desenvolvimento (dados fictícios).
-- Rodar: psql -d ponto_dev -f tests/ponto/ambiente.sql -f supabase/migrations/20261206120000_ponto_horas.sql -f tests/ponto/cenarios.sql
\set ON_ERROR_STOP 1
create or replace function public.t_ok(cond boolean, nome text) returns void language plpgsql as $$
begin if cond is distinct from true then raise exception 'FALHOU: %', nome; end if; raise notice 'ok  %', nome; end $$;
create or replace function public.t_dia(t timestamptz) returns date language sql as $$ select (t at time zone 'America/Sao_Paulo')::date $$;
create or replace function public.t_trab(j uuid) returns interval language sql as $$
  select coalesce(sum(coalesce(fim, now()) - inicio), '0') from ponto.bloco where jornada_id = j and tipo = 'trabalho' $$;
grant execute on function public.t_ok(boolean, text), public.t_trab(uuid), public.t_dia(timestamptz) to authenticated;
-- só para conferir nos testes: leitura direta das tabelas (no sistema real elas ficam fechadas)
grant usage on schema ponto to authenticated; grant select on all tables in schema ponto to authenticated;
create policy t_leitura on ponto.jornada for select to authenticated using (true);
create policy t_leitura on ponto.bloco for select to authenticated using (true);
create policy t_leitura on ponto.historico for select to authenticated using (true);
grant update, select on public.app_workspace to authenticated; -- simula o portal lançando/renomeando serviços

-- usuário sem acesso de administrador
set role authenticated;
select set_config('teste.uid', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  begin perform public.ponto_dados(); perform t_ok(false, 'não administrador é barrado');
  exception when insufficient_privilege then perform t_ok(true, 'não administrador é barrado'); end;
end $$;
select set_config('teste.uid', '11111111-1111-1111-1111-111111111111', false);

do $$
declare r jsonb; t0 timestamptz := date_trunc('minute', now()) - interval '5 hours'; j uuid; b1 uuid; n int; tot interval; x record;
  em text;
begin
  -- 1. dispensar o card não grava nada: sem comandos, sem ponto
  r := public.ponto_dados();
  perform t_ok(r->'aberta' = 'null'::jsonb and jsonb_array_length(r->'jornadas') = 0, '1. sem ponto até confirmar o início');

  -- 2. iniciar sem classificar
  r := public.ponto_comando('c-ini-1', 'iniciar', jsonb_build_object('em', t0));
  j := (r->'aberta'->>'id')::uuid; b1 := (r->'aberta'->'blocos'->0->>'id')::uuid;
  perform t_ok(j is not null and (r->'aberta'->>'inicio')::timestamptz = t0, '2. início gravado no instante do toque');
  perform t_ok(r->'aberta'->'blocos'->0->>'vinculo' is null and r->'aberta'->'blocos'->0->>'atividade' is null, '2. começa sem classificação');

  -- 3. mesmo comando repetido (falha de conexão): não duplica
  r := public.ponto_comando('c-ini-1', 'iniciar', jsonb_build_object('em', t0));
  select count(*) into n from ponto.jornada where excluida_em is null;
  perform t_ok((r->>'repetido')::boolean and n = 1, '3. repetir o comando não grava duas vezes');

  -- 4. outra aba/aparelho tenta bater ponto de novo: recebe a mesma sessão
  r := public.ponto_comando('c-ini-2-outra-aba', 'iniciar', '{}'::jsonb);
  select count(*) into n from ponto.jornada where excluida_em is null;
  perform t_ok(r->>'aviso' = 'ja_aberta' and (r->'aberta'->>'id')::uuid = j and n = 1, '4. sessão única com duas abas/aparelhos');

  -- 5. classificar depois
  r := public.ponto_comando('c-cls-1', 'classificar', jsonb_build_object('bloco_id', b1, 'servico', jsonb_build_object('vinculo', 'servico', 'ref_uid', 'sv1'), 'atividade', jsonb_build_object('codigo', 'execucao')));
  select * into x from ponto.bloco where id = b1;
  perform t_ok(x.vinculo = 'servico' and x.ref_nome = 'TCC' and x.cliente_id = 'CR-901' and x.cliente_nome = 'Aluna Fictícia Um' and x.servico_codigo = 'SV-901' and x.atividade = 'execucao', '5. classificação posterior usa cliente e tipo do trabalho');

  -- 6. trocar serviço: fecha e abre no mesmo instante
  r := public.ponto_comando('c-tr-1', 'trocar', jsonb_build_object('em', t0 + interval '1 hour', 'servico', jsonb_build_object('vinculo', 'tipo', 'ref_uid', 'cat-slide'), 'atividade', jsonb_build_object('codigo', 'revisao')));
  select fim into x from ponto.bloco where id = b1;
  perform t_ok(x.fim = t0 + interval '1 hour', '6. trecho anterior fechado no instante da troca');
  perform t_ok(exists (select 1 from ponto.bloco where jornada_id = j and inicio = t0 + interval '1 hour' and fim is null and vinculo = 'tipo' and tipo_nome = 'Slides' and atividade = 'revisao'), '6. novo trecho começa no mesmo instante');

  -- 7. pausar e retomar (retomar mantém a classificação)
  perform public.ponto_comando('c-pa-1', 'pausar', jsonb_build_object('em', t0 + interval '90 minutes'));
  r := public.ponto_comando('c-pa-1b', 'pausar', jsonb_build_object('em', t0 + interval '91 minutes'));
  perform t_ok(r->>'aviso' = 'ja_pausado', '7. pausar duas vezes não cria outra pausa');
  begin perform public.ponto_comando('c-tr-pausa', 'trocar', jsonb_build_object('servico', jsonb_build_object('vinculo', 'sem')));
    perform t_ok(false, '7. trocar em pausa pede para retomar');
  exception when raise_exception then perform t_ok(sqlerrm like '%Retomar%', '7. trocar em pausa pede para retomar'); end;
  perform public.ponto_comando('c-re-1', 'retomar', jsonb_build_object('em', t0 + interval '105 minutes'));
  perform t_ok(exists (select 1 from ponto.bloco where jornada_id = j and inicio = t0 + interval '105 minutes' and tipo = 'trabalho' and tipo_nome = 'Slides' and atividade = 'revisao'), '7. retomar mantém serviço e atividade');

  -- 8. trocar só a atividade (WhatsApp) mantém o serviço
  perform public.ponto_comando('c-tr-2', 'trocar', jsonb_build_object('em', t0 + interval '2 hours', 'atividade', jsonb_build_object('codigo', 'whatsapp')));
  perform t_ok(exists (select 1 from ponto.bloco where jornada_id = j and inicio = t0 + interval '2 hours' and tipo_nome = 'Slides' and atividade = 'whatsapp'), '8. trocar atividade mantém o serviço');

  -- 9. encerrar: 1h + 30min + 15min + 30min = 2h15 líquidas (pausa de 15 min fora)
  r := public.ponto_comando('c-fim-1', 'encerrar', jsonb_build_object('em', t0 + interval '150 minutes'));
  tot := t_trab(j);
  perform t_ok(r->'aberta' = 'null'::jsonb and tot = interval '2 hours 15 minutes', '9. total líquido sem pausas e sem minuto em dobro (' || tot || ')');
  select count(*) into n from ponto.bloco b1x join ponto.bloco b2x on b1x.jornada_id = b2x.jornada_id and b1x.id < b2x.id and b1x.inicio < b2x.fim and b2x.inicio < b1x.fim where b1x.jornada_id = j;
  perform t_ok(n = 0, '9. nenhum trecho sobreposto');

  -- 10. ajuste em trabalho já entregue (sv2): nova sessão no mesmo trabalho
  r := public.ponto_comando('c-ini-aj', 'iniciar', jsonb_build_object('em', t0 + interval '3 hours', 'servico', jsonb_build_object('vinculo', 'servico', 'ref_uid', 'sv2'), 'atividade', jsonb_build_object('codigo', 'ajustes')));
  r := public.ponto_comando('c-fim-aj', 'encerrar', jsonb_build_object('em', t0 + interval '215 minutes'));
  select sum(fim - inicio) into tot from ponto.bloco where ref_uid = 'sv2' and tipo = 'trabalho';
  perform t_ok(tot = interval '35 minutes', '10. ajuste registrado no mesmo trabalho entregue');

  -- 11. lançamento manual que se sobrepõe: aviso antes de salvar e bloqueio
  r := public.ponto_salvar('c-man-ver', jsonb_build_object('blocos', jsonb_build_array(jsonb_build_object('tipo', 'trabalho', 'inicio', t0 + interval '30 minutes', 'fim', t0 + interval '70 minutes'))), true);
  perform t_ok(jsonb_array_length(r->'conflitos') = 1, '11. sobreposição avisada antes de salvar');
  begin perform public.ponto_salvar('c-man-sob', jsonb_build_object('blocos', jsonb_build_array(jsonb_build_object('tipo', 'trabalho', 'inicio', t0 + interval '30 minutes', 'fim', t0 + interval '70 minutes'))), false);
    perform t_ok(false, '11. sobreposição não é gravada');
  exception when raise_exception then perform t_ok(sqlerrm like '%sobrepõe%', '11. sobreposição não é gravada'); end;

  -- 12. lançamento manual de horário esquecido (ontem), sem classificar a atividade
  r := public.ponto_salvar('c-man-1', jsonb_build_object('blocos', jsonb_build_array(
        jsonb_build_object('tipo', 'trabalho', 'inicio', t0 - interval '1 day', 'fim', t0 - interval '1 day' + interval '40 minutes', 'servico', jsonb_build_object('vinculo', 'outro', 'desc', 'Planilha de controle')),
        jsonb_build_object('tipo', 'pausa', 'inicio', t0 - interval '1 day' + interval '40 minutes', 'fim', t0 - interval '1 day' + interval '50 minutes'),
        jsonb_build_object('tipo', 'trabalho', 'inicio', t0 - interval '1 day' + interval '50 minutes', 'fim', t0 - interval '1 day' + interval '80 minutes', 'servico', jsonb_build_object('vinculo', 'sem')))), false);
  perform t_ok(exists (select 1 from ponto.jornada where id = (r->>'jornada_id')::uuid and origem = 'manual' and conferida_em is not null) and t_trab((r->>'jornada_id')::uuid) = interval '70 minutes', '12. lançamento manual com pausa (70 min líquidos)');
  perform t_ok(exists (select 1 from ponto.bloco where outro_desc = 'Planilha de controle' and vinculo = 'outro'), '12. "Outro" com descrição livre, sem cadastrar no catálogo');

  -- 13. correção do início do primeiro ponto (comecei 10 min antes)
  r := public.ponto_salvar('c-cor-1', jsonb_build_object('id', j, 'blocos', jsonb_build_array(
        jsonb_build_object('tipo', 'trabalho', 'inicio', t0 - interval '10 minutes', 'fim', t0 + interval '1 hour', 'servico', jsonb_build_object('vinculo', 'servico', 'ref_uid', 'sv1'), 'atividade', jsonb_build_object('codigo', 'execucao')),
        jsonb_build_object('tipo', 'trabalho', 'inicio', t0 + interval '1 hour', 'fim', t0 + interval '90 minutes', 'servico', jsonb_build_object('vinculo', 'tipo', 'ref_uid', 'cat-slide'), 'atividade', jsonb_build_object('codigo', 'revisao')),
        jsonb_build_object('tipo', 'pausa', 'inicio', t0 + interval '90 minutes', 'fim', t0 + interval '105 minutes'),
        jsonb_build_object('tipo', 'trabalho', 'inicio', t0 + interval '105 minutes', 'fim', t0 + interval '120 minutes', 'servico', jsonb_build_object('vinculo', 'tipo', 'ref_uid', 'cat-slide'), 'atividade', jsonb_build_object('codigo', 'revisao')),
        jsonb_build_object('tipo', 'trabalho', 'inicio', t0 + interval '120 minutes', 'fim', t0 + interval '150 minutes', 'servico', jsonb_build_object('vinculo', 'tipo', 'ref_uid', 'cat-slide'), 'atividade', jsonb_build_object('codigo', 'whatsapp')))), false);
  perform t_ok(t_trab(j) = interval '2 hours 25 minutes' and (select inicio from ponto.jornada where id = j) = t0 - interval '10 minutes', '13. correção do início recalcula o total (2h25)');
  perform t_ok(exists (select 1 from ponto.historico where jornada_id = j and acao = 'correcao' and antes is not null), '13. correção fica no histórico');

  -- 14. trabalho novo lançado no portal aparece sem recadastro
  update public.app_workspace set data = jsonb_set(data, '{services}', (data->'services') || jsonb_build_array(jsonb_build_object('_uid', 'sv3', 'ID Serviço', 'SV-903', '_clientId', 'CR-902', 'Cliente', 'Aluno Fictício Dois', 'Serviço/Projeto', 'Relatório de estágio', 'Status Entrega', 'Em produção'))) where id = 'nova_empresa_main';
  r := public.ponto_comando('c-ini-sv3', 'iniciar', jsonb_build_object('servico', jsonb_build_object('vinculo', 'servico', 'ref_uid', 'sv3')));
  perform t_ok(r->'aberta'->'blocos'->0->>'ref_nome' = 'Relatório de estágio', '14. serviço novo disponível sem recadastro');

  -- 15. renomear o trabalho no portal não muda o histórico
  update public.app_workspace set data = jsonb_set(data, '{services,0,Serviço/Projeto}', '"TCC II"') where id = 'nova_empresa_main';
  perform t_ok(exists (select 1 from ponto.bloco where ref_uid = 'sv1' and ref_nome = 'TCC'), '15. renomear preserva o nome no histórico');
  -- trabalho apagado do portal: corrigir horários mantendo a classificação gravada (copiar_de)
  update public.app_workspace set data = jsonb_set(data, '{services}', (select jsonb_agg(e) from jsonb_array_elements(data->'services') e where e->>'_uid' <> 'sv1')) where id = 'nova_empresa_main';
  select id into b1 from ponto.bloco where jornada_id = j and ref_uid = 'sv1';
  perform public.ponto_salvar('c-cor-cp', jsonb_build_object('id', j, 'blocos', (
    select jsonb_agg(case when b.id = b1 then jsonb_build_object('tipo', b.tipo, 'inicio', b.inicio - interval '5 minutes', 'fim', b.fim, 'copiar_de', b.id)
                          else jsonb_build_object('tipo', b.tipo, 'inicio', b.inicio, 'fim', b.fim, 'copiar_de', b.id) end order by b.inicio)
    from ponto.bloco b where b.jornada_id = j)), false);
  perform t_ok(exists (select 1 from ponto.bloco where jornada_id = j and ref_uid = 'sv1' and ref_nome = 'TCC' and cliente_id = 'CR-901' and atividade = 'execucao' and inicio = t0 - interval '15 minutes')
    and t_trab(j) = interval '2 hours 30 minutes', '15. corrigir horário de trabalho apagado do portal mantém a classificação');

  -- 16. tentativa de correção do ponto aberto sem deixar o último trecho aberto
  begin perform public.ponto_salvar('c-cor-ab', jsonb_build_object('id', (r->'aberta'->>'id'), 'blocos', jsonb_build_array(jsonb_build_object('tipo', 'trabalho', 'inicio', now() - interval '5 minutes', 'fim', now()))), false);
    perform t_ok(false, '16. ponto aberto precisa continuar aberto na correção');
  exception when raise_exception then perform t_ok(sqlerrm like '%continua aberto%', '16. ponto aberto precisa continuar aberto na correção'); end;
  -- corrigir o início do ponto em andamento (comecei 20 min antes)
  r := public.ponto_salvar('c-cor-ab2', jsonb_build_object('id', (r->'aberta'->>'id'), 'blocos', jsonb_build_array(jsonb_build_object('tipo', 'trabalho', 'inicio', date_trunc('second', now()) - interval '20 minutes', 'servico', jsonb_build_object('vinculo', 'servico', 'ref_uid', 'sv3')))), false);
  perform t_ok(r->'aberta' <> 'null'::jsonb and (r->'aberta'->>'inicio')::timestamptz = date_trunc('second', now()) - interval '20 minutes', '16. corrigir o início do ponto em andamento');
  perform public.ponto_comando('c-fim-sv3', 'encerrar', '{}'::jsonb);

  -- 17. exclusão de lançamento feito por engano
  r := public.ponto_salvar('c-man-err', jsonb_build_object('blocos', jsonb_build_array(jsonb_build_object('tipo', 'trabalho', 'inicio', t0 - interval '3 days', 'fim', t0 - interval '3 days' + interval '5 minutes'))), false);
  r := public.ponto_excluir('c-exc-1', (r->>'jornada_id')::uuid);
  perform t_ok(not exists (select 1 from jsonb_array_elements(r->'jornadas') e where (e->>'inicio')::timestamptz = t0 - interval '3 days'), '17. ponto excluído sai dos registros');
end $$;

-- 18. ponto esquecido aberto desde ontem (fixture direta: o aparelho não aceita instantes de mais de 12 h)
reset role;
insert into ponto.jornada (id, user_id, inicio) values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' - interval '4 hours');
insert into ponto.bloco (jornada_id, tipo, inicio, vinculo, atividade) values ('aaaaaaaa-0000-0000-0000-000000000001', 'trabalho', date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' - interval '4 hours', 'sem', 'gestao');
set role authenticated;
do $$
declare r jsonb; ini timestamptz := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' - interval '4 hours'; j uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
begin
  r := public.ponto_dados();
  perform t_ok((r->'aberta'->>'id')::uuid = j and t_dia((r->'aberta'->>'inicio')::timestamptz) < (r->>'hoje')::date, '18. ponto aberto desde ontem é recuperado (pendência)');
  -- encerrar informando o horário real (22:00 de ontem): conferido, a madrugada não conta
  r := public.ponto_comando('c-fim-ontem', 'encerrar', jsonb_build_object('fim', ini + interval '2 hours'));
  perform t_ok(t_trab(j) = interval '2 hours' and exists (select 1 from ponto.jornada where id = j and conferida_em is not null and fim = ini + interval '2 hours'), '18. horário real informado; madrugada não contada');
end $$;
