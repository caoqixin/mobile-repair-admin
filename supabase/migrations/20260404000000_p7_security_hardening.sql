-- =============================================================================
-- 第七阶段 7.4 · 权限纵深收口（只收紧，不改业务语义）
--
-- 发现（安全复核，本地实测）：
--   Supabase 平台默认执行 `GRANT ALL ON ALL TABLES IN SCHEMA public TO anon,
--   authenticated, service_role`，因此 anon/authenticated 还持有：
--     - TRUNCATE / REFERENCES / TRIGGER（RLS **不**防护 TRUNCATE）
--     - 视图上的 INSERT/UPDATE/DELETE（聚合/联表视图不可写，但权限面应关掉）
--
-- 影响评估：
--   - PostgREST 不暴露 TRUNCATE/REFERENCES/TRIGGER，所以 REST 客户端无法直接利用；
--     但任何能建 SQL 会话的持有 anon/authenticated 凭据者可以（例如泄露的 anon key
--     + 直连数据库）。这属于纵深防御缺口，不是当前线上已发生的攻击路径。
--   - 视图写权限没有实际效果（简单视图可自动更新，但本项目业务视图是聚合/联表）。
--
-- 处理：撤销上述“非应用使用”的权限，保留 SELECT 与业务所需的 DML
--       （P4 已撤销的交易表写入；字典表写入仍由 RLS 策略控制，legacy 页面需要）。
--
-- 锁与回滚：纯 GRANT/REVOKE，毫秒级；回滚脚本按需重新授权（不建议长期回滚）。
-- =============================================================================

do $$
declare
  r record;
begin
  -- 1) 表：撤销 TRUNCATE / REFERENCES / TRIGGER（保留 SELECT/INSERT/UPDATE/DELETE 现状）
  for r in
    select c.oid::regclass as rel
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
  loop
    execute format('revoke truncate, references, trigger on %s from anon, authenticated', r.rel);
  end loop;

  -- 2) 视图：撤销写权限与非查询权限
  for r in
    select c.oid::regclass as rel
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'v'
  loop
    execute format(
      'revoke insert, update, delete, truncate, references, trigger on %s from anon, authenticated',
      r.rel
    );
  end loop;

  -- 3) PUBLIC 不应持有任何表的写权限（防御历史遗留授权）
  for r in
    select c.oid::regclass as rel
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'v')
  loop
    execute format(
      'revoke insert, update, delete, truncate, references, trigger on %s from public',
      r.rel
    );
  end loop;
end;
$$;

-- 4) 内部函数再次确认（幂等；防止后续迁移把 EXECUTE 放回 PUBLIC）
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as fn
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'app\_%'
      and p.proname not in ('app_finance_category_key', 'app_warranty_effective_status')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.fn);
  end loop;
end;
$$;

comment on schema public is
  'Supabase public schema；anon/authenticated 无 TRUNCATE/REFERENCES/TRIGGER，视图无写权限（第七阶段收口）。';
