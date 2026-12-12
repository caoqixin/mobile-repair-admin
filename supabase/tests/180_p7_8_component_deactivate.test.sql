-- ==============================================================================
-- 第七阶段 7.8：配件停用（有历史引用时不再物理删除）
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(14);

insert into auth.users (id, email, raw_user_meta_data)
values ('b8000000-1111-1111-1111-111111111111', 'cd-admin@example.test', '{"full_name":"CD Admin"}'::jsonb),
       ('b8000000-2222-2222-2222-222222222222', 'cd-tech@example.test', '{"full_name":"CD Tech"}'::jsonb)
on conflict (id) do nothing;
update public.profiles set role = 'admin' where id = 'b8000000-1111-1111-1111-111111111111';
update public.profiles set role = 'technician' where id = 'b8000000-2222-2222-2222-222222222222';

insert into public.brands (id, name) values (980001, 'CD 品牌') on conflict (id) do nothing;
insert into public.models (id, brand_id, name) values (980001, 980001, 'CD 型号') on conflict (id) do nothing;
insert into public.customers (id, full_name, phone)
values ('b8000000-3333-3333-3333-333333333333', 'CD 客户', '+390000009801')
on conflict (id) do nothing;

-- 有历史引用的配件
insert into public.inventory_components (id, name, sku, stock_quantity, is_active)
values ('b8000000-4444-4444-4444-444444444444', 'CD 有引用配件', 'CD-REF', 3, true);
-- 无引用的配件
insert into public.inventory_components (id, name, sku, stock_quantity, is_active)
values ('b8000000-5555-5555-5555-555555555555', 'CD 无引用配件', 'CD-FREE', 0, true);

insert into public.repair_orders (
  id, customer_id, model_id, problem_description, status, total_price, deposit, payment_method, version
) values (
  'b8000000-6666-6666-6666-666666666666',
  'b8000000-3333-3333-3333-333333333333', 980001, 'CD 维修', 'repairing', 50, 0, 'cash', 0
);

insert into public.repair_order_parts (repair_order_id, component_id, quantity, unit_price)
values ('b8000000-6666-6666-6666-666666666666', 'b8000000-4444-4444-4444-444444444444', 1, 10);

select set_config('request.jwt.claims',
  '{"sub":"b8000000-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;

-- 1) 有引用 → 停用
select public.api_component_delete(
  'b8000000-9000-0000-0000-000000000001'::uuid,
  'b8000000-4444-4444-4444-444444444444'::uuid
) as deactivated \gset

select is((:'deactivated'::jsonb)->'document'->>'deactivated', 'true', '有引用时返回 deactivated=true');
select is((:'deactivated'::jsonb)->'document'->>'deleted', 'false', '有引用时未物理删除');

select is(
  (select is_active from public.inventory_components where id = 'b8000000-4444-4444-4444-444444444444'),
  false,
  '配件被停用'
);

select is(
  (select count(*)::int from public.inventory_components where id = 'b8000000-4444-4444-4444-444444444444'),
  1,
  '记录仍然存在（历史可追溯）'
);

select is(
  (select deactivated_at is not null from public.inventory_components where id = 'b8000000-4444-4444-4444-444444444444'),
  true,
  '记录停用时间'
);

-- 2) 合作商视图不再出现停用配件
select is(
  (select count(*)::int from public.partner_inventory_view
    where component_id = 'b8000000-4444-4444-4444-444444444444'),
  0,
  '报价视图隐藏停用配件'
);

-- 3) 新单据不得引用停用配件（P4 后客户端已无写权限，这里验证触发器本身）
reset role;
select throws_ok(
  $$ insert into public.repair_order_parts (repair_order_id, component_id, quantity, unit_price)
     values ('b8000000-6666-6666-6666-666666666666', 'b8000000-4444-4444-4444-444444444444', 1, 10) $$,
  'BS002', null,
  '停用配件不能被新单据引用（触发器拦截）'
);
set local role authenticated;

-- 4) 恢复启用
select public.api_component_set_active(
  'b8000000-9000-0000-0000-000000000002'::uuid,
  'b8000000-4444-4444-4444-444444444444'::uuid,
  true
) as activated \gset

select is((:'activated'::jsonb)->'document'->>'is_active', 'true', '恢复启用成功');
select is(
  (select deactivated_at is null from public.inventory_components where id = 'b8000000-4444-4444-4444-444444444444'),
  true,
  '恢复后清空停用时间'
);

-- 5) 无引用 → 物理删除
select public.api_component_delete(
  'b8000000-9000-0000-0000-000000000003'::uuid,
  'b8000000-5555-5555-5555-555555555555'::uuid
) as deleted \gset

select is((:'deleted'::jsonb)->'document'->>'deleted', 'true', '无引用时物理删除');
select is(
  (select count(*)::int from public.inventory_components where id = 'b8000000-5555-5555-5555-555555555555'),
  0,
  '无引用记录已被移除'
);

-- 6) 报价视图补充分类字段（7.9）
select is(
  (select count(*)::int from information_schema.columns
    where table_name = 'partner_inventory_view'
      and column_name in ('category_id', 'category_name')),
  2,
  '报价视图含 category_id / category_name'
);

select is(
  (select category_name from public.partner_inventory_view
    where component_id = 'b8000000-5555-5555-5555-555555555555' limit 1),
  null,
  '无分类配件在视图中为 NULL（不报错）'
);

-- 7) 非管理员不能停用
select set_config('request.jwt.claims',
  '{"sub":"b8000000-2222-2222-2222-222222222222","role":"authenticated"}', true);

select throws_ok(
  $$ select public.api_component_set_active(
       'b8000000-9000-0000-0000-000000000004'::uuid,
       'b8000000-4444-4444-4444-444444444444'::uuid, false) $$,
  'BS005', null,
  '技师不能停用/启用配件'
);

select * from finish();
rollback;
