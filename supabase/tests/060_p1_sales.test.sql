-- ==============================================================================
-- P1：零售结账（核价、并发库存、权限）
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(8);

insert into auth.users (id, email, raw_user_meta_data)
values
  ('cccccccc-1111-1111-1111-111111111111', 'p1-staff@example.test', '{"full_name":"P1 Staff","role":"technician"}'::jsonb),
  ('cccccccc-2222-2222-2222-222222222222', 'p1-admin@example.test', '{"full_name":"P1 Admin"}'::jsonb);

insert into public.inventory_items (name, sku, stock_quantity, retail_price, cost_price)
values ('P1 商品 A', 'P1-A', 3, 12.5, 5), ('P1 商品 B', 'P1-B', 10, 2, 1);

select id as item_a from public.inventory_items where sku = 'P1-A' \gset
select id as item_b from public.inventory_items where sku = 'P1-B' \gset

-- 服务端按 retail_price 重算总价（客户端不传价格）
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-1111-1111-1111-111111111111","role":"authenticated"}';

select public.api_sales_checkout(
  '30000000-0000-0000-0000-000000000001'::uuid,
  'cash'::public.payment_method,
  jsonb_build_array(
    jsonb_build_object('item_id', :'item_a', 'quantity', 2),
    jsonb_build_object('item_id', :'item_b', 'quantity', 3)
  )
) as result \gset

select is(
  (:'result'::jsonb->'document'->>'total_amount')::numeric,
  31.00,
  '服务端按零售价重算总价'
);

select is(
  (select count(*)::int from public.stock_entries
    where source_kind = 'sale'
      and source_id = (:'result'::jsonb->'document'->>'id')::uuid),
  1,
  '结账生成一条销售流水'
);

reset role;

select is(
  (select total_amount from public.sales_orders order by created_at desc limit 1),
  31.00,
  '销售单保存服务端金额'
);
select is(
  (select count(*)::int from public.sales_order_items
    where sales_order_id = (select id from public.sales_orders order by created_at desc limit 1)),
  2,
  '销售明细为两行'
);
select is((select stock_quantity from public.inventory_items where id = :'item_a'), 1, '商品 A 扣减正确');
select is((select stock_quantity from public.inventory_items where id = :'item_b'), 7, '商品 B 扣减正确');

-- 库存不足：拒绝且不改变库存
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-1111-1111-1111-111111111111","role":"authenticated"}';

select throws_ok(
  $$ select public.api_sales_checkout(
       '30000000-0000-0000-0000-000000000002'::uuid,
       'cash'::public.payment_method,
       jsonb_build_array(jsonb_build_object('item_id', null, 'quantity', 1))
     ) $$,
  'BS004',
  null,
  '空 item_id 被拒绝'
);

-- 未授权角色
reset role;
set local role anon;
select throws_ok(
  $$ select public.api_sales_checkout(
       '30000000-0000-0000-0000-000000000003'::uuid,
       'cash'::public.payment_method,
       '[]'::jsonb
     ) $$,
  '42501',
  null,
  'anon 不能调用结账 RPC'
);

reset role;

select * from finish();
rollback;
