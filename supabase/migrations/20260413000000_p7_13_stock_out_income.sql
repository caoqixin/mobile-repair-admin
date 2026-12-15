-- =============================================================================
-- 第七阶段 7.13 · 维修出库（无工单）同时记维修收入
--
-- 业务需求：门店有时不录维修单，直接消耗配件（原因分类 = repair_use 维修使用），
-- 但仍要记一笔维修收入。原出库只扣库存、不产生收入。
--
-- 处理（签名不变，仍只有 p_request_key + p_entries）：
--   - 每条明细可选 `income_amount`（≥0）与 `payment_method`（默认 cash）；
--   - 仅允许 direction=out 且 reason_code=repair_use 时带收入（否则 BS004）；
--   - 出库过账后，按合计收入调用 `app_finance_post('repair_income', 出库单id, ...)`，
--     与工单维修收入同口径（v_finance_* 会归入 repair_income），不关联维修单；
--   - 响应 effects 增加 `income` 与 `income_id`。
--
-- 回滚：supabase/rollbacks/20260413000000_p7_13_stock_out_income.rollback.sql
-- =============================================================================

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
  v_out_entry_id uuid;
  v_income_total numeric := 0;
  v_income numeric;
  v_payment public.payment_method;
  v_income_id uuid;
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

    -- 维修使用（不录维修单）可同时记一笔维修收入
    v_income := coalesce((v_entry->>'income_amount')::numeric, 0);
    v_payment := coalesce(
      nullif(v_entry->>'payment_method', '')::public.payment_method,
      'cash'::public.payment_method
    );
    if v_income < 0 then
      raise exception 'invalid income amount' using errcode = 'BS004';
    end if;
    if v_income > 0 and (v_direction <> 'out' or v_code <> 'repair_use') then
      raise exception 'income is only allowed on repair stock-out' using errcode = 'BS004';
    end if;
    v_income_total := v_income_total + v_income;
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
    v_out_entry_id := public.app_stock_post(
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

  -- 维修出库（无工单）产生的维修收入：与工单收入同口径（source_kind=repair_income）
  if v_income_total > 0 then
    v_income_id := public.app_finance_post(
      'repair_income',
      v_out_entry_id,
      'stock_adjust:' || p_request_key || ':income',
      v_income_total,
      'income'::public.transaction_type,
      'Repair Service',
      coalesce(v_payment, 'cash'::public.payment_method),
      null,
      null,
      v_actor,
      'repair stock-out income (no order)'
    );
  end if;

  perform public.app_event(
    'stock_adjustment', null, 'adjust', null, null, v_actor, p_request_key,
    jsonb_build_object('in', v_count_in, 'out', v_count_out, 'income', v_income_total)
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'effects', jsonb_build_object(
      'in', v_count_in,
      'out', v_count_out,
      'income', v_income_total,
      'income_id', v_income_id
    )
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

revoke all on function public.api_stock_adjust(uuid, jsonb) from public, anon;
grant execute on function public.api_stock_adjust(uuid, jsonb) to authenticated, service_role;
