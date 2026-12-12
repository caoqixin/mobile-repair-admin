-- =============================================================================
-- 第七阶段新增查询（仅在应用 202604* 迁移之后执行）
-- 用法：psql "$DB" -f scripts/bench/queries-p7.sql
-- =============================================================================
\set ON_ERROR_STOP on
\pset pager off

\echo '== Q3b repairs search via stored column (indexed)'
explain (analyze, buffers)
select ro.id
from public.repair_orders ro
where ro.search_text ilike '%Customer 12%'
order by ro.created_at desc
limit 10;

