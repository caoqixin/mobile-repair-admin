-- 回滚 7.12：恢复不带原因分类的 api_stock_adjust，并移除 reason_code 列。
-- （已写入的 note 保留；reason_code 列删除后分类信息丢失。）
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

revoke all on function public.api_stock_adjust(uuid, jsonb) from public, anon;
grant execute on function public.api_stock_adjust(uuid, jsonb) to authenticated, service_role;

alter table public.stock_entries drop constraint if exists stock_entries_reason_code_chk;
alter table public.stock_entries drop column if exists reason_code;
