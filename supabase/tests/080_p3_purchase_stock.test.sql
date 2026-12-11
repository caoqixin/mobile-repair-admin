-- ==============================================================================
-- P3：采购保存/下单/收货、库存调整、账本保护、手工收支
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(17);

insert into auth.users (id, email, raw_user_meta_data)
values
  ('eeeeeeee-1111-1111-1111-111111111111', 'p3-staff@example.test', '{"full_name":"P3 Staff","role":"technician"}'::jsonb),
  ('eeeeeeee-2222-2222-2222-222222222222', 'p3-admin@example.test', '{"full_name":"P3 Admin"}'::jsonb);

update public.profiles set role = 'admin'
where id = 'eeeeeeee-2222-2222-2222-222222222222';

insert into public.inventory_components (id, name, sku, stock_quantity, cost_price)
values ('f0000000-0000-0000-0000-000000000001', 'P3 配件', 'P3-PART', 0, 5);

set local role authenticated;
set local request.jwt.claims = '{"sub":"eeeeeeee-1111-1111-1111-111111111111","role":"authenticated"}';

-- 1) 草稿：头 + 行原子保存
select public.api_purchase_save(
  '50000000-0000-0000-0000-000000000001'::uuid,
  null, 0,
  '{"status":"draft","supplier_id":null,"expected_arrival_date":null}'::jsonb,
  jsonb_build_array(jsonb_build_object(
    'component_id', 'f0000000-0000-0000-0000-000000000001',
    'quantity', 2, 'unit_cost', 5, 'product_name', 'P3 配件'))
) as draft \gset

select is(
  ((:'draft'::jsonb->'document'->>'id') is not null),
  true,
  '草稿创建成功'
);

-- 2) 修改数量并保存（头行同时更新）
select public.api_purchase_save(
  '50000000-0000-0000-0000-000000000002'::uuid,
  (:'draft'::jsonb->'document'->>'id')::uuid,
  1,
  '{"status":"draft","supplier_id":null,"expected_arrival_date":null}'::jsonb,
  jsonb_build_array(jsonb_build_object(
    'component_id', 'f0000000-0000-0000-0000-000000000001',
    'quantity', 3, 'unit_cost', 5, 'product_name', 'P3 配件'))
) as saved \gset

select is(
  (select quantity from public.purchase_order_items
    where purchase_order_id = (:'draft'::jsonb->'document'->>'id')::uuid),
  3,
  '草稿明细更新为最终数量'
);

select is(
  (select total_estimated_cost from public.purchase_orders
    where id = (:'draft'::jsonb->'document'->>'id')::uuid),
  15.00,
  '总额按最终明细重算'
);

-- 3) 下单
select public.api_purchase_order(
  '50000000-0000-0000-0000-000000000003'::uuid,
  (:'draft'::jsonb->'document'->>'id')::uuid,
  2
) as ordered \gset

select is(
  (:'ordered'::jsonb->'document'->>'status'),
  'ordered',
  '草稿下单成功'
);

-- 4) 收货：按最终行入库、只执行一次
select public.api_purchase_receive(
  '50000000-0000-0000-0000-000000000004'::uuid,
  (:'draft'::jsonb->'document'->>'id')::uuid,
  3
) as received \gset

select is(
  (select stock_quantity from public.inventory_components
    where id = 'f0000000-0000-0000-0000-000000000001'),
  3,
  '收货按最终行入库'
);

select is(
  (select cost_price from public.inventory_components
    where id = 'f0000000-0000-0000-0000-000000000001'),
  5.00,
  '收货更新进价'
);

select public.api_purchase_receive(
  '50000000-0000-0000-0000-000000000004'::uuid,
  (:'draft'::jsonb->'document'->>'id')::uuid,
  3
) as received_replay \gset

select is(
  (select stock_quantity from public.inventory_components
    where id = 'f0000000-0000-0000-0000-000000000001'),
  3,
  '重复收货同键不重复入库'
);

select throws_ok(
  format(
    $$ select public.api_purchase_receive(
         '50000000-0000-0000-0000-000000000005'::uuid, %L::uuid, 4) $$,
    :'draft'::jsonb->'document'->>'id'
  ),
  'BS002',
  null,
  '已收货单据不能再次收货'
);

-- 已收货物料行不可改（触发器，以 postgres 身份验证，绕过表权限）
reset role;

select throws_ok(
  format(
    $$ update public.purchase_order_items set quantity = 9
       where purchase_order_id = %L::uuid $$,
    :'draft'::jsonb->'document'->>'id'
  ),
  'BS008',
  null,
  '已收货采购明细被锁定'
);

-- 5) 库存调整：盘盈（员工）、盘亏（管理员）
set local role authenticated;
set local request.jwt.claims = '{"sub":"eeeeeeee-1111-1111-1111-111111111111","role":"authenticated"}';

select public.api_stock_adjust(
  '50000000-0000-0000-0000-000000000006'::uuid,
  jsonb_build_array(jsonb_build_object(
    'component_id', 'f0000000-0000-0000-0000-000000000001',
    'direction', 'in', 'quantity', 2, 'unit_cost', 5, 'reason', '盘盈'))
) as adjust_in \gset

select is(
  (select stock_quantity from public.inventory_components
    where id = 'f0000000-0000-0000-0000-000000000001'),
  5,
  '盘盈入库'
);

select throws_ok(
  $$ select public.api_stock_adjust(
       '50000000-0000-0000-0000-000000000007'::uuid,
       jsonb_build_array(jsonb_build_object(
         'component_id', 'f0000000-0000-0000-0000-000000000001',
         'direction', 'out', 'quantity', 1, 'reason', '盘亏'))) $$,
  'BS005',
  null,
  '员工不能执行盘亏'
);

set local request.jwt.claims = '{"sub":"eeeeeeee-2222-2222-2222-222222222222","role":"authenticated"}';

select public.api_stock_adjust(
  '50000000-0000-0000-0000-000000000008'::uuid,
  jsonb_build_array(jsonb_build_object(
    'component_id', 'f0000000-0000-0000-0000-000000000001',
    'direction', 'out', 'quantity', 1, 'reason', '盘亏'))
) as adjust_out \gset

select is(
  (select stock_quantity from public.inventory_components
    where id = 'f0000000-0000-0000-0000-000000000001'),
  4,
  '管理员盘亏成功'
);

-- 6) 直接改结存被拒
select throws_ok(
  $$ update public.inventory_components set stock_quantity = 99
     where id = 'f0000000-0000-0000-0000-000000000001' $$,
  '42501',
  null,
  'authenticated 无结存列更新权限'
);

select throws_ok(
  $$ insert into public.inventory_components (name, sku, stock_quantity)
     values ('越权库存', 'P3-BYPASS', 5) $$,
  'BS008',
  null,
  '直接创建带库存的配件被拒'
);

-- 7) 手工收支 RPC + 幂等
select public.api_transaction_create(
  '50000000-0000-0000-0000-000000000009'::uuid,
  'income'::public.transaction_type,
  'Test', 10, 'cash'::public.payment_method, '手工收入'
) as tx1 \gset

select public.api_transaction_create(
  '50000000-0000-0000-0000-000000000009'::uuid,
  'income'::public.transaction_type,
  'Test', 10, 'cash'::public.payment_method, '手工收入'
) as tx2 \gset

select is(
  (select count(*)::int from public.transactions
    where event_key = 'manual:50000000-0000-0000-0000-000000000009'),
  1,
  '手工收支同键只记一次'
);

select throws_ok(
  $$ insert into public.transactions (type, category, amount, payment_method)
     values ('income', 'Bypass', 1, 'cash') $$,
  '42501',
  null,
  'authenticated 不能直接写财务流水'
);

-- 8) 对账：结存 = 流水汇总
reset role;

select is(
  (select diff from public.v_stock_ledger_balance
    where kind = 'component' and id = 'f0000000-0000-0000-0000-000000000001'),
  0::bigint,
  '结存与账本一致'
);

select * from finish();
rollback;
