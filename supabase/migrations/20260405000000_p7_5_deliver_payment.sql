-- =============================================================================
-- 第七阶段 7.5 · 交付（取机）时选择支付方式
--
-- 业务确认（手动验收反馈）：维修单的支付方式应在**客户取机（completed → delivered）**
-- 时由店员选择，而不是在建单/编辑阶段预设。
--
-- 现状：`api_repair_transition` 只改状态；收入由 `app_repair_apply_effects` 按单据
-- 已有的 payment_method 写入。若取机时才选支付方式，就必须在**同一事务**里先改
-- 支付方式再交付，否则收入会带错误的支付方式。
--
-- 变更（加法 + 兼容）：
--   1. `api_repair_transition` 增加可选参数 `p_payment_method`；
--   2. 仅在交付（delivered）时允许修改支付方式；其他状态传入会拒绝（BS004）；
--   3. 请求哈希包含支付方式（同内容复用请求键，不同内容不误复用）；
--   4. 交付事件里记录所选支付方式（审计可查）。
--
-- 兼容性：
--   - PostgREST 按命名参数解析重载；旧 5 参数签名会与新 6 参数签名冲突，
--     因此先 DROP 旧签名再创建新签名（前端同步传可选参数）。
--   - 不影响表结构、历史数据、权限或其它 RPC。
--   - 回滚：supabase/rollbacks/20260405000000_p7_5_deliver_payment.rollback.sql
-- =============================================================================

drop function if exists public.api_repair_transition(uuid, uuid, integer, text, text);

create or replace function public.api_repair_transition(
  p_request_key uuid,
  p_id uuid,
  p_expected_version integer,
  p_to_status text,
  p_reason text default null,
  p_payment_method public.payment_method default null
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

  if p_payment_method is not null and p_to_status <> 'delivered' then
    raise exception 'payment method can only be set on delivery'
      using errcode = 'BS004';
  end if;

  v_replay := public.app_request_begin(
    p_request_key, 'repair_transition',
    jsonb_build_object(
      'id', p_id, 'expected_version', p_expected_version,
      'to_status', p_to_status, 'reason', p_reason,
      'payment_method', p_payment_method
    )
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

  -- 交付前先落定支付方式：apply_effects 会按单据当前 payment_method 记收入
  if p_payment_method is not null then
    update public.repair_orders
    set payment_method = p_payment_method
    where id = p_id;
  end if;

  perform public.app_repair_apply_effects(p_id, p_to_status, v_actor, p_request_key);

  update public.repair_orders
  set status = p_to_status::public.order_status,
      version = version + 1
  where id = p_id
  returning version, readable_id into v_new_version, v_readable_id;

  perform public.app_event(
    'repair_order', p_id, 'transition', null, p_to_status, v_actor, p_request_key,
    jsonb_build_object('reason', p_reason, 'payment_method', p_payment_method)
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

revoke all on function public.api_repair_transition(uuid, uuid, integer, text, text, public.payment_method)
  from public, anon;
grant execute on function public.api_repair_transition(uuid, uuid, integer, text, text, public.payment_method)
  to authenticated, service_role;
