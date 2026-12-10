-- ==============================================================================
-- 第三阶段 RPC 安全审计：DEFINER、search_path、ACL
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(3);

select is(
  (
    select count(*)::int
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'api\_%' escape '\'
      and not p.prosecdef
  ),
  0,
  '所有 api_* 函数都是 SECURITY DEFINER'
);

select is(
  (
    select count(*)::int
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'api\_%' escape '\'
      and coalesce(array_to_string(p.proconfig, ','), '') not like '%search_path=%'
  ),
  0,
  '所有 api_* 函数都固定 search_path'
);

select is(
  (
    select count(*)::int
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'api\_%' escape '\'
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  ),
  0,
  'anon 不能执行任何 api_* 函数'
);

select * from finish();
rollback;
