-- ==============================================================================
-- 第四阶段 4.4 · 员工、合作商与权限（A09 / A10 / A24 / A28）
--
-- 已确认规则（本轮用户确认）：
--   1. MFA 仍只做浏览器端一致性；服务端不强制 AAL2（依赖部署策略）。
--   2. 合作商：机型/品牌只读；配件仅通过 partner_inventory_view（无成本、无精确库存）。
--   3. 财务对前台/技师只读；手工收支、冲销、盘亏、作废、改价仅管理员。
--
-- 本迁移只收紧权限与补齐最小可见范围，不改变业务数据。
-- ==============================================================================

-- 1) 合作商：机型/品牌只读（报价依赖）
drop policy if exists "Partner read models" on public.models;
drop policy if exists "Partner read models" on public.models;
create policy "Partner read models" on public.models
for select using (public.get_my_role() = 'partner');

-- 2) 合作商配件：唯一入口是 partner_inventory_view
--    视图改为 owner 权限（definer），只暴露报价需要的字段，并补 model_id/brand_id 供筛选。
drop view if exists public.partner_inventory_view;
create view public.partner_inventory_view as
select
  c.id as component_id,
  c.name as component_name,
  c.quality,
  (c.stock_quantity > 0) as in_stock,
  c.partner_repair_price as price,
  b.name as brand_name,
  m.name as model_name,
  m.id as model_id,
  b.id as brand_id
from public.inventory_components c
left join public.component_compatibility cc on c.id = cc.component_id
left join public.models m on cc.model_id = m.id
left join public.brands b on m.brand_id = b.id;

comment on view public.partner_inventory_view is
  '合作商报价视图：仅名称/质量/是否有货/伙伴价/品牌机型；不含成本与精确库存';

revoke all on public.partner_inventory_view from public, anon;
grant select on public.partner_inventory_view to authenticated;

-- 合作商不再直接读配件/兼容/分类表（避免成本与精确库存泄露）
drop policy if exists "Partner read inventory" on public.inventory_components;
drop policy if exists "Partner read compatibility" on public.component_compatibility;
drop policy if exists "Partner read category" on public.categories;

-- 3) 档案最小可见：合作商只能读自己；员工/管理员保持原有策略（A01 提案另议）
drop policy if exists "Staff read profiles" on public.profiles;
drop policy if exists "Staff read profiles" on public.profiles;
create policy "Staff read profiles" on public.profiles
for select using (public.get_my_role() in ('technician', 'front_desk'));

drop policy if exists "Users read own profile" on public.profiles;
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile" on public.profiles
for select using (id = auth.uid());

-- 4) 财务对前台/技师只读（写入已由 P4 撤销表级权限，只保留 RPC）
drop policy if exists "Staff manage transactions" on public.transactions;
drop policy if exists "Staff read transactions" on public.transactions;
create policy "Staff read transactions" on public.transactions
for select using (public.get_my_role() in ('technician', 'front_desk'));

-- 5) 客户档案：员工可读写但不可删除（历史追溯）
drop policy if exists "Staff manage customers" on public.customers;
drop policy if exists "Staff read customers" on public.customers;
drop policy if exists "Staff insert customers" on public.customers;
drop policy if exists "Staff update customers" on public.customers;

drop policy if exists "Staff read customers" on public.customers;
create policy "Staff read customers" on public.customers
for select using (public.get_my_role() in ('technician', 'front_desk'));
drop policy if exists "Staff insert customers" on public.customers;
create policy "Staff insert customers" on public.customers
for insert with check (public.get_my_role() in ('technician', 'front_desk'));
drop policy if exists "Staff update customers" on public.customers;
create policy "Staff update customers" on public.customers
for update using (public.get_my_role() in ('technician', 'front_desk'))
with check (public.get_my_role() in ('technician', 'front_desk'));

-- 6) 改价仅管理员：库存主数据价格列变更守卫
--    采购收货/盘点入库由受控内部函数写成本，用会话标记放行。
create or replace function public.app_guard_price_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if current_setting('app.price_posting', true) = 'on' then
    return NEW;
  end if;
  -- 可信后端（迁移/运维/service_role）没有 JWT 身份，不做限制
  if auth.uid() is null then
    return NEW;
  end if;
  if public.get_my_role() = 'admin' then
    return NEW;
  end if;

  raise exception 'price change requires admin' using errcode = 'BS005';
end;
$fn$;

drop trigger if exists trg_guard_component_price on public.inventory_components;
create trigger trg_guard_component_price
before update of cost_price, suggested_repair_price, partner_repair_price
on public.inventory_components
for each row
when (
  new.cost_price is distinct from old.cost_price
  or new.suggested_repair_price is distinct from old.suggested_repair_price
  or new.partner_repair_price is distinct from old.partner_repair_price
)
execute function public.app_guard_price_change();

drop trigger if exists trg_guard_item_price on public.inventory_items;
create trigger trg_guard_item_price
before update of cost_price, retail_price
on public.inventory_items
for each row
when (
  new.cost_price is distinct from old.cost_price
  or new.retail_price is distinct from old.retail_price
)
execute function public.app_guard_price_change();

-- 7) 采购/盘点入库更新成本时放行（内部函数内部设置标记，语句结束即复位）
create or replace function public.update_inventory_from_entry_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_apply boolean;
begin
  select apply_to_stock into v_apply
  from public.stock_entries where id = NEW.entry_id;

  if coalesce(v_apply, true) is false then
    return NEW;
  end if;

  -- 会话标记仅用于 P3 的“结存只能由流水修改”守卫；权限收紧仍是主要保护。
  perform set_config('app.stock_posting', 'on', true);
  -- 入库成本由流水驱动，属于受控内部写入（非人工改价）
  perform set_config('app.price_posting', 'on', true);

  if NEW.component_id is not null then
    update public.inventory_components
    set
      stock_quantity = coalesce(stock_quantity, 0) + NEW.quantity,
      cost_price = case when NEW.cost_price > 0 then NEW.cost_price else cost_price end
    where id = NEW.component_id;
  end if;

  if NEW.item_id is not null then
    update public.inventory_items
    set
      stock_quantity = coalesce(stock_quantity, 0) + NEW.quantity,
      cost_price = case when NEW.cost_price > 0 then NEW.cost_price else cost_price end
    where id = NEW.item_id;
  end if;

  -- 立即复位，避免后续语句在同一事务中沿用标记绕过守卫
  perform set_config('app.price_posting', 'off', true);
  perform set_config('app.stock_posting', 'off', true);
  return NEW;
end;
$fn$;

-- 8) 内部函数收口（安全审查发现）
--    P1–P3 新增的 app_* 内部函数默认带 PUBLIC EXECUTE，
--    客户端可直接 RPC 调用（例如 app_repair_apply_effects 可跳过状态机/版本校验）。
--    除“供 security_invoker 视图调用的纯函数”外，一律只保留 postgres/service_role。
do $app_privileges$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'app\_%'
      and p.proname not in (
        -- 纯函数：被 security_invoker 视图按调用者权限执行，必须保留 authenticated
        'app_finance_category_key',
        'app_warranty_effective_status'
      )
  loop
    execute format(
      'revoke all on function %s from public, anon, authenticated', r.signature);
    execute format(
      'grant execute on function %s to postgres, service_role', r.signature);
  end loop;
end;
$app_privileges$;

-- 内部函数的 search_path 统一固定（纯函数同样适用）
alter function public.app_business_date() set search_path = '';
alter function public.app_repair_transition_allowed(text, text) set search_path = '';
alter function public.app_finance_category_key(text) set search_path = '';
alter function public.get_my_role() set search_path = '';

-- anon 不需要任何报表/业务视图（RLS 已过滤，此处为纵深防御）
do $anon_views$
declare
  v text;
begin
  foreach v in array array[
    'partner_inventory_view',
    'v_warranty_claim_chain',
    'v_finance_ledger',
    'v_repair_bookings',
    'v_finance_monthly',
    'v_finance_yearly',
    'v_repair_monthly_bookings',
    'v_repair_yearly_bookings',
    'v_business_overview',
    'v_repair_order_margins',
    'v_retail_order_margins',
    'v_stock_ledger_balance',
    'v_document_ledger',
    'v_document_income',
    'v_reconciliation_issues',
    'dashboard_monthly_stats',
    'dashboard_yearly_stats',
    'dashboard_inventory_summary',
    'dashboard_status_stats',
    'dashboard_top_models',
    'dashboard_fault_stats',
    'dashboard_financial_summary',
    'dashboard_category_stats'
  ]
  loop
    if exists (
      select 1 from information_schema.views
      where table_schema = 'public' and table_name = v
    ) then
      execute format('revoke all on public.%I from anon', v);
    end if;
  end loop;
end;
$anon_views$;

-- 8) 手工收支仅管理员（记账属于敏感动作）
create or replace function public.api_transaction_create(
  p_request_key uuid,
  p_type public.transaction_type,
  p_category text,
  p_amount numeric,
  p_payment_method public.payment_method,
  p_description text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_replay jsonb;
  v_id uuid;
  v_response jsonb;
begin
  perform public.app_assert_role(array['admin']);

  v_replay := public.app_request_begin(
    p_request_key, 'transaction_create',
    jsonb_build_object('type', p_type, 'category', p_category, 'amount', p_amount,
                       'payment_method', p_payment_method, 'description', p_description)
  );
  if v_replay is not null then
    return v_replay;
  end if;

  if p_amount is null or p_amount <= 0 or coalesce(p_category, '') = '' then
    raise exception 'invalid transaction' using errcode = 'BS004';
  end if;

  perform set_config('app.rpc_managed', 'on', true);

  v_id := public.app_finance_post(
    'manual', null, 'manual:' || p_request_key, p_amount, p_type,
    p_category, p_payment_method, null, null, v_actor, p_description
  );

  perform public.app_event(
    'transaction', v_id, 'manual', null, null, v_actor, p_request_key,
    jsonb_build_object('type', p_type, 'amount', p_amount)
  );

  v_response := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'document', jsonb_build_object('id', v_id)
  );

  perform public.app_request_finish(p_request_key, v_response);
  return v_response;
end;
$fn$;

revoke all on function public.api_transaction_create(uuid, public.transaction_type, text, numeric, public.payment_method, text)
  from public, anon;
grant execute on function public.api_transaction_create(uuid, public.transaction_type, text, numeric, public.payment_method, text)
  to authenticated, service_role;
