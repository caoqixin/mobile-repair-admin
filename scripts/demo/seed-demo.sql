-- =============================================================================
-- 手动验收演示数据（仅本机 Supabase / 隔离库）
--
-- 用法：
--   docker exec -i <db> psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
--     -f - < scripts/demo/seed-demo.sql
--
-- 覆盖：品牌/机型/分类/故障/供应商/配件(+兼容)/商品/客户/维修单（全部状态）/
--       保修/零售/采购（草稿/已下单/已收货）/入库流水/财务流水。
-- 说明：
--   - "完成 → 交付" 与 "收货" 走真实状态更新，让触发器生成库存、保修与收入；
--   - 不写入 auth 用户（由 scripts/demo/create-demo-users.mjs 创建）。
-- =============================================================================
\set ON_ERROR_STOP on

begin;

-- 清空业务数据（保留 profiles/auth），便于反复灌数
truncate table public.transactions, public.stock_entry_items, public.stock_entries,
  public.purchase_order_items, public.purchase_orders,
  public.sales_order_items, public.sales_orders,
  public.warranties, public.repair_order_parts, public.repair_orders,
  public.component_compatibility, public.inventory_components, public.inventory_items,
  public.customers, public.models, public.brands, public.faults, public.categories,
  public.suppliers, public.document_events, public.api_requests
  restart identity cascade;

-- 技师 / 前台（账号由 scripts/demo/create-demo-users.mjs 先创建）
create temp table demo_staff as
select id, email from public.profiles where email in ('tech@demo.test','desk@demo.test','admin@demo.test');

-- 兼容触发器里的角色校验读取 auth.uid()：以管理员身份执行本次灌数
select set_config(
  'request.jwt.claim.sub',
  (select id::text from public.profiles where email = 'admin@demo.test'),
  false
);

-- 分类
insert into public.categories (id, name, type) values
  (9101, 'Display', 'component'), (9102, 'Batterie', 'component'),
  (9103, 'Connettori', 'component'), (9104, 'Fotocamere', 'component'),
  (9201, 'Accessori', 'item'), (9202, 'Ricondizionati', 'item');

-- 品牌 / 机型
insert into public.brands (id, name) values
  (9001, 'Apple'), (9002, 'Samsung'), (9003, 'Xiaomi'), (9004, 'Google');
insert into public.models (id, brand_id, name, is_tablet, release_year) values
  (9101, 9001, 'iPhone 11', false, 2019),
  (9102, 9001, 'iPhone 12', false, 2020),
  (9103, 9001, 'iPhone 13', false, 2021),
  (9104, 9001, 'iPhone 14', false, 2022),
  (9105, 9001, 'iPhone 15', false, 2023),
  (9106, 9001, 'iPad 9', true, 2021),
  (9201, 9002, 'Galaxy S21', false, 2021),
  (9202, 9002, 'Galaxy S22', false, 2022),
  (9203, 9002, 'Galaxy A54', false, 2023),
  (9301, 9003, 'Redmi Note 12', false, 2023),
  (9302, 9003, 'Redmi Note 13', false, 2024),
  (9401, 9004, 'Pixel 7', false, 2022),
  (9402, 9004, 'Pixel 8', false, 2023);

-- 故障
insert into public.faults (id, name, description) values
  (9701, 'Schermo rotto', 'Display incrinato o touch non funzionante'),
  (9702, 'Batteria scarica', 'Autonomia ridotta o spegnimenti'),
  (9703, 'Connettore di ricarica', 'Non carica o carica a intermittenza'),
  (9704, 'Fotocamera', 'Lente rotta o camera non funzionante'),
  (9705, 'Altoparlante', 'Audio assente o distorto'),
  (9706, 'Face ID / Touch ID', 'Sblocco biometrico non funzionante'),
  (9707, 'Danni da liquido', 'Ossidazione, pulizia e diagnostica'),
  (9708, 'Vetro posteriore', 'Retro rotto');

-- 供应商
insert into public.suppliers (id, name, website) values
  ('51000000-0000-0000-0000-000000000001', 'Ricambi Bologna Srl', 'https://example.test/ricambi'),
  ('51000000-0000-0000-0000-000000000002', 'Display Parts Italia', 'https://example.test/display'),
  ('51000000-0000-0000-0000-000000000003', 'Accessori Express', 'https://example.test/accessori');

-- 配件（含兼容机型）
insert into public.inventory_components
  (id, sku, name, category_id, supplier_id, quality, stock_quantity, cost_price, suggested_repair_price, partner_repair_price)
values
  ('a1000000-0000-0000-0000-000000000001', 'DSP-IP11', 'Display iPhone 11', 9101, '51000000-0000-0000-0000-000000000002', 'compatibile', 6, 28, 89, 65),
  ('a1000000-0000-0000-0000-000000000002', 'DSP-IP12', 'Display iPhone 12', 9101, '51000000-0000-0000-0000-000000000002', 'soft_oled', 4, 45, 129, 95),
  ('a1000000-0000-0000-0000-000000000003', 'DSP-IP13', 'Display iPhone 13', 9101, '51000000-0000-0000-0000-000000000002', 'hard_oled', 3, 62, 169, 125),
  ('a1000000-0000-0000-0000-000000000004', 'DSP-IP14', 'Display iPhone 14 originale', 9101, '51000000-0000-0000-0000-000000000002', 'originale', 2, 120, 249, 185),
  ('a1000000-0000-0000-0000-000000000005', 'BAT-IP12', 'Batteria iPhone 12', 9102, '51000000-0000-0000-0000-000000000001', 'originale', 8, 18, 59, 42),
  ('a1000000-0000-0000-0000-000000000006', 'BAT-IP13', 'Batteria iPhone 13', 9102, '51000000-0000-0000-0000-000000000001', 'service_pack_original', 7, 22, 65, 48),
  ('a1000000-0000-0000-0000-000000000007', 'CON-IP13', 'Connettore di ricarica iPhone 13', 9103, '51000000-0000-0000-0000-000000000001', 'compatibile', 5, 12, 45, 32),
  ('a1000000-0000-0000-0000-000000000008', 'DSP-S21', 'Display Galaxy S21', 9101, '51000000-0000-0000-0000-000000000002', 'incell', 3, 48, 119, 85),
  ('a1000000-0000-0000-0000-000000000009', 'BAT-S22', 'Batteria Galaxy S22', 9102, '51000000-0000-0000-0000-000000000001', 'originale', 4, 20, 55, 40),
  ('a1000000-0000-0000-0000-000000000010', 'DSP-A54', 'Display Galaxy A54', 9101, '51000000-0000-0000-0000-000000000002', 'compatibile', 5, 35, 99, 70),
  ('a1000000-0000-0000-0000-000000000011', 'BAT-RN12', 'Batteria Redmi Note 12', 9102, '51000000-0000-0000-0000-000000000001', 'compatibile', 6, 11, 39, 28),
  ('a1000000-0000-0000-0000-000000000012', 'DSP-PIX7', 'Display Pixel 7', 9101, '51000000-0000-0000-0000-000000000002', 'originale', 2, 78, 189, 140);

insert into public.component_compatibility (component_id, model_id) values
  ('a1000000-0000-0000-0000-000000000001', 9101),
  ('a1000000-0000-0000-0000-000000000002', 9102),
  ('a1000000-0000-0000-0000-000000000003', 9103),
  ('a1000000-0000-0000-0000-000000000004', 9104),
  ('a1000000-0000-0000-0000-000000000005', 9102),
  ('a1000000-0000-0000-0000-000000000006', 9103),
  ('a1000000-0000-0000-0000-000000000007', 9103),
  ('a1000000-0000-0000-0000-000000000008', 9201),
  ('a1000000-0000-0000-0000-000000000009', 9202),
  ('a1000000-0000-0000-0000-000000000010', 9203),
  ('a1000000-0000-0000-0000-000000000011', 9301),
  ('a1000000-0000-0000-0000-000000000011', 9302),
  ('a1000000-0000-0000-0000-000000000012', 9401);

-- 零售商品
insert into public.inventory_items (id, sku, name, category_id, stock_quantity, cost_price, retail_price) values
  ('b1000000-0000-0000-0000-000000000001', 'ACC-CASE-IP13', 'Custodia iPhone 13 trasparente', 9201, 25, 2.5, 12),
  ('b1000000-0000-0000-0000-000000000002', 'ACC-GLASS-UNI', 'Vetro temperato universale', 9201, 60, 0.8, 6),
  ('b1000000-0000-0000-0000-000000000003', 'ACC-CHG-20W', 'Caricatore 20W USB-C', 9201, 18, 6, 19.9),
  ('b1000000-0000-0000-0000-000000000004', 'ACC-CBL-USBC', 'Cavo USB-C 1m', 9201, 30, 1.8, 9.9),
  ('b1000000-0000-0000-0000-000000000005', 'REF-IP11-128', 'iPhone 11 128GB ricondizionato', 9202, 3, 180, 279),
  ('b1000000-0000-0000-0000-000000000006', 'ACC-PWR-10K', 'Powerbank 10.000 mAh', 9201, 12, 8, 24.9);

-- 客户
insert into public.customers (id, full_name, phone, email, notes) values
  ('c1000000-0000-0000-0000-000000000001', 'Mario Rossi', '+393401110001', 'mario.rossi@example.test', null),
  ('c1000000-0000-0000-0000-000000000002', 'Anna Verdi', '+393401110002', 'anna.verdi@example.test', 'Preferisce essere contattata via WhatsApp'),
  ('c1000000-0000-0000-0000-000000000003', 'Luca Ferrari', '+393401110003', null, null),
  ('c1000000-0000-0000-0000-000000000004', 'Chiara Romano', '+393401110004', 'chiara.romano@example.test', null),
  ('c1000000-0000-0000-0000-000000000005', 'Giuseppe Esposito', '+393401110005', null, 'Cliente abituale'),
  ('c1000000-0000-0000-0000-000000000006', 'Sara Conti', '+393401110006', 'sara.conti@example.test', null),
  ('c1000000-0000-0000-0000-000000000007', 'Davide Galli', '+393401110007', null, null),
  ('c1000000-0000-0000-0000-000000000008', 'Elena Ricci', '+393401110008', 'elena.ricci@example.test', null),
  ('c1000000-0000-0000-0000-000000000009', 'Paolo Marino', '+393401110009', null, null),
  ('c1000000-0000-0000-0000-000000000010', 'Francesca Greco', '+393401110010', 'francesca.greco@example.test', null),
  ('c1000000-0000-0000-0000-000000000011', 'Alessandro Bruno', '+393401110011', null, null),
  ('c1000000-0000-0000-0000-000000000012', 'Martina Lombardi', '+393401110012', 'martina.lombardi@example.test', null);

-- 维修单：各种状态（先插入，再按状态驱动触发器）
insert into public.repair_orders
  (id, customer_id, model_id, technician_id, imei_sn, problem_description, additional_notes, status, total_price, deposit, payment_method, created_at)
values
  ('d1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 9103, (select id from demo_staff where email='tech@demo.test'), '356789012345678', 'Schermo rotto', 'Cliente ha fretta', 'repairing', 189, 50, 'cash', now() - interval '6 days'),
  ('d1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', 9102, (select id from demo_staff where email='tech@demo.test'), '356789012345679', 'Batteria scarica', null, 'repairing', 89, 0, 'card', now() - interval '4 days'),
  ('d1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000003', 9101, null, '356789012345680', 'Schermo rotto, Vetro posteriore', null, 'approved', 139, 30, 'cash', now() - interval '12 days'),
  ('d1000000-0000-0000-0000-000000000004', 'c1000000-0000-0000-0000-000000000004', 9201, null, '356789012345681', 'Connettore di ricarica', null, 'approved', 65, 20, 'transfer', now() - interval '3 days'),
  ('d1000000-0000-0000-0000-000000000005', 'c1000000-0000-0000-0000-000000000005', 9104, null, '356789012345682', 'Fotocamera', 'Attende preventivo assicurazione', 'pending_quote', 0, 0, 'cash', now() - interval '2 days'),
  ('d1000000-0000-0000-0000-000000000006', 'c1000000-0000-0000-0000-000000000006', 9301, null, '356789012345683', 'Batteria scarica', null, 'waiting_parts', 45, 0, 'cash', now() - interval '5 days'),
  ('d1000000-0000-0000-0000-000000000007', 'c1000000-0000-0000-0000-000000000007', 9203, null, '356789012345684', 'Schermo rotto', null, 'pending_check', 0, 0, 'cash', now() - interval '1 day'),
  ('d1000000-0000-0000-0000-000000000008', 'c1000000-0000-0000-0000-000000000008', 9401, null, '356789012345685', 'Altoparlante', null, 'cancelled', 0, 0, 'cash', now() - interval '9 days'),
  ('d1000000-0000-0000-0000-000000000009', 'c1000000-0000-0000-0000-000000000009', 9105, null, '356789012345686', 'Schermo rotto', null, 'approved', 259, 100, 'card', now() - interval '1 day'),
  ('d1000000-0000-0000-0000-000000000010', 'c1000000-0000-0000-0000-000000000010', 9302, null, '356789012345687', 'Batteria scarica', null, 'pending_check', 0, 0, 'cash', now() - interval '6 hours'),
  ('d1000000-0000-0000-0000-000000000011', 'c1000000-0000-0000-0000-000000000011', 9106, null, '356789012345688', 'Schermo rotto', 'iPad per bambino', 'repairing', 149, 0, 'cash', now() - interval '7 days'),
  ('d1000000-0000-0000-0000-000000000012', 'c1000000-0000-0000-0000-000000000012', 9102, null, '356789012345689', 'Face ID / Touch ID', null, 'repairing', 99, 20, 'cash', now() - interval '2 days');

-- 配件（repairing / completed 的单据带配件）
insert into public.repair_order_parts (repair_order_id, component_id, quantity, unit_price) values
  ('d1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000003', 1, 62),
  ('d1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000006', 1, 22),
  ('d1000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000005', 1, 18),
  ('d1000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000001', 1, 28),
  ('d1000000-0000-0000-0000-000000000011', 'a1000000-0000-0000-0000-000000000004', 1, 120);

-- 阶段 1 结束：提交，清除事务级 app.rpc_managed 标记
commit;
begin;

-- 驱动合法状态迁移：完成（触发扣件）→ 交付（触发保修 + 收入）
-- 每个完成动作单独一个事务：兼容触发器会设置事务级 app.rpc_managed，
-- 同一事务内的后续更新会被跳过（不扣件、不写流水）。
update public.repair_orders set status = 'completed', completed_at = now() - interval '3 days'
where id = 'd1000000-0000-0000-0000-000000000001';
commit;
begin;
update public.repair_orders set status = 'completed', completed_at = now() - interval '3 days'
where id = 'd1000000-0000-0000-0000-000000000002';
commit;
begin;
update public.repair_orders set status = 'completed', completed_at = now() - interval '4 days'
where id = 'd1000000-0000-0000-0000-000000000003';
commit;
begin;
update public.repair_orders set status = 'completed', completed_at = now() - interval '5 days'
where id = 'd1000000-0000-0000-0000-000000000011';
commit;
begin;
update public.repair_orders set status = 'completed', completed_at = now() - interval '1 day'
where id = 'd1000000-0000-0000-0000-000000000012';
commit;
begin;
commit;
begin;

update public.repair_orders set status = 'delivered', delivered_at = now() - interval '2 days'
where id = 'd1000000-0000-0000-0000-000000000001';
commit;
begin;

update public.repair_orders set status = 'delivered', delivered_at = now() - interval '11 days'
where id = 'd1000000-0000-0000-0000-000000000003';

commit;
begin;

-- 零售（头触发收入，行触发扣库存）
insert into public.sales_orders (id, seller_id, total_amount, payment_method, created_at) values
  ('e1000000-0000-0000-0000-000000000001', (select id from demo_staff where email='desk@demo.test'), 24.9, 'cash', now() - interval '2 days'),
  ('e1000000-0000-0000-0000-000000000002', (select id from demo_staff where email='desk@demo.test'), 31.9, 'card', now() - interval '1 day'),
  ('e1000000-0000-0000-0000-000000000003', (select id from demo_staff where email='desk@demo.test'), 18.0, 'cash', now() - interval '5 hours');
insert into public.sales_order_items (sales_order_id, item_id, quantity, unit_price) values
  ('e1000000-0000-0000-0000-000000000001','b1000000-0000-0000-0000-000000000001',2,12),
  ('e1000000-0000-0000-0000-000000000002','b1000000-0000-0000-0000-000000000003',1,19.9),
  ('e1000000-0000-0000-0000-000000000002','b1000000-0000-0000-0000-000000000002',2,6),
  ('e1000000-0000-0000-0000-000000000003','b1000000-0000-0000-0000-000000000004',1,9.9),
  ('e1000000-0000-0000-0000-000000000003','b1000000-0000-0000-0000-000000000002',1,6);

commit;
begin;

-- 采购：草稿 / 已下单 / 已收货（触发入库与成本更新）
insert into public.purchase_orders (id, supplier_id, status, total_estimated_cost, created_by, expected_arrival_date, created_at) values
  ('f1000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 'draft', 300, (select id from demo_staff where email='admin@demo.test'), current_date + 5, now() - interval '2 days'),
  ('f1000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000002', 'ordered', 560, (select id from demo_staff where email='admin@demo.test'), current_date + 2, now() - interval '4 days'),
  ('f1000000-0000-0000-0000-000000000003', '51000000-0000-0000-0000-000000000003', 'ordered', 120, (select id from demo_staff where email='admin@demo.test'), current_date, now() - interval '8 days');
insert into public.purchase_order_items (purchase_order_id, component_id, item_id, product_name, quantity, unit_cost) values
  ('f1000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000005',null,'Batteria iPhone 12',10,18),
  ('f1000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000007',null,'Connettore iPhone 13',10,12),
  ('f1000000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000004',null,'Display iPhone 14 originale',4,120),
  ('f1000000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000010',null,'Display Galaxy A54',1,35),
  ('f1000000-0000-0000-0000-000000000003',null,'b1000000-0000-0000-0000-000000000003','Caricatore 20W USB-C',6,6),
  ('f1000000-0000-0000-0000-000000000003',null,'b1000000-0000-0000-0000-000000000001','Custodia iPhone 13',6,2.5);
commit;
begin;

update public.purchase_orders set status = 'received' where id = 'f1000000-0000-0000-0000-000000000003';

commit;
begin;

-- 手工库存变动（盘盈/退货）
insert into public.stock_entries (id, reference_number, type, created_by, created_at) values
  ('91000000-0000-0000-0000-000000000001', 'INV-2026-001', 'adjust', (select id from demo_staff where email='admin@demo.test'), now() - interval '3 days'),
  ('91000000-0000-0000-0000-000000000002', 'RET-2026-002', 'return', (select id from demo_staff where email='desk@demo.test'), now() - interval '1 day');
insert into public.stock_entry_items (entry_id, component_id, item_id, quantity, cost_price) values
  ('91000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000002',null,2,45),
  ('91000000-0000-0000-0000-000000000002',null,'b1000000-0000-0000-0000-000000000002',5,0.8);

-- 手工财务流水（支出/其他收入）
insert into public.transactions (type, amount, category, category_key, source_kind, payment_method, description, created_by, created_at) values
  ('expense', 180, 'Affitto', 'rent', 'manual', 'transfer', 'Affitto laboratorio dicembre', (select id from demo_staff where email='admin@demo.test'), now() - interval '5 days'),
  ('expense', 45, 'Bollette', 'utilities', 'manual', 'card', 'Energia elettrica', (select id from demo_staff where email='admin@demo.test'), now() - interval '4 days'),
  ('income', 60, 'Consulenza', 'other', 'manual', 'cash', 'Consulenza riparazione tablet', (select id from demo_staff where email='admin@demo.test'), now() - interval '2 days');

commit;

analyze;

select 'customers' as t, count(*) from public.customers
union all select 'repair_orders', count(*) from public.repair_orders
union all select 'repair_order_parts', count(*) from public.repair_order_parts
union all select 'warranties', count(*) from public.warranties
union all select 'sales_orders', count(*) from public.sales_orders
union all select 'purchase_orders', count(*) from public.purchase_orders
union all select 'stock_entries', count(*) from public.stock_entries
union all select 'transactions', count(*) from public.transactions
order by 1;
