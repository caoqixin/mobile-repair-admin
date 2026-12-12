-- ==============================================================================
-- 第七阶段 7.10：视图与内部表的授权收敛
--   - anon 不得读取任何业务视图（v_* / dashboard_* / partner_inventory_view）
--   - authenticated 只读视图，不能写视图
--   - api_requests 对客户端不可见；document_events 只给 authenticated 读
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(8);

select is(
  (select count(*)::int
     from information_schema.role_table_grants g
     join information_schema.tables t
       on t.table_schema = g.table_schema and t.table_name = g.table_name
    where g.table_schema = 'public' and t.table_type = 'VIEW' and g.grantee = 'anon'),
  0,
  'anon 对视图没有任何权限'
);

select is(
  (select count(*)::int
     from information_schema.role_table_grants g
     join information_schema.tables t
       on t.table_schema = g.table_schema and t.table_name = g.table_name
    where g.table_schema = 'public' and t.table_type = 'VIEW'
      and g.grantee = 'authenticated' and g.privilege_type <> 'SELECT'),
  0,
  'authenticated 对视图只有 SELECT'
);

select is(
  has_table_privilege('authenticated', 'public.v_document_income', 'SELECT'),
  true,
  'authenticated 可读财务视图'
);

select is(
  has_table_privilege('authenticated', 'public.v_stock_ledger_balance', 'INSERT'),
  false,
  'authenticated 不能写账本视图'
);

select is(
  has_table_privilege('anon', 'public.v_reconciliation_issues', 'SELECT'),
  false,
  'anon 不能读对账视图'
);

select is(
  has_table_privilege('anon', 'public.v_document_ledger', 'SELECT'),
  false,
  'anon 不能读单据账本视图'
);

select is(
  has_table_privilege('anon', 'public.api_requests', 'SELECT')
    or has_table_privilege('authenticated', 'public.api_requests', 'SELECT'),
  false,
  'api_requests 对客户端不可读'
);

select is(
  has_table_privilege('anon', 'public.document_events', 'SELECT'),
  false,
  'anon 不能读审计事件表'
);

select * from finish();
rollback;
