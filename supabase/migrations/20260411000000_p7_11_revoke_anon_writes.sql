-- =============================================================================
-- 第七阶段 7.11 · 撤销 anon 对业务表的写权限（纵深防御）
--
-- 现状：Supabase 平台默认把 `GRANT ALL ON ALL TABLES ... TO anon` 打进 public
-- schema；本项目的匿名请求只用于登录，不读写业务数据，写入完全依赖 RLS 拦截。
-- 一旦某张表漏配策略（或新增策略写成 `to public`），匿名就能写库。
--
-- 处理：
--   1. 对 public 所有表撤销 anon 的 INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER；
--      保留 SELECT —— 匿名读取仍由 RLS 拒绝，改这里不影响任何应用路径；
--   2. 修改 postgres 在 public 的默认权限，后续新表不再自动获得 anon 写权限。
--
-- 幂等：可重复执行；新装库与生产收敛到同一状态。
-- 回滚：supabase/rollbacks/20260411000000_p7_11_revoke_anon_writes.rollback.sql
-- =============================================================================

do $$
declare
  r record;
begin
  for r in
    select c.oid::regclass as rel
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format(
      'revoke insert, update, delete, truncate, references, trigger on %s from anon',
      r.rel
    );
  end loop;
end;
$$;

-- 未来由 postgres 在 public 新建的表，也不再默认授予 anon 写权限
alter default privileges for role postgres in schema public
  revoke insert, update, delete, truncate, references, trigger on tables from anon;

comment on schema public is
  '业务 schema：anon 仅登录使用（无写权限、无视图权限）；写入必须走 api_* RPC';
