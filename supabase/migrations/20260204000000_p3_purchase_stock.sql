-- ==============================================================================
-- P3 采购、收货、库存调整与账本保护
-- 业务规则：BR-10/11/12/14/16（已确认）
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 采购收货内部函数（RPC 与旧触发器共用；幂等）
-- ------------------------------------------------------------------------------
create or replace function public.app_purchase_receive_effects(
  p_po_id uuid,
  p_actor uuid,
  p_request_key uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_po record;
  v_lines jsonb;
begin
  select * into v_po from public.purchase_orders where id = p_po_id for update;
  if not found then
    raise exception 'purchase order not found' using errcode = 'BS006';
  end if;
  -- 旧触发器调用时状态已被外层 UPDATE 设为 received；
  -- 幂等由下面的事件键保证：已过账则直接返回。
  if exists (
    select 1 from public.stock_entries
    where event_key = 'purchase:' || p_po_id || ':receipt'
  ) then
    return;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
       'component_id', component_id,
       'item_id', item_id,
       'quantity', quantity,
       'cost_price', coalesce(unit_cost, 0)
     )), '[]'::jsonb)
  into v_lines
  from public.purchase_order_items
  where purchase_order_id = p_po_id;

  if jsonb_array_length(v_lines) = 0 then
    raise exception 'empty purchase order' using errcode = 'BS004';
  end if;

  perform set_config('app.rpc_managed', 'on', true);

  perform public.app_stock_post(
    'purchase_receipt', p_po_id, 'purchase:' || p_po_id || ':receipt',
    v_lines, p_actor, v_po.readable_id, true
  );

  update public.purchase_orders
  set status = 'received',
      received_at = now(),
      received_by = p_actor,
      version = version + 1
  where id = p_po_id;

  perform public.app_event(
    'purchase_order', p_po_id, 'receive', 'ordered', 'received',
    p_actor, p_request_key, jsonb_build_object('line_count', jsonb_array_length(v_lines))
  );
end;
$fn$;

create or replace function public.handle_po_receipt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if current_setting('app.rpc_managed', true) = 'on' then
    return NEW;
  end if;

  if NEW.status = 'received' and OLD.status <> 'received' then
    perform public.app_purchase_receive_effects(NEW.id, auth.uid(), null);
  end if;

  return NEW;
end;
$fn$;

-- 已收货采购头：修正 DELETE 分支，禁止修改/删除
create or replace function public.prevent_po_update_if_received()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if TG_OP = 'DELETE' then
    if OLD.status = 'received' then
      raise exception 'received purchase order cannot be deleted' using errcode = 'BS008';
    end if;
    return OLD;
  end if;

  if OLD.status = 'received' and current_setting('app.rpc_managed', true) <> 'on' then
    raise exception 'received purchase order is locked' using errcode = 'BS008';
  end if;
  return NEW;
end;
$fn$;

-- 已收货采购行：禁止新增/修改/删除
create or replace function public.prevent_po_item_change_if_received()
returns trigger
language plpgsql
set search_path = ''
as $fn$
declare
  v_status public.po_status;
  v_po_id uuid := coalesce(NEW.purchase_order_id, OLD.purchase_order_id);
begin
  select status into v_status from public.purchase_orders where id = v_po_id;
  if v_status = 'received' then
    raise exception 'received purchase order items are locked' using errcode = 'BS008';
  end if;
  if TG_OP = 'DELETE' then
    return OLD;
  end if;
  return NEW;
end;
$fn$;

drop trigger if exists trg_lock_received_po_items on public.purchase_order_items;
create trigger trg_lock_received_po_items
before insert or update or delete on public.purchase_order_items
for each row execute function public.prevent_po_item_change_if_received();

-- ------------------------------------------------------------------------------
-- 账本不可变 & 库存结存守卫
-- ------------------------------------------------------------------------------
create or replace function public.prevent_ledger_mutation()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if current_user in ('postgres', 'service_role')
     or current_setting('app.ledger_maintenance', true) = 'on' then
    if TG_OP = 'DELETE' then
      return OLD;
    end if;
    return NEW;
  end if;
  raise exception 'posted ledger rows are immutable' using errcode = 'BS008';
end;
$fn$;

drop trigger if exists trg_immutable_stock_entries on public.stock_entries;
create trigger trg_immutable_stock_entries
before update or delete on public.stock_entries
for each row execute function public.prevent_ledger_mutation();

drop trigger if exists trg_immutable_stock_entry_items on public.stock_entry_items;
create trigger trg_immutable_stock_entry_items
before update or delete on public.stock_entry_items
for each row execute function public.prevent_ledger_mutation();

drop trigger if exists trg_immutable_transactions on public.transactions;
create trigger trg_immutable_transactions
before update or delete on public.transactions
for each row execute function public.prevent_ledger_mutation();

create or replace function public.guard_inventory_stock_change()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  -- postgres/service_role 是受信任的运维/测试角色；应用请求来自 authenticated/anon。
  if current_user in ('postgres', 'service_role')
     or current_setting('app.stock_posting', true) = 'on'
     or current_setting('app.ledger_maintenance', true) = 'on' then
    return NEW;
  end if;

  if TG_OP = 'INSERT' then
    if coalesce(NEW.stock_quantity, 0) <> 0 then
      raise exception 'initial stock must be created via stock adjustment' using errcode = 'BS008';
    end if;
  elsif NEW.stock_quantity is distinct from OLD.stock_quantity then
    raise exception 'stock quantity can only change via stock ledger' using errcode = 'BS008';
  end if;

  return NEW;
end;
$fn$;

drop trigger if exists trg_guard_component_stock on public.inventory_components;
create trigger trg_guard_component_stock
before insert or update on public.inventory_components
for each row execute function public.guard_inventory_stock_change();

drop trigger if exists trg_guard_item_stock on public.inventory_items;
create trigger trg_guard_item_stock
before insert or update on public.inventory_items
for each row execute function public.guard_inventory_stock_change();

-- ------------------------------------------------------------------------------
-- RPC: 采购保存（头 + 行同一事务）
-- ------------------------------------------------------------------------------
create or replace function public.api_purchase_save(
  p_request_key uuid,
  p_id uuid,
  p_expected_version integer,
  p_header jsonb,
  p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_replay jsonb;
  v_po record;
  v_status text;
  v_total numeric := 0;
  v_line jsonb;
  v_qty int;
  v_po_id uuid;
  v_readable_id text;
  v_new_version int;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin', 'technician', 'front_desk']);

  v_replay := public.app_request_begin(
    p_request_key, 'purchase_save',
    jsonb_build_object('id', p_id, 'expected_version', p_expected_version,
                       'header', p_header, 'lines', p_lines)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'invalid lines' using errcode = 'BS004';
  end if;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_qty := coalesce((v_line->>'quantity')::int, 0);
    if v_qty <= 0 then
      raise exception 'invalid quantity' using errcode = 'BS004';
    end if;
    if ((v_line->>'component_id') is null) = ((v_line->>'item_id') is null) then
      raise exception 'line must target exactly one inventory' using errcode = 'BS004';
    end if;
    if coalesce((v_line->>'unit_cost')::numeric, 0) < 0 then
      raise exception 'invalid cost' using errcode = 'BS004';
    end if;
    v_total := v_total + v_qty * coalesce((v_line->>'unit_cost')::numeric, 0);
  end loop;

  v_status := coalesce(p_header->>'status', 'draft');
  if v_status not in ('draft', 'ordered') then
    raise exception 'invalid status' using errcode = 'BS004';
  end if;
  if v_status = 'ordered' and jsonb_array_length(p_lines) = 0 then
    raise exception 'ordered purchase requires lines' using errcode = 'BS004';
  end if;

  perform set_config('app.rpc_managed', 'on', true);

  if p_id is null then
    insert into public.purchase_orders
      (supplier_id, status, total_estimated_cost, created_by,
       expected_arrival_date, version)
    values (
      (p_header->>'supplier_id')::uuid,
      v_status::public.po_status,
      v_total,
      v_actor,
      (p_header->>'expected_arrival_date')::date,
      0
    )
    returning id, readable_id into v_po_id, v_readable_id;
  else
    select * into v_po from public.purchase_orders where id = p_id for update;
    if not found then
      raise exception 'purchase order not found' using errcode = 'BS006';
    end if;
    if v_po.version <> p_expected_version then
      raise exception 'version conflict' using errcode = 'BS001';
    end if;
    if v_po.status <> 'draft' then
      raise exception 'only draft purchase orders are editable' using errcode = 'BS008';
    end if;

    update public.purchase_orders
    set supplier_id = (p_header->>'supplier_id')::uuid,
        total_estimated_cost = v_total,
        expected_arrival_date = (p_header->>'expected_arrival_date')::date
    where id = p_id;

    delete from public.purchase_order_items where purchase_order_id = p_id;
    v_po_id := p_id;
    v_status := 'draft';
    select readable_id into v_readable_id from public.purchase_orders where id = p_id;
  end if;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    insert into public.purchase_order_items
      (purchase_order_id, component_id, item_id, product_name, quantity, unit_cost)
    values (
      v_po_id,
      (v_line->>'component_id')::uuid,
      (v_line->>'item_id')::uuid,
      v_line->>'product_name',
      (v_line->>'quantity')::int,
      coalesce((v_line->>'unit_cost')::numeric, 0)
    );
  end loop;

  update public.purchase_orders
  set version = version + 1
  where id = v_po_id
  returning version into v_new_version;

  perform public.app_event(
    'purchase_order', v_po_id, 'save', null, v_status, v_actor, p_request_key,
    jsonb_build_object('total', v_total, 'line_count', jsonb_array_length(p_lines))
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object(
      'id', v_po_id, 'readable_id', v_readable_id,
      'status', v_status, 'version', v_new_version
    ),
    'effects', jsonb_build_object('total', v_total)
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

-- ------------------------------------------------------------------------------
-- RPC: 下单冻结
-- ------------------------------------------------------------------------------
create or replace function public.api_purchase_order(
  p_request_key uuid,
  p_id uuid,
  p_expected_version integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_replay jsonb;
  v_po record;
  v_new_version int;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin', 'technician', 'front_desk']);

  v_replay := public.app_request_begin(
    p_request_key, 'purchase_order',
    jsonb_build_object('id', p_id, 'expected_version', p_expected_version)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  select * into v_po from public.purchase_orders where id = p_id for update;
  if not found then
    raise exception 'purchase order not found' using errcode = 'BS006';
  end if;
  if v_po.version <> p_expected_version then
    raise exception 'version conflict' using errcode = 'BS001';
  end if;
  if v_po.status <> 'draft' then
    raise exception 'only draft can be ordered' using errcode = 'BS008';
  end if;
  if not exists (select 1 from public.purchase_order_items where purchase_order_id = p_id) then
    raise exception 'purchase order has no lines' using errcode = 'BS004';
  end if;

  perform set_config('app.rpc_managed', 'on', true);

  update public.purchase_orders
  set status = 'ordered', version = version + 1
  where id = p_id
  returning version into v_new_version;

  perform public.app_event(
    'purchase_order', p_id, 'order', 'draft', 'ordered', v_actor, p_request_key, null
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object(
      'id', p_id, 'readable_id', v_po.readable_id,
      'status', 'ordered', 'version', v_new_version
    )
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

-- ------------------------------------------------------------------------------
-- RPC: 收货（终局、按最终行、幂等）
-- ------------------------------------------------------------------------------
create or replace function public.api_purchase_receive(
  p_request_key uuid,
  p_id uuid,
  p_expected_version integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_replay jsonb;
  v_po record;
  v_new_version int;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin', 'technician', 'front_desk']);

  v_replay := public.app_request_begin(
    p_request_key, 'purchase_receive',
    jsonb_build_object('id', p_id, 'expected_version', p_expected_version)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  select * into v_po from public.purchase_orders where id = p_id for update;
  if not found then
    raise exception 'purchase order not found' using errcode = 'BS006';
  end if;
  if v_po.version <> p_expected_version then
    raise exception 'version conflict' using errcode = 'BS001';
  end if;
  if v_po.status <> 'ordered' then
    raise exception 'only ordered purchase orders can be received' using errcode = 'BS002';
  end if;

  perform public.app_purchase_receive_effects(p_id, v_actor, p_request_key);

  select version into v_new_version from public.purchase_orders where id = p_id;

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object(
      'id', p_id, 'readable_id', v_po.readable_id,
      'status', 'received', 'version', v_new_version
    )
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

-- ------------------------------------------------------------------------------
-- RPC: 手工库存调整（方向 + 正数量）
-- ------------------------------------------------------------------------------
create or replace function public.api_stock_adjust(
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
  v_role text := coalesce(public.get_my_role()::text, '');
  v_replay jsonb;
  v_entry jsonb;
  v_direction text;
  v_qty int;
  v_in_lines jsonb := '[]'::jsonb;
  v_out_lines jsonb := '[]'::jsonb;
  v_reason text;
  v_count_in int := 0;
  v_count_out int := 0;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin', 'technician', 'front_desk']);

  v_replay := public.app_request_begin(
    p_request_key, 'stock_adjust',
    jsonb_build_object('entries', p_entries)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  if p_entries is null or jsonb_typeof(p_entries) <> 'array'
     or jsonb_array_length(p_entries) = 0 then
    raise exception 'empty adjustment' using errcode = 'BS004';
  end if;

  for v_entry in select value from jsonb_array_elements(p_entries)
  loop
    v_direction := v_entry->>'direction';
    v_qty := coalesce((v_entry->>'quantity')::int, 0);
    v_reason := coalesce(v_entry->>'reason', '');

    if v_qty <= 0 or v_reason = '' then
      raise exception 'invalid adjustment line' using errcode = 'BS004';
    end if;
    if ((v_entry->>'component_id') is null) = ((v_entry->>'item_id') is null) then
      raise exception 'adjustment must target exactly one inventory' using errcode = 'BS004';
    end if;
    if coalesce((v_entry->>'unit_cost')::numeric, 0) < 0 then
      raise exception 'invalid cost' using errcode = 'BS004';
    end if;

    if v_direction = 'in' then
      v_in_lines := v_in_lines || jsonb_build_object(
        'component_id', v_entry->>'component_id',
        'item_id', v_entry->>'item_id',
        'quantity', v_qty,
        'cost_price', coalesce((v_entry->>'unit_cost')::numeric, 0)
      );
      v_count_in := v_count_in + 1;
    elsif v_direction = 'out' then
      if v_role <> 'admin' then
        raise exception 'stock write-off requires admin' using errcode = 'BS005';
      end if;
      v_out_lines := v_out_lines || jsonb_build_object(
        'component_id', v_entry->>'component_id',
        'item_id', v_entry->>'item_id',
        'quantity', -v_qty,
        'cost_price', 0
      );
      v_count_out := v_count_out + 1;
    else
      raise exception 'invalid direction' using errcode = 'BS004';
    end if;
  end loop;

  -- 盘亏先锁库存并校验，避免出现负库存
  for v_entry in select value from jsonb_array_elements(p_entries)
  loop
    if v_entry->>'direction' = 'out' then
      v_qty := (v_entry->>'quantity')::int;
      if v_entry->>'component_id' is not null then
        perform 1 from public.inventory_components
        where id = (v_entry->>'component_id')::uuid for update;
        if not found then
          raise exception 'component not found' using errcode = 'BS006';
        end if;
        if (select stock_quantity from public.inventory_components
            where id = (v_entry->>'component_id')::uuid) < v_qty then
          raise exception 'insufficient stock' using errcode = 'BS003';
        end if;
      else
        perform 1 from public.inventory_items
        where id = (v_entry->>'item_id')::uuid for update;
        if not found then
          raise exception 'item not found' using errcode = 'BS006';
        end if;
        if (select stock_quantity from public.inventory_items
            where id = (v_entry->>'item_id')::uuid) < v_qty then
          raise exception 'insufficient stock' using errcode = 'BS003';
        end if;
      end if;
    end if;
  end loop;

  perform set_config('app.rpc_managed', 'on', true);

  if v_count_in > 0 then
    perform public.app_stock_post(
      'manual_return', null, 'stock_adjust:' || p_request_key || ':in',
      v_in_lines, v_actor, 'ADJ', true
    );
  end if;
  if v_count_out > 0 then
    perform public.app_stock_post(
      'manual_adjust_out', null, 'stock_adjust:' || p_request_key || ':out',
      v_out_lines, v_actor, 'ADJ', true
    );
  end if;

  perform public.app_event(
    'stock_adjustment', null, 'adjust', null, null, v_actor, p_request_key,
    jsonb_build_object('in', v_count_in, 'out', v_count_out)
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'effects', jsonb_build_object('in', v_count_in, 'out', v_count_out)
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

-- ------------------------------------------------------------------------------
-- RPC: 手工收支（保留现有功能，纳入事件账本）
-- ------------------------------------------------------------------------------
create or replace function public.api_transaction_create(
  p_request_key uuid,
  p_type public.transaction_type,
  p_category text,
  p_amount numeric,
  p_payment_method public.payment_method,
  p_description text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_replay jsonb;
  v_id uuid;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin', 'technician', 'front_desk']);

  v_replay := public.app_request_begin(
    p_request_key, 'transaction_create',
    jsonb_build_object('type', p_type, 'category', p_category, 'amount', p_amount,
                       'payment_method', p_payment_method, 'description', p_description)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  if p_amount is null or p_amount <= 0 or coalesce(p_category, '') = '' then
    raise exception 'invalid transaction' using errcode = 'BS004';
  end if;

  perform set_config('app.rpc_managed', 'on', true);

  v_id := public.app_finance_post(
    'manual', null, 'manual:' || p_request_key, p_amount, p_type,
    p_category, p_payment_method, null, null, v_actor, p_description
  );

  perform public.app_event(
    'transaction', v_id, 'manual', null, null, v_actor, p_request_key,
    jsonb_build_object('type', p_type, 'amount', p_amount)
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object('id', v_id)
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

revoke all on function public.api_purchase_save(uuid, uuid, integer, jsonb, jsonb) from public, anon;
revoke all on function public.api_purchase_order(uuid, uuid, integer) from public, anon;
revoke all on function public.api_purchase_receive(uuid, uuid, integer) from public, anon;
revoke all on function public.api_stock_adjust(uuid, jsonb) from public, anon;
revoke all on function public.api_transaction_create(uuid, public.transaction_type, text, numeric, public.payment_method, text) from public, anon;
grant execute on function public.api_purchase_save(uuid, uuid, integer, jsonb, jsonb) to authenticated, service_role;
grant execute on function public.api_purchase_order(uuid, uuid, integer) to authenticated, service_role;
grant execute on function public.api_purchase_receive(uuid, uuid, integer) to authenticated, service_role;
grant execute on function public.api_stock_adjust(uuid, jsonb) to authenticated, service_role;
grant execute on function public.api_transaction_create(uuid, public.transaction_type, text, numeric, public.payment_method, text) to authenticated, service_role;
