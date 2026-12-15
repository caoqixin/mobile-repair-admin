-- =============================================================================
-- 第七阶段 7.12 · 库存出库（不绑定维修单）记录原因与分类
--
-- 业务需求：维修配件除了随维修单消耗外，还会出现「报废 / 领用 / 退货 / 外借」
-- 等不绑定维修单的出库。已有 `api_stock_adjust`（入库/出库）可扣库存，但：
--   1. 校验了 `reason` 必填却**没有落库**（`stock_entries.note` 为空）；
--   2. 没有原因分类，无法按类别统计与筛选。
--
-- 处理（只加列 + 替换函数，签名不变）：
--   1. `stock_entries` 增加 `reason_code`（scrap 报废 / internal_use 领用 /
--      repair_use 维修 / supplier_return 退货 / loan 外借 / other 其他），带 CHECK；
--   2. `api_stock_adjust`：从每条明细读取 `reason_code`（缺省 other，非法值拒绝），
--      调用 `app_stock_post` 后回填对应入库/出库单的 `note` 与 `reason_code`；
--   3. 规则不变：出库仍只有 admin（BS005），数量不得超过库存（BS003）。
--
-- 回滚：supabase/rollbacks/20260412000000_p7_12_stock_adjust_reason.rollback.sql
-- =============================================================================

alter table public.stock_entries
  add column if not exists reason_code text;

alter table public.stock_entries
  drop constraint if exists stock_entries_reason_code_chk;
alter table public.stock_entries
  add constraint stock_entries_reason_code_chk
  check (
    reason_code is null
    or reason_code in ('scrap', 'internal_use', 'repair_use', 'supplier_return', 'loan', 'other')
  );

comment on column public.stock_entries.reason_code is
  '库存调整原因分类：scrap 报废 / internal_use 领用 / repair_use 维修 / supplier_return 退货 / loan 外借 / other 其他';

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
  v_reason text := '';
  v_reason_code text := 'other';
  v_code text;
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
    v_reason := nullif(btrim(coalesce(v_entry->>'reason', '')), '');
    v_code := coalesce(nullif(btrim(coalesce(v_entry->>'reason_code', '')), ''), 'other');

    if v_qty <= 0 or v_reason is null then
      raise exception 'invalid adjustment line' using errcode = 'BS004';
    end if;
    -- 出库原因分类（报废/领用/维修/退货/外借/其他）
    if v_code not in ('scrap', 'internal_use', 'repair_use', 'supplier_return', 'loan', 'other') then
      raise exception 'invalid reason code' using errcode = 'BS004';
    end if;
    v_reason_code := v_code;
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

  -- 把原因与分类写到入库/出库单上（审计可查）
  update public.stock_entries
  set note = coalesce(nullif(note, ''), v_reason),
      reason_code = v_reason_code
  where event_key in (
    'stock_adjust:' || p_request_key || ':in',
    'stock_adjust:' || p_request_key || ':out'
  );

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
