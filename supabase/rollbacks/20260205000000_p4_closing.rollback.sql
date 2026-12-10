-- P4 回滚：恢复表级写权限、删除对账视图与唯一索引
-- 注意：回滚后核心业务可以绕过 RPC 写表，数据一致性保护失效。
drop view if exists public.v_reconciliation_issues;
drop view if exists public.v_document_income;
drop view if exists public.v_document_ledger;
drop view if exists public.v_stock_ledger_balance;

drop index if exists public.repair_orders_readable_id_uidx;
drop index if exists public.sales_orders_readable_id_uidx;
drop index if exists public.purchase_orders_readable_id_uidx;
drop index if exists public.warranties_readable_id_uidx;

grant insert, update, delete on public.repair_orders to authenticated;
grant insert, update, delete on public.repair_order_parts to authenticated;
grant insert, update, delete on public.sales_orders to authenticated;
grant insert, update, delete on public.sales_order_items to authenticated;
grant insert, update, delete on public.purchase_orders to authenticated;
grant insert, update, delete on public.purchase_order_items to authenticated;
grant insert, update, delete on public.stock_entries to authenticated;
grant insert, update, delete on public.stock_entry_items to authenticated;
grant insert, update, delete on public.transactions to authenticated;
grant insert, update, delete on public.warranties to authenticated;

grant update on public.inventory_components to authenticated;
grant update on public.inventory_items to authenticated;

drop function if exists public.api_opening_balance_register(uuid, jsonb);
