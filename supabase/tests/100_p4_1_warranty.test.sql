-- ==============================================================================
-- 第四阶段 4.1：保修生命周期（A12）
--   - 有效状态口径（到期日含当天，Europe/Rome 业务日）
--   - 返修取消释放保修、计数不回退
--   - 返修交付恢复/过期处理
--   - 管理员作废 RPC、幂等、禁止返修
--   - 到期维护函数只处理 active
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(27);

insert into auth.users (id, email, raw_user_meta_data)
values
  ('cccccccc-1111-1111-1111-111111111111', 'p41-staff@example.test',
   '{"full_name":"P41 Staff","role":"technician"}'::jsonb),
  ('cccccccc-2222-2222-2222-222222222222', 'p41-admin@example.test',
   '{"full_name":"P41 Admin"}'::jsonb);

update public.profiles set role = 'admin'
where id = 'cccccccc-2222-2222-2222-222222222222';

insert into public.customers (id, full_name)
values ('c1000000-0000-0000-0000-000000000001', 'P41 客户');

insert into public.brands (id, name) values (910001, 'P41 品牌');
insert into public.models (id, brand_id, name) values (910001, 910001, 'P41 型号');

insert into public.inventory_components (id, name, sku, stock_quantity, cost_price, suggested_repair_price)
values ('f0000000-0000-0000-0000-000000000001', 'P41 配件', 'P41-PART', 10, 3, 20);

set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-1111-1111-1111-111111111111","role":"authenticated"}';

-- 业务日（Europe/Rome）：测试内自算，避免依赖仅内部可执行的 app_business_date()
select (now() at time zone 'Europe/Rome')::date as bd \gset

-- 1) 建单 → 完成 → 交付（生成保修）
select public.api_repair_create(
  '51000000-0000-0000-0000-000000000001'::uuid,
  jsonb_build_object(
    'customer_id', 'c1000000-0000-0000-0000-000000000001',
    'model_id', 910001,
    'problem_description', '屏幕',
    'total_price', 120,
    'deposit', 20,
    'warranty_duration_days', 90
  ),
  jsonb_build_array(jsonb_build_object(
    'component_id', 'f0000000-0000-0000-0000-000000000001',
    'quantity', 1,
    'unit_price', 20
  ))
) as o1 \gset

select public.api_repair_transition(
  '51000000-0000-0000-0000-000000000002'::uuid,
  (:'o1'::jsonb->'document'->>'id')::uuid, 0, 'repairing');

select public.api_repair_transition(
  '51000000-0000-0000-0000-000000000003'::uuid,
  (:'o1'::jsonb->'document'->>'id')::uuid, 1, 'completed');

select public.api_repair_transition(
  '51000000-0000-0000-0000-000000000004'::uuid,
  (:'o1'::jsonb->'document'->>'id')::uuid, 2, 'delivered');

select is(
  (select count(*)::int from public.warranties
    where repair_order_id = (:'o1'::jsonb->'document'->>'id')::uuid),
  1,
  '交付生成唯一保修'
);

select id as wid
from public.warranties
where repair_order_id = (:'o1'::jsonb->'document'->>'id')::uuid
\gset

-- 2) 有效状态口径
select is(
  public.app_warranty_effective_status('active', :'bd'::date),
  'active',
  '到期日当天仍在保（含结束日）'
);

select is(
  public.app_warranty_effective_status('active', :'bd'::date - 1),
  'expired',
  '业务日超过到期日即为过期'
);

select is(
  public.app_warranty_effective_status('claimed', :'bd'::date + 1),
  'claimed',
  '在修且未到期保持 claimed'
);

select is(
  public.app_warranty_effective_status('voided', :'bd'::date + 100),
  'voided',
  '作废优先于到期'
);

-- 3) 返修占用 → 取消 → 释放
select public.api_repair_create_return(
  '51000000-0000-0000-0000-000000000005'::uuid, :'wid'::uuid
) as r1 \gset

select is(
  (select status::text from public.warranties where id = :'wid'::uuid),
  'claimed',
  '返修建单占用保修'
);

select public.api_repair_transition(
  '51000000-0000-0000-0000-000000000006'::uuid,
  (:'r1'::jsonb->'document'->>'id')::uuid, 0, 'cancelled');

select is(
  (select status::text from public.warranties where id = :'wid'::uuid),
  'active',
  '取消返修释放保修为 active'
);

select is(
  (select claim_count from public.warranties where id = :'wid'::uuid),
  0,
  '取消返修不增加也不回退 claim_count'
);

select is(
  (select count(*)::int from public.document_events
    where entity = 'warranty' and entity_id = :'wid'::uuid and event = 'claim_release'),
  1,
  '释放写入审计事件'
);

-- 4) 释放后可再次返修，交付恢复并计数
select public.api_repair_create_return(
  '51000000-0000-0000-0000-000000000007'::uuid, :'wid'::uuid
) as r2 \gset

select public.api_repair_transition(
  '51000000-0000-0000-0000-000000000008'::uuid,
  (:'r2'::jsonb->'document'->>'id')::uuid, 0, 'repairing');

select public.api_repair_transition(
  '51000000-0000-0000-0000-000000000009'::uuid,
  (:'r2'::jsonb->'document'->>'id')::uuid, 1, 'completed');

select public.api_repair_transition(
  '51000000-0000-0000-0000-00000000000a'::uuid,
  (:'r2'::jsonb->'document'->>'id')::uuid, 2, 'delivered');

select is(
  (select status::text from public.warranties where id = :'wid'::uuid),
  'active',
  '返修交付恢复 active'
);

select is(
  (select claim_count from public.warranties where id = :'wid'::uuid),
  1,
  '返修交付 claim_count +1'
);

select is(
  (select claimed_at from public.warranties where id = :'wid'::uuid) is null,
  true,
  '交付后清除占用时间'
);

-- 5) 作废权限与校验
select throws_ok(
  format(
    $$ select public.api_warranty_void(
         '51000000-0000-0000-0000-00000000000b'::uuid, %L::uuid, '非管理员') $$,
    :'wid'
  ),
  'BS005',
  null,
  '非管理员不能作废保修'
);

set local request.jwt.claims = '{"sub":"cccccccc-2222-2222-2222-222222222222","role":"authenticated"}';

select throws_ok(
  format(
    $$ select public.api_warranty_void(
         '51000000-0000-0000-0000-00000000000c'::uuid, %L::uuid, '   ') $$,
    :'wid'
  ),
  'BS004',
  null,
  '作废必须填写原因'
);

select public.api_warranty_void(
  '51000000-0000-0000-0000-00000000000d'::uuid, :'wid'::uuid, '重复工单'
) as voided \gset

select is(
  (select status::text from public.warranties where id = :'wid'::uuid),
  'voided',
  '作废生效'
);

select is(
  (select void_reason from public.warranties where id = :'wid'::uuid),
  '重复工单',
  '记录作废原因'
);

select is(
  (select voided_at from public.warranties where id = :'wid'::uuid) is not null,
  true,
  '记录作废时间'
);

select is(
  public.api_warranty_void(
    '51000000-0000-0000-0000-00000000000d'::uuid, :'wid'::uuid, '重复工单'
  )->'document'->>'status',
  'voided',
  '同键重放返回首次结果'
);

select throws_ok(
  format(
    $$ select public.api_warranty_void(
         '51000000-0000-0000-0000-00000000000e'::uuid, %L::uuid, '再次作废') $$,
    :'wid'
  ),
  'BS002',
  null,
  '重复作废被拒绝'
);

select throws_ok(
  format(
    $$ select public.api_repair_create_return(
         '51000000-0000-0000-0000-00000000000f'::uuid, %L::uuid) $$,
    :'wid'
  ),
  'BS002',
  null,
  '作废保修不能发起返修'
);

-- 6) 有进行中返修时不能作废；过期后交付保持 expired
select public.api_repair_create(
  '51000000-0000-0000-0000-000000000010'::uuid,
  jsonb_build_object(
    'customer_id', 'c1000000-0000-0000-0000-000000000001',
    'model_id', 910001, 'problem_description', '电池', 'total_price', 60
  ),
  '[]'::jsonb
) as o2 \gset

select public.api_repair_transition(
  '51000000-0000-0000-0000-000000000011'::uuid,
  (:'o2'::jsonb->'document'->>'id')::uuid, 0, 'repairing');
select public.api_repair_transition(
  '51000000-0000-0000-0000-000000000012'::uuid,
  (:'o2'::jsonb->'document'->>'id')::uuid, 1, 'completed');
select public.api_repair_transition(
  '51000000-0000-0000-0000-000000000013'::uuid,
  (:'o2'::jsonb->'document'->>'id')::uuid, 2, 'delivered');

select id as wid2
from public.warranties
where repair_order_id = (:'o2'::jsonb->'document'->>'id')::uuid
\gset

select public.api_repair_create_return(
  '51000000-0000-0000-0000-000000000014'::uuid, :'wid2'::uuid
) as r3 \gset

select throws_ok(
  format(
    $$ select public.api_warranty_void(
         '51000000-0000-0000-0000-000000000015'::uuid, %L::uuid, '在修期间作废') $$,
    :'wid2'
  ),
  'BS002',
  null,
  '有进行中返修时不能作废'
);

-- 模拟返修期间过保：直接调整起始日与时长（end_date 为生成列）
reset role;
update public.warranties
set start_date = :'bd'::date - 100,
    duration_days = 90
where id = :'wid2'::uuid;

select is(
  (select end_date < :'bd'::date from public.warranties where id = :'wid2'::uuid),
  true,
  '人工构造已过保返修（end_date 早于业务日）'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-2222-2222-2222-222222222222","role":"authenticated"}';

select public.api_repair_transition(
  '51000000-0000-0000-0000-000000000016'::uuid,
  (:'r3'::jsonb->'document'->>'id')::uuid, 0, 'repairing');
select public.api_repair_transition(
  '51000000-0000-0000-0000-000000000017'::uuid,
  (:'r3'::jsonb->'document'->>'id')::uuid, 1, 'completed');
select public.api_repair_transition(
  '51000000-0000-0000-0000-000000000018'::uuid,
  (:'r3'::jsonb->'document'->>'id')::uuid, 2, 'delivered');

select is(
  (select status::text from public.warranties where id = :'wid2'::uuid),
  'expired',
  '过保后交付不把保修改回 active'
);

select is(
  (select claim_count from public.warranties where id = :'wid2'::uuid),
  1,
  '过保交付仍记录返修次数'
);

select throws_ok(
  format(
    $$ select public.api_repair_create_return(
         '51000000-0000-0000-0000-000000000019'::uuid, %L::uuid) $$,
    :'wid2'
  ),
  'BS002',
  null,
  '过期保修不能发起返修'
);

-- 7) 到期维护函数只处理 active
reset role;
insert into public.warranties (customer_id, start_date, duration_days, status)
values ('c1000000-0000-0000-0000-000000000001', :'bd'::date - 100, 90, 'active')
returning id \gset w_exp_

insert into public.warranties (customer_id, start_date, duration_days, status)
values ('c1000000-0000-0000-0000-000000000001', :'bd'::date - 100, 90, 'claimed')
returning id \gset w_clm_

select public.check_and_expire_warranties();

select is(
  (select status::text from public.warranties where id = :'w_exp_id'::uuid),
  'expired',
  '到期维护只标记 active'
);

select is(
  (select status::text from public.warranties where id = :'w_clm_id'::uuid),
  'claimed',
  '到期维护不改写在修（claimed）保修'
);

select * from finish();
rollback;
