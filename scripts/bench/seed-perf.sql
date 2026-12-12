-- =============================================================================
-- 性能基线合成数据（仅本地/隔离库）
--
-- 用法（在已应用全部迁移的空库中）：
--   psql "$DB" -v scale=1 -f scripts/bench/seed-perf.sql
--
-- scale=1 约：2000 客户 / 8000 维修单 / 16000 维修明细 / 4000 零售单 /
--             600 采购单 / 2000 入库单 / 15000 财务流水
-- 只用于测量查询与索引效果，不进入生产、不作为测试夹具。
-- =============================================================================
\set ON_ERROR_STOP on
\if :{?scale}
\else
  \set scale 1
\endif

-- 清理（可重复执行）
truncate table public.transactions, public.stock_entry_items, public.stock_entries,
  public.purchase_order_items, public.purchase_orders,
  public.sales_order_items, public.sales_orders,
  public.warranties, public.repair_order_parts, public.repair_orders,
  public.component_compatibility, public.inventory_components, public.inventory_items,
  public.customers, public.models, public.brands, public.document_events, public.api_requests
  restart identity cascade;

insert into public.brands (name)
select 'Brand ' || i from generate_series(1, 20) i;

insert into public.models (brand_id, name, release_year)
select b.id, 'Model ' || b.id || '-' || i, 2018 + (i % 7)
from public.brands b, generate_series(1, 10) i;

insert into public.suppliers (name)
select 'Supplier ' || i from generate_series(1, 30) i;

insert into public.customers (full_name, phone, email)
select
  'Customer ' || i,
  '+39' || lpad((1000000000 + i)::text, 10, '0'),
  'c' || i || '@example.test'
from generate_series(1, 2000 * :scale) i;

insert into public.inventory_components (sku, name, category_id, supplier_id, quality, stock_quantity, cost_price, suggested_repair_price, partner_repair_price)
select
  'P-' || i,
  'Part ' || i || ' screen',
  null,
  (select id from public.suppliers order by id limit 1 offset (i % 30)),
  (array['compatibile','originale','rigenerato','service_pack_original','incell','hard_oled','soft_oled'])[1 + (i % 7)]::public.part_quality,
  20,
  5 + (i % 40),
  20 + (i % 80),
  15 + (i % 60)
from generate_series(1, 500) i;

insert into public.inventory_items (sku, name, stock_quantity, cost_price, retail_price)
select 'I-' || i, 'Item ' || i || ' accessory', 30, 3 + (i % 20), 10 + (i % 50)
from generate_series(1, 300) i;

insert into public.component_compatibility (component_id, model_id)
select c.id, m.id
from public.inventory_components c
join lateral (
  select id from public.models order by id
  limit 2 offset (abs(hashtext(c.id::text)) % 100)
) m on true;

-- 维修单：状态分布覆盖全部枚举，创建时间跨 3 年
insert into public.repair_orders (customer_id, model_id, technician_id, imei_sn, problem_description, additional_notes,
  status, total_price, deposit, warranty_duration_days, payment_method, created_at, completed_at, delivered_at)
select
  c.id,
  m.id,
  null,
  'SN' || lpad(i::text, 12, '0'),
  (array['Screen broken','Battery drain','Charging port','Face ID','Camera glass','Water damage'])[1 + (i % 6)],
  case when i % 5 = 0 then 'note ' || i else null end,
  (array['pending_check','pending_quote','approved','repairing','waiting_parts','completed','delivered','cancelled'])[1 + (i % 8)]::public.order_status,
  50 + (i % 400),
  (i % 50),
  90,
  (array['cash','card','transfer','wechat','alipay'])[1 + (i % 5)]::public.payment_method,
  now() - ((i % 1000) || ' days')::interval - ((i % 24) || ' hours')::interval,
  case when i % 8 in (5,6) then now() - ((i % 900) || ' days')::interval else null end,
  case when i % 8 = 6 then now() - ((i % 800) || ' days')::interval else null end
from generate_series(1, 8000 * :scale) i
join lateral (select id from public.customers order by id limit 1 offset (i % (2000 * :scale))) c on true
join lateral (select id from public.models order by id limit 1 offset (i % 200)) m on true;

insert into public.repair_order_parts (repair_order_id, component_id, quantity, unit_price, cost_price)
select ro.id, c.id, 1 + (row_number() over (order by ro.id) % 2), 20 + (row_number() over (order by ro.id) % 60), 8
from public.repair_orders ro
join lateral (
  select id from public.inventory_components order by id limit 2 offset (abs(hashtext(ro.id::text)) % 498)
) c on true;

-- 已交付单生成保修（触发器会处理一部分；这里补齐缺失）
insert into public.warranties (repair_order_id, customer_id, start_date, duration_days, coverage_details, status)
select ro.id, ro.customer_id,
       current_date - ((row_number() over (order by ro.id) % 300)::int), 90, 'standard', 'active'
from public.repair_orders ro
where ro.status = 'delivered'
  and not exists (select 1 from public.warranties w where w.repair_order_id = ro.id);

insert into public.sales_orders (seller_id, total_amount, payment_method, created_at)
select
  null,
  20 + (i % 300),
  (array['cash','card','transfer'])[1 + (i % 3)]::public.payment_method,
  now() - ((i % 400) || ' days')::interval
from generate_series(1, 4000 * :scale) i;

insert into public.sales_order_items (sales_order_id, item_id, quantity, unit_price, cost_price)
select so.id, it.id, 1 + (row_number() over (order by so.id) % 2), 10 + (row_number() over (order by so.id) % 50), 5
from public.sales_orders so
join lateral (
  select id from public.inventory_items order by id limit 2 offset (abs(hashtext(so.id::text)) % 298)
) it on true;

insert into public.purchase_orders (readable_id, supplier_id, status, total_estimated_cost, created_at, expected_arrival_date)
select
  'PO-PERF-' || i,
  (select id from public.suppliers order by id limit 1 offset (i % 30)),
  (array['draft','ordered','received','cancelled'])[1 + (i % 4)]::public.po_status,
  100 + (i % 900),
  now() - ((i % 300) || ' days')::interval,
  current_date
from generate_series(1, 600 * :scale) i;

insert into public.purchase_order_items (purchase_order_id, component_id, product_name, quantity, unit_cost)
select po.id, c.id, 'Part snapshot', 1 + (row_number() over (order by po.id) % 5), 5
from public.purchase_orders po
join lateral (select id from public.inventory_components order by id limit 2 offset (abs(hashtext(po.id::text)) % 498)) c on true
where po.status in ('draft', 'ordered');

insert into public.stock_entries (reference_number, type, created_by, created_at)
select
  'MED-PERF-' || i,
  (array['purchase','return','adjust','repair','sale'])[1 + (i % 5)]::public.stock_entry_type,
  null,
  now() - ((i % 500) || ' days')::interval
from generate_series(1, 2000 * :scale) i;

insert into public.stock_entry_items (entry_id, component_id, quantity, cost_price)
select se.id, ic.id, 1, 5
from public.stock_entries se
join lateral (select id from public.inventory_components order by id limit 1 offset (abs(hashtext(se.id::text)) % 499)) ic on true;

-- 财务流水：维修交付 + 零售 + 手工
insert into public.transactions (type, amount, category, category_key, source_kind, payment_method, repair_order_id, created_at, event_key)
select 'income', ro.total_price, 'Repair Service', 'repair_service', 'repair_income', ro.payment_method, ro.id,
       coalesce(ro.delivered_at, ro.created_at), 'perf-ro-' || ro.id
from public.repair_orders ro
where ro.status = 'delivered';

insert into public.transactions (type, amount, category, category_key, source_kind, payment_method, sales_order_id, created_at, event_key)
select 'income', so.total_amount, 'Retail Sales', 'retail_sales', 'sales_income', so.payment_method, so.id,
       so.created_at, 'perf-so-' || so.id
from public.sales_orders so;

insert into public.transactions (type, amount, category, category_key, source_kind, payment_method, created_at)
select (array['income','expense'])[1 + (i % 2)]::public.transaction_type, 10 + (i % 200), 'Other', 'other', 'manual', 'cash',
       now() - ((i % 500) || ' days')::interval
from generate_series(1, 3000 * :scale) i;

analyze;

-- ---------------------------------------------------------------------------
-- 模拟 Supabase 平台默认授权 + 一个可用的员工档案（仅基准库）
-- 说明：Supabase 托管环境会自动把 public 表暴露给 authenticated；本地 harness
-- 由 runner 单独 GRANT。这里为了让 RLS 测量可执行，补上同样的授权。
-- ---------------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select on all tables in schema public to authenticated;

insert into auth.users (id, email, email_confirmed_at)
values ('00000000-0000-0000-0000-000000000001', 'bench-staff@example.test', now())
on conflict (id) do nothing;

insert into public.profiles (id, email, full_name, role)
values ('00000000-0000-0000-0000-000000000001', 'bench-staff@example.test', 'Bench Staff', 'technician')
on conflict (id) do update set role = 'technician';
