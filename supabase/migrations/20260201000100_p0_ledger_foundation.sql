-- ==============================================================================
-- P0 事务基座：幂等登记、事件账本字段、审计、版本与约束
--
-- 全部为加法；不改变旧写入路径行为。约束以 NOT VALID 添加：
--   * 对现有数据不做全表校验（避免迁移被历史数据阻塞）；
--   * 新写入立即受约束，防止新增脏数据；
--   * 验证（VALIDATE CONSTRAINT）留到 P4，历史数据核对后执行。
-- ==============================================================================

-- 1) 请求幂等登记：只保存成功响应；失败随事务回滚，不留下失败记录。
create table if not exists public.api_requests (
  user_id uuid not null,
  request_key uuid not null,
  operation text not null,
  request_hash text not null,
  response jsonb,
  created_at timestamp with time zone not null default now(),
  completed_at timestamp with time zone,
  primary key (user_id, request_key)
);
comment on table public.api_requests is 'RPC 幂等登记：同一用户+请求键只执行一次；只记录成功响应';

create index if not exists api_requests_created_at_idx on public.api_requests (created_at);

-- 2) 单据事件审计（追加型）
create table if not exists public.document_events (
  id bigserial primary key,
  entity text not null,
  entity_id uuid,
  event text not null,
  from_state text,
  to_state text,
  actor uuid,
  request_key uuid,
  detail jsonb,
  created_at timestamp with time zone not null default now()
);
comment on table public.document_events is '单据状态/关键事件审计，只允许函数写入';
create index if not exists document_events_entity_idx
  on public.document_events (entity, entity_id, created_at);

-- 3) 库存流水来源与事件键
alter table public.stock_entries add column if not exists source_kind text;
alter table public.stock_entries add column if not exists source_id uuid;
alter table public.stock_entries add column if not exists event_key text;
alter table public.stock_entries add column if not exists note text;
-- false 表示“只登记账本、不改结存”（期初补平使用）
alter table public.stock_entries add column if not exists apply_to_stock boolean not null default true;

create unique index if not exists stock_entries_event_key_uidx
  on public.stock_entries (event_key) where event_key is not null;

-- 4) 财务流水来源、事件键与冲销关联
alter table public.transactions add column if not exists source_kind text;
alter table public.transactions add column if not exists source_id uuid;
alter table public.transactions add column if not exists event_key text;
alter table public.transactions add column if not exists reversal_of uuid
  references public.transactions (id);

create unique index if not exists transactions_event_key_uidx
  on public.transactions (event_key) where event_key is not null;

-- 5) 版本与快照字段
alter table public.repair_orders add column if not exists version integer not null default 0;
alter table public.repair_orders add column if not exists parts_subtotal numeric(10, 2);
alter table public.repair_orders add column if not exists delivered_at timestamp with time zone;
alter table public.repair_orders add column if not exists cancelled_at timestamp with time zone;
alter table public.repair_orders add column if not exists completion_count integer not null default 0;

alter table public.purchase_orders add column if not exists version integer not null default 0;
alter table public.purchase_orders add column if not exists received_at timestamp with time zone;
alter table public.purchase_orders add column if not exists received_by uuid references public.profiles (id);

alter table public.warranties add column if not exists claimed_at timestamp with time zone;

-- 6) 明细约束（新写入立即生效，历史数据待 P4 核对后 VALIDATE）
do $constraints$
begin
  if not exists (select 1 from pg_constraint where conname = 'stock_entry_items_target_chk') then
    alter table public.stock_entry_items
      add constraint stock_entry_items_target_chk
      check ((component_id is null) <> (item_id is null)) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'stock_entry_items_qty_chk') then
    alter table public.stock_entry_items
      add constraint stock_entry_items_qty_chk
      check (quantity <> 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'stock_entry_items_cost_chk') then
    alter table public.stock_entry_items
      add constraint stock_entry_items_cost_chk
      check (cost_price is null or cost_price >= 0) not valid;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'purchase_order_items_target_chk') then
    alter table public.purchase_order_items
      add constraint purchase_order_items_target_chk
      check ((component_id is null) <> (item_id is null)) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'purchase_order_items_qty_chk') then
    alter table public.purchase_order_items
      add constraint purchase_order_items_qty_chk
      check (quantity is not null and quantity > 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'purchase_order_items_cost_chk') then
    alter table public.purchase_order_items
      add constraint purchase_order_items_cost_chk
      check (unit_cost is null or unit_cost >= 0) not valid;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'sales_order_items_qty_chk') then
    alter table public.sales_order_items
      add constraint sales_order_items_qty_chk
      check (quantity is not null and quantity > 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'sales_order_items_price_chk') then
    alter table public.sales_order_items
      add constraint sales_order_items_price_chk
      check (unit_price is null or unit_price >= 0) not valid;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'repair_order_parts_qty_chk') then
    alter table public.repair_order_parts
      add constraint repair_order_parts_qty_chk
      check (quantity is not null and quantity > 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'repair_order_parts_price_chk') then
    alter table public.repair_order_parts
      add constraint repair_order_parts_price_chk
      check (unit_price is null or unit_price >= 0) not valid;
  end if;
end;
$constraints$;
