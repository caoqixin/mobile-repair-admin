-- ==============================================================================
-- 基线结构回归（pgTAP）
--
-- 运行前提: 本地 Supabase 已执行 supabase db reset（即 supabase/migrations 全部应用）。
-- 命令: npm run db:reset && npm run test:db
-- 说明: 本文件在事务中执行并回滚，不会留下数据。
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(13);

select has_table('public', 'profiles', 'profiles exists');
select has_table('public', 'repair_orders', 'repair_orders exists');
select has_table('public', 'warranties', 'warranties exists');
select has_view('public', 'dashboard_yearly_stats', 'dashboard view exists');
select has_function('public', 'generate_tech_id', 'readable id generator exists');

select has_trigger('public', 'repair_orders', 'trg_set_id_repair', 'repair readable id trigger');
select has_trigger('public', 'repair_orders', 'trg_repair_status_change', 'repair status trigger');
select has_trigger('public', 'repair_orders', 'trg_repair_income', 'repair income trigger');
select has_trigger('public', 'stock_entry_items', 'trg_update_inventory_on_entry', 'stock entry trigger');
select has_trigger('public', 'purchase_orders', 'trg_po_receipt', 'po receipt trigger');
select has_trigger('public', 'sales_orders', 'trg_sales_income', 'sales income trigger');

-- 循环外键必须由基线迁移的 ALTER TABLE 补上
select col_is_fk('public', 'repair_orders', 'warranty_id', 'repair_orders.warranty_id has FK');
select col_is_fk('public', 'warranties', 'repair_order_id', 'warranties.repair_order_id has FK');

select * from finish();
rollback;
