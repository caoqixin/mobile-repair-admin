-- 回滚 7.7：恢复“只作废保修、不动维修单与财务”的旧行为。
-- （回滚后，已连带作废的维修单与回退流水属于已发生的业务事实，不回滚数据。）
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

  update public.warranties
  set status = 'voided', voided_at = now(), void_reason = p_reason
  where id = p_id;

  perform public.app_event(
    'warranty', p_id, 'void', v_warranty.status::text, 'voided', v_actor, p_request_key,
    jsonb_build_object('reason', p_reason)
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object('id', p_id, 'readable_id', v_warranty.readable_id, 'status', 'voided'),
    'effects', jsonb_build_object('reason', p_reason)
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

revoke all on function public.api_warranty_void(uuid, uuid, text) from public, anon;
grant execute on function public.api_warranty_void(uuid, uuid, text) to authenticated, service_role;
