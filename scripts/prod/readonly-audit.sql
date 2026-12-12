-- =============================================================================
-- 生产只读核对（Supabase Dashboard SQL Editor 与 psql 都可以直接执行）
--
-- 用法：
--   Supabase Dashboard → SQL Editor → 粘贴 → Run（可分段执行，见每节注释）
--   psql "$PROD_DB" -v ON_ERROR_STOP=1 -f scripts/prod/readonly-audit.sql
--
-- 只读：全部是 SELECT 与系统视图；不写数据、不改结构、不含客户隐私字段。
-- 结果请脱敏后作为工单附件保存（见 docs/migrations/PRODUCTION_MIGRATION_GUIDE.md）。
-- =============================================================================

-- [0] 版本与扩展 ---------------------------------------------------------------
select 'version' as section, version() as value;
select extname, extversion from pg_extension order by extname;

-- [1] 迁移历史 ----------------------------------------------------------------
-- 若下面返回 null，说明该库不是由 Supabase CLI 迁移创建的（需要 7.5.3 的对齐方案）。
select to_regclass('supabase_migrations.schema_migrations') is not null as has_migration_history;

-- 仅在 has_migration_history = true 时执行：
-- select version, name, inserted_at from supabase_migrations.schema_migrations order by version;

-- [2] 结构概览 ----------------------------------------------------------------
select table_type, count(*) as objects
from information_schema.tables
where table_schema = 'public'
group by table_type
order by table_type;

select table_name
from information_schema.tables
where table_schema = 'public' and table_type = 'BASE TABLE'
order by table_name;

-- [3] 函数安全属性（SECURITY DEFINER / search_path / 所有者 / ACL）-------------
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer,
       coalesce(array_to_string(p.proconfig, ','), '') as proconfig,
       r.rolname as owner,
       coalesce(array_to_string(p.proacl, ' | '), '(default)') as acl
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
join pg_roles r on r.oid = p.proowner
where n.nspname = 'public'
  and (p.proname like 'api\_%' or p.proname like 'app\_%'
       or p.proname in ('generate_tech_id','set_readable_id_trigger','get_my_role','handle_new_user'))
order by p.proname;

-- [4] 内部函数是否仍对客户端开放（第七阶段之后期望 0 行）---------------------
select p.proname, a.grantee::text as grantee
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
where n.nspname = 'public'
  and p.proname like 'app\_%'
  and a.grantee in (0, 'anon'::regrole, 'authenticated'::regrole)
order by 1, 2;

-- [5] 表级授权（anon / authenticated）----------------------------------------
select grantee, table_name,
       string_agg(privilege_type, ',' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated')
group by grantee, table_name
order by grantee, table_name;

-- [6] RLS 策略 ---------------------------------------------------------------
select tablename, policyname, cmd, array_to_string(roles, ',') as roles,
       coalesce(qual, '') as using_expr
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- [7] 外键缺少索引（期望 0 行；用于确认生产与第七阶段索引一致）---------------
select c.conrelid::regclass::text as table_name,
       c.conname,
       pg_get_constraintdef(c.oid) as definition
from pg_constraint c
where c.contype = 'f'
  and c.connamespace = 'public'::regnamespace
  and not exists (
    select 1 from pg_index i
    where i.indrelid = c.conrelid
      and i.indisvalid
      and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] = c.conkey
  )
order by 1, 2;

-- [8] 第七阶段关键索引是否已存在 ---------------------------------------------
select idx as expected_index,
       to_regclass('public.' || idx) is not null as present
from unnest(array[
  'repair_orders_created_at_idx','repair_orders_customer_id_idx','repair_orders_status_created_at_idx',
  'transactions_created_at_idx','transactions_repair_order_id_idx',
  'repair_order_parts_repair_order_id_idx','sales_order_items_sales_order_id_idx',
  'purchase_order_items_purchase_order_id_idx','stock_entry_items_entry_id_idx',
  'warranties_status_end_date_idx','component_compatibility_model_id_idx',
  'repair_orders_search_text_trgm_idx'
]) as idx;

-- [9] 关键行数（迁移前后对账用，亦见 scripts/prod/reconcile.sql）-------------
select 'customers' as table_name, count(*) from public.customers
union all select 'repair_orders', count(*) from public.repair_orders
union all select 'repair_order_parts', count(*) from public.repair_order_parts
union all select 'warranties', count(*) from public.warranties
union all select 'sales_orders', count(*) from public.sales_orders
union all select 'sales_order_items', count(*) from public.sales_order_items
union all select 'purchase_orders', count(*) from public.purchase_orders
union all select 'purchase_order_items', count(*) from public.purchase_order_items
union all select 'stock_entries', count(*) from public.stock_entries
union all select 'stock_entry_items', count(*) from public.stock_entry_items
union all select 'transactions', count(*) from public.transactions
union all select 'inventory_components', count(*) from public.inventory_components
union all select 'inventory_items', count(*) from public.inventory_items
union all select 'models', count(*) from public.models
union all select 'profiles', count(*) from public.profiles
order by 1;

-- [10] 单号与序列 ------------------------------------------------------------
select split_part(sequencename, '_', 2) as prefix,
       split_part(sequencename, '_', 3) as year,
       last_value
from pg_sequences
where schemaname = 'public' and sequencename like 'seq\_%'
order by 1, 2;

select 'duplicate readable_id' as check_name, count(*) as affected
from (
  select readable_id from public.repair_orders where readable_id is not null
  group by readable_id having count(*) > 1
) d
union all
select 'repair_orders without readable_id', count(*) from public.repair_orders where readable_id is null
union all
select 'max readable_id length', max(length(readable_id))::bigint from public.repair_orders
union all
select 'orders with 5+ digit sequence', count(*)
from public.repair_orders where readable_id ~ '-[0-9]{5,}$';

-- [11] 数据异常核对（只读；不自动修复，见 7.5.4）----------------------------
select 'negative component stock' as check_name, count(*) as affected
from public.inventory_components where stock_quantity < 0
union all
select 'negative item stock', count(*) from public.inventory_items where stock_quantity < 0
union all
select 'purchase lines with both/neither target', count(*)
from public.purchase_order_items
where (component_id is not null and item_id is not null)
   or (component_id is null and item_id is null)
union all
select 'stock lines with both/neither target', count(*)
from public.stock_entry_items
where (component_id is not null and item_id is not null)
   or (component_id is null and item_id is null)
union all
select 'delivered orders without warranty', count(*)
from public.repair_orders ro
where ro.status = 'delivered'
  and not exists (select 1 from public.warranties w where w.repair_order_id = ro.id)
union all
select 'claimed warranties without active return', count(*)
from public.warranties w
where w.status = 'claimed'
  and not exists (
    select 1 from public.repair_orders ro
    where ro.warranty_id = w.id and ro.status not in ('cancelled','delivered')
  )
union all
select 'delivered orders with zero income rows', count(*)
from public.repair_orders ro
where ro.status = 'delivered'
  and not exists (select 1 from public.transactions t where t.repair_order_id = ro.id and t.type = 'income')
union all
select 'delivered orders with multiple income rows', count(*)
from (
  select repair_order_id from public.transactions
  where repair_order_id is not null and type = 'income'
  group by repair_order_id having count(*) > 1
) x
union all
select 'empty sales orders (no lines)', count(*)
from public.sales_orders so
where not exists (select 1 from public.sales_order_items i where i.sales_order_id = so.id)
union all
select 'received purchase orders with no lines', count(*)
from public.purchase_orders po
where po.status = 'received'
  and not exists (select 1 from public.purchase_order_items i where i.purchase_order_id = po.id)
-- 以下 4 项依赖批次 1（P0 账本视图）与批次 3（成本快照列），升级前执行会报错，
-- 因此在“迁移前”的审计中保持注释；批次 3 完成后取消注释再跑一次。
-- union all
-- select 'parts without cost snapshot', count(*) from public.repair_order_parts where cost_price is null
-- union all
-- select 'sales lines without cost snapshot', count(*) from public.sales_order_items where cost_price is null
-- union all
-- select 'stock ledger diff (components)', count(*)
-- from public.v_stock_ledger_balance where kind = 'component' and diff <> 0
-- union all
-- select 'stock ledger diff (items)', count(*)
-- from public.v_stock_ledger_balance where kind = 'item' and diff <> 0
;

-- [12] 身份与档案 ------------------------------------------------------------
select 'auth users without profile' as check_name, count(*) as affected
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
union all
select 'profiles without auth user', count(*)
from public.profiles p
where not exists (select 1 from auth.users u where u.id = p.id)
union all
select 'profiles without role', count(*) from public.profiles where role is null;

select role, count(*) from public.profiles group by role order by role;

-- [13] Realtime / Storage ----------------------------------------------------
select pubname, schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
order by schemaname, tablename;

-- 若未启用 Storage 可跳过（表不存在会报错，属预期）
-- select id, name, public from storage.buckets order by name;

-- [14] 审计与幂等请求规模 ----------------------------------------------------
-- 这两张表由批次 1（P0 基座）创建：升级前只能检查是否存在；批次 1 之后取消注释统计。
select 'document_events exists' as check_name, to_regclass('public.document_events') is not null as present
union all
select 'api_requests exists', to_regclass('public.api_requests') is not null;

-- 批次 1 之后执行：
-- select 'document_events' as table_name, count(*) from public.document_events
-- union all
-- select 'api_requests', count(*) from public.api_requests;
