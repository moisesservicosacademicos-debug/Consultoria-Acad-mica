-- CRM → cadastro de clientes: todo contato "Convertido/Fechado" passa a ter um cliente vinculado.
-- A regra fica no banco para valer em qualquer tela ou aparelho e na mesma transação da gravação.
-- Cria no máximo o cadastro do cliente: nunca serviços, prazos ou lançamentos financeiros.

create schema if not exists private;

create or replace function private.crm_norm(p text) returns text
language sql immutable set search_path to 'pg_catalog' as $$
  select btrim(regexp_replace(translate(lower(coalesce(p,'')),
    'áàâãäéèêëíìîïóòôõöúùûüçñ','aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+', ' ', 'g'))
$$;

create or replace function private.crm_tel(p text) returns text
language sql immutable set search_path to 'pg_catalog' as $$
  select case when length(d) in (12,13) and left(d,2) = '55' then substr(d,3) else d end
  from (select regexp_replace(coalesce(p,''), '\D', '', 'g') as d) x
$$;

create or replace function private.crm_vincular_clientes(p_data jsonb, p_crm_antes jsonb) returns jsonb
language plpgsql set search_path to 'pg_catalog', 'private' as $$
declare
  v_data jsonb := p_data;
  r record; c jsonb; cli jsonb; novo jsonb;
  v_nome text; v_n text; v_tel text; v_link text; v_cid text; v_qtd int; v_max int;
  v_agora text := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if jsonb_typeof(v_data->'crm') is distinct from 'array'
     or jsonb_typeof(v_data->'clients') is distinct from 'array' then
    return v_data;
  end if;

  for r in select value, ordinality from jsonb_array_elements(p_data->'crm') with ordinality loop
    c := r.value;
    continue when not (coalesce(c->>'Status comercial','') = 'Convertido/Fechado'
      or (coalesce(c->>'Status comercial','') = '' and coalesce(c->>'Etapa do funil','') = 'Fechado'));
    -- só contatos novos ou alterados: um cliente excluído não "ressuscita" numa gravação qualquer
    continue when exists (select 1 from jsonb_array_elements(coalesce(p_crm_antes,'[]'::jsonb)) a where a.value = c);
    v_nome := btrim(regexp_replace(coalesce(c->>'Nome',''), '\s+', ' ', 'g'));
    v_n := private.crm_norm(v_nome);
    continue when length(v_n) < 2;
    v_tel := private.crm_tel(c->>'WhatsApp');
    v_link := coalesce(nullif(c->>'_clientId',''), c->>'ID Cliente', '');
    cli := null;

    -- 1) vínculo já gravado, se ainda aponta para a mesma pessoa
    if v_link <> '' then
      select x.value into cli from jsonb_array_elements(v_data->'clients') x
       where x.value->>'ID Cliente' = v_link
         and (private.crm_norm(x.value->>'Nome') = v_n
           or (v_tel <> '' and private.crm_tel(x.value->>'WhatsApp') = v_tel)
           or ((v_tel = '' or private.crm_tel(x.value->>'WhatsApp') = '')
               and split_part(private.crm_norm(x.value->>'Nome'),' ',1) = split_part(v_n,' ',1)))
       limit 1;
    end if;
    -- 2) mesmo WhatsApp
    if cli is null and length(v_tel) >= 10 then
      select x.value into cli from jsonb_array_elements(v_data->'clients') x
       where private.crm_tel(x.value->>'WhatsApp') = v_tel
       order by (private.crm_norm(x.value->>'Nome') = v_n) desc, x.value->>'ID Cliente'
       limit 1;
    end if;
    -- 3) mesmo nome, quando um dos dois lados não tem WhatsApp
    if cli is null then
      select count(*), (array_agg(x.value))[1] into v_qtd, cli from jsonb_array_elements(v_data->'clients') x
       where private.crm_norm(x.value->>'Nome') = v_n
         and (v_tel = '' or private.crm_tel(x.value->>'WhatsApp') = '');
      if v_qtd > 1 then
        raise exception using errcode = 'P0001',
          message = 'Há mais de um cliente chamado ' || v_nome || '. Informe o WhatsApp do contato para vincular ao cadastro certo.';
      end if;
    end if;

    if cli is null then
      -- número novo acima de qualquer um já usado, inclusive em históricos de cadastros excluídos
      select coalesce(max(substring(id from '\d+$')::int), 0) into v_max
        from (select x.value->>'ID Cliente' as id from jsonb_array_elements(v_data->'clients') x
              union all
              select x.value->>'_clientId'
                from unnest(array['crm','services','recurringClients','recurringPayments','servicePayments']) k,
                     jsonb_array_elements(case when jsonb_typeof(v_data->k) = 'array' then v_data->k else '[]'::jsonb end) x
             ) ids
       where id ~ '^(CR|CL)-\d{1,6}$';
      v_cid := 'CR-' || lpad((v_max + 1)::text, greatest(3, length((v_max + 1)::text)), '0');
      novo := jsonb_build_object(
        '_uid', 'clients_crm_' || substr(md5(coalesce(c->>'_uid','') || clock_timestamp()::text || random()::text), 1, 16),
        'ID Cliente', v_cid, '_clientId', v_cid,
        '_clientKey', v_n || '|' || regexp_replace(coalesce(c->>'WhatsApp',''), '\D', '', 'g'),
        'Nome', v_nome, 'WhatsApp', coalesce(c->>'WhatsApp',''), 'Faculdade', coalesce(c->>'Faculdade',''),
        'Tipo', 'Cliente não recorrente', 'Status Cadastro', 'Ativo',
        'Data Cadastro', coalesce(nullif(c->>'Data de fechamento',''), to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')),
        'Observações', coalesce(nullif(c->>'Observações',''), 'Cadastro criado automaticamente pelo fechamento no CRM.'),
        '_origemCrmUid', coalesce(c->>'_uid',''), '_createdAt', v_agora, '_editedAt', v_agora)
        || coalesce((select jsonb_object_agg(key, value) from jsonb_each(c)
                      where key in ('_userCreated','_createdBy','_createdByName','_createdByRole','_createdByEmail','_createdByUserId','_createdByAuthUid')), '{}'::jsonb);
      v_data := jsonb_set(v_data, '{clients}', (v_data->'clients') || jsonb_build_array(novo));
      -- o mesmo nome pode estar na lista de excluídos usada por telas antigas
      if jsonb_typeof(v_data#>'{meta,deletedClientKeys}') = 'array' then
        v_data := jsonb_set(v_data, '{meta,deletedClientKeys}', coalesce((
          select jsonb_agg(k.value) from jsonb_array_elements(v_data#>'{meta,deletedClientKeys}') k
           where k.value #>> '{}' not in (novo->>'_clientKey', v_n || '|semfone')), '[]'::jsonb));
      end if;
      cli := novo;
    else
      -- reaproveita o cadastro: completa só o que está vazio e tira a marca de "apenas contato"
      novo := cli;
      if coalesce(novo->>'WhatsApp','') = '' and coalesce(c->>'WhatsApp','') <> '' then
        novo := novo || jsonb_build_object('WhatsApp', c->>'WhatsApp');
      end if;
      if novo->>'Tipo' = 'Contato comercial' then
        novo := novo || jsonb_build_object('Tipo', 'Cliente não recorrente');
      end if;
      if novo <> cli then
        novo := novo || jsonb_build_object('_editedAt', v_agora);
        v_data := jsonb_set(v_data, '{clients}', (select jsonb_agg(case when x.value = cli then novo else x.value end order by x.ordinality)
          from jsonb_array_elements(v_data->'clients') with ordinality x));
        cli := novo;
      end if;
    end if;

    if coalesce(c->>'_clientId','') is distinct from cli->>'ID Cliente'
       or coalesce(c->>'ID Cliente','') is distinct from cli->>'ID Cliente' then
      v_data := jsonb_set(v_data, array['crm', (r.ordinality - 1)::text],
        c || jsonb_build_object('_clientId', cli->>'ID Cliente', 'ID Cliente', cli->>'ID Cliente',
                                '_clientKey', coalesce(cli->>'_clientKey', c->>'_clientKey')));
    end if;
  end loop;
  return v_data;
end
$$;

create or replace function private.trg_crm_cliente() returns trigger
language plpgsql set search_path to 'pg_catalog', 'private' as $$
declare v jsonb;
begin
  v := private.crm_vincular_clientes(new.data, old.data->'crm');
  if v is distinct from new.data then
    new.data := v;
    if coalesce(new.content_hash,'') ~ '^[0-9a-f]{32}$' then new.content_hash := md5(v::text); end if;
  end if;
  return new;
end
$$;

revoke all on function private.crm_norm(text), private.crm_tel(text),
  private.crm_vincular_clientes(jsonb, jsonb), private.trg_crm_cliente() from public, anon, authenticated;

drop trigger if exists trg_crm_cliente on public.app_workspace;
create trigger trg_crm_cliente before update of data on public.app_workspace
  for each row when (new.id = 'nova_empresa_main' and (new.data->'crm') is distinct from (old.data->'crm'))
  execute function private.trg_crm_cliente();

-- Regularização dos contatos já convertidos (uma vez; repetir não muda nada).
update public.app_workspace w
   set data = x.novo, revision = coalesce(w.revision,0) + 1, updated_at = clock_timestamp(),
       content_hash = md5(x.novo::text)
  from (select id, private.crm_vincular_clientes(data, '[]'::jsonb) as novo
          from public.app_workspace where id = 'nova_empresa_main' for update) x
 where w.id = x.id and x.novo is distinct from w.data;
