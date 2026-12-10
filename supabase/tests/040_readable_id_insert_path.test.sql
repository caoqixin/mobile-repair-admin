-- ==============================================================================
-- P4 后：员工只能通过 RPC 创建单据（读路径不再允许直接写表）
-- 覆盖：维修建单、零售结账、单号生成、直接调用/直接写表被拒。
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(5);

insert into auth.users (id, email, raw_user_meta_data)
values (
    'aaaaaaaa-1111-1111-1111-111111111111',
    'p4-staff@example.test',
    '{"full_name":"P4 Staff","role":"technician"}'::jsonb
);

insert into public.customers (full_name, phone)
values ('P4 测试客户', '+390000000004')
returning id as customer_id \gset

insert into public.brands (name) values ('P4 测试品牌') returning id as brand_id \gset
insert into public.models (brand_id, name) values (:brand_id, 'P4 测试型号') returning id as model_id \gset

insert into public.inventory_items (name, sku, stock_quantity, retail_price, cost_price)
values ('P4 测试商品', 'P4-ITEM-1', 5, 10, 4)
returning id as item_id \gset

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}';

-- 1) 维修建单走 RPC
select public.api_repair_create(
    '10000000-0000-0000-0000-000000000001'::uuid,
    jsonb_build_object(
        'customer_id', :'customer_id',
        'model_id', :model_id,
        'problem_description', '屏幕',
        'total_price', 100,
        'deposit', 20
    ),
    '[]'::jsonb
) as repair_result \gset

select matches(
    (:'repair_result'::jsonb->'document'->>'readable_id'),
    '^RO-[0-9]{4}-[0-9]{4,}$',
    '维修单通过 RPC 生成合法 readable_id'
);

-- 2) 零售结账走 RPC
select public.api_sales_checkout(
    '10000000-0000-0000-0000-000000000002'::uuid,
    'cash'::public.payment_method,
    jsonb_build_array(jsonb_build_object('item_id', :'item_id', 'quantity', 2))
) as sales_result \gset

select matches(
    (:'sales_result'::jsonb->'document'->>'readable_id'),
    '^SO-[0-9]{4}-[0-9]{4,}$',
    '销售单通过 RPC 生成合法 readable_id'
);

-- 3) 直接调用单号函数被拒
select throws_ok(
    $$ select public.generate_tech_id('RO') $$,
    '42501',
    null,
    'authenticated 不能直接调用 generate_tech_id'
);

-- 4) 直接写业务表被拒（P4 权限收口）
select throws_ok(
    $$ insert into public.repair_orders (customer_id, model_id, problem_description)
       values ('00000000-0000-0000-0000-000000000000', 1, 'x') $$,
    '42501',
    null,
    'authenticated 不能绕过 RPC 直接写维修单'
);

-- 5) 返回契约
select is(
    (:'sales_result'::jsonb->>'schema_version')::int,
    1,
    'RPC 返回包含 schema_version'
);

select * from finish();
rollback;
