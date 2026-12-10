-- ==============================================================================
-- P1 零售结账：单事务完成头、行、库存、流水、收入、审计
-- ==============================================================================

create or replace function public.api_sales_checkout(
  p_request_key uuid,
  p_payment_method public.payment_method,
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
  v_ids uuid[];
  v_line jsonb;
  v_item record;
  v_total numeric := 0;
  v_qty int;
  v_order_id uuid;
  v_readable_id text;
  v_ledger jsonb := '[]'::jsonb;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin', 'technician', 'front_desk']);

  v_replay := public.app_request_begin(
    p_request_key,
    'sales_checkout',
    jsonb_build_object('payment_method', p_payment_method, 'lines', p_lines)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 50 then
    raise exception 'invalid lines' using errcode = 'BS004';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_lines) e
    group by e->>'item_id' having count(*) > 1
  ) then
    raise exception 'duplicate item' using errcode = 'BS004';
  end if;

  select array_agg((e->>'item_id')::uuid order by (e->>'item_id')::uuid)
  into v_ids
  from jsonb_array_elements(p_lines) e;

  if v_ids is null or array_position(v_ids, null) is not null then
    raise exception 'invalid item id' using errcode = 'BS004';
  end if;

  -- 按 id 排序加锁，避免并发/死锁
  perform 1 from public.inventory_items where id = any (v_ids) order by id for update;

  if (select count(*) from public.inventory_items where id = any (v_ids))
     <> array_length(v_ids, 1) then
    raise exception 'item not found' using errcode = 'BS006';
  end if;

  -- 服务端核价 + 库存检查（行锁已持有，检查后不会被他事务改变）
  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_qty := coalesce((v_line->>'quantity')::int, 0);
    if v_qty <= 0 then
      raise exception 'invalid quantity' using errcode = 'BS004';
    end if;

    select id, retail_price, stock_quantity
      into v_item
    from public.inventory_items
    where id = (v_line->>'item_id')::uuid;

    if coalesce(v_item.stock_quantity, 0) < v_qty then
      raise exception 'insufficient stock' using errcode = 'BS003';
    end if;

    v_total := v_total + coalesce(v_item.retail_price, 0) * v_qty;
    v_ledger := v_ledger || jsonb_build_object(
      'item_id', v_item.id,
      'quantity', -v_qty,
      'cost_price', 0
    );
  end loop;

  -- 本 RPC 负责全部副作用：跳过旧触发器，避免重复扣库存/重复记账
  perform set_config('app.rpc_managed', 'on', true);

  insert into public.sales_orders (total_amount, payment_method, seller_id)
  values (v_total, p_payment_method, v_actor)
  returning id, readable_id into v_order_id, v_readable_id;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    insert into public.sales_order_items (sales_order_id, item_id, quantity, unit_price)
    select v_order_id,
           (v_line->>'item_id')::uuid,
           (v_line->>'quantity')::int,
           coalesce(retail_price, 0)
    from public.inventory_items
    where id = (v_line->>'item_id')::uuid;
  end loop;

  perform public.app_stock_post(
    'sale', v_order_id, 'sales:' || v_order_id || ':checkout',
    v_ledger, v_actor, v_readable_id, true
  );

  perform public.app_finance_post(
    'sales_income', v_order_id, 'sales:' || v_order_id || ':checkout',
    v_total, 'income', 'Retail Sales', p_payment_method,
    null, v_order_id, v_actor
  );

  perform public.app_event(
    'sales_order', v_order_id, 'checkout', null, 'recorded', v_actor, p_request_key,
    jsonb_build_object('total', v_total, 'line_count', jsonb_array_length(p_lines))
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object(
      'id', v_order_id,
      'readable_id', v_readable_id,
      'total_amount', v_total,
      'status', 'recorded'
    ),
    'effects', jsonb_build_object('stock_posted', 1, 'income_posted', v_total)
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

revoke all on function public.api_sales_checkout(uuid, public.payment_method, jsonb)
  from public, anon;
grant execute on function public.api_sales_checkout(uuid, public.payment_method, jsonb)
  to authenticated, service_role;
