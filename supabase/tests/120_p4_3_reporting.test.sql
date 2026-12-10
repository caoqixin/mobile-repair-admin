-- ==============================================================================
-- 第四阶段 4.3：财务与经营统计口径（A16）
--   收入 = 已确认流水；业务日 = Europe/Rome；稳定分类键；成本快照与毛利
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(31);

insert into auth.users (id, email, raw_user_meta_data)
values
  ('aaaaaaaa-1111-1111-1111-111111111111', 'p43-admin@example.test',
   '{"full_name":"P43 Admin"}'::jsonb);

update public.profiles set role = 'admin'
where id = 'aaaaaaaa-1111-1111-1111-111111111111';

insert into public.customers (id, full_name)
values ('a1000000-0000-0000-0000-000000000001', 'P43 客户');

insert into public.brands (id, name) values (930001, 'P43 品牌');
insert into public.models (id, brand_id, name) values (930001, 930001, 'P43 型号');

insert into public.inventory_components
  (id, name, sku, stock_quantity, cost_price, suggested_repair_price)
values ('a2000000-0000-0000-0000-000000000001', 'P43 配件', 'P43-PART', 10, 30, 60);

insert into public.inventory_items (id, name, sku, stock_quantity, cost_price, retail_price)
values ('a3000000-0000-0000-0000-000000000001', 'P43 商品', 'P43-ITEM', 10, 20, 50);

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}';

-- 1) 维修：建单 → 完成（扣件成本 30）→ 交付（确认收入 100）
select public.api_repair_create(
  '73000000-0000-0000-0000-000000000001'::uuid,
  jsonb_build_object(
    'customer_id', 'a1000000-0000-0000-0000-000000000001',
    'model_id', 930001, 'problem_description', '屏幕', 'total_price', 100
  ),
  jsonb_build_array(jsonb_build_object(
    'component_id', 'a2000000-0000-0000-0000-000000000001',
    'quantity', 1, 'unit_price', 60
  ))
) as ro \gset

select public.api_repair_transition(
  '73000000-0000-0000-0000-000000000002'::uuid,
  (:'ro'::jsonb->'document'->>'id')::uuid, 0, 'repairing');
select public.api_repair_transition(
  '73000000-0000-0000-0000-000000000003'::uuid,
  (:'ro'::jsonb->'document'->>'id')::uuid, 1, 'completed');
select public.api_repair_transition(
  '73000000-0000-0000-0000-000000000004'::uuid,
  (:'ro'::jsonb->'document'->>'id')::uuid, 2, 'delivered');

-- 2) 零售：结账 1 件（收入 50，成本快照 20）
select public.api_sales_checkout(
  '73000000-0000-0000-0000-000000000005'::uuid,
  'cash',
  jsonb_build_array(jsonb_build_object(
    'item_id', 'a3000000-0000-0000-0000-000000000001', 'quantity', 1
  ))
) as so \gset

-- 3) 手工收支：分类使用稳定键
select public.api_transaction_create(
  '73000000-0000-0000-0000-000000000006'::uuid,
  'income', 'rent', 10, 'cash', '手工租金收入'
);

select public.api_transaction_create(
  '73000000-0000-0000-0000-000000000007'::uuid,
  'expense', 'utilities', 5, 'cash', '水电'
);

-- 4) 分类键
select is(
  (select count(*)::int from public.transactions where category_key is null),
  0,
  '所有流水都有稳定分类键'
);

select is(
  (select category_key from public.transactions
    where source_kind = 'repair_income' limit 1),
  'repair_service',
  '维修收入分类键'
);

select is(
  (select category_key from public.transactions
    where source_kind = 'sales_income' limit 1),
  'retail_sales',
  '零售收入分类键'
);

select is(
  (select category_key from public.transactions
    where source_kind = 'manual' and type = 'income' limit 1),
  'rent',
  '手工收入沿用传入的稳定键'
);

select is(
  public.app_finance_category_key('Affitto'),
  'rent',
  '意大利语历史分类映射到稳定键'
);

select is(
  public.app_finance_category_key('房租'),
  'rent',
  '中文历史分类映射到稳定键'
);

select is(
  public.app_finance_category_key('Repair Service'),
  'repair_service',
  '历史英文维修分类映射'
);

select is(
  public.app_finance_category_key('某个自定义分类'),
  'other',
  '未知自定义分类归入 other'
);

-- 5) 业务日
select is(
  (select count(*)::int from public.v_finance_ledger
    where business_date = (now() at time zone 'Europe/Rome')::date),
  4,
  '流水业务日按 Europe/Rome 计算'
);

-- 6) 月度/年度汇总（收入 = 流水口径）
select is(
  (select month_income from public.dashboard_financial_summary),
  160.00,
  '本月收入 = 维修 100 + 零售 50 + 手工 10'
);

select is(
  (select year_expense from public.dashboard_financial_summary),
  5.00,
  '本年支出 = 手工支出 5'
);

select is(
  (select total_revenue from public.dashboard_monthly_stats
    where month_str = to_char((now() at time zone 'Europe/Rome'), 'YYYY-MM')),
  160.00,
  '月度营业额按已确认流水汇总'
);

select is(
  (select repair_revenue from public.dashboard_monthly_stats
    where month_str = to_char((now() at time zone 'Europe/Rome'), 'YYYY-MM')),
  100.00,
  '月度维修收入拆分'
);

select is(
  (select retail_revenue from public.dashboard_monthly_stats
    where month_str = to_char((now() at time zone 'Europe/Rome'), 'YYYY-MM')),
  50.00,
  '月度零售收入拆分'
);

select is(
  (select manual_revenue from public.dashboard_monthly_stats
    where month_str = to_char((now() at time zone 'Europe/Rome'), 'YYYY-MM')),
  10.00,
  '月度手工收入拆分'
);

select is(
  (select net_amount from public.dashboard_yearly_stats
    where year = extract(year from (now() at time zone 'Europe/Rome'))::int),
  155.00,
  '年度净额 = 收入 - 支出'
);

-- 7) 毛利与成本快照
select is(
  (select parts_cost from public.v_repair_order_margins
    where id = (:'ro'::jsonb->'document'->>'id')::uuid),
  30.00,
  '维修配件成本取保存时快照'
);

select is(
  (select gross_margin from public.v_repair_order_margins
    where id = (:'ro'::jsonb->'document'->>'id')::uuid),
  70.00,
  '维修毛利 = 总价 - 配件成本'
);

select is(
  (select unknown_parts from public.v_repair_order_margins
    where id = (:'ro'::jsonb->'document'->>'id')::uuid),
  0::bigint,
  '新单成本快照完整，不标记 unknown'
);

select is(
  (select cost from public.v_retail_order_margins
    where id = (:'so'::jsonb->'document'->>'id')::uuid),
  20.00,
  '零售成本取销售时快照'
);

select is(
  (select gross_margin from public.v_retail_order_margins
    where id = (:'so'::jsonb->'document'->>'id')::uuid),
  30.00,
  '零售毛利 = 营业额 - 销售成本'
);

-- 8) 经营概览
select is(
  (select year_income from public.v_business_overview),
  160.00,
  '概览年度收入'
);

select is(
  (select year_manual_income from public.v_business_overview),
  10.00,
  '概览手工收入'
);

select is(
  (select inventory_value from public.v_business_overview),
  450.00,
  '库存估值 = 剩余结存 × 当前成本（配件 9×30 + 商品 9×20）'
);

-- 9) 取消不影响收入；订单量按开单日归属
select public.api_repair_create(
  '73000000-0000-0000-0000-000000000008'::uuid,
  jsonb_build_object(
    'customer_id', 'a1000000-0000-0000-0000-000000000001',
    'model_id', 930001, 'problem_description', '取消测试', 'total_price', 40
  ),
  '[]'::jsonb
) as cancelled_order \gset

select public.api_repair_transition(
  '73000000-0000-0000-0000-000000000009'::uuid,
  (:'cancelled_order'::jsonb->'document'->>'id')::uuid, 0, 'cancelled');

select is(
  (select count(*)::int from public.transactions),
  4,
  '取消未完成订单不产生新流水'
);

select is(
  (select cancelled_count from public.dashboard_monthly_stats
    where month_str = to_char((now() at time zone 'Europe/Rome'), 'YYYY-MM')) >= 1,
  true,
  '月度统计记录取消单数'
);

-- 10) 待取机订单额：已完成未交付
select public.api_repair_create(
  '73000000-0000-0000-0000-00000000000a'::uuid,
  jsonb_build_object(
    'customer_id', 'a1000000-0000-0000-0000-000000000001',
    'model_id', 930001, 'problem_description', '待取机', 'total_price', 77
  ),
  '[]'::jsonb
) as pending_order \gset

select public.api_repair_save(
  '73000000-0000-0000-0000-00000000000b'::uuid,
  (:'pending_order'::jsonb->'document'->>'id')::uuid,
  0, '{"total_price": 77}'::jsonb, '[]'::jsonb, 'completed');

select is(
  (select pending_pickup_amount from public.v_business_overview),
  77.00,
  '待取机订单额单独统计，不计入收入'
);

select is(
  (select year_income from public.v_business_overview),
  160.00,
  '待取机订单不改变已确认收入'
);

-- 11) 历史成本缺失：毛利为 NULL 并标记 unknown
reset role;
insert into public.repair_order_parts
  (repair_order_id, component_id, quantity, unit_price, cost_price)
values ((:'ro'::jsonb->'document'->>'id')::uuid, null, 1, 5, null);

select is(
  (select unknown_parts from public.v_repair_order_margins
    where id = (:'ro'::jsonb->'document'->>'id')::uuid),
  1::bigint,
  '缺少成本快照的明细被标记 unknown'
);

select is(
  (select gross_margin from public.v_repair_order_margins
    where id = (:'ro'::jsonb->'document'->>'id')::uuid) is null,
  true,
  '成本缺失时毛利为 NULL，不用当前成本伪造'
);

-- 12) 状态分布包含 approved
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}';

select public.api_repair_create(
  '73000000-0000-0000-0000-00000000000c'::uuid,
  jsonb_build_object(
    'customer_id', 'a1000000-0000-0000-0000-000000000001',
    'model_id', 930001, 'problem_description', '待批准', 'total_price', 12
  ),
  '[]'::jsonb
);

select is(
  (select count(*)::int from public.dashboard_status_stats where status = 'approved') >= 1,
  true,
  '状态分布包含 approved（已批准待维修）'
);

select * from finish();
rollback;
