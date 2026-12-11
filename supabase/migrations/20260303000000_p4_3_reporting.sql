-- ==============================================================================
-- 第四阶段 4.3 · 财务与经营统计（A16）
--
-- 已确认口径（本轮用户确认）：
--   收入 = 已确认财务流水（交付维修收入 + 零售收入 + 手工收入），按 Europe/Rome 业务日；
--   “待取机订单额”“库存估值”作为独立指标，不混入收入。
--
-- 其他统一规则：
--   - 维修开单数/交付数/取消数按开单日期归属（订单完成情况），收入按确认日期；
--   - 财务分类使用稳定键 category_key，界面通过 i18n 显示中/意文案；
--   - 历史成本快照缺失时毛利为 NULL 并标记 unknown，不用当前采购价伪造；
--   - 冲销以反向流水（contra entry）表达，汇总自然抵消，不改原记录。
-- ==============================================================================

-- 1) 稳定财务分类键 + 零售成本快照（加法、可空）
alter table public.transactions add column if not exists category_key text;
alter table public.sales_order_items add column if not exists cost_price numeric(10, 2);

comment on column public.transactions.category_key is
  '稳定财务分类键：repair_service/retail_sales/rent/salary/utilities/purchase/refund/other';
comment on column public.sales_order_items.cost_price is
  '销售时的商品成本快照；历史行为 NULL 表示无法追溯成本';

-- 2) 分类键映射（历史文本 → 稳定键；键原样返回）
create or replace function public.app_finance_category_key(p_category text)
returns text
language sql
immutable
as $$
  select case
    when p_category is null or btrim(p_category) = '' then 'other'
    when p_category in (
      'repair_service', 'retail_sales', 'rent', 'salary',
      'utilities', 'purchase', 'refund', 'other'
    ) then p_category
    when p_category in ('Repair Service') then 'repair_service'
    when p_category in ('Retail Sales') then 'retail_sales'
    -- 简体中文历史文本
    when p_category in ('房租', '租金') then 'rent'
    when p_category in ('工资', '员工工资', '薪水') then 'salary'
    when p_category in ('水电', '水电费', '水电网费') then 'utilities'
    when p_category in ('采购', '进货') then 'purchase'
    when p_category = '退款' then 'refund'
    when p_category in ('其他', '其它') then 'other'
    -- 意大利语历史文本
    when p_category = 'Affitto' then 'rent'
    when p_category in ('Stipendio', 'Stipendi') then 'salary'
    when p_category like 'Bollette%' then 'utilities'
    when p_category in ('Acquisto Merce', 'Acquisti') then 'purchase'
    when p_category = 'Rimborso' then 'refund'
    when p_category = 'Altro' then 'other'
    else 'other'
  end
$$;

grant execute on function public.app_finance_category_key(text) to authenticated, service_role;

-- 回填只写新列，不改业务字段，可重复执行
update public.transactions
set category_key = public.app_finance_category_key(category)
where category_key is null;

-- 3) 财务过账：同时写稳定键（保持函数签名不变，旧调用方无需改）
create or replace function public.app_finance_post(
  p_source_kind text,
  p_source_id uuid,
  p_event_key text,
  p_amount numeric,
  p_type public.transaction_type,
  p_category text,
  p_payment_method public.payment_method,
  p_repair_order_id uuid,
  p_sales_order_id uuid,
  p_actor uuid,
  p_description text default null,
  p_reversal_of uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_id uuid;
begin
  if p_event_key is null or p_event_key = '' then
    raise exception 'missing event key' using errcode = 'BS004';
  end if;
  if p_amount is null or p_amount < 0 then
    raise exception 'invalid amount' using errcode = 'BS004';
  end if;

  perform pg_advisory_xact_lock(hashtext('finance:' || p_event_key));

  select id into v_id from public.transactions where event_key = p_event_key;
  if found then
    return v_id;
  end if;

  insert into public.transactions
    (type, category, category_key, amount, description, payment_method,
     repair_order_id, sales_order_id, created_by,
     source_kind, source_id, event_key, reversal_of)
  values
    (p_type, p_category, public.app_finance_category_key(p_category),
     p_amount, p_description, p_payment_method,
     p_repair_order_id, p_sales_order_id, p_actor,
     p_source_kind, p_source_id, p_event_key, p_reversal_of)
  returning id into v_id;

  return v_id;
end;
$fn$;

revoke all on function public.app_finance_post(text, uuid, text, numeric, public.transaction_type, text, public.payment_method, uuid, uuid, uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.app_finance_post(text, uuid, text, numeric, public.transaction_type, text, public.payment_method, uuid, uuid, uuid, text, uuid)
  to postgres, service_role;

-- 4) 零售成本快照触发器（RPC 与旧路径共用）
create or replace function public.app_sales_item_cost_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if NEW.cost_price is null and NEW.item_id is not null then
    select cost_price into NEW.cost_price
    from public.inventory_items
    where id = NEW.item_id;
  end if;
  return NEW;
end;
$fn$;

drop trigger if exists trg_sales_item_cost_snapshot on public.sales_order_items;
create trigger trg_sales_item_cost_snapshot
before insert or update of item_id on public.sales_order_items
for each row execute function public.app_sales_item_cost_snapshot();

-- 5) 统一业务日视图与统计基座
create or replace view public.v_finance_ledger
with (security_invoker = on) as
select
  t.id,
  t.type,
  coalesce(t.category_key, public.app_finance_category_key(t.category)) as category_key,
  t.category as legacy_category,
  t.amount,
  t.payment_method,
  t.source_kind,
  t.source_id,
  t.event_key,
  t.reversal_of,
  (t.created_at at time zone 'Europe/Rome')::date as business_date,
  t.created_at,
  t.repair_order_id,
  t.sales_order_id,
  t.created_by,
  (t.reversal_of is not null) as is_reversal
from public.transactions t;

create or replace view public.v_repair_bookings
with (security_invoker = on) as
select
  ro.id,
  ro.readable_id,
  ro.status,
  ro.total_price,
  ro.warranty_id is not null as is_warranty_return,
  (ro.created_at at time zone 'Europe/Rome')::date as business_date,
  date_trunc('month', (ro.created_at at time zone 'Europe/Rome')::date)::date as month_start,
  date_trunc('year', (ro.created_at at time zone 'Europe/Rome')::date)::date as year_start,
  (ro.delivered_at at time zone 'Europe/Rome')::date as delivered_date,
  (ro.completed_at at time zone 'Europe/Rome')::date as completed_date
from public.repair_orders ro;

create or replace view public.v_finance_monthly
with (security_invoker = on) as
select
  date_trunc('month', business_date)::date as month_start,
  sum(case when type = 'income' then amount else 0 end) as income,
  sum(case when type = 'expense' then amount else 0 end) as expense,
  sum(case when type = 'income' and source_kind = 'repair_income' then amount else 0 end) as repair_income,
  sum(case when type = 'income' and source_kind = 'sales_income' then amount else 0 end) as retail_income,
  sum(case when type = 'income' and coalesce(source_kind, 'manual') = 'manual' then amount else 0 end) as manual_income
from public.v_finance_ledger
group by 1;

create or replace view public.v_finance_yearly
with (security_invoker = on) as
select
  date_trunc('year', business_date)::date as year_start,
  sum(case when type = 'income' then amount else 0 end) as income,
  sum(case when type = 'expense' then amount else 0 end) as expense,
  sum(case when type = 'income' and source_kind = 'repair_income' then amount else 0 end) as repair_income,
  sum(case when type = 'income' and source_kind = 'sales_income' then amount else 0 end) as retail_income,
  sum(case when type = 'income' and coalesce(source_kind, 'manual') = 'manual' then amount else 0 end) as manual_income
from public.v_finance_ledger
group by 1;

create or replace view public.v_repair_monthly_bookings
with (security_invoker = on) as
select
  month_start,
  count(*) filter (where status <> 'cancelled') as repair_count,
  count(*) filter (where status = 'cancelled') as cancelled_count,
  count(*) filter (where status = 'delivered') as delivered_count,
  count(*) filter (where status = 'completed') as pending_pickup_count
from public.v_repair_bookings
group by 1;

create or replace view public.v_repair_yearly_bookings
with (security_invoker = on) as
select
  year_start,
  count(*) filter (where status <> 'cancelled') as repair_count,
  count(*) filter (where status = 'cancelled') as cancelled_count,
  count(*) filter (where status = 'delivered') as delivered_count
from public.v_repair_bookings
group by 1;

-- 6) Dashboard 月/年：收入按流水日期，订单量按开单日期（列顺序与原视图一致）
create or replace view public.dashboard_monthly_stats
with (security_invoker = on) as
select
  to_char(coalesce(f.month_start, b.month_start), 'YYYY-MM') as month_str,
  extract(year from coalesce(f.month_start, b.month_start))::int as year,
  extract(month from coalesce(f.month_start, b.month_start))::int as month,
  coalesce(b.repair_count, 0) as repair_count,
  coalesce(f.income, 0) as total_revenue,
  coalesce(f.expense, 0) as total_expense,
  coalesce(f.income, 0) - coalesce(f.expense, 0) as net_amount,
  coalesce(f.repair_income, 0) as repair_revenue,
  coalesce(f.retail_income, 0) as retail_revenue,
  coalesce(f.manual_income, 0) as manual_revenue,
  coalesce(b.delivered_count, 0) as delivered_count,
  coalesce(b.cancelled_count, 0) as cancelled_count
from public.v_finance_monthly f
full outer join public.v_repair_monthly_bookings b
  on b.month_start = f.month_start;

create or replace view public.dashboard_yearly_stats
with (security_invoker = on) as
select
  extract(year from coalesce(f.year_start, b.year_start))::int as year,
  coalesce(b.repair_count, 0) as repair_count,
  coalesce(f.income, 0) as total_revenue,
  coalesce(f.expense, 0) as total_expense,
  coalesce(f.income, 0) - coalesce(f.expense, 0) as net_amount,
  coalesce(f.repair_income, 0) as repair_revenue,
  coalesce(f.retail_income, 0) as retail_revenue,
  coalesce(f.manual_income, 0) as manual_revenue,
  coalesce(b.delivered_count, 0) as delivered_count,
  coalesce(b.cancelled_count, 0) as cancelled_count
from public.v_finance_yearly f
full outer join public.v_repair_yearly_bookings b
  on b.year_start = f.year_start;

-- 7) 本月/本年汇总：使用 Europe/Rome 业务日（原实现用 DB 时区的 created_at）
create or replace view public.dashboard_financial_summary
with (security_invoker = on) as
select
  coalesce(sum(case when type = 'income'
    and date_trunc('month', business_date) = date_trunc('month', (now() at time zone 'Europe/Rome')::date)
    then amount else 0 end), 0) as month_income,
  coalesce(sum(case when type = 'expense'
    and date_trunc('month', business_date) = date_trunc('month', (now() at time zone 'Europe/Rome')::date)
    then amount else 0 end), 0) as month_expense,
  coalesce(sum(case when type = 'income'
    and date_trunc('year', business_date) = date_trunc('year', (now() at time zone 'Europe/Rome')::date)
    then amount else 0 end), 0) as year_income,
  coalesce(sum(case when type = 'expense'
    and date_trunc('year', business_date) = date_trunc('year', (now() at time zone 'Europe/Rome')::date)
    then amount else 0 end), 0) as year_expense
from public.v_finance_ledger;

-- 8) 分类统计：按稳定键聚合
--    保留原有列顺序 (type, category, total_amount)，新列追加在末尾，
--    使尚未升级的前端仍能读取 category，不会因列缺失而空白。
create or replace view public.dashboard_category_stats
with (security_invoker = on) as
select
  type,
  min(coalesce(legacy_category, category_key)) as category,
  sum(amount) as total_amount,
  category_key,
  count(*) as entry_count
from public.v_finance_ledger
group by type, category_key
order by 3 desc;

-- 9) 经营概览（单一查询，避免前端多次聚合）
create or replace view public.v_business_overview
with (security_invoker = on) as
with bd as (
  select (now() at time zone 'Europe/Rome')::date as d
)
select
  bd.d as business_date,
  coalesce((select sum(amount) from public.v_finance_ledger
    where type = 'income'
      and date_trunc('year', business_date) = date_trunc('year', bd.d)), 0) as year_income,
  coalesce((select sum(amount) from public.v_finance_ledger
    where type = 'expense'
      and date_trunc('year', business_date) = date_trunc('year', bd.d)), 0) as year_expense,
  coalesce((select sum(amount) from public.v_finance_ledger
    where type = 'income' and source_kind = 'repair_income'
      and date_trunc('year', business_date) = date_trunc('year', bd.d)), 0) as year_repair_income,
  coalesce((select sum(amount) from public.v_finance_ledger
    where type = 'income' and source_kind = 'sales_income'
      and date_trunc('year', business_date) = date_trunc('year', bd.d)), 0) as year_retail_income,
  coalesce((select sum(amount) from public.v_finance_ledger
    where type = 'income' and coalesce(source_kind, 'manual') = 'manual'
      and date_trunc('year', business_date) = date_trunc('year', bd.d)), 0) as year_manual_income,
  coalesce((select sum(amount) from public.v_finance_ledger
    where type = 'income'
      and date_trunc('month', business_date) = date_trunc('month', bd.d)), 0) as month_income,
  coalesce((select count(*) from public.repair_orders
    where status <> 'cancelled'
      and date_trunc('year', (created_at at time zone 'Europe/Rome')::date)
          = date_trunc('year', bd.d)), 0) as year_repair_count,
  coalesce((select count(*) from public.repair_orders
    where status = 'delivered'
      and date_trunc('year', (created_at at time zone 'Europe/Rome')::date)
          = date_trunc('year', bd.d)), 0) as year_delivered_count,
  coalesce((select sum(total_price) from public.repair_orders
    where status = 'completed'), 0) as pending_pickup_amount,
  coalesce((select count(*) from public.repair_orders
    where status = 'completed'), 0) as pending_pickup_count,
  coalesce((select sum(coalesce(stock_quantity, 0) * coalesce(cost_price, 0))
    from public.inventory_components), 0)
  + coalesce((select sum(coalesce(stock_quantity, 0) * coalesce(cost_price, 0))
    from public.inventory_items), 0) as inventory_value,
  coalesce((select count(*) from public.repair_order_parts rop
    join public.repair_orders ro on ro.id = rop.repair_order_id
    where rop.cost_price is null
      and ro.status in ('completed', 'delivered')), 0) as unknown_cost_parts,
  coalesce((select count(*) from public.sales_order_items
    where cost_price is null), 0) as unknown_cost_sales
from bd;

-- 10) 毛利明细（成本缺失时毛利为 NULL，前端标注“无法计算”）
create or replace view public.v_repair_order_margins
with (security_invoker = on) as
select
  ro.id,
  ro.readable_id,
  ro.status,
  coalesce(
    (ro.delivered_at at time zone 'Europe/Rome')::date,
    (ro.completed_at at time zone 'Europe/Rome')::date,
    (ro.created_at at time zone 'Europe/Rome')::date
  ) as business_date,
  ro.total_price,
  coalesce(p.parts_cost, 0) as parts_cost,
  coalesce(p.unknown_parts, 0) as unknown_parts,
  case
    when coalesce(p.unknown_parts, 0) > 0 then null
    else coalesce(ro.total_price, 0) - coalesce(p.parts_cost, 0)
  end as gross_margin
from public.repair_orders ro
left join (
  select repair_order_id,
         sum(quantity * cost_price) as parts_cost,
         count(*) filter (where cost_price is null) as unknown_parts
  from public.repair_order_parts
  group by 1
) p on p.repair_order_id = ro.id
where ro.status in ('completed', 'delivered');

create or replace view public.v_retail_order_margins
with (security_invoker = on) as
select
  so.id,
  so.readable_id,
  (so.created_at at time zone 'Europe/Rome')::date as business_date,
  so.total_amount as revenue,
  coalesce(i.cost, 0) as cost,
  coalesce(i.unknown_items, 0) as unknown_items,
  case
    when coalesce(i.unknown_items, 0) > 0 then null
    else coalesce(so.total_amount, 0) - coalesce(i.cost, 0)
  end as gross_margin
from public.sales_orders so
left join (
  select sales_order_id,
         sum(quantity * cost_price) as cost,
         count(*) filter (where cost_price is null) as unknown_items
  from public.sales_order_items
  group by 1
) i on i.sales_order_id = so.id;

-- 11) 授权（只读）
grant select on public.v_finance_ledger to authenticated;
grant select on public.v_repair_bookings to authenticated;
grant select on public.v_finance_monthly to authenticated;
grant select on public.v_finance_yearly to authenticated;
grant select on public.v_repair_monthly_bookings to authenticated;
grant select on public.v_repair_yearly_bookings to authenticated;
grant select on public.v_business_overview to authenticated;
grant select on public.v_repair_order_margins to authenticated;
grant select on public.v_retail_order_margins to authenticated;
grant select on public.dashboard_category_stats to authenticated;
grant select on public.dashboard_monthly_stats to authenticated;
grant select on public.dashboard_yearly_stats to authenticated;
grant select on public.dashboard_financial_summary to authenticated;
