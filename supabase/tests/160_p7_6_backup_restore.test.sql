-- ==============================================================================
-- 第七阶段 7.6：JSON 快照备份 / 合并式恢复
--
-- 覆盖：
--   1) 目录：可备份表清单、主数据标记、依赖；
--   2) 导出：按表选择并自动补齐主数据依赖；未知表/空选择被拒绝；
--   3) 恢复：合并语义（已存在跳过）、环形引用回填、业务触发器不重复记账；
--   4) 幂等：同请求键返回同一份报告；
--   5) 权限：仅管理员；非本应用/非 v1 载荷被拒绝。
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(23);

-- ---------------------------------------------------------------- 夹具
insert into auth.users (id, email, raw_user_meta_data)
values ('b6000000-1111-1111-1111-111111111111', 'bk-admin@example.test', '{"full_name":"BK Admin"}'::jsonb),
       ('b6000000-2222-2222-2222-222222222222', 'bk-tech@example.test', '{"full_name":"BK Tech"}'::jsonb)
on conflict (id) do nothing;

update public.profiles set role = 'admin' where id = 'b6000000-1111-1111-1111-111111111111';
update public.profiles set role = 'technician' where id = 'b6000000-2222-2222-2222-222222222222';

insert into public.brands (id, name) values (960001, 'BK 品牌') on conflict (id) do nothing;
insert into public.models (id, brand_id, name) values (960001, 960001, 'BK 型号') on conflict (id) do nothing;
insert into public.customers (id, full_name, phone)
values ('b6000000-3333-3333-3333-333333333333', 'BK 客户', '+390000009601')
on conflict (id) do nothing;

insert into public.repair_orders (
  id, customer_id, model_id, problem_description, status, total_price, deposit, payment_method, version
) values (
  'b6000000-4444-4444-4444-444444444444',
  'b6000000-3333-3333-3333-333333333333', 960001, 'BK 维修', 'pending_check', 100, 0, 'cash', 0
);

insert into public.warranties (id, repair_order_id, customer_id, start_date, duration_days, status)
values (
  'b6000000-5555-5555-5555-555555555555',
  'b6000000-4444-4444-4444-444444444444',
  'b6000000-3333-3333-3333-333333333333',
  current_date, 90, 'active'
);

update public.repair_orders
set warranty_id = 'b6000000-5555-5555-5555-555555555555'
where id = 'b6000000-4444-4444-4444-444444444444';

create temporary table bk_results (name text primary key, doc jsonb);
grant select, insert, update on bk_results to authenticated;

select set_config('request.jwt.claims',
  '{"sub":"b6000000-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;

-- ---------------------------------------------------------------- 目录
select is(
  (select count(*)::int from jsonb_array_elements(public.api_backup_catalog()->'tables')
    where value->>'table' = 'repair_orders'),
  1,
  '目录包含维修单表'
);

select is(
  (select (value->>'is_reference')::boolean from jsonb_array_elements(public.api_backup_catalog()->'tables')
    where value->>'table' = 'customers'),
  true,
  '客户被标记为主数据'
);

-- ---------------------------------------------------------------- 导出
insert into bk_results (name, doc)
select 'exported', public.api_backup_export(array['repair_orders']);

select is(
  (select count(*)::int from jsonb_object_keys(doc->'tables')),
  4,
  '导出维修单自动补齐 brands/models/customers'
) from bk_results where name = 'exported';

select ok(
  doc->'tables' ? 'customers' and doc->'tables' ? 'models' and doc->'tables' ? 'brands',
  '导出载荷含主数据表'
) from bk_results where name = 'exported';

select is(
  (doc->'counts'->>'repair_orders')::int >= 1,
  true,
  '导出统计包含维修单行数'
) from bk_results where name = 'exported';

select throws_ok(
  $$ select public.api_backup_export(array['not_a_table']) $$,
  'BS004', null,
  '未知表被拒绝'
);

select throws_ok(
  $$ select public.api_backup_export(array[]::text[]) $$,
  'BS004', null,
  '空选择被拒绝'
);

-- ---------------------------------------------------------------- 恢复（先删除再导入）
reset role;

create temporary table bk_payload as
select jsonb_build_object(
  'schema_version', 1,
  'app', 'mobile-repair-admin',
  'created_at', now(),
  'tables', jsonb_build_object(
    'repair_orders', (select jsonb_agg(to_jsonb(o)) from public.repair_orders o
                       where o.id = 'b6000000-4444-4444-4444-444444444444'),
    'warranties', (select jsonb_agg(to_jsonb(w)) from public.warranties w
                    where w.id = 'b6000000-5555-5555-5555-555555555555')
  ),
  'counts', jsonb_build_object('repair_orders', 1, 'warranties', 1)
) as payload;
grant select on bk_payload to authenticated;

-- 环形外键：先解除单据上的保修引用，再按依赖顺序删除
update public.repair_orders
set warranty_id = null
where id = 'b6000000-4444-4444-4444-444444444444';
delete from public.warranties where id = 'b6000000-5555-5555-5555-555555555555';
delete from public.repair_orders where id = 'b6000000-4444-4444-4444-444444444444';

set local role authenticated;

insert into bk_results (name, doc)
select 'restored', public.api_backup_restore('b6000000-9000-0000-0000-000000000001'::uuid,
                                             (select payload from bk_payload));

select is(doc->>'mode', 'merge', '恢复模式为合并')
from bk_results where name = 'restored';

select is((doc->'inserted'->>'repair_orders')::int, 1, '维修单被重新插入')
from bk_results where name = 'restored';

select is((doc->'inserted'->>'warranties')::int, 1, '保修被重新插入')
from bk_results where name = 'restored';

select is((doc->'skipped'->>'repair_orders')::int, 0, '无跳过行')
from bk_results where name = 'restored';

select is((doc->'patched'->>'repair_orders.warranty_id')::int, 1, '环形引用 warranty_id 被回填')
from bk_results where name = 'restored';

select is(doc->'errors', '[]'::jsonb, '恢复无错误')
from bk_results where name = 'restored';

select is(
  (select warranty_id from public.repair_orders where id = 'b6000000-4444-4444-4444-444444444444'),
  'b6000000-5555-5555-5555-555555555555'::uuid,
  '单据上的保修引用已恢复'
);

select is(
  (select count(*)::int from public.transactions
    where repair_order_id = 'b6000000-4444-4444-4444-444444444444'),
  0,
  '恢复不触发收入触发器（未重复记账）'
);

-- ---------------------------------------------------------------- 幂等 + 合并跳过
insert into bk_results (name, doc)
select 'replay', public.api_backup_restore('b6000000-9000-0000-0000-000000000001'::uuid,
                                           (select payload from bk_payload));

select is(
  (r.doc->'inserted'->>'repair_orders')::int,
  (f.doc->'inserted'->>'repair_orders')::int,
  '同请求键重放返回同一份报告'
)
from bk_results r, bk_results f
where r.name = 'replay' and f.name = 'restored';

insert into bk_results (name, doc)
select 'second', public.api_backup_restore('b6000000-9000-0000-0000-000000000002'::uuid,
                                           (select payload from bk_payload));

select is((doc->'inserted'->>'repair_orders')::int, 0, '已存在的行不重复插入')
from bk_results where name = 'second';

select is((doc->'skipped'->>'repair_orders')::int, 1, '已存在的行计入跳过')
from bk_results where name = 'second';

-- ---------------------------------------------------------------- 非法载荷
select throws_ok(
  $$ select public.api_backup_restore('b6000000-9000-0000-0000-000000000003'::uuid,
       '{"schema_version":1,"app":"other","tables":{}}'::jsonb) $$,
  'BS004', null,
  '非本应用载荷被拒绝'
);

select throws_ok(
  $$ select public.api_backup_restore('b6000000-9000-0000-0000-000000000004'::uuid,
       '{"schema_version":1,"app":"mobile-repair-admin","tables":{"not_a_table":[]}}'::jsonb) $$,
  'BS004', null,
  '未知表载荷被拒绝'
);

-- ---------------------------------------------------------------- 非管理员
select set_config('request.jwt.claims',
  '{"sub":"b6000000-2222-2222-2222-222222222222","role":"authenticated"}', true);

select throws_ok(
  $$ select public.api_backup_catalog() $$,
  'BS005', null,
  '技师不能读取备份目录'
);

select throws_ok(
  $$ select public.api_backup_export(array['customers']) $$,
  'BS005', null,
  '技师不能导出'
);

select throws_ok(
  $$ select public.api_backup_restore('b6000000-9000-0000-0000-000000000005'::uuid,
       (select payload from bk_payload)) $$,
  'BS005', null,
  '技师不能恢复'
);

select * from finish();
rollback;
