-- =============================================================================
-- 第七阶段 7.2 · 维修单搜索改为可索引的存储列（A20）
--
-- 现状：维修列表的搜索筛选 `repair_orders_search_text` 是一个**计算函数**
--       （readable_id + imei_sn + 客户姓名 + 客户电话），每次搜索都要对全表
--       逐行求值并 join customers，无法走索引。基准测试（8k 单）为 84ms，
--       并随数据量线性增长。
--
-- 方案（Expand 阶段，向后兼容）：
--       1. 新增可空列 `repair_orders.search_text`（同样的拼接内容）；
--       2. 触发器在维修单写入与客户改名/改电话时维护该列；
--       3. 幂等回填历史数据；
--       4. 建 trigram GIN 索引供 `ilike '%q%'` 使用。
--       旧前端/报表仍可继续使用原计算函数（不删除、不改语义），
--       新前端改为筛选 `search_text`（见 src/pages/repair-orders/list.tsx）。
--
-- 数据与语义：
--       - 拼接内容与原函数逐字一致（可验证：search_text = repair_orders_search_text(ro)）；
--       - 只新增列与触发器，不改写任何业务列；
--       - 历史单号、客户、金额等业务数据不变。
--
-- 锁与成本：
--       - `add column ... null` 是轻量 DDL（仅元数据，不重写表）；
--       - 回填为一条可重入 UPDATE；大表（> 50 万单）请先在生产低峰执行
--         `scripts/prod/backfill-repair-search-text.sql`（分批），本迁移随后只处理剩余行；
--       - GIN 索引构建需要读全表；超大表请改用 `create index concurrently`
--         （不能在事务块内执行，见 docs/migrations/PRODUCTION_MIGRATION_GUIDE.md）。
--
-- 回滚：supabase/rollbacks/20260403000000_p7_repair_search_index.rollback.sql
-- =============================================================================

alter table public.repair_orders
  add column if not exists search_text text;

comment on column public.repair_orders.search_text is
  '搜索用拼接文本（单号 + IMEI + 客户姓名 + 电话），由触发器维护，供 ilike 索引使用。';

-- 统一的拼接表达式（与 public.repair_orders_search_text 完全一致）
create or replace function public.app_repair_search_text(
  p_readable_id text,
  p_imei_sn text,
  p_customer_id uuid
)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(p_readable_id, '') || ' ' ||
         coalesce(p_imei_sn, '') || ' ' ||
         coalesce(c.full_name, '') || ' ' ||
         coalesce(c.phone, '')
  from public.customers c
  where c.id = p_customer_id;
$$;

revoke all on function public.app_repair_search_text(text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.app_repair_search_text(text, text, uuid)
  to postgres, service_role;

-- 维修单写入时维护。
-- 用 AFTER + 值比较保护：readable_id 由另一个 BEFORE INSERT 触发器生成，
-- 触发器执行顺序由名称决定（不可靠），因此不能依赖 BEFORE 顺序；
-- AFTER 阶段 readable_id 已就绪，重复更新时值相同即不再写入，避免递归。
create or replace function public.app_set_repair_search_text()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  computed text;
begin
  computed := public.app_repair_search_text(NEW.readable_id, NEW.imei_sn, NEW.customer_id);
  if NEW.search_text is distinct from computed then
    update public.repair_orders set search_text = computed where id = NEW.id;
  end if;
  return null;
end;
$$;

revoke all on function public.app_set_repair_search_text()
  from public, anon, authenticated;

drop trigger if exists trg_repair_search_text on public.repair_orders;
create trigger trg_repair_search_text
  after insert or update of readable_id, imei_sn, customer_id
  on public.repair_orders
  for each row execute function public.app_set_repair_search_text();

-- 客户改名/改电话时刷新其工单（低频操作）。更新只触碰 search_text，
-- 不会再次触发上面 “update of readable_id, imei_sn, customer_id” 的触发器。
create or replace function public.app_refresh_customer_search_text()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.repair_orders ro
     set search_text = public.app_repair_search_text(ro.readable_id, ro.imei_sn, ro.customer_id)
   where ro.customer_id = NEW.id
     and ro.search_text is distinct from
         public.app_repair_search_text(ro.readable_id, ro.imei_sn, ro.customer_id);
  return NEW;
end;
$$;

revoke all on function public.app_refresh_customer_search_text()
  from public, anon, authenticated;

drop trigger if exists trg_customer_refresh_repair_search on public.customers;
create trigger trg_customer_refresh_repair_search
  after update of full_name, phone
  on public.customers
  for each row execute function public.app_refresh_customer_search_text();

-- 幂等回填（可重复执行；已正确计算的行不会被重写）
update public.repair_orders ro
   set search_text = public.app_repair_search_text(ro.readable_id, ro.imei_sn, ro.customer_id)
 where ro.search_text is distinct from
       public.app_repair_search_text(ro.readable_id, ro.imei_sn, ro.customer_id);

-- 索引：文本搜索（trigram）。顺序索引 repair_orders_created_at_idx 已在 20260402 建立。
create index if not exists repair_orders_search_text_trgm_idx
  on public.repair_orders using gin (search_text gin_trgm_ops);

analyze public.repair_orders;
