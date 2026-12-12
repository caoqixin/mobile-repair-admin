-- 回滚：恢复不含支付方式参数的 api_repair_transition（旧 5 参数签名）。
-- 回滚后前端若仍传 p_payment_method 会得到 PGRST202（函数不存在），需同时回滚前端。
drop function if exists public.api_repair_transition(uuid, uuid, integer, text, text, public.payment_method);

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

revoke all on function public.api_repair_transition(uuid, uuid, integer, text, text) from public, anon;
grant execute on function public.api_repair_transition(uuid, uuid, integer, text, text) to authenticated, service_role;
