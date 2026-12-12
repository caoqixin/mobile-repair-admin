-- ==============================================================================
-- 第七阶段 7.7：作废保修 → 连带作废已交付维修单 + 回退收入
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(12);

insert into auth.users (id, email, raw_user_meta_data)
values ('b7000000-1111-1111-1111-111111111111', 'wv-admin@example.test', '{"full_name":"WV Admin"}'::jsonb),
       ('b7000000-2222-2222-2222-222222222222', 'wv-tech@example.test', '{"full_name":"WV Tech"}'::jsonb)
on conflict (id) do nothing;
update public.profiles set role = 'admin' where id = 'b7000000-1111-1111-1111-111111111111';
update public.profiles set role = 'technician' where id = 'b7000000-2222-2222-2222-222222222222';

insert into public.brands (id, name) values (970001, 'WV 品牌') on conflict (id) do nothing;
insert into public.models (id, brand_id, name) values (970001, 970001, 'WV 型号') on conflict (id) do nothing;
insert into public.customers (id, full_name, phone)
values ('b7000000-3333-3333-3333-333333333333', 'WV 客户', '+390000009701')
on conflict (id) do nothing;

insert into public.repair_orders (
  id, customer_id, model_id, problem_description, status, total_price, deposit, payment_method, version, delivered_at
) values (
  'b7000000-4444-4444-4444-444444444444',
  'b7000000-3333-3333-3333-333333333333', 970001, 'WV 维修', 'delivered', 120, 0, 'card', 1, now()
);

insert into public.warranties (id, repair_order_id, customer_id, start_date, duration_days, status)
values (
  'b7000000-5555-5555-5555-555555555555',
  'b7000000-4444-4444-4444-444444444444',
  'b7000000-3333-3333-3333-333333333333',
  current_date, 90, 'active'
);

update public.repair_orders
set warranty_id = 'b7000000-5555-5555-5555-555555555555'
where id = 'b7000000-4444-4444-4444-444444444444';

-- 已交付时记的维修收入
insert into public.transactions (
  id, type, category, amount, payment_method, repair_order_id, created_by, source_kind, source_id, event_key
) values (
  'b7000000-6666-6666-6666-666666666666', 'income', 'Repair Service', 120, 'card',
  'b7000000-4444-4444-4444-444444444444', 'b7000000-1111-1111-1111-111111111111',
  'repair_income', 'b7000000-4444-4444-4444-444444444444',
  'repair:b7000000-4444-4444-4444-444444444444:income'
);

select set_config('request.jwt.claims',
  '{"sub":"b7000000-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;

select public.api_warranty_void(
  'b7000000-9000-0000-0000-000000000001'::uuid,
  'b7000000-5555-5555-5555-555555555555'::uuid,
  '客户退款'
) as voided \gset

select is((:'voided'::jsonb)->'document'->>'status', 'voided', '保修状态为 voided');
select is((( :'voided'::jsonb)->'effects'->>'repair_orders_voided')::int, 1, '连带作废 1 张维修单');
select is((( :'voided'::jsonb)->'effects'->>'income_refunds')::int, 1, '回退 1 笔收入');

select is(
  (select status::text from public.repair_orders where id = 'b7000000-4444-4444-4444-444444444444'),
  'cancelled',
  '维修单状态变为 cancelled'
);

select is(
  (select version from public.repair_orders where id = 'b7000000-4444-4444-4444-444444444444'),
  2,
  '维修单版本 +1'
);

select is(
  (select count(*)::int from public.transactions
    where repair_order_id = 'b7000000-4444-4444-4444-444444444444' and type = 'income'),
  1,
  '原收入流水保留'
);

select is(
  (select count(*)::int from public.transactions
    where repair_order_id = 'b7000000-4444-4444-4444-444444444444' and type = 'expense'),
  1,
  '生成 1 笔反向支出'
);

select is(
  (select amount from public.transactions
    where repair_order_id = 'b7000000-4444-4444-4444-444444444444' and type = 'expense'),
  120::numeric,
  '反向支出金额等于原收入'
);

select is(
  (select reversal_of from public.transactions
    where repair_order_id = 'b7000000-4444-4444-4444-444444444444' and type = 'expense'),
  'b7000000-6666-6666-6666-666666666666'::uuid,
  '反向支出指向原流水'
);

select is(
  (select count(*)::int from public.document_events
    where entity = 'repair_order'
      and entity_id = 'b7000000-4444-4444-4444-444444444444'
      and event = 'void'
      and detail->>'cause' = 'warranty_void'),
  1,
  '记录连带作废事件'
);

select throws_ok(
  $$ select public.api_warranty_void(
       'b7000000-9000-0000-0000-000000000002'::uuid,
       'b7000000-5555-5555-5555-555555555555'::uuid, '再次作废') $$,
  'BS002', null,
  '重复作废保修被拒绝'
);

select is(
  (select count(*)::int from public.transactions
    where repair_order_id = 'b7000000-4444-4444-4444-444444444444' and type = 'expense'),
  1,
  '重复调用不生成第二笔回退'
);

select * from finish();
rollback;
