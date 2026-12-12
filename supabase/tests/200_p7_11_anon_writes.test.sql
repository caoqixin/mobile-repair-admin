-- ==============================================================================
-- 第七阶段 7.11：anon 对业务表不再有写权限（RLS 之外的纵深防御）
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(5);

select is(
  (select count(*)::int from information_schema.role_table_grants g
     join information_schema.tables t
       on t.table_schema = g.table_schema and t.table_name = g.table_name
    where g.table_schema = 'public' and t.table_type = 'BASE TABLE'
      and g.grantee = 'anon'
      and g.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')),
  0,
  'anon 对业务表没有任何写权限'
);

select is(
  has_table_privilege('anon', 'public.repair_orders', 'INSERT')
    or has_table_privilege('anon', 'public.customers', 'UPDATE')
    or has_table_privilege('anon', 'public.transactions', 'DELETE'),
  false,
  '关键业务表对 anon 不可写'
);

select is(
  has_table_privilege('anon', 'public.repair_orders', 'SELECT'),
  true,
  'anon 仍保留 SELECT（读取由 RLS 拒绝，不影响应用）'
);

select is(
  (select count(*)::int
     from information_schema.role_table_grants
    where table_schema = 'public' and grantee = 'authenticated'
      and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
      and table_name in ('repair_orders', 'sales_orders', 'transactions', 'warranties')),
  0,
  'authenticated 对交易表仍只有只读权限（P4 口径未回退）'
);

select is(
  (select count(*)::int from pg_default_acl d
     join pg_roles r on r.oid = d.defaclrole
    where r.rolname = 'postgres'
      and d.defaclnamespace = 'public'::regnamespace
      and d.defaclobjtype = 'r'
      and exists (
        select 1 from aclexplode(d.defaclacl) a
        join pg_roles g on g.oid = a.grantee
        where g.rolname = 'anon'
          and a.privilege_type in ('INSERT', 'UPDATE', 'DELETE')
      )),
  0,
  '默认权限不再给 anon 写权限'
);

select * from finish();
rollback;
