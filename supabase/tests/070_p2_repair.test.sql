-- ==============================================================================
-- P2：维修保存/完成/交付/返回/冲销/状态机/版本
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(16);

insert into auth.users (id, email, raw_user_meta_data)
values
  ('dddddddd-1111-1111-1111-111111111111', 'p2-staff@example.test', '{"full_name":"P2 Staff","role":"technician"}'::jsonb),
  ('dddddddd-2222-2222-2222-222222222222', 'p2-admin@example.test', '{"full_name":"P2 Admin"}'::jsonb);

update public.profiles set role = 'admin'
where id = 'dddddddd-2222-2222-2222-222222222222';

insert into public.customers (id, full_name)
values ('d0000000-0000-0000-0000-000000000001', 'P2 客户');

insert into public.brands (id, name) values (900001, 'P2 品牌');
insert into public.models (id, brand_id, name) values (900001, 900001, 'P2 型号');

insert into public.inventory_components (id, name, sku, stock_quantity, cost_price, suggested_repair_price)
values ('e0000000-0000-0000-0000-000000000001', 'P2 配件', 'P2-PART', 10, 5, 40);

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-1111-1111-1111-111111111111","role":"authenticated"}';

-- 1) 创建：手动总价不被配件小计覆盖
select public.api_repair_create(
  '40000000-0000-0000-0000-000000000001'::uuid,
  jsonb_build_object(
    'customer_id', 'd0000000-0000-0000-0000-000000000001',
    'model_id', 900001,
    'problem_description', '屏幕',
    'total_price', 500,
    'deposit', 100
  ),
  jsonb_build_array(jsonb_build_object(
    'component_id', 'e0000000-0000-0000-0000-000000000001',
    'quantity', 1, 'unit_price', 40
  ))
) as created \gset

select is(
  (:'created'::jsonb->'document'->>'id') is not null
  and (select total_price from public.repair_orders where readable_id = :'created'::jsonb->'document'->>'readable_id') = 500,
  true,
  '创建成功且保留手工总价'
);

select is(
  (select parts_subtotal from public.repair_orders where readable_id = :'created'::jsonb->'document'->>'readable_id'),
  40.00,
  '保存配件小计快照'
);

-- 2) 修改配件并完成：按最终明细扣件
select public.api_repair_save(
  '40000000-0000-0000-0000-000000000002'::uuid,
  (:'created'::jsonb->'document'->>'id')::uuid,
  0,
  jsonb_build_object('total_price', 500, 'deposit', 100),
  jsonb_build_array(jsonb_build_object(
    'component_id', 'e0000000-0000-0000-0000-000000000001',
    'quantity', 2, 'unit_price', 40
  )),
  'completed'
) as completed \gset

select is(
  (:'completed'::jsonb->'document'->>'status'),
  'completed',
  '保存并完成在同一事务内生效'
);

select is(
  (select stock_quantity from public.inventory_components
    where id = 'e0000000-0000-0000-0000-000000000001'),
  8,
  '按最终配件数量扣件'
);

-- 3) 同键重放：不重复扣件
select public.api_repair_save(
  '40000000-0000-0000-0000-000000000002'::uuid,
  (:'created'::jsonb->'document'->>'id')::uuid,
  0,
  jsonb_build_object('total_price', 500, 'deposit', 100),
  jsonb_build_array(jsonb_build_object(
    'component_id', 'e0000000-0000-0000-0000-000000000001',
    'quantity', 2, 'unit_price', 40
  )),
  'completed'
) as replay \gset

select is(
  (:'replay'::jsonb->'document'->>'id'),
  (:'completed'::jsonb->'document'->>'id'),
  '同键重放返回同一单据'
);

select is(
  (select count(*)::int from public.stock_entries
    where source_id = (:'created'::jsonb->'document'->>'id')::uuid
      and source_kind = 'repair_completion'),
  1,
  '重放不重复生成完成流水'
);

-- 4) 过期版本被拒绝
select throws_ok(
  format(
    $$ select public.api_repair_save(
         '40000000-0000-0000-0000-000000000003'::uuid,
         %L::uuid, 0, '{"total_price": 500}'::jsonb, null::jsonb, null) $$,
    :'created'::jsonb->'document'->>'id'
  ),
  'BS001',
  null,
  '过期版本被拒绝'
);

-- 5) 交付：保修 + 收入一次
select public.api_repair_transition(
  '40000000-0000-0000-0000-000000000004'::uuid,
  (:'created'::jsonb->'document'->>'id')::uuid,
  1,
  'delivered'
) as delivered \gset

select is(
  (select status::text from public.repair_orders
    where id = (:'created'::jsonb->'document'->>'id')::uuid),
  'delivered',
  '交付成功'
);

select is(
  (select count(*)::int from public.transactions
    where repair_order_id = (:'created'::jsonb->'document'->>'id')::uuid),
  1,
  '交付只记一笔收入'
);

select is(
  (select amount from public.transactions
    where repair_order_id = (:'created'::jsonb->'document'->>'id')::uuid),
  500.00,
  '收入金额为总价'
);

-- 6) 重复交付同键不重复记账
select public.api_repair_transition(
  '40000000-0000-0000-0000-000000000004'::uuid,
  (:'created'::jsonb->'document'->>'id')::uuid,
  1,
  'delivered'
) as delivered_replay \gset

select is(
  (select count(*)::int from public.transactions
    where repair_order_id = (:'created'::jsonb->'document'->>'id')::uuid),
  1,
  '重复交付不重复记账'
);

-- 7) 非法迁移：approved -> delivered
select public.api_repair_create(
  '40000000-0000-0000-0000-000000000005'::uuid,
  jsonb_build_object(
    'customer_id', 'd0000000-0000-0000-0000-000000000001',
    'model_id', 900001, 'problem_description', '电池', 'total_price', 50
  ),
  '[]'::jsonb
) as second \gset

select throws_ok(
  format(
    $$ select public.api_repair_transition(
         '40000000-0000-0000-0000-000000000006'::uuid,
         %L::uuid, 0, 'delivered') $$,
    :'second'::jsonb->'document'->>'id'
  ),
  'BS002',
  null,
  '非法状态迁移被拒绝'
);

-- 8) 完成后取消需管理员冲销，并恢复库存
select public.api_repair_save(
  '40000000-0000-0000-0000-000000000007'::uuid,
  (:'second'::jsonb->'document'->>'id')::uuid,
  0,
  '{"total_price": 50}'::jsonb,
  '[]'::jsonb,
  'completed'
) as second_done \gset

reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-2222-2222-2222-222222222222","role":"authenticated"}';

-- 先以管理员身份创建一单带配件的工单并完成，再冲销
select public.api_repair_create(
  '40000000-0000-0000-0000-000000000008'::uuid,
  jsonb_build_object(
    'customer_id', 'd0000000-0000-0000-0000-000000000001',
    'model_id', 900001, 'problem_description', '冲销测试', 'total_price', 80
  ),
  jsonb_build_array(jsonb_build_object(
    'component_id', 'e0000000-0000-0000-0000-000000000001',
    'quantity', 1, 'unit_price', 40
  ))
) as third \gset

select public.api_repair_save(
  '40000000-0000-0000-0000-000000000009'::uuid,
  (:'third'::jsonb->'document'->>'id')::uuid,
  0,
  '{"total_price": 80}'::jsonb,
  null::jsonb,
  'completed'
) as third_done \gset

select public.api_document_void(
  '40000000-0000-0000-0000-000000000010'::uuid,
  'repair_order',
  (:'third'::jsonb->'document'->>'id')::uuid,
  '测试冲销'
) as voided \gset

select is(
  (select stock_quantity from public.inventory_components
    where id = 'e0000000-0000-0000-0000-000000000001'),
  8,
  '冲销恢复被扣减的库存'
);

select is(
  (select count(*)::int from public.stock_entries
    where source_id = (:'third'::jsonb->'document'->>'id')::uuid
      and source_kind = 'repair_completion_reversal'),
  1,
  '冲销生成反向流水'
);

-- 9) 返修占用保修
select public.api_repair_create_return(
  '40000000-0000-0000-0000-000000000011'::uuid,
  (select id from public.warranties
    where repair_order_id = (:'created'::jsonb->'document'->>'id')::uuid)
) as return_order \gset

select is(
  (select status::text from public.warranties
    where repair_order_id = (:'created'::jsonb->'document'->>'id')::uuid),
  'claimed',
  '返修建单占用保修'
);

select throws_ok(
  format(
    $$ select public.api_repair_create_return(
         '40000000-0000-0000-0000-000000000012'::uuid, %L::uuid) $$,
    (select id from public.warranties
      where repair_order_id = (:'created'::jsonb->'document'->>'id')::uuid)
  ),
  'BS002',
  null,
  '同一保修不能同时创建第二个返修'
);

select * from finish();
rollback;
