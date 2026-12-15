-- ==============================================================================
-- 第七阶段 7.12：库存出库（不绑定维修单）记录原因与分类
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(12);

insert into auth.users (id, email, raw_user_meta_data)
values ('b9000000-1111-1111-1111-111111111111', 'so-admin@example.test', '{"full_name":"SO Admin"}'::jsonb),
       ('b9000000-2222-2222-2222-222222222222', 'so-tech@example.test', '{"full_name":"SO Tech"}'::jsonb)
on conflict (id) do nothing;
update public.profiles set role = 'admin' where id = 'b9000000-1111-1111-1111-111111111111';
update public.profiles set role = 'technician' where id = 'b9000000-2222-2222-2222-222222222222';

insert into public.inventory_components (id, name, sku, stock_quantity, is_active)
values ('b9000000-3333-3333-3333-333333333333', 'SO 配件', 'SO-1', 10, true);

select set_config('request.jwt.claims',
  '{"sub":"b9000000-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;

-- 1) 管理员出库（报废）：扣库存 + 记录原因与分类
select public.api_stock_adjust(
  'b9000000-9000-0000-0000-000000000001'::uuid,
  jsonb_build_array(jsonb_build_object(
    'component_id', 'b9000000-3333-3333-3333-333333333333',
    'direction', 'out',
    'quantity', 3,
    'unit_cost', 0,
    'reason', '屏幕碎裂无法使用',
    'reason_code', 'scrap'
  ))
) as out_result \gset

select is(
  (select stock_quantity from public.inventory_components where id = 'b9000000-3333-3333-3333-333333333333'),
  7,
  '出库后库存 10 → 7（不绑定维修单）'
);

select is(
  (select note from public.stock_entries
    where event_key = 'stock_adjust:b9000000-9000-0000-0000-000000000001:out'),
  '屏幕碎裂无法使用',
  '出库单记录原因文本'
);

select is(
  (select reason_code from public.stock_entries
    where event_key = 'stock_adjust:b9000000-9000-0000-0000-000000000001:out'),
  'scrap',
  '出库单记录原因分类 scrap'
);

select is(
  (select type::text from public.stock_entries
    where event_key = 'stock_adjust:b9000000-9000-0000-0000-000000000001:out'),
  'adjust',
  '出库单类型为 adjust'
);

-- 2) 非法原因分类被拒绝
select throws_ok(
  $$ select public.api_stock_adjust(
       'b9000000-9000-0000-0000-000000000002'::uuid,
       jsonb_build_array(jsonb_build_object(
         'component_id', 'b9000000-3333-3333-3333-333333333333',
         'direction', 'out', 'quantity', 1, 'unit_cost', 0,
         'reason', 'x', 'reason_code', 'not_a_code'))) $$,
  'BS004', null,
  '非法原因分类被拒绝'
);

-- 3) 缺少原因被拒绝
select throws_ok(
  $$ select public.api_stock_adjust(
       'b9000000-9000-0000-0000-000000000003'::uuid,
       jsonb_build_array(jsonb_build_object(
         'component_id', 'b9000000-3333-3333-3333-333333333333',
         'direction', 'out', 'quantity', 1, 'unit_cost', 0, 'reason', '  '))) $$,
  'BS004', null,
  '缺少原因被拒绝'
);

-- 4) 出库不能超过库存
select throws_ok(
  $$ select public.api_stock_adjust(
       'b9000000-9000-0000-0000-000000000004'::uuid,
       jsonb_build_array(jsonb_build_object(
         'component_id', 'b9000000-3333-3333-3333-333333333333',
         'direction', 'out', 'quantity', 99, 'unit_cost', 0,
         'reason', '过量', 'reason_code', 'scrap'))) $$,
  'BS003', null,
  '出库数量超过库存被拒绝'
);

-- 5) 技师可以入库（领用退回），并可记录分类
select set_config('request.jwt.claims',
  '{"sub":"b9000000-2222-2222-2222-222222222222","role":"authenticated"}', true);

select public.api_stock_adjust(
  'b9000000-9000-0000-0000-000000000005'::uuid,
  jsonb_build_array(jsonb_build_object(
    'component_id', 'b9000000-3333-3333-3333-333333333333',
    'direction', 'in', 'quantity', 2, 'unit_cost', 12,
    'reason', '外借归还', 'reason_code', 'loan'))
) as in_result \gset

select is(
  (select stock_quantity from public.inventory_components where id = 'b9000000-3333-3333-3333-333333333333'),
  9,
  '入库后库存 7 → 9'
);

select is(
  (select reason_code from public.stock_entries
    where event_key = 'stock_adjust:b9000000-9000-0000-0000-000000000005:in'),
  'loan',
  '入库单同样记录原因分类'
);

select is(
  (select type::text from public.stock_entries
    where event_key = 'stock_adjust:b9000000-9000-0000-0000-000000000005:in'),
  'return',
  '入库单类型为 return'
);

-- 6) 技师不能出库
select throws_ok(
  $$ select public.api_stock_adjust(
       'b9000000-9000-0000-0000-000000000006'::uuid,
       jsonb_build_array(jsonb_build_object(
         'component_id', 'b9000000-3333-3333-3333-333333333333',
         'direction', 'out', 'quantity', 1, 'unit_cost', 0,
         'reason', '技师出库', 'reason_code', 'internal_use'))) $$,
  'BS005', null,
  '出库仅管理员可操作（技师被拒绝）'
);

-- 7) 缺省 reason_code 时回落 other
select set_config('request.jwt.claims',
  '{"sub":"b9000000-1111-1111-1111-111111111111","role":"authenticated"}', true);

select public.api_stock_adjust(
  'b9000000-9000-0000-0000-000000000007'::uuid,
  jsonb_build_array(jsonb_build_object(
    'component_id', 'b9000000-3333-3333-3333-333333333333',
    'direction', 'out', 'quantity', 1, 'unit_cost', 0,
    'reason', '未分类出库'))
) as default_code \gset

select is(
  (select reason_code from public.stock_entries
    where event_key = 'stock_adjust:b9000000-9000-0000-0000-000000000007:out'),
  'other',
  '未传原因分类时回落 other'
);

select * from finish();
rollback;
