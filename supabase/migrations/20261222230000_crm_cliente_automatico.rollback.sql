-- Desliga a integração. Os cadastros já criados permanecem (são clientes reais).
drop trigger if exists trg_crm_cliente on public.app_workspace;
drop function if exists private.trg_crm_cliente();
drop function if exists private.crm_vincular_clientes(jsonb, jsonb);
drop function if exists private.crm_tel(text);
drop function if exists private.crm_norm(text);
