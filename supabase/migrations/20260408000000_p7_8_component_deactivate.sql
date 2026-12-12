-- =============================================================================
-- 第七阶段 7.8 · 配件停用（有历史引用时不再直接删除）
--
-- 业务反馈（生产验收）：
--   删除配件时报「该配件已被历史单据引用，不能删除」（BS008），
--   但门店实际需要把错录/停售的配件从列表与报价里去掉，同时保留历史单据。
--
-- 处理：
--   1. `inventory_components` 增加 `is_active`（默认 true）与 `deactivated_at`；
--   2. `api_component_delete`：
--      · 无任何历史引用 → 仍然**物理删除**（保持原行为）；
--      · 有引用 → **停用**（is_active=false），返回 `deactivated: true`；
--   3. 新增 `api_component_set_active`（管理员）用于恢复；
--   4. `partner_inventory_view` 只暴露启用中的配件（报价助手不再出现停用件）；
--   5. 新增触发器：维修明细/进货明细**新插入**时拒绝停用配件（历史数据不受影响，
--      备份恢复期间触发器会被禁用）。
--
-- 兼容性：只加列与函数，不改既有签名；旧前端仍可读写（P4 后写路径都在 RPC 内）。
-- 回滚：supabase/rollbacks/20260408000000_p7_8_component_deactivate.rollback.sql
-- =============================================================================

alter table public.inventory_components
  add column if not exists is_active boolean not null default true;
alter table public.inventory_components
  add column if not exists deactivated_at timestamp with time zone;

comment on column public.inventory_components.is_active is
  '是否启用：停用后不出现在列表/报价，也不允许新单据引用；历史单据保留';
comment on column public.inventory_components.deactivated_at is
  '停用时间（启用中为 NULL）';

create index if not exists inventory_components_active_idx
  on public.inventory_components (is_active)
  where is_active;

-- ------------------------------------------------------------------------------
-- 1) 删除：无引用物理删除，有引用改为停用
-- ------------------------------------------------------------------------------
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

  perform set_config('app.rpc_managed', 'on', true);

  if v_refs > 0 then
    -- 有历史引用：停用（保留历史可追溯）
    update public.inventory_components
    set is_active = false,
        deactivated_at = now()
    where id = p_id;

    perform public.app_event(
      'inventory_component', p_id, 'deactivate', null, null, v_actor, p_request_key,
      jsonb_build_object('sku', v_component.sku, 'name', v_component.name, 'refs', v_refs)
    );

    v_response := jsonb_build_object(
      'schema_version', 1,
      'request_key', p_request_key,
      'document', jsonb_build_object(
        'id', p_id,
        'deleted', false,
        'deactivated', true,
        'references', v_refs
      )
    );

    perform public.app_request_finish(p_request_key, v_response);
    return v_response;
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
    'document', jsonb_build_object('id', p_id, 'deleted', true, 'deactivated', false)
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

revoke all on function public.api_component_delete(uuid, uuid) from public, anon;
grant execute on function public.api_component_delete(uuid, uuid)
  to authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2) 启用/停用切换（恢复按钮）
-- ------------------------------------------------------------------------------
create or replace function public.api_component_set_active(
  p_request_key uuid,
  p_id uuid,
  p_active boolean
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
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin']);

  v_replay := public.app_request_begin(
    p_request_key, 'component_set_active',
    jsonb_build_object('id', p_id, 'active', p_active)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  select * into v_component from public.inventory_components where id = p_id for update;
  if not found then
    raise exception 'component not found' using errcode = 'BS006';
  end if;

  update public.inventory_components
  set is_active = coalesce(p_active, true),
      deactivated_at = case when coalesce(p_active, true) then null else now() end
  where id = p_id;

  perform public.app_event(
    'inventory_component', p_id,
    case when coalesce(p_active, true) then 'activate' else 'deactivate' end,
    null, null, v_actor, p_request_key,
    jsonb_build_object('sku', v_component.sku, 'name', v_component.name)
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object(
      'id', p_id,
      'is_active', coalesce(p_active, true)
    )
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

revoke all on function public.api_component_set_active(uuid, uuid, boolean) from public, anon;
grant execute on function public.api_component_set_active(uuid, uuid, boolean)
  to authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 3) 合作商报价视图：只暴露启用中的配件
-- ------------------------------------------------------------------------------
drop view if exists public.partner_inventory_view;
create view public.partner_inventory_view as
select
  c.id as component_id,
  c.name as component_name,
  c.quality,
  (c.stock_quantity > 0) as in_stock,
  c.partner_repair_price as price,
  b.name as brand_name,
  m.name as model_name,
  m.id as model_id,
  b.id as brand_id
from public.inventory_components c
left join public.component_compatibility cc on c.id = cc.component_id
left join public.models m on cc.model_id = m.id
left join public.brands b on m.brand_id = b.id
where c.is_active;

comment on view public.partner_inventory_view is
  '合作商报价视图：仅启用配件；名称/质量/是否有货/伙伴价/品牌机型；不含成本与精确库存';

revoke all on public.partner_inventory_view from public, anon;
grant select on public.partner_inventory_view to authenticated;

-- ------------------------------------------------------------------------------
-- 4) 新单据不得引用停用配件（历史行不受影响）
-- ------------------------------------------------------------------------------
create or replace function public.app_assert_component_active()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if NEW.component_id is not null
     and exists (
       select 1 from public.inventory_components c
       where c.id = NEW.component_id and not c.is_active
     ) then
    raise exception 'component is inactive' using errcode = 'BS002';
  end if;
  return NEW;
end;
$fn$;

revoke all on function public.app_assert_component_active() from public, anon, authenticated;

drop trigger if exists trg_repair_part_component_active on public.repair_order_parts;
create trigger trg_repair_part_component_active
before insert or update of component_id on public.repair_order_parts
for each row execute function public.app_assert_component_active();

drop trigger if exists trg_purchase_item_component_active on public.purchase_order_items;
create trigger trg_purchase_item_component_active
before insert or update of component_id on public.purchase_order_items
for each row execute function public.app_assert_component_active();
