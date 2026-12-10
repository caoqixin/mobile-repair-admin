-- ==============================================================================
-- P0 公共事务函数
--
-- 约定：全部 SECURITY DEFINER + search_path=''；内部函数只授予
-- postgres/service_role，客户端只能调用 public.api_*。
-- ==============================================================================

-- 门店业务日期：Europe/Rome（自动处理夏令时）
create or replace function public.app_business_date()
returns date
language sql
stable
as $$
  select (now() at time zone 'Europe/Rome')::date
$$;

-- 权限断言：DEFINER 绕过 RLS，必须在每个 api_* 内显式调用
create or replace function public.app_assert_role(p_allowed text[])
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_role text := coalesce(public.get_my_role()::text, '');
begin
  if auth.uid() is null or v_role = '' or not (v_role = any (p_allowed)) then
    raise exception 'forbidden' using errcode = 'BS005';
  end if;
end;
$fn$;

-- 幂等登记：返回 null 表示首次执行；返回 jsonb 表示重放已成功的响应。
create or replace function public.app_request_begin(
  p_request_key uuid,
  p_operation text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_hash text := md5(coalesce(p_payload, '{}'::jsonb)::text);
  v_op text;
  v_stored_hash text;
  v_response jsonb;
begin
  if v_actor is null then
    raise exception 'forbidden' using errcode = 'BS005';
  end if;
  if p_request_key is null or p_operation is null then
    raise exception 'missing request key' using errcode = 'BS004';
  end if;

  insert into public.api_requests (user_id, request_key, operation, request_hash)
  values (v_actor, p_request_key, p_operation, v_hash)
  on conflict (user_id, request_key) do nothing;

  if found then
    return null;
  end if;

  select operation, request_hash, response
    into v_op, v_stored_hash, v_response
  from public.api_requests
  where user_id = v_actor and request_key = p_request_key
  for update;

  if v_op is distinct from p_operation or v_stored_hash is distinct from v_hash then
    raise exception 'request key reused with different content' using errcode = 'BS009';
  end if;
  if v_response is null then
    raise exception 'request in progress' using errcode = 'BS007';
  end if;

  return v_response;
end;
$fn$;

create or replace function public.app_request_finish(
  p_request_key uuid,
  p_response jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  update public.api_requests
  set response = p_response, completed_at = now()
  where user_id = auth.uid() and request_key = p_request_key;

  if not found then
    raise exception 'request not found' using errcode = 'BS006';
  end if;
end;
$fn$;

-- 审计事件
create or replace function public.app_event(
  p_entity text,
  p_entity_id uuid,
  p_event text,
  p_from_state text,
  p_to_state text,
  p_actor uuid,
  p_request_key uuid,
  p_detail jsonb default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.document_events
    (entity, entity_id, event, from_state, to_state, actor, request_key, detail)
  values
    (p_entity, p_entity_id, p_event, p_from_state, p_to_state, p_actor, p_request_key, p_detail)
$$;

-- 库存过账：唯一库存流水入口；event_key 唯一保证幂等。
create or replace function public.app_stock_post(
  p_source_kind text,
  p_source_id uuid,
  p_event_key text,
  p_lines jsonb,
  p_actor uuid,
  p_reference text,
  p_apply boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_entry_id uuid;
  v_type public.stock_entry_type;
  v_line jsonb;
  v_count int := 0;
begin
  if p_event_key is null or p_event_key = '' then
    raise exception 'missing event key' using errcode = 'BS004';
  end if;

  perform pg_advisory_xact_lock(hashtext('stock:' || p_event_key));

  select id into v_entry_id from public.stock_entries where event_key = p_event_key;
  if found then
    return v_entry_id;
  end if;

  if p_source_kind in ('repair_completion', 'repair_completion_reversal') then
    v_type := 'repair';
  elsif p_source_kind in ('sale', 'sale_reversal') then
    v_type := 'sale';
  elsif p_source_kind in ('purchase_receipt', 'purchase_receipt_reversal') then
    v_type := 'purchase';
  elsif p_source_kind = 'manual_return' then
    v_type := 'return';
  elsif p_source_kind in ('manual_adjust_out', 'opening_balance') then
    v_type := 'adjust';
  else
    raise exception 'unknown source kind %', p_source_kind using errcode = 'BS004';
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'empty stock lines' using errcode = 'BS004';
  end if;

  insert into public.stock_entries
    (reference_number, type, created_by, source_kind, source_id, event_key, apply_to_stock)
  values
    (p_reference, v_type, p_actor, p_source_kind, p_source_id, p_event_key, p_apply)
  returning id into v_entry_id;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    if (v_line->>'component_id') is not null and (v_line->>'item_id') is not null then
      raise exception 'stock line must target exactly one inventory' using errcode = 'BS004';
    end if;
    if coalesce((v_line->>'quantity')::int, 0) = 0 then
      raise exception 'stock quantity must be non-zero' using errcode = 'BS004';
    end if;

    insert into public.stock_entry_items
      (entry_id, component_id, item_id, quantity, cost_price)
    values (
      v_entry_id,
      (v_line->>'component_id')::uuid,
      (v_line->>'item_id')::uuid,
      (v_line->>'quantity')::int,
      coalesce((v_line->>'cost_price')::numeric, 0)
    );
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then
    raise exception 'empty stock lines' using errcode = 'BS004';
  end if;

  return v_entry_id;
end;
$fn$;

-- 财务过账：event_key 唯一保证幂等；同时写旧关联列以兼容现有报表。
create or replace function public.app_finance_post(
  p_source_kind text,
  p_source_id uuid,
  p_event_key text,
  p_amount numeric,
  p_type public.transaction_type,
  p_category text,
  p_payment_method public.payment_method,
  p_repair_order_id uuid,
  p_sales_order_id uuid,
  p_actor uuid,
  p_description text default null,
  p_reversal_of uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_id uuid;
begin
  if p_event_key is null or p_event_key = '' then
    raise exception 'missing event key' using errcode = 'BS004';
  end if;
  if p_amount is null or p_amount < 0 then
    raise exception 'invalid amount' using errcode = 'BS004';
  end if;

  perform pg_advisory_xact_lock(hashtext('finance:' || p_event_key));

  select id into v_id from public.transactions where event_key = p_event_key;
  if found then
    return v_id;
  end if;

  insert into public.transactions
    (type, category, amount, description, payment_method,
     repair_order_id, sales_order_id, created_by,
     source_kind, source_id, event_key, reversal_of)
  values
    (p_type, p_category, p_amount, p_description, p_payment_method,
     p_repair_order_id, p_sales_order_id, p_actor,
     p_source_kind, p_source_id, p_event_key, p_reversal_of)
  returning id into v_id;

  return v_id;
end;
$fn$;

-- ==============================================================================
-- 旧触发器兼容改造
-- ==============================================================================

-- 库存变更触发器：支持“只登记账本、不改结存”的期初记录，并标记库存变更上下文。
create or replace function public.update_inventory_from_entry_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_apply boolean;
begin
  select apply_to_stock into v_apply
  from public.stock_entries where id = NEW.entry_id;

  if coalesce(v_apply, true) is false then
    return NEW;
  end if;

  -- 会话标记仅用于 P3 的“结存只能由流水修改”守卫；权限收紧仍是主要保护。
  perform set_config('app.stock_posting', 'on', true);

  if NEW.component_id is not null then
    update public.inventory_components
    set
      stock_quantity = coalesce(stock_quantity, 0) + NEW.quantity,
      cost_price = case when NEW.cost_price > 0 then NEW.cost_price else cost_price end
    where id = NEW.component_id;
  end if;

  if NEW.item_id is not null then
    update public.inventory_items
    set
      stock_quantity = coalesce(stock_quantity, 0) + NEW.quantity,
      cost_price = case when NEW.cost_price > 0 then NEW.cost_price else cost_price end
    where id = NEW.item_id;
  end if;

  -- 立即复位，避免后续语句在同一事务中沿用该标记绕过守卫
  perform set_config('app.stock_posting', 'off', true);
  return NEW;
end;
$fn$;

-- 财务触发器：改为事件键幂等；RPC 管理时跳过（避免与 RPC 重复记账）。
create or replace function public.create_income_transaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if current_setting('app.rpc_managed', true) = 'on' then
    return NEW;
  end if;

  if TG_TABLE_NAME = 'repair_orders' then
    if NEW.status = 'delivered' and (OLD.status is null or OLD.status <> 'delivered') then
      perform public.app_finance_post(
        'repair_income', NEW.id, 'repair:' || NEW.id || ':delivery',
        coalesce(NEW.total_price, 0), 'income', 'Repair Service', NEW.payment_method,
        NEW.id, null, coalesce(auth.uid(), NEW.technician_id)
      );
    end if;
  elsif TG_TABLE_NAME = 'sales_orders' then
    if TG_OP = 'INSERT' then
      perform public.app_finance_post(
        'sales_income', NEW.id, 'sales:' || NEW.id || ':checkout',
        coalesce(NEW.total_amount, 0), 'income', 'Retail Sales', NEW.payment_method,
        null, NEW.id, coalesce(auth.uid(), NEW.seller_id)
      );
    end if;
  end if;

  return NEW;
end;
$fn$;

-- 零售库存触发器：RPC 管理时跳过；旧路径保持原有直接扣减（P4 收口前仍兼容）。
create or replace function public.decrease_inventory_on_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if current_setting('app.rpc_managed', true) = 'on' then
    return NEW;
  end if;

  if NEW.item_id is null then
    return NEW;
  end if;

  update public.inventory_items
  set stock_quantity = coalesce(stock_quantity, 0) - NEW.quantity
  where id = NEW.item_id;

  return NEW;
end;
$fn$;

-- 内部函数不对客户端开放
revoke all on function public.app_business_date() from public, anon, authenticated;
revoke all on function public.app_assert_role(text[]) from public, anon, authenticated;
revoke all on function public.app_request_begin(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.app_request_finish(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.app_event(text, uuid, text, text, text, uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.app_stock_post(text, uuid, text, jsonb, uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.app_finance_post(text, uuid, text, numeric, public.transaction_type, text, public.payment_method, uuid, uuid, uuid, text, uuid) from public, anon, authenticated;

grant execute on function public.app_business_date() to postgres, service_role;
grant execute on function public.app_assert_role(text[]) to postgres, service_role;
grant execute on function public.app_request_begin(uuid, text, jsonb) to postgres, service_role;
grant execute on function public.app_request_finish(uuid, jsonb) to postgres, service_role;
grant execute on function public.app_event(text, uuid, text, text, text, uuid, uuid, jsonb) to postgres, service_role;
grant execute on function public.app_stock_post(text, uuid, text, jsonb, uuid, text, boolean) to postgres, service_role;
grant execute on function public.app_finance_post(text, uuid, text, numeric, public.transaction_type, text, public.payment_method, uuid, uuid, uuid, text, uuid) to postgres, service_role;
