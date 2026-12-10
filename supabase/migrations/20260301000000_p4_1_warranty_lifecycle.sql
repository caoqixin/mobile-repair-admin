-- ==============================================================================
-- 第四阶段 4.1 · 保修生命周期（A12）
--
-- 已确认规则（本轮用户确认）：
--   1. 保修到期日（end_date）当天仍在保、允许返修（end_date >= 业务日）；
--   2. 返修单在未完成前取消 → 释放保修为 active，claim_count 不回退；
--   3. 提供管理员作废保修（voided）的受控 RPC；
--
-- 统一口径：所有状态判断用 Europe/Rome 业务日（public.app_business_date()）。
-- 不新增定时任务：有效状态在读取/写入时按业务日推导，过期标记仅作可选维护。
-- ==============================================================================

-- 1) 作废审计列（加法、可空）
alter table public.warranties add column if not exists voided_at timestamp with time zone;
alter table public.warranties add column if not exists void_reason text;

comment on column public.warranties.voided_at is '管理员作废时间';
comment on column public.warranties.void_reason is '作废原因（必填，写入审计事件）';

-- 2) 有效状态推导：列表/详情/打印/服务端共用同一口径
--    - voided / expired 为显式终态，保持原值；
--    - active / claimed 在业务日超过 end_date 后视为 expired（end_date 当天仍有效）。
create or replace function public.app_warranty_effective_status(
  p_status text,
  p_end_date date
)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_status is null then null
    when p_status in ('voided', 'expired') then p_status
    when p_end_date is not null and p_end_date < public.app_business_date() then 'expired'
    else p_status
  end
$$;

comment on function public.app_warranty_effective_status(text, date) is
  '保修有效状态：到期日含当天；voided/expired 优先';

revoke all on function public.app_warranty_effective_status(text, date) from public, anon;
grant execute on function public.app_warranty_effective_status(text, date)
  to authenticated, service_role;

-- 3) 到期维护函数：只处理 active，跳过 claimed（在修）与 voided
--    可选：由运维/管理员手工调用，或后续配置 cron；系统正确性不依赖它。
create or replace function public.check_and_expire_warranties()
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  update public.warranties
  set status = 'expired'
  where status = 'active'
    and end_date < public.app_business_date();
end;
$fn$;

revoke all on function public.check_and_expire_warranties() from public, anon, authenticated;
grant execute on function public.check_and_expire_warranties() to service_role;

-- 4) 维修副作用：取消释放保修；交付按业务日恢复（过期则保持 expired）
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
  v_released boolean := false;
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
      -- 返修交付：释放占用并按业务日恢复；若已过到期日则保持 expired（F12-10）
      update public.warranties w
      set status = case
            when w.end_date < public.app_business_date()
              then 'expired'::public.warranty_status
            else 'active'::public.warranty_status
          end,
          claim_count = coalesce(w.claim_count, 0) + 1,
          last_claim_date = public.app_business_date(),
          claimed_at = null
      where w.id = v_order.warranty_id;

      perform public.app_event(
        'warranty', v_order.warranty_id, 'claim_complete', 'claimed', 'released',
        p_actor, p_request_key, jsonb_build_object('return_order_id', p_order_id)
      );
    end if;

    update public.repair_orders set delivered_at = now() where id = p_order_id;

  elsif p_to_status = 'cancelled' then
    update public.repair_orders set cancelled_at = now() where id = p_order_id;

    -- 返修单在未完成前取消 → 释放保修占用（claim_count 不回退）
    if v_order.warranty_id is not null
       and coalesce(v_order.completion_count, 0) = 0
       and v_order.delivered_at is null then
      update public.warranties w
      set status = case
            when w.end_date < public.app_business_date()
              then 'expired'::public.warranty_status
            else 'active'::public.warranty_status
          end,
          claimed_at = null
      where w.id = v_order.warranty_id
        and w.status = 'claimed';
      v_released := found;

      if v_released then
        perform public.app_event(
          'warranty', v_order.warranty_id, 'claim_release', 'claimed', 'released',
          p_actor, p_request_key,
          jsonb_build_object('reason', 'return_order_cancelled', 'return_order_id', p_order_id)
        );
      end if;
    end if;
  end if;

  perform public.app_event(
    'repair_order', p_order_id, 'transition', null, p_to_status,
    p_actor, p_request_key,
    case when p_to_status = 'cancelled'
      then jsonb_build_object('warranty_released', v_released)
      else null end
  );
end;
$fn$;

-- 5) 管理员作废保修
create or replace function public.api_warranty_void(
  p_request_key uuid,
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
  v_warranty record;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin']);

  v_replay := public.app_request_begin(
    p_request_key, 'warranty_void',
    jsonb_build_object('id', p_id, 'reason', p_reason)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'void reason is required' using errcode = 'BS004';
  end if;

  select * into v_warranty from public.warranties where id = p_id for update;
  if not found then
    raise exception 'warranty not found' using errcode = 'BS006';
  end if;
  if v_warranty.status = 'voided' then
    raise exception 'warranty already voided' using errcode = 'BS002';
  end if;
  if exists (
    select 1 from public.repair_orders
    where warranty_id = p_id
      and status not in ('cancelled', 'delivered')
  ) then
    raise exception 'warranty has an open repair order' using errcode = 'BS002';
  end if;

  update public.warranties
  set status = 'voided',
      voided_at = now(),
      void_reason = p_reason
  where id = p_id;

  perform public.app_event(
    'warranty', p_id, 'void', v_warranty.status::text, 'voided', v_actor, p_request_key,
    jsonb_build_object('reason', p_reason)
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object(
      'id', p_id,
      'readable_id', v_warranty.readable_id,
      'status', 'voided'
    ),
    'effects', jsonb_build_object('reason', p_reason)
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

revoke all on function public.api_warranty_void(uuid, uuid, text) from public, anon;
grant execute on function public.api_warranty_void(uuid, uuid, text)
  to authenticated, service_role;

-- 6) 保修占用/返修入口：到期判断保持 end_date >= 业务日（含结束日）
create or replace function public.app_warranty_claim(p_warranty_id uuid, p_order_id uuid, p_actor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_warranty record;
  v_effective text;
begin
  select * into v_warranty from public.warranties where id = p_warranty_id for update;
  if not found then
    raise exception 'warranty not found' using errcode = 'BS006';
  end if;

  v_effective := public.app_warranty_effective_status(
    v_warranty.status::text, v_warranty.end_date
  );
  if v_effective = 'voided' then
    raise exception 'warranty is voided' using errcode = 'BS002';
  end if;
  if v_effective = 'expired' then
    raise exception 'warranty expired' using errcode = 'BS002';
  end if;
  if v_effective <> 'active' then
    raise exception 'warranty is not active' using errcode = 'BS002';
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

-- 7) 返修建单入口：同样的有效状态口径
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
  v_effective text;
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

  v_effective := public.app_warranty_effective_status(
    v_warranty.status::text, v_warranty.end_date
  );
  if v_effective <> 'active' then
    raise exception 'warranty is not claimable (%)', v_effective using errcode = 'BS002';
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

revoke all on function public.api_repair_create_return(uuid, uuid, text) from public, anon;
grant execute on function public.api_repair_create_return(uuid, uuid, text)
  to authenticated, service_role;

-- 8) 可追溯性：保修 → 返修单链路视图（RLS 由底层表策略决定）
create or replace view public.v_warranty_claim_chain
with (security_invoker = on) as
select
  w.id as warranty_id,
  w.readable_id as warranty_readable_id,
  w.repair_order_id as original_order_id,
  w.status,
  public.app_warranty_effective_status(w.status::text, w.end_date) as effective_status,
  w.start_date,
  w.end_date,
  w.claim_count,
  w.last_claim_date,
  w.voided_at,
  w.void_reason,
  ro.id as return_order_id,
  ro.readable_id as return_readable_id,
  ro.status as return_status,
  ro.created_at as return_created_at,
  ro.delivered_at as return_delivered_at
from public.warranties w
left join public.repair_orders ro on ro.warranty_id = w.id;

grant select on public.v_warranty_claim_chain to authenticated;
