-- 回滚：恢复平台默认的“宽授权”（不建议长期使用；会重新暴露 TRUNCATE 等权限）。
-- Supabase 默认：grant all on all tables in schema public to anon, authenticated, service_role;
do $$
declare r record;
begin
  for r in
    select c.oid::regclass as rel from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','v')
  loop
    execute format('grant all on %s to anon, authenticated', r.rel);
  end loop;
end $$;
