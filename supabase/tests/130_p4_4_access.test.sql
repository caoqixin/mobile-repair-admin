-- ==============================================================================
-- 第四阶段 4.4：权限收紧（A09/A10/A24/A28）
--   - 合作商：机型/品牌只读、配件仅伙伴视图、财务/客户/员工不可见
--   - 财务只读给员工；手工收支、改价仅管理员
--   - 入库成本更新不被改价守卫阻塞
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(23);

insert into auth.users (id, email, raw_user_meta_data)
values
  ('99999999-1111-1111-1111-111111111111', 'p44-partner@example.test',
   '{"full_name":"P44 Partner","role":"partner"}'::jsonb),
  ('99999999-2222-2222-2222-222222222222', 'p44-staff@example.test',
   '{"full_name":"P44 Staff","role":"technician"}'::jsonb),
  ('99999999-3333-3333-3333-333333333333', 'p44-admin@example.test',
   '{"full_name":"P44 Admin"}'::jsonb);

update public.profiles set role = 'admin'
where id = '99999999-3333-3333-3333-333333333333';
update public.profiles set role = 'partner'
where id = '99999999-1111-1111-1111-111111111111';

insert into public.brands (id, name) values (940001, 'P44 品牌');
insert into public.models (id, brand_id, name) values (940001, 940001, 'P44 型号');

insert into public.inventory_components
  (id, name, sku, stock_quantity, cost_price, suggested_repair_price, partner_repair_price)
values
  ('94000000-0000-0000-0000-000000000001', 'P44 配件', 'P44-PART', 5, 40, 90, 70);

insert into public.component_compatibility (component_id, model_id)
values ('94000000-0000-0000-0000-000000000001', 940001);

insert into public.inventory_items
  (id, name, sku, stock_quantity, cost_price, retail_price)
values ('94000000-0000-0000-0000-000000000002', 'P44 商品', 'P44-ITEM', 5, 10, 25);

insert into public.customers (id, full_name)
values ('94000000-0000-0000-0000-000000000003', 'P44 客户');

-- 流水（供员工只读校验）
insert into public.transactions (type, category, category_key, amount)
values ('income', 'repair_service', 'repair_service', 10);

-- ---------------------------------------------------------------------------
-- 合作商
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"99999999-1111-1111-1111-111111111111","role":"authenticated"}';

select is(
  (select count(*)::int from public.models where id = 940001),
  1,
  '合作商可以读取机型'
);

select is(
  (select count(*)::int from public.brands where id = 940001),
  1,
  '合作商可以读取品牌'
);

select is(
  (select count(*)::int from public.inventory_components),
  0,
  '合作商不能直接读配件表（避免成本与精确库存泄露）'
);

select is(
  (select count(*)::int from public.partner_inventory_view
    where component_id = '94000000-0000-0000-0000-000000000001'),
  1,
  '合作商可以通过伙伴视图看到报价'
);

select is(
  (select price from public.partner_inventory_view
    where component_id = '94000000-0000-0000-0000-000000000001'),
  70.00,
  '伙伴视图只给伙伴价'
);

select is(
  (select count(*)::int from information_schema.columns
    where table_name = 'partner_inventory_view'
      and column_name in ('cost_price', 'stock_quantity', 'suggested_repair_price')),
  0,
  '伙伴视图不包含成本与精确库存列'
);

select is(
  (select count(*)::int from public.transactions),
  0,
  '合作商看不到财务流水'
);

select is(
  (select count(*)::int from public.customers),
  0,
  '合作商看不到客户档案'
);

select is(
  (select count(*)::int from public.profiles),
  1,
  '合作商只能读自己的档案'
);

-- ---------------------------------------------------------------------------
-- 员工：财务只读、不可改价、不可手工记账
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"99999999-2222-2222-2222-222222222222","role":"authenticated"}';

select is(
  (select count(*)::int from public.transactions) >= 1,
  true,
  '员工可以只读财务流水'
);

select throws_ok(
  $$ select public.api_transaction_create(
       '93000000-0000-0000-0000-000000000001'::uuid,
       'income', 'rent', 10, 'cash', '员工记账') $$,
  'BS005',
  null,
  '员工不能新增手工收支'
);

select throws_ok(
  $$ update public.inventory_items
     set retail_price = 99
     where id = '94000000-0000-0000-0000-000000000002' $$,
  'BS005',
  null,
  '员工不能修改零售价'
);

select throws_ok(
  $$ update public.inventory_components
     set suggested_repair_price = 120
     where id = '94000000-0000-0000-0000-000000000001' $$,
  'BS005',
  null,
  '员工不能修改维修报价'
);

select lives_ok(
  $$ update public.inventory_components
     set name = 'P44 配件（改名）'
     where id = '94000000-0000-0000-0000-000000000001' $$,
  '员工仍可以修改非价格字段'
);

select is(
  (select count(*)::int from public.customers where id = '94000000-0000-0000-0000-000000000003'),
  1,
  '员工可以读取客户档案'
);

-- ---------------------------------------------------------------------------
-- 管理员：可改价、可记账
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"99999999-3333-3333-3333-333333333333","role":"authenticated"}';

select lives_ok(
  $$ update public.inventory_items
     set retail_price = 30
     where id = '94000000-0000-0000-0000-000000000002' $$,
  '管理员可以修改零售价'
);

select lives_ok(
  $$ select public.api_transaction_create(
       '93000000-0000-0000-0000-000000000002'::uuid,
       'expense', 'utilities', 20, 'cash', '管理员记账') $$,
  '管理员可以新增手工收支'
);

-- ---------------------------------------------------------------------------
-- 入库成本更新不被改价守卫阻塞（内部受控写入）
-- ---------------------------------------------------------------------------
reset role;
set local request.jwt.claims = '{"sub":"99999999-2222-2222-2222-222222222222","role":"authenticated"}';

select lives_ok(
  $$ with e as (
       insert into public.stock_entries (reference_number, type, source_kind, event_key)
       values ('PO-P44', 'purchase', 'purchase_receipt', 'p44:purchase:test')
       returning id
     )
     insert into public.stock_entry_items (entry_id, component_id, quantity, cost_price)
     select e.id, '94000000-0000-0000-0000-000000000001', 2, 45 from e $$,
  '员工身份下收货入库不受改价守卫影响'
);

select is(
  (select cost_price from public.inventory_components
    where id = '94000000-0000-0000-0000-000000000001'),
  45.00,
  '入库成本按流水更新'
);

-- ---------------------------------------------------------------------------
-- 内部函数收口（安全审查修复）
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"99999999-2222-2222-2222-222222222222","role":"authenticated"}';

select is(
  (select count(*)::int
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'app\_%'
      and p.proname not in ('app_finance_category_key', 'app_warranty_effective_status')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  0,
  '内部函数不对客户端开放（仅保留视图所需纯函数）'
);

select throws_ok(
  format(
    $$ select public.app_repair_apply_effects(%L::uuid, 'delivered', %L::uuid, null) $$,
    '94000000-0000-0000-0000-000000000003',
    '99999999-2222-2222-2222-222222222222'
  ),
  '42501',
  null,
  '客户端不能直接调用内部副作用函数（绕过状态机/版本校验）'
);

select is(
  (select count(*)::int
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'app\_%'
      and coalesce(array_to_string(p.proconfig, ','), '') not like '%search_path=%'),
  0,
  '所有 app_* 函数固定 search_path'
);

select is(
  has_table_privilege('anon', 'public.partner_inventory_view', 'SELECT')
  or has_table_privilege('anon', 'public.v_business_overview', 'SELECT')
  or has_table_privilege('anon', 'public.dashboard_monthly_stats', 'SELECT'),
  false,
  'anon 不能读取业务/报表视图（纵深防御）'
);

select * from finish();
rollback;
