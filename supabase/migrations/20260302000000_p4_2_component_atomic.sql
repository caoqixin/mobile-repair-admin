-- ==============================================================================
-- 第四阶段 4.2 · 配件与机型管理（A15）
--
-- 目标（不改变现有分类体系、不删除被历史引用数据）：
--   1. 配件主档 + 兼容机型集合在同一事务内保存（api_component_save）；
--   2. 兼容关系按差集写入，重复/无效机型被拒绝；
--   3. 有历史引用的配件禁止删除（api_component_delete），无引用才允许；
--   4. 配件成本快照写入维修行，历史缺失保持 NULL（不伪造历史成本）。
-- ==============================================================================

-- 1) 维修配件成本快照（加法、可空）
alter table public.repair_order_parts
  add column if not exists cost_price numeric(10, 2);

comment on column public.repair_order_parts.cost_price is
  '保存时的配件成本快照；历史行为 NULL 表示无法追溯成本';

-- 由触发器统一填充：RPC 与旧写入路径都得到同一行为
create or replace function public.app_repair_part_cost_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if NEW.cost_price is null and NEW.component_id is not null then
    select cost_price into NEW.cost_price
    from public.inventory_components
    where id = NEW.component_id;
  end if;
  return NEW;
end;
$fn$;

drop trigger if exists trg_repair_part_cost_snapshot on public.repair_order_parts;
create trigger trg_repair_part_cost_snapshot
before insert or update of component_id on public.repair_order_parts
for each row execute function public.app_repair_part_cost_snapshot();

-- 2) 配件主档 + 兼容机型原子保存
create or replace function public.api_component_save(
  p_request_key uuid,
  p_id uuid,
  p_header jsonb,
  p_model_ids integer[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_replay jsonb;
  v_component record;
  v_id uuid;
  v_sku text;
  v_name text;
  v_category_id integer;
  v_supplier_id uuid;
  v_quality text;
  v_cost numeric;
  v_suggested numeric;
  v_partner numeric;
  v_models integer[];
  v_missing integer;
  v_event text;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin', 'technician', 'front_desk']);

  v_replay := public.app_request_begin(
    p_request_key, 'component_save',
    jsonb_build_object('id', p_id, 'header', p_header,
                       'model_ids', to_jsonb(p_model_ids))
  );
  if v_replay is not null then
    return v_replay;
  end if;

  -- 主档字段校验
  v_sku := btrim(coalesce(p_header->>'sku', ''));
  v_name := btrim(coalesce(p_header->>'name', ''));
  if v_sku = '' or v_name = '' then
    raise exception 'sku and name are required' using errcode = 'BS004';
  end if;

  v_category_id := nullif(p_header->>'category_id', '')::int;
  if v_category_id is null or not exists (
    select 1 from public.categories where id = v_category_id and type = 'component'
  ) then
    raise exception 'invalid component category' using errcode = 'BS004';
  end if;

  v_supplier_id := nullif(p_header->>'supplier_id', '')::uuid;
  if v_supplier_id is not null and not exists (
    select 1 from public.suppliers where id = v_supplier_id
  ) then
    raise exception 'supplier not found' using errcode = 'BS006';
  end if;

  v_quality := coalesce(nullif(p_header->>'quality', ''), 'compatibile');
  if v_quality not in (
    'compatibile', 'originale', 'rigenerato', 'service_pack_original',
    'incell', 'hard_oled', 'soft_oled'
  ) then
    raise exception 'invalid quality' using errcode = 'BS004';
  end if;

  v_cost := coalesce((p_header->>'cost_price')::numeric, 0);
  v_suggested := coalesce((p_header->>'suggested_repair_price')::numeric, 0);
  v_partner := (p_header->>'partner_repair_price')::numeric;
  if v_cost < 0 or v_suggested < 0 or coalesce(v_partner, 0) < 0 then
    raise exception 'prices must be non-negative' using errcode = 'BS004';
  end if;

  -- 兼容机型校验：去重 + 必须存在
  select coalesce(array_agg(distinct m), '{}')
    into v_models
  from unnest(coalesce(p_model_ids, '{}'::integer[])) as m;

  select count(*)::int into v_missing
  from unnest(v_models) as m
  where not exists (select 1 from public.models where id = m);
  if v_missing > 0 then
    raise exception 'model not found (%)', v_missing using errcode = 'BS004';
  end if;

  if p_id is null then
    insert into public.inventory_components
      (sku, name, category_id, supplier_id, quality,
       cost_price, suggested_repair_price, partner_repair_price, stock_quantity)
    values
      (v_sku, v_name, v_category_id, v_supplier_id, v_quality::public.part_quality,
       v_cost, v_suggested, v_partner, 0)
    returning id into v_id;
    v_event := 'create';
  else
    select * into v_component from public.inventory_components where id = p_id for update;
    if not found then
      raise exception 'component not found' using errcode = 'BS006';
    end if;

    update public.inventory_components
    set sku = v_sku,
        name = v_name,
        category_id = v_category_id,
        supplier_id = v_supplier_id,
        quality = v_quality::public.part_quality,
        cost_price = v_cost,
        suggested_repair_price = v_suggested,
        partner_repair_price = v_partner
    where id = p_id;
    v_id := p_id;
    v_event := 'update';
  end if;

  -- 兼容关系差集写入（唯一约束 + on conflict 兜底）
  delete from public.component_compatibility cc
  where cc.component_id = v_id
    and not (cc.model_id = any (v_models));

  insert into public.component_compatibility (component_id, model_id)
  select v_id, m from unnest(v_models) as m
  on conflict (component_id, model_id) do nothing;

  perform public.app_event(
    'inventory_component', v_id, v_event, null, null, v_actor, p_request_key,
    jsonb_build_object('sku', v_sku, 'models', to_jsonb(v_models))
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object(
      'id', v_id, 'sku', v_sku, 'name', v_name,
      'model_count', coalesce(array_length(v_models, 1), 0)
    )
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

revoke all on function public.api_component_save(uuid, uuid, jsonb, integer[]) from public, anon;
grant execute on function public.api_component_save(uuid, uuid, jsonb, integer[])
  to authenticated, service_role;

-- 3) 配件删除（仅无历史引用时允许）
create or replace function public.api_component_delete(
  p_request_key uuid,
  p_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_replay jsonb;
  v_component record;
  v_refs int;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin']);

  v_replay := public.app_request_begin(
    p_request_key, 'component_delete',
    jsonb_build_object('id', p_id)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  select * into v_component from public.inventory_components where id = p_id for update;
  if not found then
    raise exception 'component not found' using errcode = 'BS006';
  end if;

  select (
    (select count(*) from public.repair_order_parts where component_id = p_id)
    + (select count(*) from public.purchase_order_items where component_id = p_id)
    + (select count(*) from public.stock_entry_items where component_id = p_id)
  )::int into v_refs;

  if v_refs > 0 then
    raise exception 'component is referenced by history' using errcode = 'BS008';
  end if;

  delete from public.component_compatibility where component_id = p_id;
  delete from public.inventory_components where id = p_id;

  perform public.app_event(
    'inventory_component', p_id, 'delete', null, null, v_actor, p_request_key,
    jsonb_build_object('sku', v_component.sku, 'name', v_component.name)
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object('id', p_id, 'deleted', true)
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

revoke all on function public.api_component_delete(uuid, uuid) from public, anon;
grant execute on function public.api_component_delete(uuid, uuid)
  to authenticated, service_role;
