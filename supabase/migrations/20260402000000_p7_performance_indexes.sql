-- =============================================================================
-- 第七阶段 7.2 · 性能索引（A20）
--
-- 背景：基线只有主键、少量唯一键和 3 个事件键索引；外键、状态过滤、时间排序
--       全部没有索引。数据量一大，列表分页、详情联表、搜索和统计视图都会退化为
--       顺序扫描 + 排序。第七阶段用合成数据（scripts/bench）复现并测量。
--
-- 范围：**只加索引**，不改表结构、不改数据、不改权限/策略/视图/RPC。
--       - 外键列（Postgres 不会自动为外键建索引）
--       - 列表默认排序（created_at desc）与高频状态过滤
--       - 文本 contains 搜索（pg_trgm GIN，前端使用 ilike '%q%'）
--
-- 锁与执行：
--       - `create index if not exists` 需要 SHARE 锁：不阻塞读取，会阻塞写入；
--         小表（< 10 万行）通常在毫秒级完成，可在低峰在线执行。
--       - 大表（repair_orders/transactions 超百万）请改用
--         `create index concurrently`（不能在事务块内执行）并按迁移指南分批。
--       - 幂等：可重复执行；已存在的索引会跳过。
--
-- 预期收益（本机隔离库，scale=1：2k 客户 / 8k 维修单 / 15k 流水）见
--       docs/PERFORMANCE.md 的“索引前后对比”。
--
-- 回滚：supabase/rollbacks/20260402000000_p7_performance_indexes.rollback.sql
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 0) 文本搜索：trigram 扩展（Supabase 内置；本地/纯 PG 需要 contrib）
-- ---------------------------------------------------------------------------
do $$
begin
    create extension if not exists pg_trgm;
exception
    when insufficient_privilege or undefined_file then
        raise notice 'pg_trgm 不可用，跳过 trigram 索引（外键与排序索引仍会创建）';
end;
$$;

-- ---------------------------------------------------------------------------
-- 1) 维修单：列表过滤/排序、详情联表、按客户/机型/技师查询
-- ---------------------------------------------------------------------------
create index if not exists repair_orders_created_at_idx
  on public.repair_orders (created_at desc);
create index if not exists repair_orders_status_created_at_idx
  on public.repair_orders (status, created_at desc);
create index if not exists repair_orders_customer_id_idx
  on public.repair_orders (customer_id);
create index if not exists repair_orders_model_id_idx
  on public.repair_orders (model_id);
create index if not exists repair_orders_technician_id_idx
  on public.repair_orders (technician_id);
create index if not exists repair_orders_warranty_id_idx
  on public.repair_orders (warranty_id);

-- ---------------------------------------------------------------------------
-- 2) 维修明细 / 保修
-- ---------------------------------------------------------------------------
create index if not exists repair_order_parts_repair_order_id_idx
  on public.repair_order_parts (repair_order_id);
create index if not exists repair_order_parts_component_id_idx
  on public.repair_order_parts (component_id);

create index if not exists warranties_customer_id_idx
  on public.warranties (customer_id);
create index if not exists warranties_status_end_date_idx
  on public.warranties (status, end_date);
create index if not exists warranties_created_at_idx
  on public.warranties (created_at desc);

-- ---------------------------------------------------------------------------
-- 3) 零售
-- ---------------------------------------------------------------------------
create index if not exists sales_orders_created_at_idx
  on public.sales_orders (created_at desc);
create index if not exists sales_orders_seller_id_idx
  on public.sales_orders (seller_id);
create index if not exists sales_order_items_sales_order_id_idx
  on public.sales_order_items (sales_order_id);
create index if not exists sales_order_items_item_id_idx
  on public.sales_order_items (item_id);

-- ---------------------------------------------------------------------------
-- 4) 采购
-- ---------------------------------------------------------------------------
create index if not exists purchase_orders_created_at_idx
  on public.purchase_orders (created_at desc);
create index if not exists purchase_orders_status_idx
  on public.purchase_orders (status);
create index if not exists purchase_orders_supplier_id_idx
  on public.purchase_orders (supplier_id);
create index if not exists purchase_orders_created_by_idx
  on public.purchase_orders (created_by);
create index if not exists purchase_orders_received_by_idx
  on public.purchase_orders (received_by);
create index if not exists purchase_order_items_purchase_order_id_idx
  on public.purchase_order_items (purchase_order_id);
create index if not exists purchase_order_items_component_id_idx
  on public.purchase_order_items (component_id);
create index if not exists purchase_order_items_item_id_idx
  on public.purchase_order_items (item_id);

-- ---------------------------------------------------------------------------
-- 5) 库存流水
-- ---------------------------------------------------------------------------
create index if not exists stock_entries_created_at_idx
  on public.stock_entries (created_at desc);
create index if not exists stock_entries_type_created_at_idx
  on public.stock_entries (type, created_at desc);
create index if not exists stock_entries_created_by_idx
  on public.stock_entries (created_by);
create index if not exists stock_entries_reference_number_idx
  on public.stock_entries (reference_number);
create index if not exists stock_entry_items_entry_id_idx
  on public.stock_entry_items (entry_id);
create index if not exists stock_entry_items_component_id_idx
  on public.stock_entry_items (component_id);
create index if not exists stock_entry_items_item_id_idx
  on public.stock_entry_items (item_id);

-- ---------------------------------------------------------------------------
-- 6) 财务流水（列表默认按时间倒序；按类型、单据、分类过滤）
-- ---------------------------------------------------------------------------
create index if not exists transactions_created_at_idx
  on public.transactions (created_at desc);
create index if not exists transactions_type_created_at_idx
  on public.transactions (type, created_at desc);
create index if not exists transactions_repair_order_id_idx
  on public.transactions (repair_order_id);
create index if not exists transactions_sales_order_id_idx
  on public.transactions (sales_order_id);
create index if not exists transactions_created_by_idx
  on public.transactions (created_by);
create index if not exists transactions_category_key_idx
  on public.transactions (category_key);

-- ---------------------------------------------------------------------------
-- 7) 目录（配件兼容关系按机型查；事件审计按单据查）
-- ---------------------------------------------------------------------------
create index if not exists component_compatibility_model_id_idx
  on public.component_compatibility (model_id);
create index if not exists document_events_entity_id_idx
  on public.document_events (entity_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 8) 文本搜索（ilike '%q%'）：trigram GIN；扩展缺失时跳过
-- ---------------------------------------------------------------------------
do $$
begin
    if exists (select 1 from pg_extension where extname = 'pg_trgm') then
        execute 'create index if not exists customers_full_name_trgm_idx on public.customers using gin (full_name gin_trgm_ops)';
        execute 'create index if not exists customers_phone_trgm_idx on public.customers using gin (phone gin_trgm_ops)';
        execute 'create index if not exists inventory_components_name_trgm_idx on public.inventory_components using gin (name gin_trgm_ops)';
        execute 'create index if not exists inventory_components_sku_trgm_idx on public.inventory_components using gin (sku gin_trgm_ops)';
        execute 'create index if not exists inventory_items_name_trgm_idx on public.inventory_items using gin (name gin_trgm_ops)';
        execute 'create index if not exists inventory_items_sku_trgm_idx on public.inventory_items using gin (sku gin_trgm_ops)';
        execute 'create index if not exists models_name_trgm_idx on public.models using gin (name gin_trgm_ops)';
        execute 'create index if not exists suppliers_name_trgm_idx on public.suppliers using gin (name gin_trgm_ops)';
        execute 'create index if not exists faults_name_trgm_idx on public.faults using gin (name gin_trgm_ops)';
    else
        raise notice 'pg_trgm 不存在，跳过文本搜索索引';
    end if;
end;
$$;

-- 统计信息：新索引生效前刷新一次（大表可用 analyze 单独执行）
analyze public.repair_orders;
analyze public.repair_order_parts;
analyze public.warranties;
analyze public.sales_orders;
analyze public.sales_order_items;
analyze public.purchase_orders;
analyze public.purchase_order_items;
analyze public.stock_entries;
analyze public.stock_entry_items;
analyze public.transactions;
analyze public.customers;
analyze public.inventory_components;
analyze public.inventory_items;
analyze public.models;
analyze public.suppliers;
analyze public.faults;
analyze public.component_compatibility;
analyze public.document_events;
