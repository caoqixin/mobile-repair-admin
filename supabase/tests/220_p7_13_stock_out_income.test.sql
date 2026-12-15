-- ==============================================================================
-- 第七阶段 7.13：维修出库（无工单）同时记维修收入
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(12);

insert into auth.users (id, email, raw_user_meta_data)
values ('ba000000-1111-1111-1111-111111111111', 'si-admin@example.test', '{"full_name":"SI Admin"}'::jsonb)
on conflict (id) do nothing;
update public.profiles set role = 'admin' where id = 'ba000000-1111-1111-1111-111111111111';

insert into public.inventory_components (id, name, sku, stock_quantity, is_active)
values ('ba000000-2222-2222-2222-222222222222', 'SI 配件', 'SI-1', 10, true);

select set_config('request.jwt.claims',
  '{"sub":"ba000000-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;

-- 1) 维修使用 + 收入
select public.api_stock_adjust(
  'ba000000-9000-0000-0000-000000000001'::uuid,
  jsonb_build_array(jsonb_build_object(
    'component_id', 'ba000000-2222-2222-2222-222222222222',
    'direction', 'out',
    'quantity', 1,
    'unit_cost', 0,
    'reason', '无工单维修 换屏',
    'reason_code', 'repair_use',
    'income_amount', 80,
    'payment_method', 'card'
  ))
) as out_result \gset

select is(
  (select stock_quantity from public.inventory_components where id = 'ba000000-2222-2222-2222-222222222222'),
  9,
  '出库扣库存 10 → 9'
);

select is(
  (select count(*)::int from public.transactions
    where source_kind = 'repair_income'
      and event_key = 'stock_adjust:ba000000-9000-0000-0000-000000000001:income'),
  1,
  '生成一条维修收入流水'
);

select is(
  (select amount from public.transactions
    where event_key = 'stock_adjust:ba000000-9000-0000-0000-000000000001:income'),
  80::numeric,
  '收入金额等于出库填写的金额'
);

select is(
  (select type::text from public.transactions
    where event_key = 'stock_adjust:ba000000-9000-0000-0000-000000000001:income'),
  'income',
  '流水类型为 income'
);

select is(
  (select payment_method::text from public.transactions
    where event_key = 'stock_adjust:ba000000-9000-0000-0000-000000000001:income'),
  'card',
  '支付方式按所选记录'
);

select is(
  (select repair_order_id from public.transactions
    where event_key = 'stock_adjust:ba000000-9000-0000-0000-000000000001:income'),
  null,
  '不关联维修单'
);

select is(
  (( :'out_result'::jsonb)->'effects'->>'income')::numeric,
  80::numeric,
  '响应 effects 包含收入金额'
);

-- 2) 报废不能带收入
select throws_ok(
  $$ select public.api_stock_adjust(
       'ba000000-9000-0000-0000-000000000002'::uuid,
       jsonb_build_array(jsonb_build_object(
         'component_id', 'ba000000-2222-2222-2222-222222222222',
         'direction', 'out', 'quantity', 1, 'unit_cost', 0,
         'reason', '报废', 'reason_code', 'scrap', 'income_amount', 10))) $$,
  'BS004', null,
  '非维修使用不能带收入'
);

-- 3) 入库不能带收入
select throws_ok(
  $$ select public.api_stock_adjust(
       'ba000000-9000-0000-0000-000000000003'::uuid,
       jsonb_build_array(jsonb_build_object(
         'component_id', 'ba000000-2222-2222-2222-222222222222',
         'direction', 'in', 'quantity', 1, 'unit_cost', 5,
         'reason', '入库', 'reason_code', 'repair_use', 'income_amount', 10))) $$,
  'BS004', null,
  '入库不能带收入'
);

-- 4) 维修使用不带收入：只扣库存，不产生收入
select public.api_stock_adjust(
  'ba000000-9000-0000-0000-000000000004'::uuid,
  jsonb_build_array(jsonb_build_object(
    'component_id', 'ba000000-2222-2222-2222-222222222222',
    'direction', 'out', 'quantity', 1, 'unit_cost', 0,
    'reason', '自用维修', 'reason_code', 'repair_use'))
) as no_income \gset

select is(
  (select count(*)::int from public.transactions
    where event_key = 'stock_adjust:ba000000-9000-0000-0000-000000000004:income'),
  0,
  '未填收入时不生成流水'
);

select is(
  (select stock_quantity from public.inventory_components where id = 'ba000000-2222-2222-2222-222222222222'),
  8,
  '库存继续扣减 9 → 8'
);

-- 5) 负数收入被拒绝
select throws_ok(
  $$ select public.api_stock_adjust(
       'ba000000-9000-0000-0000-000000000005'::uuid,
       jsonb_build_array(jsonb_build_object(
         'component_id', 'ba000000-2222-2222-2222-222222222222',
         'direction', 'out', 'quantity', 1, 'unit_cost', 0,
         'reason', 'x', 'reason_code', 'repair_use', 'income_amount', -5))) $$,
  'BS004', null,
  '负数收入被拒绝'
);

select * from finish();
rollback;
