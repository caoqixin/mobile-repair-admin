-- ==============================================================================
-- P4 收口：对账视图、单号唯一、期初登记、权限收紧
--
-- 本迁移只在本地/测试环境验证；生产执行前必须按
-- docs/migrations/PRODUCTION_CHECKLIST.md 做只读核对与审批。
-- ==============================================================================

-- 0) 迁移前检查：先失败、后 DDL，避免半完成状态
do $preflight$
declare
  v_count bigint;
begin
  select count(*) into v_count from (
    select readable_id from public.repair_orders where readable_id is not null group by 1 having count(*) > 1
    union all
    select readable_id from public.sales_orders where readable_id is not null group by 1 having count(*) > 1
    union all
    select readable_id from public.purchase_orders where readable_id is not null group by 1 having count(*) > 1
    union all
    select readable_id from public.warranties where readable_id is not null group by 1 having count(*) > 1
  ) d;
  if v_count > 0 then
    raise exception 'P4 preflight: % duplicate readable_id groups found', v_count;
  end if;

  select count(*) into v_count from public.stock_entry_items
  where (component_id is null) = (item_id is null)
     or quantity = 0
     or coalesce(cost_price, 0) < 0;
  if v_count > 0 then
    raise exception 'P4 preflight: % invalid stock_entry_items rows', v_count;
  end if;

  select count(*) into v_count from public.purchase_order_items
  where (component_id is null) = (item_id is null)
     or quantity is null or quantity <= 0
     or coalesce(unit_cost, 0) < 0;
  if v_count > 0 then
    raise exception 'P4 preflight: % invalid purchase_order_items rows', v_count;
  end if;

  select count(*) into v_count from public.sales_order_items
  where quantity is null or quantity <= 0 or coalesce(unit_price, 0) < 0;
  if v_count > 0 then
    raise exception 'P4 preflight: % invalid sales_order_items rows', v_count;
  end if;

  select count(*) into v_count from public.repair_order_parts
  where quantity is null or quantity <= 0 or coalesce(unit_price, 0) < 0;
  if v_count > 0 then
    raise exception 'P4 preflight: % invalid repair_order_parts rows', v_count;
  end if;
end;
$preflight$;

-- 1) 可读单号唯一（存在重复时中止迁移，要求人工核对，不自动改号）
do $uniq$
begin
  if exists (
    select 1 from (
      select readable_id from public.repair_orders where readable_id is not null
      group by 1 having count(*) > 1
      union all
      select readable_id from public.sales_orders where readable_id is not null
      group by 1 having count(*) > 1
      union all
      select readable_id from public.purchase_orders where readable_id is not null
      group by 1 having count(*) > 1
      union all
      select readable_id from public.warranties where readable_id is not null
      group by 1 having count(*) > 1
    ) d
  ) then
    raise exception 'duplicate readable_id found; run P4 audit before applying';
  end if;
end;
$uniq$;

create unique index if not exists repair_orders_readable_id_uidx
  on public.repair_orders (readable_id) where readable_id is not null;
create unique index if not exists sales_orders_readable_id_uidx
  on public.sales_orders (readable_id) where readable_id is not null;
create unique index if not exists purchase_orders_readable_id_uidx
  on public.purchase_orders (readable_id) where readable_id is not null;
create unique index if not exists warranties_readable_id_uidx
  on public.warranties (readable_id) where readable_id is not null;

-- 2) 明细约束验证（历史脏数据会在这里中止；先跑只读核对）
alter table public.stock_entry_items validate constraint stock_entry_items_target_chk;
alter table public.stock_entry_items validate constraint stock_entry_items_qty_chk;
alter table public.stock_entry_items validate constraint stock_entry_items_cost_chk;
alter table public.purchase_order_items validate constraint purchase_order_items_target_chk;
alter table public.purchase_order_items validate constraint purchase_order_items_qty_chk;
alter table public.purchase_order_items validate constraint purchase_order_items_cost_chk;
alter table public.sales_order_items validate constraint sales_order_items_qty_chk;
alter table public.sales_order_items validate constraint sales_order_items_price_chk;
alter table public.repair_order_parts validate constraint repair_order_parts_qty_chk;
alter table public.repair_order_parts validate constraint repair_order_parts_price_chk;

-- 3) 期初账本登记：只补账本，不改结存（apply_to_stock=false）
create or replace function public.api_opening_balance_register(
  p_request_key uuid,
  p_entries jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_replay jsonb;
  v_entry jsonb;
  v_kind text;
  v_id uuid;
  v_stock int;
  v_ledger bigint;
  v_diff int;
  v_lines jsonb;
  v_count int := 0;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin']);

  v_replay := public.app_request_begin(
    p_request_key, 'opening_balance',
    jsonb_build_object('entries', p_entries)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  if p_entries is null or jsonb_typeof(p_entries) <> 'array'
     or jsonb_array_length(p_entries) = 0 then
    raise exception 'empty opening entries' using errcode = 'BS004';
  end if;

  for v_entry in select value from jsonb_array_elements(p_entries)
  loop
    v_kind := v_entry->>'kind';
    v_id := (v_entry->>'id')::uuid;

    if v_kind = 'component' then
      select stock_quantity into v_stock from public.inventory_components where id = v_id;
      select coalesce(sum(quantity), 0) into v_ledger
      from public.stock_entry_items where component_id = v_id;
      v_lines := jsonb_build_array(jsonb_build_object(
        'component_id', v_id, 'quantity', v_stock - v_ledger, 'cost_price', 0));
    elsif v_kind = 'item' then
      select stock_quantity into v_stock from public.inventory_items where id = v_id;
      select coalesce(sum(quantity), 0) into v_ledger
      from public.stock_entry_items where item_id = v_id;
      v_lines := jsonb_build_array(jsonb_build_object(
        'item_id', v_id, 'quantity', v_stock - v_ledger, 'cost_price', 0));
    else
      raise exception 'invalid kind' using errcode = 'BS004';
    end if;

    if v_stock is null then
      raise exception 'inventory not found' using errcode = 'BS006';
    end if;

    v_diff := v_stock - v_ledger;
    if v_diff = 0 then
      continue;
    end if;

    perform public.app_stock_post(
      'opening_balance', v_id,
      'opening:' || v_kind || ':' || v_id || ':' || public.app_business_date(),
      v_lines, v_actor, 'OPENING', false
    );
    v_count := v_count + 1;
  end loop;

  perform public.app_event(
    'opening_balance', null, 'register', null, null, v_actor, p_request_key,
    jsonb_build_object('registered', v_count)
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'effects', jsonb_build_object('registered', v_count)
  );
  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

revoke all on function public.api_opening_balance_register(uuid, jsonb) from public, anon;
grant execute on function public.api_opening_balance_register(uuid, jsonb) to authenticated, service_role;

-- 4) 对账视图（只读）
create or replace view public.v_stock_ledger_balance
with (security_invoker = on) as
select 'component'::text as kind, ic.id, ic.sku, ic.name,
       ic.stock_quantity,
       coalesce(l.qty, 0)::bigint as ledger_qty,
       ic.stock_quantity - coalesce(l.qty, 0) as diff
from public.inventory_components ic
left join (
  select component_id as id, sum(quantity) as qty
  from public.stock_entry_items where component_id is not null group by 1
) l on l.id = ic.id
union all
select 'item', it.id, it.sku, it.name,
       it.stock_quantity,
       coalesce(l.qty, 0)::bigint,
       it.stock_quantity - coalesce(l.qty, 0)
from public.inventory_items it
left join (
  select item_id as id, sum(quantity) as qty
  from public.stock_entry_items where item_id is not null group by 1
) l on l.id = it.id;

create or replace view public.v_document_ledger
with (security_invoker = on) as
select se.source_kind, se.source_id, se.event_key, se.reference_number,
       se.apply_to_stock, sei.component_id, sei.item_id, sei.quantity, sei.cost_price
from public.stock_entries se
join public.stock_entry_items sei on sei.entry_id = se.id;

create or replace view public.v_document_income
with (security_invoker = on) as
select source_kind, source_id, event_key, type, amount, reversal_of, created_at
from public.transactions
where source_kind in ('repair_income', 'sales_income', 'manual');

create or replace view public.v_reconciliation_issues
with (security_invoker = on) as
-- 负库存
select 'negative_stock' as issue, kind, id::text as ref, name as detail, stock_quantity as value
from public.v_stock_ledger_balance where stock_quantity < 0
union all
-- 结存与账本差异
select 'ledger_mismatch', kind, id::text, name, diff
from public.v_stock_ledger_balance where diff <> 0
union all
-- 空销售单
select 'empty_sales_order', 'sales_order', so.id::text, so.readable_id, 0
from public.sales_orders so
where not exists (select 1 from public.sales_order_items i where i.sales_order_id = so.id)
union all
-- 空采购单（非 draft）
select 'empty_purchase_order', 'purchase_order', po.id::text, po.readable_id, 0
from public.purchase_orders po
where po.status <> 'draft'
  and not exists (select 1 from public.purchase_order_items i where i.purchase_order_id = po.id)
union all
-- 已交付维修单收入笔数不为 1
select 'repair_income_count', 'repair_order', ro.id::text, ro.readable_id,
       count(t.id)
from public.repair_orders ro
left join public.transactions t
  on t.repair_order_id = ro.id and t.type = 'income'
where ro.status = 'delivered'
group by ro.id, ro.readable_id
having count(t.id) <> 1;

grant select on public.v_stock_ledger_balance to authenticated;
grant select on public.v_document_ledger to authenticated;
grant select on public.v_document_income to authenticated;
grant select on public.v_reconciliation_issues to authenticated;

-- 5) 权限收紧：关键业务表只能通过 RPC 写入
revoke insert, update, delete on public.repair_orders from authenticated;
revoke insert, update, delete on public.repair_order_parts from authenticated;
revoke insert, update, delete on public.sales_orders from authenticated;
revoke insert, update, delete on public.sales_order_items from authenticated;
revoke insert, update, delete on public.purchase_orders from authenticated;
revoke insert, update, delete on public.purchase_order_items from authenticated;
revoke insert, update, delete on public.stock_entries from authenticated;
revoke insert, update, delete on public.stock_entry_items from authenticated;
revoke insert, update, delete on public.transactions from authenticated;
revoke insert, update, delete on public.warranties from authenticated;

-- 库存主数据可改名称/价格等，但结存列不可直接 UPDATE
revoke update on public.inventory_components from authenticated;
grant update (name, sku, category_id, quality, cost_price,
              suggested_repair_price, partner_repair_price, supplier_id)
  on public.inventory_components to authenticated;
revoke update on public.inventory_items from authenticated;
grant update (name, sku, category_id, cost_price, retail_price)
  on public.inventory_items to authenticated;

-- 6) 迁移授权核对辅助（只读）
comment on view public.v_reconciliation_issues is
  'P4 对账差异：负库存、账本差异、空单、交付收入笔数异常';
