-- =============================================================================
-- 第七阶段 7.6 · 系统设置：JSON 快照备份 / 合并式恢复
--
-- 业务确认（2026-12 手动验收）：
--   1. 备份形态 = **JSON 快照**（界面导出/导入，可跨环境搬运）；
--   2. 恢复语义 = **仅新增/合并**（已存在主键跳过并列报告，绝不删除/覆盖现有数据）；
--   3. 按需范围 = **按表选择**，主数据（客户/机型/分类/供应商/故障/配件/商品）
--      按外键依赖自动补齐。
--
-- 设计要点：
--   - 只允许 admin（app_assert_role），函数为 security definer，绕过 RLS；
--   - 备份是只读操作，不需要幂等键；恢复带 request_key 幂等，重复提交返回同一份报告；
--   - 恢复期间 `session_replication_role = replica`：
--       · 关闭业务触发器 → 不会重复记账、不会二次扣库存、不会重算保修；
--       · 关闭外键触发器 → 允许按任意顺序导入（repair_orders ↔ warranties 存在环）。
--     代价是导入时不做外键校验，因此恢复结束后统一做一次**外键完整性核对**并写入报告；
--   - 单表上限 20000 行，超过则拒绝（超过该量级应使用 pg_dump 通道）；
--   - 不导出/恢复 profiles（绑定 auth.users，跨库导入会破坏登录），
--     也不导出内部表（api_requests、document_events）。
--
-- 回滚：supabase/rollbacks/20260406000000_p7_6_backup_restore.rollback.sql
-- =============================================================================

-- 1) 可备份表清单（含外键依赖与“主数据”标记）。内部函数，不对客户端开放。
create or replace function public.app_backup_tables()
returns table (name text, depends_on text[], is_reference boolean)
language sql
immutable
set search_path = ''
as $fn$
  values
    ('brands',                 array[]::text[],                                          true),
    ('categories',             array[]::text[],                                          true),
    ('suppliers',              array[]::text[],                                          true),
    ('customers',              array[]::text[],                                          true),
    ('faults',                 array[]::text[],                                          true),
    ('models',                 array['brands']::text[],                                  true),
    ('inventory_components',   array['categories', 'suppliers']::text[],                 true),
    ('inventory_items',        array['categories']::text[],                              true),
    ('component_compatibility', array['inventory_components', 'models']::text[],        false),
    ('purchase_orders',        array['suppliers']::text[],                               false),
    ('purchase_order_items',   array['purchase_orders', 'inventory_components', 'inventory_items']::text[], false),
    ('stock_entries',          array[]::text[],                                          false),
    ('stock_entry_items',      array['stock_entries', 'inventory_components', 'inventory_items']::text[], false),
    ('repair_orders',          array['customers', 'models']::text[],                     false),
    ('repair_order_parts',     array['repair_orders', 'inventory_components']::text[],   false),
    ('warranties',             array['customers', 'repair_orders']::text[],              false),
    ('sales_orders',           array[]::text[],                                          false),
    ('sales_order_items',      array['sales_orders', 'inventory_items']::text[],         false),
    ('transactions',           array['repair_orders', 'sales_orders']::text[],           false);
$fn$;

revoke all on function public.app_backup_tables() from public, anon, authenticated;

-- 2) 目录：给界面展示可选表、依赖与当前行数
create or replace function public.api_backup_catalog()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_out jsonb := '[]'::jsonb;
  r record;
  v_rows bigint;
begin
  perform public.app_assert_role(array['admin']);

  for r in select * from public.app_backup_tables() order by is_reference desc, name loop
    execute format('select count(*) from public.%I', r.name) into v_rows;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'table', r.name,
      'depends_on', to_jsonb(r.depends_on),
      'is_reference', r.is_reference,
      'rows', v_rows
    ));
  end loop;

  return jsonb_build_object('schema_version', 1, 'tables', v_out);
end;
$fn$;

-- 3) 导出：按选择 + 自动补齐主数据依赖，返回 JSON 快照
create or replace function public.api_backup_export(p_tables text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_cap constant integer := 20000;
  v_selected text[] := array[]::text[];
  v_known text[];
  v_tbl text;
  v_rows jsonb;
  v_count bigint;
  v_payload jsonb := '{}'::jsonb;
  v_counts jsonb := '{}'::jsonb;
begin
  perform public.app_assert_role(array['admin']);

  select coalesce(array_agg(name), array[]::text[]) into v_known from public.app_backup_tables();

  -- 校验请求
  foreach v_tbl in array coalesce(p_tables, array[]::text[]) loop
    if not (v_tbl = any (v_known)) then
      raise exception 'unknown backup table: %', v_tbl using errcode = 'BS004';
    end if;
    if not (v_tbl = any (v_selected)) then
      v_selected := v_selected || v_tbl;
    end if;
  end loop;

  if cardinality(v_selected) = 0 then
    raise exception 'no backup table selected' using errcode = 'BS004';
  end if;

  -- 递归补齐“主数据”依赖（文档表之间的依赖不自动带出）
  with recursive picked(name) as (
    select unnest(v_selected)
    union
    select dep
    from picked p
    join public.app_backup_tables() t on t.name = p.name
    cross join lateral unnest(t.depends_on) as dep
    join public.app_backup_tables() dt on dt.name = dep and dt.is_reference
  )
  select coalesce(array_agg(distinct name), array[]::text[]) into v_selected from picked;

  v_counts := '{}'::jsonb;

  foreach v_tbl in array v_selected loop
    execute format('select count(*) from public.%I', v_tbl) into v_count;
    if v_count > v_cap then
      raise exception 'table % has % rows, exceeds backup cap %', v_tbl, v_count, v_cap
        using errcode = 'BS004';
    end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t', v_tbl)
      into v_rows;
    v_payload := v_payload || jsonb_build_object(v_tbl, v_rows);
    v_counts := v_counts || jsonb_build_object(v_tbl, v_count);
  end loop;

  return jsonb_build_object(
    'schema_version', 1,
    'app', 'mobile-repair-admin',
    'created_at', now(),
    'tables', v_payload,
    'counts', v_counts
  );
end;
$fn$;

-- 4) 恢复：合并式（on conflict (id) do nothing）
--
-- 关键约束：
--   · PostgREST 连接身份是 `postgres`（非超级用户），**不能**设置
--     `session_replication_role`；因此这里用「按表临时禁用用户触发器」来阻断副作用
--     （收入、扣库存、保修、只读守卫），DDL 在事务内，失败会自动还原。
--   · 外键（系统触发器）仍然生效：按依赖顺序导入，环形引用（
--     repair_orders.warranty_id ↔ warranties.repair_order_id、transactions.reversal_of）
--     先置空、导入完成后用本次新插入的 id 回填。
--   · 只回填「本次插入」的行，绝不修改已存在的数据（merge 语义）。
create or replace function public.api_backup_restore(
  p_request_key uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_cap constant integer := 20000;
  v_replay jsonb;
  v_known text[];
  v_touched text[] := array[]::text[];
  v_order text[] := array[]::text[];
  v_tbl text;
  v_rows jsonb;
  v_count int;
  v_inserted int;
  v_skipped int;
  v_patched int;
  v_cols text;
  v_select_cols text;
  v_deferred text[] := array[]::text[];
  v_def_col text;
  v_def_ref text;
  v_report jsonb;
  v_inserted_map jsonb := '{}'::jsonb;
  v_skipped_map jsonb := '{}'::jsonb;
  v_patched_map jsonb := '{}'::jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_fk jsonb;
  v_tmp text := 'pg_temp._restore_inserted';
  r record;
  trg record;
begin
  perform public.app_assert_role(array['admin']);

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'invalid backup payload' using errcode = 'BS004';
  end if;
  if coalesce(p_payload->>'schema_version', '') <> '1' then
    raise exception 'unsupported backup schema_version' using errcode = 'BS004';
  end if;
  if coalesce(p_payload->>'app', '') <> 'mobile-repair-admin' then
    raise exception 'backup payload is not from this application' using errcode = 'BS004';
  end if;
  if jsonb_typeof(p_payload->'tables') <> 'object' then
    raise exception 'invalid backup tables' using errcode = 'BS004';
  end if;

  select coalesce(array_agg(name), array[]::text[]) into v_known from public.app_backup_tables();

  -- 幂等：同一请求键重放同一份报告（用表清单+行数做哈希，避免整包哈希）
  v_replay := public.app_request_begin(
    p_request_key,
    'backup_restore',
    jsonb_build_object(
      'tables', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(p_payload->'tables') k),
      'counts', (select coalesce(jsonb_object_agg(k, jsonb_array_length(p_payload->'tables'->k)), '{}'::jsonb)
                 from jsonb_object_keys(p_payload->'tables') k)
    )
  );
  if v_replay is not null then
    return v_replay;
  end if;

  -- 先整体校验：未知表 / 非数组 / 超限，避免导一半
  for v_tbl in select jsonb_object_keys(p_payload->'tables') loop
    if not (v_tbl = any (v_known)) then
      raise exception 'unknown backup table: %', v_tbl using errcode = 'BS004';
    end if;
    v_rows := p_payload->'tables'->v_tbl;
    if jsonb_typeof(v_rows) <> 'array' then
      raise exception 'invalid rows for table %', v_tbl using errcode = 'BS004';
    end if;
    if jsonb_array_length(v_rows) > v_cap then
      raise exception 'table % has % rows, exceeds restore cap %', v_tbl, jsonb_array_length(v_rows), v_cap
        using errcode = 'BS004';
    end if;
    v_touched := v_touched || v_tbl;
  end loop;

  if cardinality(v_touched) = 0 then
    raise exception 'no table to restore' using errcode = 'BS004';
  end if;

  -- 依赖顺序（父表在前）。环形引用的列在插入时留空，稍后回填。
  -- 清单必须覆盖 app_backup_tables() 的全部表，漏掉会在下面直接报错（不静默丢表）。
  select coalesce(array_agg(v.name order by v.ord), array[]::text[]) into v_order
  from (values
    ('brands', 10), ('categories', 11), ('suppliers', 12), ('customers', 13), ('faults', 14),
    ('models', 20),
    ('inventory_components', 30), ('inventory_items', 31),
    ('component_compatibility', 40),
    ('purchase_orders', 50), ('purchase_order_items', 51),
    ('stock_entries', 60), ('stock_entry_items', 61),
    ('repair_orders', 70), ('repair_order_parts', 71), ('warranties', 72),
    ('sales_orders', 80), ('sales_order_items', 81),
    ('transactions', 90)
  ) as v(name, ord)
  where v.name = any (v_touched);

  if cardinality(v_order) <> cardinality(v_touched) then
    raise exception 'restore order is missing table(s): %',
      array(select t from unnest(v_touched) t where not (t = any (v_order)))
      using errcode = 'BS004';
  end if;

  -- 临时表记录本次插入的 id（回填与统计用）
  execute format('create temporary table if not exists %s (table_name text, id text) on commit drop', v_tmp);
  execute format('truncate %s', v_tmp);

  -- 导入期间关闭本表的用户触发器：不重复记账/扣库存，也不触发只读守卫
  foreach v_tbl in array v_order loop
    for trg in
      select t.tgname
      from pg_trigger t
      where not t.tgisinternal
        and t.tgrelid = format('public.%I', v_tbl)::regclass
    loop
      execute format('alter table public.%I disable trigger %I', v_tbl, trg.tgname);
    end loop;
  end loop;

  foreach v_tbl in array v_order loop
    v_rows := p_payload->'tables'->v_tbl;
    v_count := jsonb_array_length(v_rows);

    -- 环形引用的列先置空
    v_deferred := case v_tbl
      when 'repair_orders' then array['warranty_id']
      when 'transactions' then array['reversal_of']
      else array[]::text[]
    end;

    select string_agg(format('%I', a.attname), ', ' order by a.attnum),
           string_agg(format('(r).%I', a.attname), ', ' order by a.attnum)
      into v_cols, v_select_cols
    from pg_attribute a
    where a.attrelid = format('public.%I', v_tbl)::regclass
      and a.attnum > 0
      and not a.attisdropped
      -- 生成列/标识列由数据库计算，不能在导入时显式赋值
      and a.attgenerated = ''
      and a.attidentity = ''
      and a.attname <> all (v_deferred);

    begin
      execute format(
        'with ins as (
                insert into public.%I (%s)
                select %s from jsonb_populate_recordset(null::public.%I, $1::jsonb) r
                on conflict (id) do nothing
                returning id
              ),
              rec as (insert into %s (table_name, id) select %L, id::text from ins returning 1)
         select count(*) from rec',
        v_tbl, v_cols, v_select_cols, v_tbl, v_tmp, v_tbl
      ) into v_inserted using v_rows;

      v_skipped := v_count - v_inserted;
      v_inserted_map := v_inserted_map || jsonb_build_object(v_tbl, v_inserted);
      v_skipped_map := v_skipped_map || jsonb_build_object(v_tbl, v_skipped);
    exception when others then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'table', v_tbl,
        'code', sqlstate,
        'message', sqlerrm
      ));
      v_inserted_map := v_inserted_map || jsonb_build_object(v_tbl, 0);
      v_skipped_map := v_skipped_map || jsonb_build_object(v_tbl, v_count);
    end;
  end loop;

  -- 回填环形引用（只动本次插入的行）
  for r in
    select * from (values
      ('repair_orders', 'warranty_id', 'warranties'),
      ('transactions', 'reversal_of', 'transactions')
    ) as v(tbl, col, ref_table)
  loop
    continue when not (r.tbl = any (v_touched));

    begin
      execute format(
        'update public.%I t
            set %I = x.val
           from (select (e->>''id'')::uuid as id,
                        nullif(e->>%L, '''')::uuid as val
                   from jsonb_array_elements($1::jsonb) e) x
          where t.id = x.id
            and x.val is not null
            and exists (select 1 from public.%I ref where ref.id = x.val)
            and t.id::text in (select id from %s where table_name = %L)',
        r.tbl, r.col, r.col, r.ref_table, v_tmp, r.tbl
      ) using (p_payload->'tables'->r.tbl);
      get diagnostics v_patched = row_count;
      v_patched_map := v_patched_map || jsonb_build_object(r.tbl || '.' || r.col, v_patched);
    end;
  end loop;

  -- 恢复触发器（DDL 在事务内，异常回滚时同样还原）
  foreach v_tbl in array v_order loop
    for trg in
      select t.tgname
      from pg_trigger t
      where not t.tgisinternal
        and t.tgrelid = format('public.%I', v_tbl)::regclass
    loop
      execute format('alter table public.%I enable trigger %I', v_tbl, trg.tgname);
    end loop;
  end loop;

  -- 外键完整性核对：报告本次范围内指向缺失父行的记录（不修改数据）
  for r in
    select c.conrelid::regclass::text as child_table,
           c.confrelid::regclass::text as parent_table,
           c.conname,
           (select array_agg(a.attname order by k.ord)
              from unnest(c.conkey) with ordinality k(attnum, ord)
              join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as child_cols,
           (select array_agg(a.attname order by k.ord)
              from unnest(c.confkey) with ordinality k(attnum, ord)
              join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.attnum) as parent_cols
    from pg_constraint c
    where c.contype = 'f'
      and c.connamespace = 'public'::regnamespace
      and replace(c.conrelid::regclass::text, 'public.', '') = any (v_touched)
  loop
    declare
      v_child text := replace(r.child_table, 'public.', '');
      v_parent text := replace(r.parent_table, 'public.', '');
      v_join text;
      v_notnull text;
      v_violations bigint;
    begin
      select string_agg(format('p.%I = c.%I', v.p, v.ch), ' and '),
             string_agg(format('c.%I is not null', v.ch), ' and ')
        into v_join, v_notnull
      from unnest(r.parent_cols, r.child_cols) as v(p, ch);

      execute format(
        'select count(*) from public.%I c where %s and not exists (select 1 from public.%I p where %s)',
        v_child, coalesce(v_notnull, 'true'), v_parent, coalesce(v_join, 'true')
      ) into v_violations;

      if v_violations > 0 then
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'table', v_child,
          'code', 'FK_VIOLATION',
          'message', format('%s rows in %s have no matching %s', v_violations, v_child, v_parent)
        ));
      end if;
    exception when others then
      null;
    end;
  end loop;

  v_report := jsonb_build_object(
    'schema_version', 1,
    'request_key', p_request_key,
    'mode', 'merge',
    'backup_created_at', p_payload->>'created_at',
    'inserted', v_inserted_map,
    'skipped', v_skipped_map,
    'patched', v_patched_map,
    'errors', v_errors
  );

  perform public.app_request_finish(p_request_key, v_report);
  return v_report;
end;
$fn$;

-- 5) 权限：仅 authenticated 可调用（函数内部再校验 admin）
revoke all on function public.api_backup_catalog() from public, anon;
revoke all on function public.api_backup_export(text[]) from public, anon;
revoke all on function public.api_backup_restore(uuid, jsonb) from public, anon;
grant execute on function public.api_backup_catalog() to authenticated, service_role;
grant execute on function public.api_backup_export(text[]) to authenticated, service_role;
grant execute on function public.api_backup_restore(uuid, jsonb) to authenticated, service_role;
