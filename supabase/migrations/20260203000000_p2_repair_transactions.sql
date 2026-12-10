-- ==============================================================================
-- P2 维修工单：创建、保存、状态机、完成扣件、交付收入、取消/冲销、返修
-- 业务规则：BR-01/02/03/04/05/06/07（已确认）
-- ==============================================================================

-- 状态机（严格矩阵）
create or replace function public.app_repair_transition_allowed(p_from text, p_to text)
returns boolean
language sql
immutable
as $$
  select case
    when p_from = 'pending_check'  and p_to in ('pending_quote','approved','cancelled') then true
    when p_from = 'pending_quote'  and p_to in ('approved','cancelled') then true
    when p_from = 'approved'       and p_to in ('repairing','waiting_parts','completed','cancelled') then true
    when p_from = 'repairing'      and p_to in ('waiting_parts','completed','cancelled') then true
    when p_from = 'waiting_parts'  and p_to in ('repairing','completed','cancelled') then true
    when p_from = 'completed'      and p_to = 'delivered' then true
    else false
  end
$$;

-- 完成时的库存明细（按配件聚合，数量取负）
create or replace function public.app_repair_completion_lines(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object(
      'component_id', component_id,
      'quantity', -quantity,
      'cost_price', 0
    ) order by component_id),
    '[]'::jsonb
  )
  from (
    select component_id, sum(quantity)::int as quantity
    from public.repair_order_parts
    where repair_order_id = p_order_id and component_id is not null
    group by component_id
  ) s
$$;

-- 维修事件副作用（调用方必须已锁单据；本函数不修改 status/version）
create or replace function public.app_repair_apply_effects(
  p_order_id uuid,
  p_to_status text,
  p_actor uuid,
  p_request_key uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_order record;
  v_lines jsonb;
  v_key text;
  v_component record;
  v_warranty_id uuid;
begin
  select * into v_order from public.repair_orders where id = p_order_id;

  if p_to_status = 'completed' then
    v_lines := public.app_repair_completion_lines(p_order_id);
    v_key := 'repair:' || p_order_id || ':completion:' || (v_order.completion_count + 1);

    if jsonb_array_length(v_lines) > 0 then
      -- 锁库存并按 id 顺序校验，避免并发扣成负数
      for v_component in
        select (e->>'component_id')::uuid as component_id,
               -(e->>'quantity')::int as qty
        from jsonb_array_elements(v_lines) e
        order by 1
      loop
        perform 1 from public.inventory_components
        where id = v_component.component_id for update;
        if not found then
          raise exception 'component not found' using errcode = 'BS006';
        end if;
        if (select stock_quantity from public.inventory_components where id = v_component.component_id)
           < v_component.qty then
          raise exception 'insufficient stock' using errcode = 'BS003';
        end if;
      end loop;

      perform public.app_stock_post(
        'repair_completion', p_order_id, v_key, v_lines, p_actor,
        v_order.readable_id, true
      );
    end if;

    update public.repair_orders
    set completed_at = now(),
        completion_count = completion_count + 1
    where id = p_order_id;

  elsif p_to_status = 'delivered' then
    v_key := 'repair:' || p_order_id || ':delivery';

    insert into public.warranties
      (repair_order_id, customer_id, start_date, duration_days, status)
    values
      (p_order_id, v_order.customer_id, public.app_business_date(),
       coalesce(v_order.warranty_duration_days, 90), 'active')
    on conflict (repair_order_id) do nothing;

    perform public.app_finance_post(
      'repair_income', p_order_id, v_key,
      coalesce(v_order.total_price, 0), 'income', 'Repair Service',
      v_order.payment_method, p_order_id, null, p_actor
    );

    if v_order.warranty_id is not null then
      update public.warranties
      set status = 'active',
          claim_count = coalesce(claim_count, 0) + 1,
          last_claim_date = public.app_business_date()
      where id = v_order.warranty_id;
    end if;

    update public.repair_orders set delivered_at = now() where id = p_order_id;

  elsif p_to_status = 'cancelled' then
    update public.repair_orders set cancelled_at = now() where id = p_order_id;
  end if;

  perform public.app_event(
    'repair_order', p_order_id, 'transition', null, p_to_status,
    p_actor, p_request_key, null
  );
end;
$fn$;

-- 旧触发器适配器：单请求直接改状态时仍受状态机约束
create or replace function public.app_repair_transition_legacy(
  p_order_id uuid,
  p_from text,
  p_to text,
  p_actor uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not public.app_repair_transition_allowed(p_from, p_to) then
    raise exception 'illegal repair transition % -> %', p_from, p_to using errcode = 'BS002';
  end if;

  perform set_config('app.rpc_managed', 'on', true);
  perform public.app_repair_apply_effects(p_order_id, p_to, p_actor, null);
  update public.repair_orders set version = version + 1 where id = p_order_id;
end;
$fn$;

create or replace function public.handle_repair_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if current_setting('app.rpc_managed', true) = 'on' then
    return NEW;
  end if;

  if NEW.status is distinct from OLD.status then
    perform public.app_repair_transition_legacy(NEW.id, OLD.status::text, NEW.status::text, auth.uid());
  end if;

  return NEW;
end;
$fn$;

-- 保修占用（旧插入触发器 + 新 RPC 共用）
create or replace function public.app_warranty_claim(p_warranty_id uuid, p_order_id uuid, p_actor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_warranty record;
begin
  select * into v_warranty from public.warranties where id = p_warranty_id for update;
  if not found then
    raise exception 'warranty not found' using errcode = 'BS006';
  end if;
  if v_warranty.status <> 'active' then
    raise exception 'warranty is not active' using errcode = 'BS002';
  end if;
  if v_warranty.end_date < public.app_business_date() then
    raise exception 'warranty expired' using errcode = 'BS002';
  end if;

  if exists (
    select 1 from public.repair_orders
    where warranty_id = p_warranty_id
      and id <> p_order_id
      and status not in ('cancelled', 'delivered')
  ) then
    raise exception 'warranty already claimed' using errcode = 'BS002';
  end if;

  update public.warranties
  set status = 'claimed', claimed_at = now()
  where id = p_warranty_id;
end;
$fn$;

create or replace function public.handle_warranty_claim_start()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if current_setting('app.rpc_managed', true) = 'on' then
    return NEW;
  end if;
  if NEW.warranty_id is not null then
    perform public.app_warranty_claim(NEW.warranty_id, NEW.id, auth.uid());
  end if;
  return NEW;
end;
$fn$;

-- 返修占用唯一性：同一保修同时只允许一个进行中返修
create unique index if not exists repair_orders_open_warranty_uidx
  on public.repair_orders (warranty_id)
  where warranty_id is not null and status not in ('cancelled', 'delivered');

-- ------------------------------------------------------------------------------
-- RPC: 创建
-- ------------------------------------------------------------------------------
create or replace function public.api_repair_create(
  p_request_key uuid,
  p_header jsonb,
  p_parts jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_replay jsonb;
  v_order_id uuid;
  v_readable_id text;
  v_status text;
  v_total numeric;
  v_deposit numeric;
  v_subtotal numeric := 0;
  v_part jsonb;
  v_qty int;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin', 'technician', 'front_desk']);

  v_replay := public.app_request_begin(
    p_request_key, 'repair_create',
    jsonb_build_object('header', p_header, 'parts', p_parts)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  v_status := coalesce(p_header->>'status', 'approved');
  if v_status not in ('pending_check', 'pending_quote', 'approved', 'repairing', 'waiting_parts') then
    raise exception 'invalid initial status' using errcode = 'BS004';
  end if;

  v_total := coalesce((p_header->>'total_price')::numeric, 0);
  v_deposit := coalesce((p_header->>'deposit')::numeric, 0);
  if v_total < 0 or v_deposit < 0 or v_deposit > v_total then
    raise exception 'invalid price/deposit' using errcode = 'BS004';
  end if;
  if p_header->>'customer_id' is null or p_header->>'model_id' is null then
    raise exception 'missing customer/model' using errcode = 'BS004';
  end if;

  if p_parts is not null and (jsonb_typeof(p_parts) <> 'array') then
    raise exception 'invalid parts' using errcode = 'BS004';
  end if;

  if p_parts is not null then
    for v_part in select value from jsonb_array_elements(p_parts)
    loop
      v_qty := coalesce((v_part->>'quantity')::int, 0);
      if v_qty <= 0 or coalesce((v_part->>'unit_price')::numeric, 0) < 0 then
        raise exception 'invalid part line' using errcode = 'BS004';
      end if;
      v_subtotal := v_subtotal + v_qty * coalesce((v_part->>'unit_price')::numeric, 0);
    end loop;
  end if;

  perform set_config('app.rpc_managed', 'on', true);

  insert into public.repair_orders (
    customer_id, model_id, technician_id, imei_sn, problem_description,
    additional_notes, status, total_price, deposit, warranty_duration_days,
    payment_method, parts_subtotal, version
  ) values (
    (p_header->>'customer_id')::uuid,
    (p_header->>'model_id')::int,
    coalesce((p_header->>'technician_id')::uuid, v_actor),
    p_header->>'imei_sn',
    p_header->>'problem_description',
    p_header->>'additional_notes',
    v_status::public.order_status,
    v_total, v_deposit,
    coalesce((p_header->>'warranty_duration_days')::int, 90),
    coalesce((p_header->>'payment_method')::public.payment_method, 'cash'),
    v_subtotal,
    0
  )
  returning id, readable_id into v_order_id, v_readable_id;

  if p_parts is not null then
    for v_part in select value from jsonb_array_elements(p_parts)
    loop
      insert into public.repair_order_parts
        (repair_order_id, component_id, quantity, unit_price)
      values (
        v_order_id,
        (v_part->>'component_id')::uuid,
        (v_part->>'quantity')::int,
        coalesce((v_part->>'unit_price')::numeric, 0)
      );
    end loop;
  end if;

  perform public.app_event(
    'repair_order', v_order_id, 'create', null, v_status, v_actor, p_request_key,
    jsonb_build_object('parts_subtotal', v_subtotal)
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object('id', v_order_id, 'readable_id', v_readable_id, 'status', v_status, 'version', 0),
    'effects', jsonb_build_object('parts_subtotal', v_subtotal)
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

-- ------------------------------------------------------------------------------
-- RPC: 保存（可同时提交状态迁移）
-- ------------------------------------------------------------------------------
create or replace function public.api_repair_save(
  p_request_key uuid,
  p_id uuid,
  p_expected_version integer,
  p_header jsonb,
  p_parts jsonb,
  p_to_status text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_replay jsonb;
  v_order record;
  v_new_status text;
  v_subtotal numeric := 0;
  v_part jsonb;
  v_qty int;
  v_total numeric;
  v_deposit numeric;
  v_new_version integer;
  v_readable_id text;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin', 'technician', 'front_desk']);

  v_replay := public.app_request_begin(
    p_request_key, 'repair_save',
    jsonb_build_object('id', p_id, 'expected_version', p_expected_version,
                       'header', p_header, 'parts', p_parts, 'to_status', p_to_status)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  select * into v_order from public.repair_orders where id = p_id for update;
  if not found then
    raise exception 'repair order not found' using errcode = 'BS006';
  end if;
  if v_order.version <> p_expected_version then
    raise exception 'version conflict' using errcode = 'BS001';
  end if;
  if v_order.status in ('completed', 'delivered', 'cancelled') then
    raise exception 'repair order is not editable' using errcode = 'BS008';
  end if;

  if p_parts is not null and jsonb_typeof(p_parts) <> 'array' then
    raise exception 'invalid parts' using errcode = 'BS004';
  end if;

  v_total := coalesce((p_header->>'total_price')::numeric, v_order.total_price, 0);
  v_deposit := coalesce((p_header->>'deposit')::numeric, v_order.deposit, 0);
  if v_total < 0 or v_deposit < 0 or v_deposit > v_total then
    raise exception 'invalid price/deposit' using errcode = 'BS004';
  end if;

  if p_parts is not null then
    for v_part in select value from jsonb_array_elements(p_parts)
    loop
      v_qty := coalesce((v_part->>'quantity')::int, 0);
      if v_qty <= 0 or coalesce((v_part->>'unit_price')::numeric, 0) < 0 then
        raise exception 'invalid part line' using errcode = 'BS004';
      end if;
      v_subtotal := v_subtotal + v_qty * coalesce((v_part->>'unit_price')::numeric, 0);
    end loop;
  else
    v_subtotal := coalesce(v_order.parts_subtotal, 0);
  end if;

  perform set_config('app.rpc_managed', 'on', true);

  update public.repair_orders
  set model_id = coalesce((p_header->>'model_id')::int, model_id),
      imei_sn = case when p_header ? 'imei_sn' then p_header->>'imei_sn' else imei_sn end,
      problem_description = case when p_header ? 'problem_description' then p_header->>'problem_description' else problem_description end,
      additional_notes = case when p_header ? 'additional_notes' then p_header->>'additional_notes' else additional_notes end,
      total_price = v_total,
      deposit = v_deposit,
      payment_method = coalesce((p_header->>'payment_method')::public.payment_method, payment_method),
      warranty_duration_days = coalesce((p_header->>'warranty_duration_days')::int, warranty_duration_days),
      parts_subtotal = v_subtotal
  where id = p_id;

  if p_parts is not null then
    delete from public.repair_order_parts where repair_order_id = p_id;
    for v_part in select value from jsonb_array_elements(p_parts)
    loop
      insert into public.repair_order_parts
        (repair_order_id, component_id, quantity, unit_price)
      values (
        p_id,
        (v_part->>'component_id')::uuid,
        (v_part->>'quantity')::int,
        coalesce((v_part->>'unit_price')::numeric, 0)
      );
    end loop;
  end if;

  v_new_status := v_order.status::text;
  if p_to_status is not null and p_to_status <> v_new_status then
    if not public.app_repair_transition_allowed(v_new_status, p_to_status) then
      raise exception 'illegal repair transition % -> %', v_new_status, p_to_status using errcode = 'BS002';
    end if;
    perform public.app_repair_apply_effects(p_id, p_to_status, v_actor, p_request_key);
    v_new_status := p_to_status;
  end if;

  update public.repair_orders
  set status = v_new_status::public.order_status,
      version = version + 1
  where id = p_id
  returning version, readable_id into v_new_version, v_readable_id;

  perform public.app_event(
    'repair_order', p_id, 'save', null, v_new_status, v_actor, p_request_key,
    jsonb_build_object('parts_subtotal', v_subtotal, 'total_price', v_total)
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object(
      'id', p_id, 'readable_id', v_readable_id,
      'status', v_new_status, 'version', v_new_version
    ),
    'effects', jsonb_build_object('parts_subtotal', v_subtotal)
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

-- ------------------------------------------------------------------------------
-- RPC: 状态迁移（只改状态）
-- ------------------------------------------------------------------------------
create or replace function public.api_repair_transition(
  p_request_key uuid,
  p_id uuid,
  p_expected_version integer,
  p_to_status text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_replay jsonb;
  v_order record;
  v_new_version integer;
  v_readable_id text;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin', 'technician', 'front_desk']);

  v_replay := public.app_request_begin(
    p_request_key, 'repair_transition',
    jsonb_build_object('id', p_id, 'expected_version', p_expected_version,
                       'to_status', p_to_status, 'reason', p_reason)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  select * into v_order from public.repair_orders where id = p_id for update;
  if not found then
    raise exception 'repair order not found' using errcode = 'BS006';
  end if;
  if v_order.version <> p_expected_version then
    raise exception 'version conflict' using errcode = 'BS001';
  end if;
  if not public.app_repair_transition_allowed(v_order.status::text, p_to_status) then
    raise exception 'illegal repair transition % -> %', v_order.status, p_to_status using errcode = 'BS002';
  end if;

  perform set_config('app.rpc_managed', 'on', true);
  perform public.app_repair_apply_effects(p_id, p_to_status, v_actor, p_request_key);

  update public.repair_orders
  set status = p_to_status::public.order_status,
      version = version + 1
  where id = p_id
  returning version, readable_id into v_new_version, v_readable_id;

  perform public.app_event(
    'repair_order', p_id, 'transition', null, p_to_status, v_actor, p_request_key,
    jsonb_build_object('reason', p_reason)
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object(
      'id', p_id, 'readable_id', v_readable_id,
      'status', p_to_status, 'version', v_new_version
    )
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

-- ------------------------------------------------------------------------------
-- RPC: 冲销（当前支持已完成维修单取消）
-- ------------------------------------------------------------------------------
create or replace function public.api_document_void(
  p_request_key uuid,
  p_entity text,
  p_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_replay jsonb;
  v_order record;
  v_entry record;
  v_lines jsonb;
  v_reversed boolean := false;
  v_new_version integer;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin']);

  v_replay := public.app_request_begin(
    p_request_key, 'document_void',
    jsonb_build_object('entity', p_entity, 'id', p_id, 'reason', p_reason)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  if p_entity <> 'repair_order' then
    raise exception 'unsupported entity' using errcode = 'BS004';
  end if;

  select * into v_order from public.repair_orders where id = p_id for update;
  if not found then
    raise exception 'repair order not found' using errcode = 'BS006';
  end if;
  if v_order.status <> 'completed' then
    raise exception 'only completed repair orders can be voided' using errcode = 'BS002';
  end if;

  select se.* into v_entry
  from public.stock_entries se
  where se.source_id = p_id
    and se.source_kind = 'repair_completion'
    and se.event_key not like '%:reversal'
  order by se.created_at desc
  limit 1;

  if found and not exists (
    select 1 from public.stock_entries
    where event_key = v_entry.event_key || ':reversal'
  ) then
    select coalesce(jsonb_agg(jsonb_build_object(
      'component_id', component_id,
      'item_id', item_id,
      'quantity', -quantity,
      'cost_price', cost_price
    )), '[]'::jsonb)
    into v_lines
    from public.stock_entry_items
    where entry_id = v_entry.id;

    perform public.app_stock_post(
      'repair_completion_reversal', p_id, v_entry.event_key || ':reversal',
      v_lines, v_actor, v_order.readable_id, true
    );
    v_reversed := true;
  end if;

  perform set_config('app.rpc_managed', 'on', true);

  update public.repair_orders
  set status = 'cancelled',
      cancelled_at = now(),
      version = version + 1
  where id = p_id
  returning version into v_new_version;

  perform public.app_event(
    'repair_order', p_id, 'void', 'completed', 'cancelled', v_actor, p_request_key,
    jsonb_build_object('reason', p_reason)
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object(
      'id', p_id, 'readable_id', v_order.readable_id,
      'status', 'cancelled', 'version', v_new_version
    ),
    'effects', jsonb_build_object('reversed', v_reversed)
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

-- ------------------------------------------------------------------------------
-- RPC: 返修建单（占用保修）
-- ------------------------------------------------------------------------------
create or replace function public.api_repair_create_return(
  p_request_key uuid,
  p_warranty_id uuid,
  p_problem_description text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_replay jsonb;
  v_warranty record;
  v_original record;
  v_order_id uuid;
  v_readable_id text;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin', 'technician', 'front_desk']);

  v_replay := public.app_request_begin(
    p_request_key, 'repair_create_return',
    jsonb_build_object('warranty_id', p_warranty_id, 'problem', p_problem_description)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  select * into v_warranty from public.warranties where id = p_warranty_id for update;
  if not found then
    raise exception 'warranty not found' using errcode = 'BS006';
  end if;
  if v_warranty.repair_order_id is null then
    raise exception 'warranty has no original order' using errcode = 'BS006';
  end if;
  if v_warranty.status <> 'active' then
    raise exception 'warranty is not active' using errcode = 'BS002';
  end if;
  if v_warranty.end_date < public.app_business_date() then
    raise exception 'warranty expired' using errcode = 'BS002';
  end if;
  if exists (
    select 1 from public.repair_orders
    where warranty_id = p_warranty_id
      and status not in ('cancelled', 'delivered')
  ) then
    raise exception 'warranty already claimed' using errcode = 'BS002';
  end if;

  select * into v_original from public.repair_orders where id = v_warranty.repair_order_id;

  perform set_config('app.rpc_managed', 'on', true);

  insert into public.repair_orders (
    customer_id, model_id, technician_id, imei_sn, problem_description,
    status, total_price, deposit, warranty_duration_days, payment_method,
    warranty_id, version
  ) values (
    v_warranty.customer_id, v_original.model_id, v_actor, v_original.imei_sn,
    coalesce(p_problem_description, '返修'),
    'approved', 0, 0, coalesce(v_original.warranty_duration_days, 90),
    v_original.payment_method, p_warranty_id, 0
  )
  returning id, readable_id into v_order_id, v_readable_id;

  perform public.app_warranty_claim(p_warranty_id, v_order_id, v_actor);

  perform public.app_event(
    'warranty', p_warranty_id, 'claim', 'active', 'claimed', v_actor, p_request_key,
    jsonb_build_object('return_order_id', v_order_id)
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object(
      'id', v_order_id, 'readable_id', v_readable_id,
      'status', 'approved', 'version', 0, 'warranty_id', p_warranty_id
    )
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

revoke all on function public.api_repair_create(uuid, jsonb, jsonb) from public, anon;
revoke all on function public.api_repair_save(uuid, uuid, integer, jsonb, jsonb, text) from public, anon;
revoke all on function public.api_repair_transition(uuid, uuid, integer, text, text) from public, anon;
revoke all on function public.api_document_void(uuid, text, uuid, text) from public, anon;
revoke all on function public.api_repair_create_return(uuid, uuid, text) from public, anon;
grant execute on function public.api_repair_create(uuid, jsonb, jsonb) to authenticated, service_role;
grant execute on function public.api_repair_save(uuid, uuid, integer, jsonb, jsonb, text) to authenticated, service_role;
grant execute on function public.api_repair_transition(uuid, uuid, integer, text, text) to authenticated, service_role;
grant execute on function public.api_document_void(uuid, text, uuid, text) to authenticated, service_role;
grant execute on function public.api_repair_create_return(uuid, uuid, text) to authenticated, service_role;
