-- Ponto e Horas (v4.10.0)
-- Registro do tempo real de trabalho: jornadas (ponto aberto/encerrado), blocos de trabalho e de pausa,
-- classificação por serviço e atividade, correções e lançamentos manuais.
-- Alteração aditiva: cria só o esquema "ponto" e funções públicas novas "ponto_*".
-- Nenhuma tabela, política RLS, registro, função ou regra existente é modificada.
-- Os serviços e tipos vêm da base oficial (public.app_workspace): nada é recadastrado aqui. Cada bloco guarda
-- o nome do serviço, do tipo e do cliente no momento do registro, então renomear ou arquivar um item
-- não muda o histórico.

create schema if not exists ponto;
revoke all on schema ponto from public, anon, authenticated;

/* Jornada: do "Bater ponto" ao "Encerrar" (ou um lançamento manual) */
create table if not exists ponto.jornada (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  inicio timestamptz not null,
  fim timestamptz,
  origem text not null default 'ponto' check (origem in ('ponto', 'manual')),
  conferida_em timestamptz,            -- horário real confirmado ou corrigido (jornada que passou da meia-noite)
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz not null default now(),
  excluida_em timestamptz,
  constraint jornada_fim_depois check (fim is null or fim > inicio)
);
-- uma única jornada aberta por usuário, mesmo com várias abas ou aparelhos
create unique index if not exists jornada_uma_aberta on ponto.jornada (user_id) where fim is null and excluida_em is null;
create index if not exists jornada_user_inicio on ponto.jornada (user_id, inicio);

/* Bloco: trecho contínuo de trabalho (com uma classificação) ou de pausa */
create table if not exists ponto.bloco (
  id uuid primary key default gen_random_uuid(),
  jornada_id uuid not null references ponto.jornada (id),
  tipo text not null check (tipo in ('trabalho', 'pausa')),
  inicio timestamptz not null,
  fim timestamptz,
  vinculo text check (vinculo in ('servico', 'tipo', 'sem', 'outro')),  -- vazio = ainda sem classificação
  ref_uid text,          -- _uid do serviço lançado (vinculo servico) ou do item do catálogo (vinculo tipo)
  ref_nome text,         -- nome no momento do registro
  tipo_nome text,        -- tipo de serviço no momento do registro
  cliente_id text,
  cliente_nome text,
  servico_codigo text,
  outro_desc text,
  atividade text check (atividade in ('execucao', 'portais', 'revisao', 'ajustes', 'whatsapp', 'gestao', 'outro')),
  atividade_desc text,
  constraint bloco_fim_depois check (fim is null or fim > inicio)
);
create unique index if not exists bloco_um_aberto on ponto.bloco (jornada_id) where fim is null;
create index if not exists bloco_jornada on ponto.bloco (jornada_id, inicio);
create index if not exists bloco_ref on ponto.bloco (ref_uid);

/* Comandos já aplicados: repetir o mesmo comando (falha de conexão) nunca grava duas vezes */
create table if not exists ponto.comando (
  id text primary key,
  user_id uuid not null,
  acao text not null,
  em timestamptz not null default now()
);

/* Histórico de correções, conferências e exclusões */
create table if not exists ponto.historico (
  id bigserial primary key,
  jornada_id uuid not null,
  user_id uuid not null,
  em timestamptz not null default now(),
  acao text not null,
  antes jsonb,
  depois jsonb
);

alter table ponto.jornada enable row level security;
alter table ponto.bloco enable row level security;
alter table ponto.comando enable row level security;
alter table ponto.historico enable row level security;
revoke all on all tables in schema ponto from public, anon, authenticated;
revoke all on all sequences in schema ponto from public, anon, authenticated;

/* ---------- Datas no fuso de Brasília ---------- */
create or replace function ponto.dia(t timestamptz) returns date language sql immutable as $$
  select (t at time zone 'America/Sao_Paulo')::date $$;

-- Instante enviado pelo aparelho (momento real do toque). Só é aceito se for plausível; senão vale o relógio do servidor.
create or replace function ponto.instante(v text) returns timestamptz language plpgsql stable as $$
declare t timestamptz;
begin
  if coalesce(btrim(v), '') = '' then return now(); end if;
  t := v::timestamptz;
  if t > now() + interval '1 minute' or t < now() - interval '12 hours' then return now(); end if;
  return least(t, now());
exception when others then return now();
end $$;

create or replace function ponto.ts(v text) returns timestamptz language plpgsql stable as $$
begin
  if coalesce(btrim(v), '') = '' then return null; end if;
  return v::timestamptz;
exception when others then raise exception 'Horário inválido: %', v;
end $$;

/* ---------- Classificação a partir da base oficial ----------
   p: {"servico": {"vinculo": "servico"|"tipo"|"sem"|"outro", "ref_uid": "...", "desc": "..."},
       "atividade": {"codigo": "...", "desc": "..."}}
   Devolve só as chaves informadas (permite classificar serviço e atividade em momentos diferentes). */
create or replace function ponto.classificar(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s jsonb := p->'servico'; a jsonb := p->'atividade'; w jsonb; r jsonb; out jsonb := '{}'::jsonb; v text; cod text;
begin
  if p ? 'servico' then
    v := nullif(s->>'vinculo', '');
    if s is null or jsonb_typeof(s) = 'null' or v is null then
      out := out || jsonb_build_object('vinculo', null, 'ref_uid', null, 'ref_nome', null, 'tipo_nome', null, 'cliente_id', null, 'cliente_nome', null, 'servico_codigo', null, 'outro_desc', null);
    elsif v = 'sem' then
      out := out || jsonb_build_object('vinculo', 'sem', 'ref_uid', null, 'ref_nome', null, 'tipo_nome', null, 'cliente_id', null, 'cliente_nome', null, 'servico_codigo', null, 'outro_desc', null);
    elsif v = 'outro' then
      if coalesce(btrim(s->>'desc'), '') = '' then raise exception 'Descreva o que é o "Outro".'; end if;
      out := out || jsonb_build_object('vinculo', 'outro', 'ref_uid', null, 'ref_nome', null, 'tipo_nome', null, 'cliente_id', null, 'cliente_nome', null, 'servico_codigo', null, 'outro_desc', left(btrim(s->>'desc'), 200));
    elsif v in ('servico', 'tipo') then
      select data into w from public.app_workspace where id = 'nova_empresa_main';
      select x into r from jsonb_array_elements(coalesce(w->(case when v = 'servico' then 'services' else 'serviceCatalog' end), '[]'::jsonb)) x
        where x->>'_uid' = s->>'ref_uid' limit 1;
      if r is null then raise exception 'Esse % não foi encontrado na base. Atualize a tela e escolha de novo.', case when v = 'servico' then 'trabalho' else 'tipo de serviço' end; end if;
      if v = 'servico' then
        out := out || jsonb_build_object('vinculo', 'servico', 'ref_uid', r->>'_uid', 'ref_nome', coalesce(nullif(r->>'Serviço/Projeto', ''), 'Serviço'),
          'tipo_nome', coalesce(nullif(r->>'Serviço/Projeto', ''), 'Serviço'), 'cliente_id', nullif(r->>'_clientId', ''), 'cliente_nome', nullif(r->>'Cliente', ''),
          'servico_codigo', nullif(r->>'ID Serviço', ''), 'outro_desc', null);
      else
        out := out || jsonb_build_object('vinculo', 'tipo', 'ref_uid', r->>'_uid', 'ref_nome', coalesce(nullif(r->>'Serviço', ''), 'Tipo de serviço'),
          'tipo_nome', coalesce(nullif(r->>'Serviço', ''), 'Tipo de serviço'), 'cliente_id', null, 'cliente_nome', null, 'servico_codigo', null, 'outro_desc', null);
      end if;
    else
      raise exception 'Vínculo de serviço inválido.';
    end if;
  end if;
  if p ? 'atividade' then
    cod := nullif(a->>'codigo', '');
    if cod is not null and cod not in ('execucao', 'portais', 'revisao', 'ajustes', 'whatsapp', 'gestao', 'outro') then raise exception 'Atividade inválida.'; end if;
    if cod = 'outro' and coalesce(btrim(a->>'desc'), '') = '' then raise exception 'Descreva a atividade "Outro".'; end if;
    out := out || jsonb_build_object('atividade', cod, 'atividade_desc', case when cod = 'outro' then left(btrim(a->>'desc'), 200) else null end);
  end if;
  return out;
end $$;

-- grava a classificação (só as chaves presentes) num bloco
create or replace function ponto.aplicar(b uuid, c jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  update ponto.bloco set
    vinculo = case when c ? 'vinculo' then c->>'vinculo' else vinculo end,
    ref_uid = case when c ? 'vinculo' then c->>'ref_uid' else ref_uid end,
    ref_nome = case when c ? 'vinculo' then c->>'ref_nome' else ref_nome end,
    tipo_nome = case when c ? 'vinculo' then c->>'tipo_nome' else tipo_nome end,
    cliente_id = case when c ? 'vinculo' then c->>'cliente_id' else cliente_id end,
    cliente_nome = case when c ? 'vinculo' then c->>'cliente_nome' else cliente_nome end,
    servico_codigo = case when c ? 'vinculo' then c->>'servico_codigo' else servico_codigo end,
    outro_desc = case when c ? 'vinculo' then c->>'outro_desc' else outro_desc end,
    atividade = case when c ? 'atividade' then c->>'atividade' else atividade end,
    atividade_desc = case when c ? 'atividade' then c->>'atividade_desc' else atividade_desc end
  where id = b;
end $$;

/* ---------- Leitura ---------- */
create or replace function ponto.jornada_json(j ponto.jornada) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', j.id, 'inicio', j.inicio, 'fim', j.fim, 'origem', j.origem, 'conferida_em', j.conferida_em,
    'criada_em', j.criada_em, 'atualizada_em', j.atualizada_em,
    'blocos', coalesce((select jsonb_agg(to_jsonb(b) - 'jornada_id' order by b.inicio) from ponto.bloco b where b.jornada_id = j.id), '[]'::jsonb)) $$;

create or replace function ponto.estado(u uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'agora', now(),
    'hoje', ponto.dia(now()),
    'aberta', (select ponto.jornada_json(j) from ponto.jornada j where j.user_id = u and j.fim is null and j.excluida_em is null limit 1),
    'jornadas', coalesce((select jsonb_agg(ponto.jornada_json(j) order by j.inicio) from ponto.jornada j where j.user_id = u and j.excluida_em is null), '[]'::jsonb)
  ) $$;

create or replace function ponto.exigir_admin() returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_app_admin() then raise exception 'Acesso não autorizado.' using errcode = '42501'; end if;
  return auth.uid();
end $$;

create or replace function public.ponto_dados() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  return ponto.estado(ponto.exigir_admin());
end $$;

/* ---------- Comandos do ponto ----------
   acao: iniciar | pausar | retomar | trocar | classificar | encerrar | conferir
   p_id: identificador único gerado no aparelho; repetido = já aplicado (devolve o estado atual).
   p_dados.em: instante do toque no aparelho (usado ao tentar de novo depois de uma falha de conexão). */
create or replace function public.ponto_comando(p_id text, p_acao text, p_dados jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid := ponto.exigir_admin(); d jsonb := coalesce(p_dados, '{}'::jsonb);
  t timestamptz; j ponto.jornada; b ponto.bloco; ult ponto.bloco; c jsonb; nb uuid; aviso text; fim_real timestamptz;
begin
  if coalesce(btrim(p_id), '') = '' or length(p_id) > 80 then raise exception 'Comando sem identificação.'; end if;
  if exists (select 1 from ponto.comando k where k.id = p_id and k.user_id = u) then
    return ponto.estado(u) || jsonb_build_object('repetido', true);
  end if;
  t := ponto.instante(d->>'em');

  select * into j from ponto.jornada where user_id = u and fim is null and excluida_em is null for update;
  if found then select * into b from ponto.bloco where jornada_id = j.id and fim is null for update; end if;

  if p_acao = 'iniciar' then
    if j.id is not null then
      aviso := 'ja_aberta';
    else
      c := ponto.classificar(jsonb_build_object('servico', d->'servico', 'atividade', d->'atividade'));
      begin
        insert into ponto.jornada (user_id, inicio) values (u, t) returning * into j;
      exception when unique_violation then
        aviso := 'ja_aberta';
      end;
      if aviso is null then
        insert into ponto.bloco (jornada_id, tipo, inicio) values (j.id, 'trabalho', t) returning id into nb;
        perform ponto.aplicar(nb, c);
      end if;
    end if;

  elsif p_acao in ('pausar', 'retomar', 'trocar', 'encerrar') then
    if j.id is null then raise exception 'Não há ponto aberto. Toque em "Bater ponto" para começar.'; end if;
    if b.id is null then raise exception 'O ponto aberto está sem um trecho em andamento. Corrija em Ponto e horas.'; end if;

    if p_acao = 'encerrar' and nullif(d->>'fim', '') is not null then
      fim_real := ponto.ts(d->>'fim');                    -- horário real informado (ponto esquecido aberto)
      if fim_real > now() + interval '1 minute' then raise exception 'O horário de encerramento não pode ficar no futuro.'; end if;
      if fim_real <= b.inicio then raise exception 'O horário informado é anterior ao último trecho registrado (%). Use a correção do ponto para ajustar os trechos.', to_char(b.inicio at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'); end if;
      t := fim_real;
    end if;
    if t < b.inicio then t := b.inicio; end if;

    if p_acao = 'pausar' and b.tipo = 'pausa' then aviso := 'ja_pausado';
    elsif p_acao = 'retomar' and b.tipo = 'trabalho' then aviso := 'ja_trabalhando';
    elsif p_acao = 'trocar' and b.tipo = 'pausa' then raise exception 'O ponto está em pausa. Toque em "Retomar" para voltar ao trabalho.';
    else
      -- fecha o trecho em andamento no mesmo instante em que o próximo começa (sem minuto em dobro)
      if t = b.inicio then delete from ponto.bloco where id = b.id;      -- trecho de duração zero não fica registrado
      else update ponto.bloco set fim = t where id = b.id; end if;

      if p_acao = 'encerrar' then
        update ponto.jornada set fim = t, atualizada_em = now(),
          conferida_em = case when fim_real is not null then now() else conferida_em end
          where id = j.id;
        if not exists (select 1 from ponto.bloco x where x.jornada_id = j.id and x.tipo = 'trabalho') then
          update ponto.jornada set excluida_em = now() where id = j.id;       -- encerrado antes de completar um segundo
        end if;
      elsif p_acao = 'pausar' then
        insert into ponto.bloco (jornada_id, tipo, inicio) values (j.id, 'pausa', t);
      else
        -- retomar mantém a classificação do último trecho de trabalho, salvo se outra for escolhida
        select * into ult from ponto.bloco x where x.jornada_id = j.id and x.tipo = 'trabalho' order by x.inicio desc limit 1;
        insert into ponto.bloco (jornada_id, tipo, inicio, vinculo, ref_uid, ref_nome, tipo_nome, cliente_id, cliente_nome, servico_codigo, outro_desc, atividade, atividade_desc)
          values (j.id, 'trabalho', t, ult.vinculo, ult.ref_uid, ult.ref_nome, ult.tipo_nome, ult.cliente_id, ult.cliente_nome, ult.servico_codigo, ult.outro_desc, ult.atividade, ult.atividade_desc)
          returning id into nb;
        c := ponto.classificar(d - 'em' - 'fim');
        perform ponto.aplicar(nb, c);
      end if;
    end if;

  elsif p_acao = 'classificar' then
    select x.* into b from ponto.bloco x join ponto.jornada y on y.id = x.jornada_id
      where x.id = (d->>'bloco_id')::uuid and y.user_id = u and y.excluida_em is null;
    if b.id is null then raise exception 'Trecho não encontrado.'; end if;
    if b.tipo <> 'trabalho' then raise exception 'Pausas não recebem classificação.'; end if;
    perform ponto.aplicar(b.id, ponto.classificar(d - 'em' - 'bloco_id'));

  elsif p_acao = 'conferir' then
    update ponto.jornada set conferida_em = now(), atualizada_em = now()
      where id = (d->>'jornada_id')::uuid and user_id = u and fim is not null and excluida_em is null;
    if not found then raise exception 'Ponto não encontrado ou ainda aberto.'; end if;
    insert into ponto.historico (jornada_id, user_id, acao) values ((d->>'jornada_id')::uuid, u, 'conferida');

  else
    raise exception 'Comando desconhecido.';
  end if;

  insert into ponto.comando (id, user_id, acao) values (p_id, u, p_acao);
  return ponto.estado(u) || jsonb_build_object('aviso', aviso);
end $$;

/* ---------- Lançamento manual e correção ----------
   p_jornada: {"id": uuid opcional (correção), "blocos": [{"tipo","inicio","fim","servico","atividade"}]}
   p_verificar = true: só confere e devolve as sobreposições, sem gravar. */
create or replace function public.ponto_salvar(p_id text, p_jornada jsonb, p_verificar boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid := ponto.exigir_admin(); jid uuid := nullif(p_jornada->>'id', '')::uuid; j ponto.jornada;
  x jsonb; i int := 0; n int; ini timestamptz; fi timestamptz; ant_fim timestamptz; ja_ini timestamptz; ja_fim timestamptz;
  conflitos jsonb := '[]'::jsonb; antes jsonb; velho jsonb; nb uuid; tem_aberto boolean := false; tipos int := 0;
begin
  if coalesce(btrim(p_id), '') = '' then raise exception 'Comando sem identificação.'; end if;
  if not p_verificar and exists (select 1 from ponto.comando k where k.id = p_id and k.user_id = u) then
    return ponto.estado(u) || jsonb_build_object('repetido', true);
  end if;
  if jid is not null then
    select * into j from ponto.jornada where id = jid and user_id = u and excluida_em is null for update;
    if j.id is null then raise exception 'Ponto não encontrado.'; end if;
  end if;
  n := jsonb_array_length(coalesce(p_jornada->'blocos', '[]'::jsonb));
  if n = 0 then raise exception 'Informe pelo menos um trecho de trabalho.'; end if;

  -- validação dos trechos (em ordem de início, sem sobreposição entre eles)
  for x in select e from jsonb_array_elements(p_jornada->'blocos') e order by ponto.ts(e->>'inicio') loop
    i := i + 1;
    ini := ponto.ts(x->>'inicio'); fi := ponto.ts(x->>'fim');
    if ini is null then raise exception 'Informe o início de todos os trechos.'; end if;
    if coalesce(x->>'tipo', '') not in ('trabalho', 'pausa') then raise exception 'Tipo de trecho inválido.'; end if;
    if x->>'tipo' = 'trabalho' then tipos := tipos + 1; end if;
    if ini > now() + interval '1 minute' then raise exception 'Um trecho começa no futuro.'; end if;
    if fi is null then
      if i < n or j.id is null or j.fim is not null then raise exception 'Informe o fim de todos os trechos.'; end if;
      tem_aberto := true;                          -- só o último trecho do ponto em andamento pode ficar aberto
    else
      if fi <= ini then raise exception 'Em um dos trechos o fim não é depois do início.'; end if;
      if fi > now() + interval '1 minute' then raise exception 'Um trecho termina no futuro.'; end if;
    end if;
    if ant_fim is not null and ini < ant_fim then raise exception 'Dois trechos se sobrepõem (%). Ajuste os horários.', to_char(ini at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'); end if;
    ant_fim := coalesce(fi, 'infinity'::timestamptz);
    if ja_ini is null then ja_ini := ini; end if;
    ja_fim := fi;
  end loop;
  if tipos = 0 then raise exception 'Informe pelo menos um trecho de trabalho.'; end if;
  if j.id is not null and j.fim is null and not tem_aberto then raise exception 'O ponto em andamento continua aberto: deixe o último trecho sem fim ou encerre o ponto antes de corrigir.'; end if;

  -- sobreposição com outros pontos registrados
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'inicio', o.inicio, 'fim', o.fim) order by o.inicio), '[]'::jsonb) into conflitos
    from ponto.jornada o
    where o.user_id = u and o.excluida_em is null and o.id is distinct from j.id
      and o.inicio < coalesce(ja_fim, 'infinity'::timestamptz) and coalesce(o.fim, now()) > ja_ini;
  if p_verificar then return jsonb_build_object('conflitos', conflitos); end if;
  if jsonb_array_length(conflitos) > 0 then
    raise exception 'Esse horário se sobrepõe a outro ponto registrado. Ajuste os horários para não contar minutos em dobro.';
  end if;

  if j.id is null then
    insert into ponto.jornada (user_id, inicio, fim, origem, conferida_em) values (u, ja_ini, ja_fim, 'manual', now()) returning * into j;
    antes := null;
  else
    antes := ponto.jornada_json(j);
    delete from ponto.bloco where jornada_id = j.id;
    update ponto.jornada set inicio = ja_ini, fim = ja_fim, conferida_em = case when ja_fim is null then conferida_em else now() end, atualizada_em = now() where id = j.id;
  end if;
  for x in select e from jsonb_array_elements(p_jornada->'blocos') e order by ponto.ts(e->>'inicio') loop
    insert into ponto.bloco (jornada_id, tipo, inicio, fim) values (j.id, x->>'tipo', ponto.ts(x->>'inicio'), ponto.ts(x->>'fim')) returning id into nb;
    if x->>'tipo' = 'trabalho' then
      if nullif(x->>'copiar_de', '') is not null then
        -- trecho já existente: mantém a classificação gravada (mesmo que o item tenha sido renomeado ou apagado no portal)
        select e into velho from jsonb_array_elements(coalesce(antes->'blocos', '[]'::jsonb)) e where e->>'id' = x->>'copiar_de' and e->>'tipo' = 'trabalho';
        if velho is not null then perform ponto.aplicar(nb, velho - 'id' - 'tipo' - 'inicio' - 'fim'); end if;
        perform ponto.aplicar(nb, ponto.classificar(x - 'tipo' - 'inicio' - 'fim' - 'copiar_de'));   -- só o que foi alterado
      else
        perform ponto.aplicar(nb, ponto.classificar(jsonb_build_object('servico', x->'servico', 'atividade', x->'atividade')));
      end if;
    end if;
  end loop;
  select * into j from ponto.jornada where id = j.id;
  insert into ponto.historico (jornada_id, user_id, acao, antes, depois) values (j.id, u, case when antes is null then 'lancamento_manual' else 'correcao' end, antes, ponto.jornada_json(j));
  insert into ponto.comando (id, user_id, acao) values (p_id, u, 'salvar');
  return ponto.estado(u) || jsonb_build_object('jornada_id', j.id);
end $$;

/* Exclusão de um ponto lançado por engano (fica no histórico; não aparece nos relatórios) */
create or replace function public.ponto_excluir(p_id text, p_jornada uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := ponto.exigir_admin(); j ponto.jornada;
begin
  if exists (select 1 from ponto.comando k where k.id = p_id and k.user_id = u) then return ponto.estado(u) || jsonb_build_object('repetido', true); end if;
  select * into j from ponto.jornada where id = p_jornada and user_id = u and excluida_em is null for update;
  if j.id is null then raise exception 'Ponto não encontrado.'; end if;
  if j.fim is null then raise exception 'Encerre o ponto antes de excluí-lo.'; end if;
  update ponto.jornada set excluida_em = now(), atualizada_em = now() where id = j.id;
  insert into ponto.historico (jornada_id, user_id, acao, antes) values (j.id, u, 'exclusao', ponto.jornada_json(j));
  insert into ponto.comando (id, user_id, acao) values (p_id, u, 'excluir');
  return ponto.estado(u);
end $$;

-- funções auxiliares com caminho de busca fixo (aviso de segurança do Supabase)
alter function ponto.dia(timestamptz) set search_path = '';
alter function ponto.instante(text) set search_path = '';
alter function ponto.ts(text) set search_path = '';

revoke all on all functions in schema ponto from public, anon, authenticated;
revoke all on function public.ponto_dados() from public, anon;
revoke all on function public.ponto_comando(text, text, jsonb) from public, anon;
revoke all on function public.ponto_salvar(text, jsonb, boolean) from public, anon;
revoke all on function public.ponto_excluir(text, uuid) from public, anon;
grant execute on function public.ponto_dados() to authenticated;
grant execute on function public.ponto_comando(text, text, jsonb) to authenticated;
grant execute on function public.ponto_salvar(text, jsonb, boolean) to authenticated;
grant execute on function public.ponto_excluir(text, uuid) to authenticated;
