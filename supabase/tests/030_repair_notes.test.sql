-- ==============================================================================
-- A13 维修备注持久化（pgTAP）
--
-- 运行前提: supabase/migrations 已应用（本地 Supabase 或纯 PostgreSQL harness）。
-- 验证点: additional_notes 写入后可读回；未填写时为 NULL；不会在触发器/默认值中丢失。
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(3);

insert into public.customers (full_name, phone)
values ('A13 测试客户', '+390000000001')
returning id as customer_id \gset

insert into public.brands (name) values ('A13 测试品牌') returning id as brand_id \gset
insert into public.models (brand_id, name) values (:brand_id, 'A13 测试型号') returning id as model_id \gset

-- 1) 备注写入后完整读回
insert into public.repair_orders (
    customer_id, model_id, problem_description, additional_notes, status
)
values (
    :'customer_id', :model_id, '屏幕', '客户保留贴膜；后盖有划痕', 'approved'
)
returning id as order_with_notes \gset

select is(
    (select additional_notes from public.repair_orders where id = :'order_with_notes'),
    '客户保留贴膜；后盖有划痕',
    'additional_notes 写入后可完整读回'
);

-- 2) 不填备注时为 NULL（不产生空字符串噪声）
insert into public.repair_orders (customer_id, model_id, problem_description, status)
values (:'customer_id', :model_id, '电池', 'approved')
returning id as order_without_notes \gset

select is(
    (select additional_notes from public.repair_orders where id = :'order_without_notes'),
    null,
    '未填写备注时保持 NULL'
);

-- 3) 显式清空备注仍为 NULL
update public.repair_orders
set additional_notes = null
where id = :'order_with_notes';

select is(
    (select additional_notes from public.repair_orders where id = :'order_with_notes'),
    null,
    '显式清空备注后仍为 NULL'
);

select * from finish();
rollback;
