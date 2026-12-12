-- =============================================================================
-- 迁移后附加对账（依赖 P0 之后才存在的视图；只读）
-- 用法：psql "$DB" -v ON_ERROR_STOP=1 -f scripts/prod/reconcile-extra.sql
-- =============================================================================
\set ON_ERROR_STOP on
\pset pager off

select 'stock_ledger_diff_components' as check_name, count(*)::text as value
from public.v_stock_ledger_balance where kind = 'component' and diff <> 0
union all
select 'stock_ledger_diff_items', count(*)::text
from public.v_stock_ledger_balance where kind = 'item' and diff <> 0
union all
select 'reconciliation_issues', count(*)::text from public.v_reconciliation_issues
union all
select 'document_events', count(*)::text from public.document_events
union all
select 'api_requests', count(*)::text from public.api_requests
order by 1;
