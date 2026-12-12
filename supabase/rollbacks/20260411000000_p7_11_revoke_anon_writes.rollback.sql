-- 回滚 7.11：恢复平台默认（anon 拥有全部表权限）。仅在排查历史问题时使用。
do $$
declare
  r record;
begin
  for r in
    select c.oid::regclass as rel
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format('grant insert, update, delete, truncate, references, trigger on %s to anon', r.rel);
  end loop;
end;
$$;

alter default privileges for role postgres in schema public
  grant insert, update, delete, truncate, references, trigger on tables to anon;
