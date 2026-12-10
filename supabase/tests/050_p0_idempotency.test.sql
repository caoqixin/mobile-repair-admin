-- ==============================================================================
-- P0/P1：请求幂等、重复内容冲突、失败回滚、期初只登记不改结存
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(10);

insert into auth.users (id, email, raw_user_meta_data)
values (
  'bbbbbbbb-1111-1111-1111-111111111111',
  'p0-staff@example.test',
  '{"full_name":"P0 Staff","role":"technician"}'::jsonb
);

insert into public.customers (full_name) values ('P0 客户') returning id as customer_id \gset
insert into public.brands (name) values ('P0 品牌') returning id as brand_id \gset
insert into public.models (brand_id, name) values (:brand_id, 'P0 型号') returning id as model_id \gset
insert into public.inventory_items (name, sku, stock_quantity, retail_price, cost_price)
values ('P0 商品', 'P0-ITEM-1', 5, 10, 4)
returning id as item_id \gset

set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-1111-1111-1111-111111111111","role":"authenticated"}';

select public.api_sales_checkout(
  '20000000-0000-0000-0000-000000000001'::uuid,
  'cash'::public.payment_method,
  jsonb_build_array(jsonb_build_object('item_id', :'item_id', 'quantity', 2))
) as first \gset

select public.api_sales_checkout(
  '20000000-0000-0000-0000-000000000001'::uuid,
  'cash'::public.payment_method,
  jsonb_build_array(jsonb_build_object('item_id', :'item_id', 'quantity', 2))
) as replay \gset

select is(
  (:'first'::jsonb->'document'->>'id'),
  (:'replay'::jsonb->'document'->>'id'),
  '同键重复提交返回同一单据'
);

-- 同键不同内容被拒
select throws_ok(
  format(
    $$ select public.api_sales_checkout('20000000-0000-0000-0000-000000000001'::uuid, 'card'::public.payment_method, '[]'::jsonb) $$
  ),
  'BS009',
  null,
  '同键不同内容被拒绝'
);

reset role;

select is((select count(*)::int from public.sales_orders
  where id = (:'first'::jsonb->'document'->>'id')::uuid), 1, '只生成一张销售单');
select is((select stock_quantity from public.inventory_items where id = :'item_id'), 3, '库存只扣减一次');
select is((select count(*)::int from public.stock_entries
  where source_kind = 'sale' and source_id = (:'first'::jsonb->'document'->>'id')::uuid), 1, '只生成一条销售流水');
select is((select count(*)::int from public.transactions
  where source_kind = 'sales_income' and source_id = (:'first'::jsonb->'document'->>'id')::uuid), 1, '只记一笔收入');

-- 库存不足：失败不留下单据/流水/收入
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-1111-1111-1111-111111111111","role":"authenticated"}';

select throws_ok(
  $$ select public.api_sales_checkout(
       '20000000-0000-0000-0000-000000000002'::uuid,
       'cash'::public.payment_method,
       jsonb_build_array(jsonb_build_object(
         'item_id', (select id from public.inventory_items where sku = 'P0-ITEM-1'),
         'quantity', 10))
     ) $$,
  'BS003',
  null,
  '库存不足被拒绝'
);

reset role;

select is((select count(*)::int from public.sales_orders
  where id = (:'first'::jsonb->'document'->>'id')::uuid), 1, '失败请求不留下销售单');

-- 期初登记：只补账本，不改结存
select public.app_stock_post(
  'opening_balance', null, 'opening:item:' || :'item_id' || ':test',
  jsonb_build_array(jsonb_build_object('item_id', :'item_id', 'quantity', 2, 'cost_price', 0)),
  null, 'OPENING', false
);

select is(
  (select stock_quantity from public.inventory_items where id = :'item_id'),
  3,
  '期初登记不改变结存'
);

select is(
  (select count(*)::int from public.stock_entries where source_kind = 'opening_balance'),
  1,
  '期初登记写入账本'
);

select * from finish();
rollback;
