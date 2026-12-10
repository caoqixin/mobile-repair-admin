-- ==============================================================================
-- A02 真实插入路径（pgTAP）
--
-- 运行前提: supabase/migrations 已应用，且 public 表对 authenticated 有表级权限
--           （Supabase 默认行为；纯 PostgreSQL harness 由 runner 授予）。
-- 验证点: 收紧 EXECUTE 后，员工（authenticated）仍能通过触发器生成单号；
--         直接 RPC 调用被拒绝；序号只递增、不重置。
-- 这是 A02 迁移最关键的行为假设，必须在隔离环境验证后再上云。
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(5);

-- 夹具：员工 Auth 用户（基线触发器按元数据建档为 technician）、客户、机型
insert into auth.users (id, email, raw_user_meta_data)
values (
    'aaaaaaaa-1111-1111-1111-111111111111',
    'a02-staff@example.test',
    '{"full_name":"A02 Staff","role":"technician"}'::jsonb
);

insert into public.customers (full_name, phone)
values ('A02 测试客户', '+390000000002')
returning id as customer_id \gset

insert into public.brands (name) values ('A02 测试品牌') returning id as brand_id \gset
insert into public.models (brand_id, name) values (:brand_id, 'A02 测试型号') returning id as model_id \gset

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}';

-- 1) 员工插入维修单：触发器生成 readable_id（不依赖直接调用函数）
insert into public.repair_orders (customer_id, model_id, problem_description)
values (:'customer_id', :model_id, '屏幕')
returning readable_id as first_readable_id \gset

select matches(
    :'first_readable_id'::text,
    '^RO-[0-9]{4}-[0-9]{4,}$',
    'authenticated 插入时仍生成合法 readable_id'
);

-- 2) 直接 RPC 调用被拒绝
select throws_ok(
    $$ select public.generate_tech_id('RO') $$,
    '42501',
    null,
    'authenticated 不能直接调用 generate_tech_id'
);

-- 3) 第二张单号的序号递增且唯一
insert into public.repair_orders (customer_id, model_id, problem_description)
values (:'customer_id', :model_id, '电池')
returning readable_id as second_readable_id \gset

select isnt(
    :'second_readable_id'::text,
    :'first_readable_id'::text,
    '连续插入得到不同单号'
);

-- 4) 零售单同样走触发器（SO 前缀）
insert into public.sales_orders (total_amount, payment_method)
values (12, 'cash')
returning readable_id as sales_readable_id \gset

select matches(
    :'sales_readable_id'::text,
    '^SO-[0-9]{4}-[0-9]{4,}$',
    'authenticated 插入销售单时生成 SO 单号'
);

reset role;

-- 5) 已写入的两张单确实存在
select is(
    (select count(*)::int from public.repair_orders
      where readable_id in (:'first_readable_id', :'second_readable_id')),
    2,
    '员工插入的维修单均已落库'
);

select * from finish();
rollback;
