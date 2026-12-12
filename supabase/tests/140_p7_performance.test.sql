-- ==============================================================================
-- 第七阶段 7.2：性能索引、维修搜索存储列、单号不截断
--
-- 覆盖：
--   1) 关键索引存在（外键、列表排序、状态过滤、trigram 搜索）
--   2) search_text 由触发器维护，且与计算函数逐字一致
--   3) 客户改名后其工单搜索文本同步刷新
--   4) 单号超过 digits 位时保留完整序号（不再出现 RO-2026-1000 冲突）
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(26);

-- ---------------------------------------------------------------------------
-- 1) 索引存在
-- ---------------------------------------------------------------------------
select has_index('public', 'repair_orders', 'repair_orders_created_at_idx', '维修单按创建时间排序索引');
select has_index('public', 'repair_orders', 'repair_orders_customer_id_idx', '维修单按客户索引（外键）');
select has_index('public', 'repair_orders', 'repair_orders_status_created_at_idx', '维修单状态+时间索引');
select has_index('public', 'repair_order_parts', 'repair_order_parts_repair_order_id_idx', '维修明细外键索引');
select has_index('public', 'transactions', 'transactions_created_at_idx', '流水按时间索引');
select has_index('public', 'transactions', 'transactions_repair_order_id_idx', '流水按维修单索引');
select has_index('public', 'sales_order_items', 'sales_order_items_sales_order_id_idx', '零售明细外键索引');
select has_index('public', 'purchase_order_items', 'purchase_order_items_purchase_order_id_idx', '采购明细外键索引');
select has_index('public', 'stock_entry_items', 'stock_entry_items_entry_id_idx', '入库明细外键索引');
select has_index('public', 'warranties', 'warranties_status_end_date_idx', '保修状态+到期索引');
select has_index('public', 'component_compatibility', 'component_compatibility_model_id_idx', '兼容关系按机型索引');
select has_column('public', 'repair_orders', 'search_text', '维修单搜索列存在');

-- trigram 索引只在扩展可用时创建
select ok(
  (select count(*) from pg_extension where extname = 'pg_trgm') = 0
  or exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and indexname = 'repair_orders_search_text_trgm_idx'
  ),
  '有 pg_trgm 时存在搜索 trigram 索引'
);

-- ---------------------------------------------------------------------------
-- 2) 夹具：员工 + 客户 + 工单
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data)
values ('dddddddd-7777-7777-7777-777777777777', 'p7-staff@example.test',
        '{"full_name":"P7 Staff"}'::jsonb)
on conflict (id) do nothing;
update public.profiles set role = 'technician'
where id = 'dddddddd-7777-7777-7777-777777777777';

insert into public.brands (id, name) values (997001, 'P7 品牌')
  on conflict (id) do nothing;
insert into public.models (id, brand_id, name) values (997001, 997001, 'P7 型号')
  on conflict (id) do nothing;

insert into public.customers (id, full_name, phone)
values ('dddddddd-1111-1111-1111-111111111111', 'P7 客户甲', '+390000000001');

insert into public.repair_orders (
  id, customer_id, model_id, imei_sn, problem_description, status, total_price
) values (
  'dddddddd-2222-2222-2222-222222222222',
  'dddddddd-1111-1111-1111-111111111111',
  997001, 'P7-IMEI-1', 'P7 屏幕', 'pending_check', 100
);

select isnt(
  (select search_text from public.repair_orders
    where id = 'dddddddd-2222-2222-2222-222222222222'),
  null,
  '插入工单时自动填充 search_text'
);

select is(
  (select search_text from public.repair_orders
    where id = 'dddddddd-2222-2222-2222-222222222222'),
  (select public.repair_orders_search_text(ro) from public.repair_orders ro
    where ro.id = 'dddddddd-2222-2222-2222-222222222222'),
  'search_text 与原计算函数逐字一致'
);

select matches(
  (select search_text from public.repair_orders
    where id = 'dddddddd-2222-2222-2222-222222222222'),
  'P7 客户甲',
  'search_text 包含客户姓名'
);

-- ---------------------------------------------------------------------------
-- 3) 客户改名后同步
-- ---------------------------------------------------------------------------
update public.customers set full_name = 'P7 客户乙（改名）'
where id = 'dddddddd-1111-1111-1111-111111111111';

select matches(
  (select search_text from public.repair_orders
    where id = 'dddddddd-2222-2222-2222-222222222222'),
  'P7 客户乙',
  '客户改名后工单搜索文本同步刷新'
);

select ok(
  (select count(*) from public.repair_orders ro
    where ro.search_text is distinct from public.app_repair_search_text(ro.readable_id, ro.imei_sn, ro.customer_id)) = 0,
  '全表 search_text 与计算函数无漂移'
);

-- ---------------------------------------------------------------------------
-- 4) 单号不截断：把临时前缀序列推到 9999 之后
-- ---------------------------------------------------------------------------
select public.generate_tech_id('ZZ', 4);

select setval(
  (select format('public.%I', sequencename)::regclass
     from pg_sequences
    where schemaname = 'public'
      and sequencename = lower('seq_ZZ_' || to_char(now(), 'YYYY'))),
  10000,
  true
);

select is(
  public.generate_tech_id('ZZ', 4),
  'ZZ-' || to_char(now(), 'YYYY') || '-10001',
  '序号超过 4 位时保留完整数字（A25 残余已修复）'
);

select is(
  length(public.generate_tech_id('ZZ', 4)),
  length('ZZ-' || to_char(now(), 'YYYY') || '-10002'),
  '生成单号长度随序号增长，不截断'
);

select is(
  has_function_privilege('authenticated', 'public.generate_tech_id(text, integer)', 'execute'),
  false,
  'generate_tech_id 的 EXECUTE 权限保持收紧（authenticated 不可直接调用）'
);

select throws_ok(
  $$select public.generate_tech_id('bad-prefix', 4)$$,
  '22023',
  null,
  '非法前缀被拒绝'
);

-- ---------------------------------------------------------------------------
-- 5) 权限纵深：TRUNCATE / 视图写权限 / PUBLIC 已收回（20260404）
-- ---------------------------------------------------------------------------
select is(
  has_table_privilege('authenticated', 'public.repair_orders', 'TRUNCATE'),
  false,
  'authenticated 不再持有维修单 TRUNCATE 权限'
);

select is(
  has_table_privilege('anon', 'public.transactions', 'TRUNCATE'),
  false,
  'anon 不再持有流水 TRUNCATE 权限'
);

select is(
  has_table_privilege('authenticated', 'public.v_business_overview', 'INSERT'),
  false,
  '业务视图对 authenticated 不可写'
);

select is(
  has_table_privilege('anon', 'public.partner_inventory_view', 'DELETE'),
  false,
  '伙伴视图对 anon 不可删除'
);

select * from finish();
rollback;
