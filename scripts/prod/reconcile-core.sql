-- =============================================================================
-- 迁移前后数据对账（只读；可重复执行）
--
-- 用法：
--   psql "$DB" -v ON_ERROR_STOP=1 -f scripts/prod/reconcile.sql
--
-- 输出两列（check_name, value），迁移前保存一份，迁移后保存一份，逐行对比：
--   scripts/prod/reconcile.sh before "$DB"
--   scripts/prod/reconcile.sh after  "$DB"
--   scripts/prod/reconcile.sh diff
--
-- 判定原则（见 docs/migrations/PRODUCTION_MIGRATION_GUIDE.md）：
--   - 历史业务事实（行数、金额、库存、单号）**不允许变化**；
--   - 允许新增的只有：新列（category_key / cost_price / search_text）、
--     审计事件（document_events）、幂等请求（api_requests）、索引；
--   - 本文件只使用 baseline 就存在的对象，因此可以用于“升级前”的旧库快照；
--     依赖 P0+ 视图的检查在 scripts/prod/reconcile-extra.sql（仅升级后执行）。
-- =============================================================================
\set ON_ERROR_STOP on
\pset pager off

select 'customers' as check_name, count(*)::text as value from public.customers
union all select 'repair_orders', count(*)::text from public.repair_orders
union all select 'repair_orders_by_status', coalesce(string_agg(status || '=' || c, ',' order by status), '')
  from (select status::text, count(*) c from public.repair_orders group by status) s
union all select 'repair_order_parts', count(*)::text from public.repair_order_parts
union all select 'warranties', count(*)::text from public.warranties
union all select 'warranties_by_status', coalesce(string_agg(status || '=' || c, ',' order by status), '')
  from (select status::text, count(*) c from public.warranties group by status) s
union all select 'sales_orders', count(*)::text from public.sales_orders
union all select 'sales_order_items', count(*)::text from public.sales_order_items
union all select 'purchase_orders', count(*)::text from public.purchase_orders
union all select 'purchase_order_items', count(*)::text from public.purchase_order_items
union all select 'stock_entries', count(*)::text from public.stock_entries
union all select 'stock_entry_items', count(*)::text from public.stock_entry_items
union all select 'transactions', count(*)::text from public.transactions
union all select 'transactions_sum_income', coalesce(sum(amount), 0)::text from public.transactions where type = 'income'
union all select 'transactions_sum_expense', coalesce(sum(amount), 0)::text from public.transactions where type = 'expense'
union all select 'inventory_components', count(*)::text from public.inventory_components
union all select 'inventory_components_stock_sum', coalesce(sum(stock_quantity), 0)::text from public.inventory_components
union all select 'inventory_items', count(*)::text from public.inventory_items
union all select 'inventory_items_stock_sum', coalesce(sum(stock_quantity), 0)::text from public.inventory_items
union all select 'readable_id_duplicates', count(*)::text
  from (select readable_id from public.repair_orders where readable_id is not null group by readable_id having count(*) > 1) d
union all select 'readable_id_max_length', coalesce(max(length(readable_id)), 0)::text from public.repair_orders
union all select 'profiles', count(*)::text from public.profiles
union all select 'profiles_by_role', coalesce(string_agg(coalesce(role::text, 'null') || '=' || c, ',' order by 1), '')
  from (select role::text, count(*) c from public.profiles group by role) s
union all select 'auth_users', count(*)::text from auth.users
union all select 'fk_orphan_repair_customer', count(*)::text
  from public.repair_orders ro where not exists (select 1 from public.customers c where c.id = ro.customer_id)
union all select 'fk_orphan_part_component', count(*)::text
  from public.repair_order_parts p where p.component_id is not null
    and not exists (select 1 from public.inventory_components c where c.id = p.component_id)
union all select 'fk_orphan_sale_item', count(*)::text
  from public.sales_order_items i where i.item_id is not null
    and not exists (select 1 from public.inventory_items it where it.id = i.item_id)
union all select 'fk_orphan_stock_entry', count(*)::text
  from public.stock_entry_items i where not exists (select 1 from public.stock_entries e where e.id = i.entry_id)
union all select 'delivered_without_warranty', count(*)::text
  from public.repair_orders ro where ro.status = 'delivered'
    and not exists (select 1 from public.warranties w where w.repair_order_id = ro.id)
union all select 'delivered_without_income', count(*)::text
  from public.repair_orders ro where ro.status = 'delivered'
    and not exists (select 1 from public.transactions t where t.repair_order_id = ro.id and t.type = 'income')
order by 1;
