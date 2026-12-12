-- =============================================================================
-- 性能基线查询（本地/隔离库；只读）
--
-- 用法：psql -v ON_ERROR_STOP=1 "$DB" -f scripts/bench/queries.sql
-- 以 postgres 执行，测量“索引/SQL 结构”的效果；末尾切换到 authenticated
-- 角色测量 RLS 开销。
-- =============================================================================
\set ON_ERROR_STOP on
\pset pager off
\set active_statuses '''pending_check'',''pending_quote'',''approved'',''repairing'',''waiting_parts'',''completed'''

\echo '== Q1 repairs list page: status filter + joins + order + limit'
explain (analyze, buffers, timing)
select ro.id, ro.readable_id, ro.status, ro.created_at, ro.total_price,
       c.full_name, c.phone, m.name
from public.repair_orders ro
join public.customers c on c.id = ro.customer_id
join public.models m on m.id = ro.model_id
where ro.status in ('pending_check','pending_quote','approved','repairing','waiting_parts','completed')
order by ro.created_at desc
limit 10;

\echo '== Q2 repairs count for pagination (same filter)'
explain (analyze, buffers)
select count(*)
from public.repair_orders ro
where ro.status in ('pending_check','pending_quote','approved','repairing','waiting_parts','completed');

\echo '== Q3 repairs search (computed column contains, customer name/phone included)'
explain (analyze, buffers)
select ro.id
from public.repair_orders ro
where public.repair_orders_search_text(ro) ilike '%Customer 12%'
order by ro.created_at desc
limit 10;

\echo '== Q4 inventory components list page: order by name + join + limit'
explain (analyze, buffers)
select ic.id, ic.sku, ic.name, ic.stock_quantity, ic.cost_price,
       s.name as supplier_name
from public.inventory_components ic
left join public.suppliers s on s.id = ic.supplier_id
order by ic.name asc
limit 10 offset 100;

\echo '== Q5 inventory search (contains on name/sku)'
explain (analyze, buffers)
select ic.id
from public.inventory_components ic
where ic.name ilike '%Part 1%' or ic.sku ilike '%Part 1%'
limit 10;

\echo '== Q6 transactions page: date range + joins + order + limit'
explain (analyze, buffers)
select t.id, t.type, t.amount, t.created_at, t.category_key,
       ro.readable_id, so.readable_id, p.full_name
from public.transactions t
left join public.repair_orders ro on ro.id = t.repair_order_id
left join public.sales_orders so on so.id = t.sales_order_id
left join public.profiles p on p.id = t.created_by
where t.created_at >= now() - interval '90 days'
order by t.created_at desc
limit 10;

\echo '== Q7 warranty list page: customer join + status filter'
explain (analyze, buffers)
select w.id, w.readable_id, w.status, w.end_date, c.full_name
from public.warranties w
join public.customers c on c.id = w.customer_id
where w.status = 'active'
order by w.created_at desc
limit 10;

\echo '== Q8 purchase list page: supplier join + order'
explain (analyze, buffers)
select po.id, po.readable_id, po.status, po.total_estimated_cost, s.name
from public.purchase_orders po
left join public.suppliers s on s.id = po.supplier_id
order by po.created_at desc
limit 10;

\echo '== Q9 dashboard monthly stats view (aggregate)'
explain (analyze, buffers)
select * from public.dashboard_monthly_stats where year = extract(year from now())::int;

\echo '== Q10 stock ledger balance view (full scan aggregate)'
explain (analyze, buffers)
select * from public.v_stock_ledger_balance order by kind, id limit 20;

\echo '== Q11 customer select search (useSelect contains)'
explain (analyze, buffers)
select id, full_name, phone from public.customers
where full_name ilike '%Customer 12%' or phone ilike '%Customer 12%'
limit 20;

\echo '== Q12 repair parts by order (FK lookup)'
explain (analyze, buffers)
select * from public.repair_order_parts where repair_order_id = (select id from public.repair_orders order by created_at desc limit 1);

\echo '== Q13 customer repair history (detail page)'
explain (analyze, buffers)
select ro.id, ro.readable_id, ro.status, ro.created_at
from public.repair_orders ro
where ro.customer_id = (select id from public.customers order by id limit 1)
order by ro.created_at desc
limit 50;

\echo '== Q14 dashboard status stats view'
explain (analyze, buffers)
select * from public.dashboard_status_stats;

\echo '== Q15 transaction search by repair/sales order (FK lookup)'
explain (analyze, buffers)
select * from public.transactions where repair_order_id = (select id from public.repair_orders order by created_at desc limit 1);

\echo '== RLS: authenticated staff repairs page'
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true) \g /dev/null
explain (analyze, buffers)
select ro.id, ro.readable_id, ro.status
from public.repair_orders ro
where ro.status in ('pending_check','pending_quote','approved','repairing','waiting_parts','completed')
order by ro.created_at desc
limit 10;
rollback;
