-- =============================================================================
-- 第七阶段 7.10 · 视图授权收敛（修复生产分批顺序造成的漂移）
--
-- 背景：生产按“批次 1 → 3 → 4 → 2(P4)”顺序应用。7.4（批次 4）只撤销了当时
-- 已存在视图的写权限；随后 P4（批次 2）新建的 4 个视图又继承了 Supabase 平台
-- 默认的 `GRANT ALL ... TO anon, authenticated`，于是 anon 可以读
-- `v_document_income` / `v_document_ledger` / `v_reconciliation_issues` /
-- `v_stock_ledger_balance`（含收入与库存差异），且 authenticated 还持有写权限。
--
-- 处理（幂等，与 7.4 同口径，可重复执行）：
--   1. 所有 public 视图：撤销 anon 的全部权限；
--   2. 所有 public 视图：撤销 authenticated / PUBLIC 的写权限与非查询权限；
--   3. 重新显式授予 authenticated 只读（这是应用实际需要的权限）。
--
-- 新装库（P4 早于 7.4）执行本迁移是空操作，因此本地与生产会收敛到同一状态。
-- 回滚：supabase/rollbacks/20260410000000_p7_10_view_grant_hardening.rollback.sql
-- =============================================================================

do $$
declare
  r record;
begin
  for r in
    select c.oid::regclass as rel
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('v', 'm')
  loop
    execute format('revoke all on %s from anon', r.rel);
    execute format(
      'revoke insert, update, delete, truncate, references, trigger on %s from authenticated',
      r.rel
    );
    execute format(
      'revoke insert, update, delete, truncate, references, trigger on %s from public',
      r.rel
    );
    -- 应用只读权限（只授视图，不要碰表：anon/authenticated 的表级授权由 P0/P4 决定）
    execute format('grant select on %s to authenticated', r.rel);
  end loop;
end;
$$;

-- 内部表：anon 一律不可读；api_requests 仅服务端使用
revoke all on public.api_requests from anon, authenticated;
revoke all on public.document_events from anon;
grant select on public.document_events to authenticated;

comment on schema public is
  '业务 schema：anon 无视图权限；authenticated 只读视图，写入必须走 api_* RPC';
