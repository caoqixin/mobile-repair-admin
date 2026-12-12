-- ==============================================================================
-- 第七阶段 7.5：取机（交付）时选择支付方式
--
-- 覆盖：
--   1) 完成 → 交付 可同时指定支付方式，收入流水使用该支付方式；
--   2) 非交付状态传支付方式被拒绝（BS004）；
--   3) 交付生成保修且只记一次收入。
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(8);

insert into auth.users (id, email, raw_user_meta_data)
values ('eeeeeeee-1111-1111-1111-111111111111', 'p75-admin@example.test',
        '{"full_name":"P75 Admin"}'::jsonb)
on conflict (id) do nothing;
update public.profiles set role = 'admin'
where id = 'eeeeeeee-1111-1111-1111-111111111111';

insert into public.brands (id, name) values (998001, 'P75 品牌') on conflict (id) do nothing;
insert into public.models (id, brand_id, name) values (998001, 998001, 'P75 型号') on conflict (id) do nothing;
insert into public.customers (id, full_name, phone)
values ('eeeeeeee-2222-2222-2222-222222222222', 'P75 客户', '+390000007501');

-- 已完成、未交付的维修单
insert into public.repair_orders (
  id, customer_id, model_id, problem_description, status, total_price, deposit, payment_method, version
) values (
  'eeeeeeee-3333-3333-3333-333333333333',
  'eeeeeeee-2222-2222-2222-222222222222', 998001, 'P75 屏幕', 'completed', 120, 20, 'cash', 0
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"eeeeeeee-1111-1111-1111-111111111111","role":"authenticated"}';

-- 1) 非交付状态指定支付方式 → 拒绝
select throws_ok(
  $$ select public.api_repair_transition(
       'eeeeeeee-4444-4444-4444-444444444444'::uuid,
       'eeeeeeee-3333-3333-3333-333333333333'::uuid,
       0, 'cancelled', 'test', 'card') $$,
  'BS004',
  null,
  '非交付状态不允许指定支付方式'
);

-- 2) 交付并选择刷卡
select public.api_repair_transition(
  'eeeeeeee-5555-5555-5555-555555555555'::uuid,
  'eeeeeeee-3333-3333-3333-333333333333'::uuid,
  0, 'delivered', null, 'card'
) as delivered \gset

select is(
  (:'delivered'::jsonb->'document'->>'status'),
  'delivered',
  '交付成功，状态为 delivered'
);

select is(
  (select payment_method::text from public.repair_orders
    where id = 'eeeeeeee-3333-3333-3333-333333333333'),
  'card',
  '单据支付方式更新为取机所选的刷卡'
);

select is(
  (select count(*)::int from public.transactions
    where repair_order_id = 'eeeeeeee-3333-3333-3333-333333333333' and type = 'income'),
  1,
  '交付只记一笔维修收入'
);

select is(
  (select payment_method::text from public.transactions
    where repair_order_id = 'eeeeeeee-3333-3333-3333-333333333333' and type = 'income'),
  'card',
  '收入流水使用取机所选的支付方式'
);

select is(
  (select count(*)::int from public.warranties
    where repair_order_id = 'eeeeeeee-3333-3333-3333-333333333333'),
  1,
  '交付生成一张保修'
);

select is(
  (select version from public.repair_orders
    where id = 'eeeeeeee-3333-3333-3333-333333333333'),
  1,
  '交付后版本号 +1'
);

select ok(
  exists (
    select 1 from public.document_events
    where entity = 'repair_order'
      and entity_id = 'eeeeeeee-3333-3333-3333-333333333333'
      and event = 'transition'
      and detail->>'payment_method' = 'card'
  ),
  '审计事件记录取机支付方式'
);

select * from finish();
rollback;
