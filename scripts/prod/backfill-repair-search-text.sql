-- =============================================================================
-- 生产预回填：维修单 search_text（分批，可重复执行，可在业务时段运行）
--
-- 前置：已应用 20260403000000_p7_repair_search_index.sql（列与触发器存在）。
-- 用途：大表（> 50 万单）在迁移前先用本脚本分批回填，缩短迁移内的 UPDATE 时间。
--
-- 执行：
--   psql "$PROD_DB" -v ON_ERROR_STOP=1 -f scripts/prod/backfill-repair-search-text.sql
--
-- 说明：
--   - 每批 5000 行，批间提交（psql 逐语句提交），不会形成长事务；
--   - 幂等：只更新 search_text 缺失或不一致的行；
--   - 只写 search_text 列，不触碰任何业务字段；不改变库存/收入/保修。
-- =============================================================================
\set ON_ERROR_STOP on
\pset pager off

do $$
declare
  batch_size constant int := 5000;
  affected int;
  total int := 0;
begin
  loop
    with batch as (
      select ro.id
      from public.repair_orders ro
      where ro.search_text is distinct from
            public.app_repair_search_text(ro.readable_id, ro.imei_sn, ro.customer_id)
      limit batch_size
    ),
    upd as (
      update public.repair_orders ro
         set search_text = public.app_repair_search_text(ro.readable_id, ro.imei_sn, ro.customer_id)
        from batch
       where ro.id = batch.id
      returning 1
    )
    select count(*) into affected from upd;

    total := total + affected;
    raise notice 'backfill repair_orders.search_text: +% (total %)', affected, total;
    exit when affected = 0;
  end loop;
end;
$$;

-- 校验：不应再有缺失或不一致的行（期望 0）
select count(*) as inconsistent_rows
from public.repair_orders ro
where ro.search_text is distinct from
      public.app_repair_search_text(ro.readable_id, ro.imei_sn, ro.customer_id);
