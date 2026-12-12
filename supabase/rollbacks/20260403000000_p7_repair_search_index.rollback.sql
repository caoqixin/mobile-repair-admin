-- 回滚：移除搜索存储列、触发器、函数与索引。
-- 注意：旧计算函数 public.repair_orders_search_text(repair_orders) 从未被删除，
-- 因此回滚后前端若已改为筛选 search_text，需要同时回退前端版本；否则筛选会 400。
drop index if exists public.repair_orders_search_text_trgm_idx;
drop trigger if exists trg_customer_refresh_repair_search on public.customers;
drop trigger if exists trg_repair_search_text on public.repair_orders;
drop function if exists public.app_refresh_customer_search_text();
drop function if exists public.app_set_repair_search_text();
drop function if exists public.app_repair_search_text(text, text, uuid);
alter table public.repair_orders drop column if exists search_text;
