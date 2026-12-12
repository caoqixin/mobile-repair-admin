-- ==============================================================================
-- 第四阶段 4.2：配件与兼容机型原子保存（A15）
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(18);

insert into auth.users (id, email, raw_user_meta_data)
values
  ('bbbbbbbb-1111-1111-1111-111111111111', 'p42-staff@example.test',
   '{"full_name":"P42 Staff","role":"technician"}'::jsonb),
  ('bbbbbbbb-2222-2222-2222-222222222222', 'p42-admin@example.test',
   '{"full_name":"P42 Admin"}'::jsonb);

update public.profiles set role = 'admin'
where id = 'bbbbbbbb-2222-2222-2222-222222222222';

insert into public.categories (id, name, type) values (942001, 'P42 配件分类', 'component');
insert into public.categories (id, name, type) values (942002, 'P42 商品分类', 'item');

insert into public.brands (id, name) values (920001, 'P42 品牌');
insert into public.models (id, brand_id, name) values
  (920001, 920001, 'P42 型号A'),
  (920002, 920001, 'P42 型号B'),
  (920003, 920001, 'P42 型号C');

set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-1111-1111-1111-111111111111","role":"authenticated"}';

-- 1) 建档 + 兼容机型一次提交
select public.api_component_save(
  '62000000-0000-0000-0000-000000000001'::uuid,
  null,
  jsonb_build_object(
    'sku', 'P42-SKU-1',
    'name', 'P42 屏幕',
    'category_id', 942001,
    'quality', 'originale',
    'cost_price', 25,
    'suggested_repair_price', 60,
    'partner_repair_price', 45
  ),
  array[920001, 920002, 920002]
) as c1 \gset

select is(
  (select count(*)::int from public.component_compatibility
    where component_id = (:'c1'::jsonb->'document'->>'id')::uuid),
  2,
  '兼容机型一次写入且去重'
);

select is(
  (:'c1'::jsonb->'document'->>'model_count')::int,
  2,
  '返回去重后的机型数量'
);

select is(
  (select stock_quantity from public.inventory_components
    where id = (:'c1'::jsonb->'document'->>'id')::uuid),
  0,
  '新建配件结存为 0（结存只能由流水/调整改变）'
);

-- 2) 同键重放不重复建档
select public.api_component_save(
  '62000000-0000-0000-0000-000000000001'::uuid,
  null,
  jsonb_build_object(
    'sku', 'P42-SKU-1',
    'name', 'P42 屏幕',
    'category_id', 942001,
    'quality', 'originale',
    'cost_price', 25,
    'suggested_repair_price', 60,
    'partner_repair_price', 45
  ),
  array[920001, 920002, 920002]
) as c1_replay \gset

select is(
  (:'c1_replay'::jsonb->'document'->>'id'),
  (:'c1'::jsonb->'document'->>'id'),
  '同键重放返回同一配件'
);

select is(
  (select count(*)::int from public.inventory_components where sku = 'P42-SKU-1'),
  1,
  '同键重放不产生第二条主档'
);

-- 3) 无效机型被拒绝且不落库
select throws_ok(
  $$ select public.api_component_save(
       '62000000-0000-0000-0000-000000000002'::uuid,
       null,
       '{"sku":"P42-BAD","name":"P42 坏配件","category_id":942001,"cost_price":1}'::jsonb,
       array[999999]) $$,
  'BS004',
  null,
  '不存在的机型被拒绝'
);

select is(
  (select count(*)::int from public.inventory_components where sku = 'P42-BAD'),
  0,
  '校验失败不留下主档'
);

-- 4) 分类必须是配件类型；SKU/名称必填
select throws_ok(
  $$ select public.api_component_save(
       '62000000-0000-0000-0000-000000000003'::uuid,
       null,
       '{"sku":"P42-CAT","name":"P42 分类错误","category_id":942002}'::jsonb,
       array[]::integer[]) $$,
  'BS004',
  null,
  '商品分类不能用于配件'
);

select throws_ok(
  $$ select public.api_component_save(
       '62000000-0000-0000-0000-000000000004'::uuid,
       null,
       '{"sku":"   ","name":"P42 空SKU","category_id":942001}'::jsonb,
       array[]::integer[]) $$,
  'BS004',
  null,
  'SKU/名称必填'
);

-- 5) 更新：替换兼容集合、不改结存
reset role;
update public.inventory_components set stock_quantity = 7
where id = (:'c1'::jsonb->'document'->>'id')::uuid;
-- 4.4 起改价仅管理员：本用例验证原子保存，改用管理员身份
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}';

select public.api_component_save(
  '62000000-0000-0000-0000-000000000005'::uuid,
  (:'c1'::jsonb->'document'->>'id')::uuid,
  jsonb_build_object(
    'sku', 'P42-SKU-1',
    'name', 'P42 屏幕（改）',
    'category_id', 942001,
    'quality', 'compatibile',
    'cost_price', 30,
    'suggested_repair_price', 70,
    'partner_repair_price', 50
  ),
  array[920002, 920003]
) as c1_updated \gset

select is(
  (select array_agg(model_id order by model_id) from public.component_compatibility
    where component_id = (:'c1'::jsonb->'document'->>'id')::uuid),
  array[920002, 920003],
  '更新后兼容机型为差集结果'
);

select is(
  (select stock_quantity from public.inventory_components
    where id = (:'c1'::jsonb->'document'->>'id')::uuid),
  7,
  '更新价格不改结存'
);

select is(
  (select name from public.inventory_components
    where id = (:'c1'::jsonb->'document'->>'id')::uuid),
  'P42 屏幕（改）',
  '主档字段同时更新'
);

-- 6) 维修行成本快照
insert into public.customers (id, full_name)
values ('b1000000-0000-0000-0000-000000000001', 'P42 客户');

select public.api_repair_create(
  '62000000-0000-0000-0000-000000000006'::uuid,
  jsonb_build_object(
    'customer_id', 'b1000000-0000-0000-0000-000000000001',
    'model_id', 920001,
    'problem_description', '屏幕',
    'total_price', 100
  ),
  jsonb_build_array(jsonb_build_object(
    'component_id', (:'c1'::jsonb->'document'->>'id'),
    'quantity', 1,
    'unit_price', 60
  ))
) as repair \gset

select is(
  (select cost_price from public.repair_order_parts
    where repair_order_id = (:'repair'::jsonb->'document'->>'id')::uuid),
  30.00,
  '维修行保存配件成本快照'
);

-- 7) 有历史引用的配件禁止删除（切回员工身份）
set local request.jwt.claims = '{"sub":"bbbbbbbb-1111-1111-1111-111111111111","role":"authenticated"}';

select throws_ok(
  format(
    $$ select public.api_component_delete(
         '62000000-0000-0000-0000-000000000007'::uuid, %L::uuid) $$,
    :'c1'::jsonb->'document'->>'id'
  ),
  'BS005',
  null,
  '普通员工不能删除配件'
);

set local request.jwt.claims = '{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}';

-- 7.8 起：被历史引用的配件改为“停用”，不再报 BS008
select is(
  (public.api_component_delete(
     '62000000-0000-0000-0000-000000000008'::uuid,
     (:'c1'::jsonb->'document'->>'id')::uuid
   )->'document'->>'deactivated'),
  'true',
  '被维修历史引用的配件改为停用'
);

select is(
  (select is_active from public.inventory_components
    where id = (:'c1'::jsonb->'document'->>'id')::uuid),
  false,
  '停用后配件记录仍在且 is_active=false'
);

-- 8) 无引用配件可删除，兼容行一并清理
select public.api_component_save(
  '62000000-0000-0000-0000-000000000009'::uuid,
  null,
  jsonb_build_object(
    'sku', 'P42-TMP', 'name', 'P42 临时配件',
    'category_id', 942001, 'cost_price', 1, 'suggested_repair_price', 2
  ),
  array[920003]
) as tmp \gset

select public.api_component_delete(
  '62000000-0000-0000-0000-00000000000a'::uuid,
  (:'tmp'::jsonb->'document'->>'id')::uuid
) as tmp_deleted \gset

select is(
  (select count(*)::int from public.inventory_components
    where id = (:'tmp'::jsonb->'document'->>'id')::uuid),
  0,
  '无引用配件被删除'
);

select is(
  (select count(*)::int from public.component_compatibility
    where component_id = (:'tmp'::jsonb->'document'->>'id')::uuid),
  0,
  '删除配件同时清理兼容关系'
);

select * from finish();
rollback;
