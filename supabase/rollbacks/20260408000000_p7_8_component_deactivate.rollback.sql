-- 回滚 7.8：恢复“有引用即禁止删除”的行为，并移除停用相关对象。
-- 已停用的配件会重新回到列表（is_active 列保留但不再使用，避免丢失状态）。
drop trigger if exists trg_repair_part_component_active on public.repair_order_parts;
drop trigger if exists trg_purchase_item_component_active on public.purchase_order_items;
drop function if exists public.app_assert_component_active();
drop function if exists public.api_component_set_active(uuid, uuid, boolean);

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
grant execute on function public.api_component_delete(uuid, uuid) to authenticated, service_role;

-- 合作商视图恢复为不过滤启用状态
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
left join public.brands b on m.brand_id = b.id;

revoke all on public.partner_inventory_view from public, anon;
grant select on public.partner_inventory_view to authenticated;
