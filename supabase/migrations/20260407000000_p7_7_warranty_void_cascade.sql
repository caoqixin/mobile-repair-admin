-- =============================================================================
-- 第七阶段 7.7 · 作废保修时连带作废维修单并回退收入
--
-- 业务反馈（生产验收）：
--   作废保修后，由该保修产生的**已交付维修单**仍显示为“已交付”，
--   维修收入也没有回退，导致单据状态与财务口径不一致。
--
-- 处理（只影响“已交付”的单，不改历史事实）：
--   1. 保修照旧置为 voided（原因、时间不变）；
--   2. 对仍为 delivered 且 warranty_id = 该保修的维修单：
--      · 生成**反向支出流水**回退维修收入（`reversal_of` 指向原流水，原流水保留）；
--      · 单据状态改为 cancelled（写 cancelled_at、version+1），并记录 void 事件；
--   3. 不退回配件库存：设备已交付、配件已装机，作废保修属于售后争议，
--      实物是否退回由门店线下判断，避免凭空增加库存。需要退货时走
--      “冲销/盘点”受控入口。
--
-- 兼容性：签名不变（前端无需改类型），响应多一个 `effects.repair_orders_voided`。
-- 幂等：同 request_key 重放返回同一份响应；已作废保修再次调用仍报 BS002。
-- 回滚：supabase/rollbacks/20260407000000_p7_7_warranty_void_cascade.rollback.sql
-- =============================================================================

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
  v_order record;
  v_tx record;
  v_voided int := 0;
  v_refunds int := 0;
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

  -- 交给我们自己管理副作用：关闭 legacy 状态机触发器（delivered 是终态，
  -- 只有 RPC 才能把它改成 cancelled）。
  perform set_config('app.rpc_managed', 'on', true);

  -- 连带作废：由该保修产生的已交付维修单 → 回退收入 + 置为已取消
  for v_order in
    select * from public.repair_orders
    where warranty_id = p_id
      and status = 'delivered'
    for update
  loop
    for v_tx in
      select t.id, t.amount, t.category, t.payment_method, t.event_key, t.created_at
      from public.transactions t
      where t.repair_order_id = v_order.id
        and t.type = 'income'
        and t.reversal_of is null
        and not exists (
          select 1 from public.transactions r where r.reversal_of = t.id
        )
      order by t.created_at
    loop
      perform public.app_finance_post(
        'repair_warranty_void_refund',
        v_order.id,
        coalesce(nullif(v_tx.event_key, ''), 'repair:' || v_order.id || ':income') || ':refund',
        v_tx.amount,
        'expense'::public.transaction_type,
        coalesce(v_tx.category, 'Repair Service'),
        coalesce(v_tx.payment_method, 'cash'::public.payment_method),
        v_order.id,
        null,
        v_actor,
        'warranty void refund',
        v_tx.id
      );
      v_refunds := v_refunds + 1;
    end loop;

    update public.repair_orders
    set status = 'cancelled',
        cancelled_at = now(),
        version = version + 1
    where id = v_order.id;

    perform public.app_event(
      'repair_order', v_order.id, 'void', 'delivered', 'cancelled', v_actor, p_request_key,
      jsonb_build_object('reason', p_reason, 'cause', 'warranty_void')
    );

    v_voided := v_voided + 1;
  end loop;

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object(
      'id', p_id,
      'readable_id', v_warranty.readable_id,
      'status', 'voided'
    ),
    'effects', jsonb_build_object(
      'reason', p_reason,
      'repair_orders_voided', v_voided,
      'income_refunds', v_refunds
    )
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

revoke all on function public.api_warranty_void(uuid, uuid, text) from public, anon;
grant execute on function public.api_warranty_void(uuid, uuid, text)
  to authenticated, service_role;
