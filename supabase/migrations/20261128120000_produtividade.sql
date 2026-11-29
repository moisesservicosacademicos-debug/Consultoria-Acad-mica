-- Produtividade Operacional (v3.6.0)
-- Registro permanente das obrigações (serviços, prazos avulsos, agendamentos, atividades dos portais
-- e conferências de portais), com histórico de prazos, conclusões, cancelamentos e remoções.
-- Alteração aditiva: nenhuma tabela, política RLS, registro ou regra existente é modificada.
-- O espelho é alimentado por gatilho na própria base (qualquer aparelho, artefato ou sistema que grave
-- na base atualiza o registro) e por rotina diária. Falhas no espelho nunca bloqueiam a gravação principal.

create schema if not exists produtividade;
revoke all on schema produtividade from public, anon, authenticated;

create table if not exists produtividade.obrigacao (
  chave text primary key,
  categoria text not null check (categoria in ('servicos', 'portais')),
  origem text not null check (origem in ('servico', 'prazo', 'agendamento', 'evento_portal', 'conferencia_portal')),
  ref_uid text not null,
  cliente_id text,
  cliente_nome text,
  instituicao text,
  portal_uid text,
  tipo text,
  titulo text,
  dados jsonb not null default '{}'::jsonb,
  criada_em date,
  prazo_original date,
  prazo_atual date,
  prazos jsonb not null default '[]'::jsonb,
  concluida_em date,
  situacao text not null default 'aberta' check (situacao in ('aberta', 'concluida', 'cancelada', 'removida')),
  situacao_em date,
  registro text not null default 'monitorado' check (registro in ('reconstituido', 'monitorado')),
  primeiro_registro timestamptz not null default now(),
  atualizado timestamptz not null default now(),
  revisao bigint
);
create index if not exists obrigacao_prazo_idx on produtividade.obrigacao (prazo_atual);
create index if not exists obrigacao_cliente_idx on produtividade.obrigacao (cliente_id);

create table if not exists produtividade.evento (
  id bigserial primary key,
  chave text not null references produtividade.obrigacao (chave),
  em timestamptz not null default now(),
  dia date not null default (now() at time zone 'America/Bahia')::date,
  tipo text not null,
  antes jsonb,
  depois jsonb,
  revisao bigint
);
create index if not exists evento_chave_idx on produtividade.evento (chave);
create index if not exists evento_dia_idx on produtividade.evento (dia);

create table if not exists produtividade.config (
  versao integer primary key,
  vigente_desde date not null,
  criada_em timestamptz not null default now(),
  criada_por text,
  parametros jsonb not null,
  observacao text
);

create table if not exists produtividade.snapshot (
  dia date primary key,
  config_versao integer not null,
  origem text not null check (origem in ('diario', 'reconstituido')),
  calculado_em timestamptz not null default now(),
  resultado jsonb not null
);

create table if not exists produtividade.falha (
  id bigserial primary key,
  em timestamptz not null default now(),
  etapa text,
  mensagem text
);

alter table produtividade.obrigacao enable row level security;
alter table produtividade.evento enable row level security;
alter table produtividade.config enable row level security;
alter table produtividade.snapshot enable row level security;
alter table produtividade.falha enable row level security;
revoke all on all tables in schema produtividade from public, anon, authenticated;

/* O histórico não se apaga: eventos e fotografias diárias só aceitam inclusão. */
create or replace function produtividade.somente_inclusao() returns trigger language plpgsql as $$
begin
  raise exception 'Registro histórico da produtividade não pode ser alterado nem apagado.';
end $$;
drop trigger if exists evento_somente_inclusao on produtividade.evento;
create trigger evento_somente_inclusao before update or delete on produtividade.evento for each row execute function produtividade.somente_inclusao();
drop trigger if exists snapshot_somente_inclusao on produtividade.snapshot;
create trigger snapshot_somente_inclusao before update or delete on produtividade.snapshot for each row execute function produtividade.somente_inclusao();
drop trigger if exists config_somente_inclusao on produtividade.config;
create trigger config_somente_inclusao before update or delete on produtividade.config for each row execute function produtividade.somente_inclusao();
drop trigger if exists obrigacao_sem_exclusao on produtividade.obrigacao;
create trigger obrigacao_sem_exclusao before delete on produtividade.obrigacao for each row execute function produtividade.somente_inclusao();

/* ---------- Datas ---------- */
create or replace function produtividade.hoje() returns date language sql stable as $$
  select (now() at time zone 'America/Bahia')::date $$;

-- Data informada pelo usuário: AAAA-MM-DD, DD/MM/AAAA, DD-MM-AAAA ou AAAA-MM-DDTHH:MM (hora local)
create or replace function produtividade.d(v text) returns date language plpgsql immutable as $$
declare r date; s text := btrim(coalesce(v, ''));
begin
  if s ~ '^\d{2}[/-]\d{2}[/-]\d{4}' then r := make_date(substr(s, 7, 4)::int, substr(s, 4, 2)::int, substr(s, 1, 2)::int);
  elsif s ~ '^\d{4}-\d{2}-\d{2}' then r := make_date(substr(s, 1, 4)::int, substr(s, 6, 2)::int, substr(s, 9, 2)::int);
  else return null; end if;
  if extract(year from r) < 2020 or extract(year from r) > 2040 then return null; end if;
  return r;
exception when others then return null;
end $$;

-- Carimbo de sistema (UTC ou com fuso) convertido para o dia no fuso operacional
create or replace function produtividade.dts(v text) returns date language plpgsql stable as $$
declare s text := btrim(coalesce(v, '')); r date;
begin
  if s = '' then return null; end if;
  if s ~ '^\d{4}-\d{2}-\d{2}$' or s ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' then return produtividade.d(s); end if;
  r := (s::timestamptz at time zone 'America/Bahia')::date;
  if extract(year from r) < 2020 or extract(year from r) > 2040 then return null; end if;
  return r;
exception when others then return produtividade.d(s);
end $$;

/* ---------- Extração: todas as obrigações a partir da base oficial ---------- */
create or replace function produtividade.extrair(p jsonb)
returns table (
  chave text, categoria text, origem text, ref_uid text, cliente_id text, cliente_nome text, instituicao text, portal_uid text,
  tipo text, titulo text, dados jsonb, criada_em date, prazo date, prazos_fonte jsonb, concluida_em date, situacao text, situacao_em date, somente_atualizar boolean
) language plpgsql stable as $$
declare
  r jsonb; e jsonb; h jsonb; st text; fac jsonb := '{}'::jsonb;
  hist jsonb; k int; due date; pz jsonb; ativo boolean; ini date; hd date; prox date; uid text; inst text; cid text; nome text; pst text;
begin
  -- instituição do cadastro do aluno (para filtros)
  for r in select x from jsonb_array_elements(coalesce(p->'clients', '[]')) x loop
    if coalesce(r->>'ID Cliente', '') <> '' then fac := fac || jsonb_build_object(r->>'ID Cliente', coalesce(r->>'Faculdade', '')); end if;
  end loop;

  -- 1) Serviços (eventuais e extras de mensalistas)
  for r in select x from jsonb_array_elements(coalesce(p->'services', '[]')) x loop
    if coalesce(r->>'_uid', '') = '' then continue; end if;
    st := coalesce(nullif(r->>'Status Entrega', ''), 'Em produção');
    chave := 'sv:' || (r->>'_uid'); categoria := 'servicos'; origem := 'servico'; ref_uid := r->>'_uid';
    cliente_id := nullif(r->>'_clientId', ''); cliente_nome := r->>'Cliente'; instituicao := nullif(fac->>coalesce(cliente_id, ''), ''); portal_uid := null;
    tipo := coalesce(nullif(r->>'Serviço/Projeto', ''), 'Serviço'); titulo := tipo;
    dados := jsonb_build_object('codigo', r->>'ID Serviço', 'vinculo', coalesce(nullif(r->>'Vínculo do projeto', ''), case when r->>'_serviceClassV438' = 'recurring-extra' then 'Extra de recorrente' else 'Serviço eventual' end), 'status_fonte', st);
    criada_em := coalesce(produtividade.d(r->>'Data Contratação'), produtividade.dts(r->>'_createdAt'));
    prazo := produtividade.d(r->>'Data Entrega Prevista'); prazos_fonte := null; somente_atualizar := false;
    if st = 'Cancelado' then situacao := 'cancelada'; concluida_em := null; situacao_em := coalesce(produtividade.dts(r->>'_editedAt'), produtividade.hoje());
    elsif st = 'Concluído' then situacao := 'concluida';
      concluida_em := coalesce(produtividade.d(r->>'Data Entrega Real'), produtividade.d(r->>'Entrega real'), produtividade.dts(r->>'_workCompletedAt'), produtividade.dts(r->>'_editedAt'));
      situacao_em := concluida_em;
    else situacao := 'aberta'; concluida_em := null; situacao_em := null; end if;
    return next;
  end loop;

  -- 2) Prazos avulsos (os ligados a serviço já estão no serviço)
  for r in select x from jsonb_array_elements(coalesce(p->'deadlines', '[]')) x loop
    if coalesce(r->>'_uid', '') = '' then continue; end if;
    if r->>'_linkDs' = 'services' and coalesce(r->>'_linkUid', '') <> '' then continue; end if;
    st := coalesce(r->>'Status', '');
    chave := 'dl:' || (r->>'_uid'); categoria := 'servicos'; origem := 'prazo'; ref_uid := r->>'_uid';
    cliente_id := nullif(r->>'_clientId', ''); cliente_nome := r->>'Cliente/Aluno'; instituicao := nullif(fac->>coalesce(cliente_id, ''), ''); portal_uid := null;
    tipo := coalesce(nullif(r->>'Serviço', ''), 'Prazo'); titulo := coalesce(nullif(r->>'Descrição / Etapa', ''), tipo);
    dados := jsonb_build_object('codigo', r->>'ID', 'status_fonte', st);
    criada_em := coalesce(produtividade.d(r->>'Data do pedido'), produtividade.dts(r->>'_createdAt'));
    prazo := produtividade.d(r->>'Prazo previsto'); prazos_fonte := null; somente_atualizar := false;
    if st ~* 'cancel' then situacao := 'cancelada'; concluida_em := null; situacao_em := coalesce(produtividade.dts(r->>'_editedAt'), produtividade.hoje());
    elsif st ~* 'conclu' then situacao := 'concluida';
      concluida_em := coalesce(produtividade.d(r->>'Entrega real'), produtividade.dts(r->>'_workCompletedAt'), produtividade.dts(r->>'_editedAt')); situacao_em := concluida_em;
    else situacao := 'aberta'; concluida_em := null; situacao_em := null; end if;
    return next;
  end loop;

  -- 3) Agendamentos (provas, trabalhos e compromissos)
  for r in select x from jsonb_array_elements(coalesce(p->'schedules', '[]')) x loop
    if coalesce(r->>'_uid', '') = '' then continue; end if;
    st := coalesce(nullif(r->>'Situação do agendamento', ''), nullif(r->>'Status', ''), 'Pendente');
    chave := 'ag:' || (r->>'_uid'); categoria := 'servicos'; origem := 'agendamento'; ref_uid := r->>'_uid';
    cliente_id := nullif(r->>'_clientId', ''); cliente_nome := r->>'Cliente/Aluno'; instituicao := coalesce(nullif(r->>'Faculdade', ''), nullif(fac->>coalesce(cliente_id, ''), '')); portal_uid := null;
    tipo := coalesce(nullif(r->>'Tipo', ''), 'Agendamento'); titulo := coalesce(nullif(btrim(r->>'Descrição'), ''), tipo);
    dados := jsonb_build_object('codigo', r->>'ID', 'status_fonte', st, 'hora', r->>'Horário');
    criada_em := coalesce(produtividade.d(r->>'Data do registro'), produtividade.dts(r->>'_createdAt'));
    prazo := produtividade.d(r->>'Data agendada'); prazos_fonte := null; somente_atualizar := false;
    if st ~* 'cancel' then situacao := 'cancelada'; concluida_em := null; situacao_em := coalesce(produtividade.dts(r->>'_editedAt'), produtividade.hoje());
    elsif st ~* '(resolvid|conclu)' then situacao := 'concluida'; concluida_em := coalesce(produtividade.d(r->>'Concluído em'), produtividade.dts(r->>'_editedAt')); situacao_em := concluida_em;
    else situacao := 'aberta'; concluida_em := null; situacao_em := null; end if;
    return next;
  end loop;

  -- 4) Portais: atividades/trabalhos identificados (obrigação de realizar) e conferências (obrigação de conferir)
  for r in select x from jsonb_array_elements(coalesce(p->'portals', '[]')) x loop
    uid := r->>'_uid'; if coalesce(uid, '') = '' then continue; end if;
    inst := nullif(r->>'Instituição', ''); cid := nullif(r->>'_clientId', ''); nome := r->>'Cliente/Aluno';
    pst := coalesce(nullif(r->>'Status do acompanhamento', ''), 'Ativo');

    for e in select x from jsonb_array_elements(case when jsonb_typeof(r->'Eventos') = 'array' then r->'Eventos' else '[]'::jsonb end) x loop
      if coalesce(e->>'tipo', '') not in ('atividade', 'trabalho') or coalesce(e->>'id', '') = '' then continue; end if;
      chave := 'pe:' || uid || ':' || (e->>'id'); categoria := 'servicos'; origem := 'evento_portal'; ref_uid := e->>'id';
      cliente_id := cid; cliente_nome := nome; instituicao := inst; portal_uid := uid;
      tipo := case when e->>'tipo' = 'trabalho' then 'Trabalho acadêmico' else 'Atividade' end;
      titulo := coalesce(nullif(e->>'disciplina', ''), nullif(e->>'descricao', ''), tipo);
      dados := jsonb_build_object('status_fonte', e->>'status', 'liberacao', e->>'inicio');
      criada_em := coalesce(produtividade.dts(e->>'criado'), produtividade.dts(r->>'_createdAt'));
      prazo := produtividade.d(e->>'fim'); prazos_fonte := null; somente_atualizar := false;
      if e->>'status' = 'cancelado' then situacao := 'cancelada'; concluida_em := null; situacao_em := coalesce(produtividade.dts(e->>'atualizado'), produtividade.hoje());
      elsif e->>'status' = 'concluido' then situacao := 'concluida'; concluida_em := coalesce(produtividade.dts(e->>'atualizado'), produtividade.hoje()); situacao_em := concluida_em;
      else situacao := 'aberta'; concluida_em := null; situacao_em := null; end if;
      return next;
    end loop;

    /* Ciclos de conferência: cada conferência (ou reativação) abre um ciclo que vence na próxima data programada;
       ajustes de calendário alteram o prazo do ciclo aberto; a conferência seguinte o conclui;
       suspensão/encerramento cancela o ciclo (ou o regulariza com atraso, se já estava vencido). */
    select coalesce(jsonb_agg(x order by x->>'em', x->>'id'), '[]'::jsonb) into hist
      from jsonb_array_elements(case when jsonb_typeof(r->'Histórico') = 'array' then r->'Histórico' else '[]'::jsonb end) x
      where coalesce(x->>'em', '') <> '';
    prox := produtividade.d(r->>'Próxima conferência');
    categoria := 'portais'; origem := 'conferencia_portal'; cliente_id := cid; cliente_nome := nome; instituicao := inst; portal_uid := uid;
    tipo := 'Conferência de portal'; titulo := 'Conferência · ' || coalesce(inst, 'portal');
    k := 0; due := null; pz := '[]'::jsonb; ativo := true; ini := produtividade.dts(r->>'_createdAt');

    if jsonb_array_length(hist) = 0 then
      if pst = 'Ativo' and prox is not null then
        chave := 'pc:' || uid || ':0'; ref_uid := uid || ':0'; dados := jsonb_build_object('ciclo', 0);
        criada_em := ini; prazo := prox; prazos_fonte := '[]'::jsonb; concluida_em := null; situacao := 'aberta'; situacao_em := null; somente_atualizar := false;
        return next;
      end if;
      continue;
    end if;

    for h in select x from jsonb_array_elements(hist) x loop
      hd := produtividade.d(h->>'em');
      if h->>'tipo' = 'conferencia' then
        if ativo then
          chave := 'pc:' || uid || ':' || k; ref_uid := uid || ':' || k; dados := jsonb_build_object('ciclo', k, 'conferencia', h->>'id');
          criada_em := ini; prazo := due; prazos_fonte := pz; concluida_em := hd; situacao := 'concluida'; situacao_em := hd;
          somente_atualizar := (due is null); -- ciclo anterior à primeira conferência: só se já estava sendo monitorado
          return next;
        end if;
        k := k + 1; ini := hd; pz := '[]'::jsonb;
        if coalesce(h->>'encerrado', '') <> '' then ativo := false; due := null;
        else ativo := true; due := produtividade.d(h->>'proxima'); end if;
      elsif h->>'tipo' = 'ajuste' then
        if ativo and produtividade.d(h->>'proxima') is distinct from due then
          if due is not null then pz := pz || jsonb_build_array(jsonb_build_object('em', hd, 'de', due, 'para', produtividade.d(h->>'proxima'), 'fonte', 'ajuste do calendário')); end if;
          due := produtividade.d(h->>'proxima');
        end if;
      elsif h->>'tipo' = 'status' then
        if coalesce(h->>'resumo', '') ~* 'reativad' then
          if not ativo then k := k + 1; ini := hd; pz := '[]'::jsonb; due := null; ativo := true; end if;
        elsif ativo then
          chave := 'pc:' || uid || ':' || k; ref_uid := uid || ':' || k; dados := jsonb_build_object('ciclo', k, 'encerramento', h->>'resumo');
          criada_em := ini; prazo := due; prazos_fonte := pz; somente_atualizar := (due is null);
          if due is not null and hd > due then situacao := 'concluida'; concluida_em := hd; situacao_em := hd; dados := dados || '{"regularizada_por_encerramento": true}'::jsonb;
          else situacao := 'cancelada'; concluida_em := null; situacao_em := hd; end if;
          return next;
          ativo := false; due := null;
        end if;
      end if;
    end loop;

    if ativo and pst = 'Ativo' then
      -- a data em vigor no cadastro prevalece; mudanças fora do histórico do portal são anotadas pela sincronização
      if prox is not null then due := prox; end if;
      if due is not null then
        chave := 'pc:' || uid || ':' || k; ref_uid := uid || ':' || k; dados := jsonb_build_object('ciclo', k);
        criada_em := ini; prazo := due; prazos_fonte := pz; concluida_em := null; situacao := 'aberta'; situacao_em := null; somente_atualizar := false;
        return next;
      end if;
    end if;
  end loop;
end $$;

/* ---------- Sincronização: compara com o registro permanente e anota cada mudança ---------- */
create or replace function produtividade.sincronizar(p jsonb, p_rev bigint, p_inicial boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  x record; o produtividade.obrigacao%rowtype; hoje date := produtividade.hoje(); vistos text[] := '{}';
  n_novas int := 0; n_alt int := 0; n_rem int := 0; ev text; novos_prazos jsonb; total_ledger int;
begin
  for x in select * from produtividade.extrair(p) loop
    vistos := vistos || x.chave;
    select * into o from produtividade.obrigacao where chave = x.chave;
    if not found then
      if x.somente_atualizar then continue; end if;
      insert into produtividade.obrigacao (chave, categoria, origem, ref_uid, cliente_id, cliente_nome, instituicao, portal_uid, tipo, titulo, dados,
        criada_em, prazo_original, prazo_atual, prazos, concluida_em, situacao, situacao_em, registro, revisao)
      values (x.chave, x.categoria, x.origem, x.ref_uid, x.cliente_id, x.cliente_nome, x.instituicao, x.portal_uid, x.tipo, x.titulo, coalesce(x.dados, '{}'),
        x.criada_em,
        case when x.prazos_fonte is not null and jsonb_array_length(x.prazos_fonte) > 0 then produtividade.d(x.prazos_fonte->0->>'de') else x.prazo end,
        x.prazo, coalesce(x.prazos_fonte, '[]'::jsonb), x.concluida_em, x.situacao, x.situacao_em,
        case when p_inicial then 'reconstituido' else 'monitorado' end, p_rev);
      insert into produtividade.evento (chave, tipo, depois, revisao)
        values (x.chave, case when p_inicial then 'reconstituida' else 'criada' end,
          jsonb_build_object('prazo', x.prazo, 'situacao', x.situacao, 'concluida_em', x.concluida_em), p_rev);
      n_novas := n_novas + 1;
      continue;
    end if;
    if x.somente_atualizar then x.prazo := o.prazo_atual; x.prazos_fonte := o.prazos; end if; -- ciclo sem data conhecida: mantém o prazo já registrado

    -- prazo
    novos_prazos := o.prazos;
    if x.prazos_fonte is not null then
      if x.prazo is distinct from o.prazo_atual or x.prazos_fonte is distinct from o.prazos then
        -- portais: o histórico do próprio portal registra os ajustes; mudanças vistas só aqui também ficam anotadas
        novos_prazos := x.prazos_fonte;
        if x.prazo is distinct from o.prazo_atual and not exists (select 1 from jsonb_array_elements(x.prazos_fonte) q where produtividade.d(q->>'para') = x.prazo and produtividade.d(q->>'de') = o.prazo_atual) and o.prazo_atual is not null then
          novos_prazos := novos_prazos || jsonb_build_array(jsonb_build_object('em', hoje, 'de', o.prazo_atual, 'para', x.prazo, 'fonte', 'alteração observada'));
        end if;
        -- preserva alterações observadas anteriormente que o portal não registrou
        novos_prazos := novos_prazos || coalesce((select jsonb_agg(q) from jsonb_array_elements(o.prazos) q where q->>'fonte' = 'alteração observada' and not novos_prazos @> jsonb_build_array(q)), '[]'::jsonb);
        if x.prazo is distinct from o.prazo_atual then
          insert into produtividade.evento (chave, tipo, antes, depois, revisao) values (x.chave, 'prazo_alterado', jsonb_build_object('prazo', o.prazo_atual), jsonb_build_object('prazo', x.prazo), p_rev);
        end if;
      end if;
    elsif x.prazo is distinct from o.prazo_atual then
      if o.prazo_atual is not null then
        novos_prazos := o.prazos || jsonb_build_array(jsonb_build_object('em', hoje, 'de', o.prazo_atual, 'para', x.prazo, 'fonte', 'alteração observada'));
      end if;
      insert into produtividade.evento (chave, tipo, antes, depois, revisao) values (x.chave, 'prazo_alterado', jsonb_build_object('prazo', o.prazo_atual), jsonb_build_object('prazo', x.prazo), p_rev);
    end if;

    -- situação e conclusão
    ev := null;
    if o.situacao = 'removida' then ev := 'restaurada';
    elsif x.situacao is distinct from o.situacao then
      ev := case x.situacao when 'concluida' then 'concluida' when 'cancelada' then 'cancelada' when 'aberta' then 'reaberta' else x.situacao end;
    elsif x.concluida_em is distinct from o.concluida_em then ev := 'conclusao_alterada';
    end if;
    if ev is not null then
      insert into produtividade.evento (chave, tipo, antes, depois, revisao) values (x.chave, ev,
        jsonb_build_object('situacao', o.situacao, 'concluida_em', o.concluida_em), jsonb_build_object('situacao', x.situacao, 'concluida_em', x.concluida_em), p_rev);
    end if;

    if ev is not null or novos_prazos is distinct from o.prazos or x.prazo is distinct from o.prazo_atual
       or x.titulo is distinct from o.titulo or x.tipo is distinct from o.tipo or x.cliente_nome is distinct from o.cliente_nome
       or x.cliente_id is distinct from o.cliente_id or x.instituicao is distinct from o.instituicao or coalesce(x.dados, '{}') is distinct from o.dados
       or x.criada_em is distinct from o.criada_em or x.situacao_em is distinct from o.situacao_em then
      update produtividade.obrigacao set
        prazo_atual = x.prazo, prazos = novos_prazos,
        prazo_original = coalesce(o.prazo_original, x.prazo),
        concluida_em = x.concluida_em, situacao = x.situacao, situacao_em = x.situacao_em,
        titulo = x.titulo, tipo = x.tipo, cliente_nome = x.cliente_nome, cliente_id = x.cliente_id, instituicao = x.instituicao,
        dados = coalesce(x.dados, '{}'), criada_em = coalesce(o.criada_em, x.criada_em), atualizado = now(), revisao = p_rev
      where chave = x.chave;
      n_alt := n_alt + 1;
    end if;
  end loop;

  -- registros que deixaram de existir na base (exclusão/estorno): ficam marcados como removidos, nunca apagados
  select count(*) into total_ledger from produtividade.obrigacao where situacao <> 'removida';
  if coalesce(array_length(vistos, 1), 0) = 0 and total_ledger > 5 then
    insert into produtividade.falha (etapa, mensagem) values ('sincronizar', 'Extração vazia com registro existente; remoções não aplicadas por segurança.');
  else
    for o in select * from produtividade.obrigacao where situacao <> 'removida' and not (chave = any (vistos)) loop
      update produtividade.obrigacao set situacao = 'removida', situacao_em = hoje, atualizado = now(), revisao = p_rev where chave = o.chave;
      insert into produtividade.evento (chave, tipo, antes, depois, revisao) values (o.chave, 'removida', jsonb_build_object('situacao', o.situacao, 'concluida_em', o.concluida_em), jsonb_build_object('situacao', 'removida'), p_rev);
      n_rem := n_rem + 1;
    end loop;
  end if;
  return jsonb_build_object('novas', n_novas, 'alteradas', n_alt, 'removidas', n_rem, 'vistas', coalesce(array_length(vistos, 1), 0));
end $$;
revoke all on function produtividade.sincronizar(jsonb, bigint, boolean) from public, anon, authenticated;

/* ---------- Gatilho: cada gravação na base atualiza o registro (nunca bloqueia a gravação) ---------- */
create or replace function produtividade.trg_sincronizar() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform produtividade.sincronizar(new.data, new.revision, false);
  exception when others then
    begin insert into produtividade.falha (etapa, mensagem) values ('gatilho', sqlerrm); exception when others then null; end;
  end;
  return null;
end $$;
drop trigger if exists trg_produtividade_sincronizar on public.app_workspace;
create trigger trg_produtividade_sincronizar after update of data on public.app_workspace
  for each row when (new.id = 'nova_empresa_main') execute function produtividade.trg_sincronizar();

/* ---------- Leitura para o painel (somente administrador) ---------- */
create or replace function produtividade.pacote() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'hoje', produtividade.hoje(),
    'gerado_em', now(),
    'obrigacoes', coalesce((select jsonb_agg(to_jsonb(o) - 'revisao' order by o.prazo_atual nulls last, o.chave) from produtividade.obrigacao o), '[]'::jsonb),
    'eventos', coalesce((select jsonb_agg(jsonb_build_object('chave', e.chave, 'em', e.em, 'dia', e.dia, 'tipo', e.tipo, 'antes', e.antes, 'depois', e.depois) order by e.id) from produtividade.evento e), '[]'::jsonb),
    'configs', coalesce((select jsonb_agg(to_jsonb(c) order by c.versao) from produtividade.config c), '[]'::jsonb),
    'snapshots', coalesce((select jsonb_agg(jsonb_build_object('dia', s.dia, 'config_versao', s.config_versao, 'origem', s.origem, 'calculado_em', s.calculado_em, 'resultado', s.resultado) order by s.dia) from produtividade.snapshot s), '[]'::jsonb),
    'falhas_30d', (select count(*) from produtividade.falha f where f.em > now() - interval '30 days'),
    'ultima_sincronizacao', (select max(atualizado) from produtividade.obrigacao)
  ) $$;

create or replace function public.produtividade_dados() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_app_admin() then raise exception 'Acesso não autorizado.' using errcode = '42501'; end if;
  return produtividade.pacote();
end $$;
revoke all on function public.produtividade_dados() from public, anon;
grant execute on function public.produtividade_dados() to authenticated;

/* Nova versão de pesos, metas e critérios (as anteriores ficam preservadas) */
create or replace function public.produtividade_salvar_config(p_parametros jsonb, p_observacao text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v int; ps jsonb := p_parametros; soma numeric;
begin
  if not private.is_app_admin() then raise exception 'Acesso não autorizado.' using errcode = '42501'; end if;
  if jsonb_typeof(ps) <> 'object' then raise exception 'Parâmetros inválidos.'; end if;
  soma := coalesce((ps->'pesos'->>'servicos')::numeric, -1) + coalesce((ps->'pesos'->>'portais')::numeric, -1);
  if soma <> 100 then raise exception 'Os pesos de serviços e portais devem somar 100%%.'; end if;
  soma := coalesce((ps->'componentes'->>'prazos')::numeric, -1) + coalesce((ps->'componentes'->>'pendencias')::numeric, -1);
  if soma <> 100 then raise exception 'Os pesos de prazos e pendências devem somar 100%%.'; end if;
  if coalesce((ps->>'meta')::numeric, -1) not between 1 and 100 then raise exception 'A meta deve ficar entre 1%% e 100%%.'; end if;
  if jsonb_typeof(ps->'faixas') <> 'array' or jsonb_array_length(ps->'faixas') < 2 then raise exception 'Informe as faixas de classificação.'; end if;
  select coalesce(max(versao), 0) + 1 into v from produtividade.config;
  insert into produtividade.config (versao, vigente_desde, criada_por, parametros, observacao)
    values (v, produtividade.hoje(), (select email from auth.users where id = auth.uid()), ps, nullif(btrim(coalesce(p_observacao, '')), ''));
  return jsonb_build_object('versao', v, 'vigente_desde', produtividade.hoje());
end $$;
revoke all on function public.produtividade_salvar_config(jsonb, text) from public, anon;
grant execute on function public.produtividade_salvar_config(jsonb, text) to authenticated;

/* ---------- Rotina diária (função de servidor com a chave de serviço) ---------- */
create or replace function public.produtividade_servico_dados() returns jsonb language plpgsql security definer set search_path = '' as $$
declare w record;
begin
  select data, revision into w from public.app_workspace where id = 'nova_empresa_main';
  if found then perform produtividade.sincronizar(w.data, w.revision, false); end if;
  return produtividade.pacote() || jsonb_build_object('cron_secret', (select decrypted_secret from vault.decrypted_secrets where name = 'produtividade_cron_secret'));
end $$;
revoke all on function public.produtividade_servico_dados() from public, anon, authenticated;
grant execute on function public.produtividade_servico_dados() to service_role;

create or replace function public.produtividade_gravar_snapshots(p_itens jsonb) returns integer language plpgsql security definer set search_path = '' as $$
declare i jsonb; n int := 0; c int;
begin
  for i in select x from jsonb_array_elements(coalesce(p_itens, '[]')) x loop
    if produtividade.d(i->>'dia') is null or produtividade.d(i->>'dia') >= produtividade.hoje() then continue; end if; -- só dias encerrados
    insert into produtividade.snapshot (dia, config_versao, origem, resultado)
      values (produtividade.d(i->>'dia'), (i->>'config_versao')::int, coalesce(i->>'origem', 'diario'), i->'resultado')
      on conflict (dia) do nothing;
    get diagnostics c = row_count; n := n + c;
  end loop;
  return n;
end $$;
revoke all on function public.produtividade_gravar_snapshots(jsonb) from public, anon, authenticated;
grant execute on function public.produtividade_gravar_snapshots(jsonb) to service_role;

/* ---------- Configuração inicial (versão 1) ---------- */
insert into produtividade.config (versao, vigente_desde, criada_por, parametros, observacao)
select 1, date '2020-01-01', 'implantação', jsonb_build_object(
  'pesos', jsonb_build_object('servicos', 70, 'portais', 30),
  'componentes', jsonb_build_object('prazos', 80, 'pendencias', 20),
  'meta', 90,
  'faixas', jsonb_build_array(
    jsonb_build_object('min', 95, 'nome', 'Excelente'), jsonb_build_object('min', 85, 'nome', 'Bom'),
    jsonb_build_object('min', 70, 'nome', 'Precisa melhorar'), jsonb_build_object('min', 50, 'nome', 'Insatisfatório'),
    jsonb_build_object('min', 0, 'nome', 'Crítico')),
  'tendencia', jsonb_build_object('limiar_pp', 3, 'min_obrigacoes', 5, 'min_periodos', 3),
  'duplicidade', jsonb_build_object('janela_prova_dias', 7)
), 'Critérios iniciais da implantação'
where not exists (select 1 from produtividade.config);

/* ---------- Carga inicial a partir dos registros existentes ---------- */
do $carga$
declare w record;
begin
  if not exists (select 1 from produtividade.obrigacao) then
    select data, revision into w from public.app_workspace where id = 'nova_empresa_main';
    if found then perform produtividade.sincronizar(w.data, w.revision, true); end if;
  end if;
end
$carga$;

/* ---------- Rotina diária: 00:20 no fuso operacional (03:20 UTC) ---------- */
-- select vault.create_secret(encode(gen_random_bytes(24), 'hex'), 'produtividade_cron_secret');
-- select cron.schedule('produtividade-diaria', '20 3 * * *', $$ select net.http_post(
--   url := 'https://teemhlpfcnhfwveedmym.supabase.co/functions/v1/produtividade-diaria',
--   headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='produtividade_cron_secret')),
--   body := '{}'::jsonb, timeout_milliseconds := 60000) $$);
