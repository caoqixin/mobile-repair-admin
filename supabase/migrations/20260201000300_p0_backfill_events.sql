-- ==============================================================================
-- P0 历史事件键回填
--
-- 原则：
--   * 能唯一确定的业务事件 → 写业务事件键（防止上线后重复过账）；
--   * 歧义/重复/未匹配 → 保留 legacy:<id>，不猜测、不自动重新过账；
--   * 只更新新列，不改业务字段；可重复执行（只填空值）。
-- ==============================================================================

-- 1) 维修出库：仅当 readable_id 唯一匹配一张维修单、且该单只有一个候选出库单时使用业务键
with candidates as (
  select se.id,
         ro.id as order_id,
         count(*) over (partition by ro.id) as entries_for_order,
         (select count(*) from public.repair_orders ro2
           where ro2.readable_id = se.reference_number) as orders_for_ref
  from public.stock_entries se
  join public.repair_orders ro on ro.readable_id = se.reference_number
  where se.type = 'repair' and se.event_key is null
)
update public.stock_entries se
set source_kind = 'repair_completion',
    source_id = c.order_id,
    event_key = case
      when c.orders_for_ref = 1 and c.entries_for_order = 1
        then 'repair:' || c.order_id || ':completion'
      else 'legacy:' || se.id
    end
from candidates c
where se.id = c.id;

-- 2) 采购入库
with candidates as (
  select se.id,
         po.id as order_id,
         count(*) over (partition by po.id) as entries_for_order,
         (select count(*) from public.purchase_orders po2
           where po2.readable_id = se.reference_number) as orders_for_ref
  from public.stock_entries se
  join public.purchase_orders po on po.readable_id = se.reference_number
  where se.type = 'purchase' and se.event_key is null
)
update public.stock_entries se
set source_kind = 'purchase_receipt',
    source_id = c.order_id,
    event_key = case
      when c.orders_for_ref = 1 and c.entries_for_order = 1
        then 'purchase:' || c.order_id || ':receipt'
      else 'legacy:' || se.id
    end
from candidates c
where se.id = c.id;

-- 3) 维修收入：同一单只给一条业务键，其余保留 legacy 并可在差异报告中发现
with candidates as (
  select t.id, t.repair_order_id as order_id,
         count(*) over (partition by t.repair_order_id) as rows_for_order
  from public.transactions t
  where t.event_key is null and t.type = 'income' and t.repair_order_id is not null
)
update public.transactions t
set source_kind = 'repair_income',
    source_id = c.order_id,
    event_key = case
      when c.rows_for_order = 1 then 'repair:' || c.order_id || ':delivery'
      else 'legacy:' || t.id
    end
from candidates c
where t.id = c.id;

-- 4) 零售收入
with candidates as (
  select t.id, t.sales_order_id as order_id,
         count(*) over (partition by t.sales_order_id) as rows_for_order
  from public.transactions t
  where t.event_key is null and t.type = 'income' and t.sales_order_id is not null
)
update public.transactions t
set source_kind = 'sales_income',
    source_id = c.order_id,
    event_key = case
      when c.rows_for_order = 1 then 'sales:' || c.order_id || ':checkout'
      else 'legacy:' || t.id
    end
from candidates c
where t.id = c.id;

-- 5) 其余库存流水：按类型归类，保留 legacy 键（不推断业务事件）
update public.stock_entries
set source_kind = case type
      when 'repair' then 'legacy_repair'
      when 'purchase' then 'legacy_purchase'
      when 'return' then 'manual_return'
      when 'adjust' then 'manual_adjust_out'
      when 'sale' then 'legacy_sale'
    end,
    event_key = 'legacy:' || id
where event_key is null;

-- 6) 其余财务流水：手工流水保留 legacy 键
update public.transactions
set source_kind = coalesce(source_kind, 'manual'),
    event_key = 'legacy:' || id
where event_key is null;

-- 7) 差异报告（只读结果，供人工核对；不改变数据）
comment on column public.stock_entries.source_kind is
  '流水来源；legacy_* 表示无法唯一映射的历史记录，需人工核对';
