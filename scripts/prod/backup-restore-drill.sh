#!/usr/bin/env bash
# =============================================================================
# 备份 / 恢复演练（第七阶段 7.5.5）——本机或隔离副本
#
# 作用：用与生产相同的工具链（pg_dump/pg_restore）验证：
#   1) 逻辑备份可完成、可恢复；
#   2) 恢复后关键表行数、金额与库存合计一致；
#   3) 恢复库可正常执行应用查询（只读校验）。
#
# 用法（直连）：
#   PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres bash scripts/prod/backup-restore-drill.sh <源库> [恢复库]
#
# 用法（在容器里跑，版本匹配）：
#   DOCKER_DB=supabase_db_xxx bash scripts/prod/backup-restore-drill.sh <源库> [恢复库]
#
# 说明：
#   - 只针对本机/隔离库；脚本拒绝包含 supabase.co / pooler 的主机名与容器名；
#   - dump 与检查结果保存在 scripts/prod/out/（已 gitignore）；
#   - pg_dump 版本必须 >= 服务端版本；容器模式可直接使用镜像内工具。
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/../.."

SRC="${1:?用法: backup-restore-drill.sh <源库名> [恢复库名]}"
DST="${2:-${SRC}_restore}"
OUT_DIR="scripts/prod/out"
mkdir -p "$OUT_DIR"

DOCKER_DB="${DOCKER_DB:-}"
if printf '%s%s' "${PGHOST:-}" "$DOCKER_DB" | grep -qiE 'supabase\.co|pooler|amazonaws|prod'; then
  echo "拒绝执行：检测到托管/生产标志。本脚本只用于本机或隔离副本。" >&2
  exit 2
fi

if [ -n "$DOCKER_DB" ]; then
  echo "== 模式：容器内工具（$DOCKER_DB）"
  PG_RUN=(docker exec "$DOCKER_DB")
  PG_STDIN=(docker exec -i "$DOCKER_DB")
  PG_USER_ARG=(-U postgres)
else
  echo "== 模式：本机客户端（pg_dump $(pg_dump --version | awk '{print $3}')）"
  PG_RUN=()
  PG_STDIN=()
  PG_USER_ARG=()
fi

DUMP="$OUT_DIR/${SRC}-$(date +%Y%m%d-%H%M%S).dump"

echo "== 备份 $SRC → $DUMP"
if [ -n "$DOCKER_DB" ]; then
  docker exec "$DOCKER_DB" pg_dump "${PG_USER_ARG[@]}" -Fc --no-owner --no-privileges -d "$SRC" > "$DUMP"
else
  pg_dump "${PG_USER_ARG[@]}" -Fc --no-owner --no-privileges -d "$SRC" -f "$DUMP"
fi

echo "== 重建恢复库 $DST"
"${PG_RUN[@]}" dropdb "${PG_USER_ARG[@]}" --if-exists "$DST"
"${PG_RUN[@]}" createdb "${PG_USER_ARG[@]}" "$DST"

echo "== 恢复"
if [ -n "$DOCKER_DB" ]; then
  docker exec -i "$DOCKER_DB" pg_restore "${PG_USER_ARG[@]}" --no-owner --no-privileges -d "$DST" < "$DUMP" || {
    echo "pg_restore 返回非 0（常见于扩展/角色缺失），继续做数据校验..." >&2
  }
else
  pg_restore "${PG_USER_ARG[@]}" --no-owner --no-privileges -d "$DST" "$DUMP" || {
    echo "pg_restore 返回非 0（常见于扩展/角色缺失），继续做数据校验..." >&2
  }
fi

CHECK_SQL=$(cat <<'SQL'
select 'customers' as k, count(*)::text from public.customers
union all select 'repair_orders', count(*)::text from public.repair_orders
union all select 'repair_order_parts', count(*)::text from public.repair_order_parts
union all select 'warranties', count(*)::text from public.warranties
union all select 'sales_orders', count(*)::text from public.sales_orders
union all select 'sales_order_items', count(*)::text from public.sales_order_items
union all select 'purchase_orders', count(*)::text from public.purchase_orders
union all select 'stock_entries', count(*)::text from public.stock_entries
union all select 'stock_entry_items', count(*)::text from public.stock_entry_items
union all select 'transactions', count(*)::text from public.transactions
union all select 'transactions_income_sum', coalesce(sum(amount),0)::text from public.transactions where type='income'
union all select 'inventory_components_stock', coalesce(sum(stock_quantity),0)::text from public.inventory_components
union all select 'inventory_items_stock', coalesce(sum(stock_quantity),0)::text from public.inventory_items
union all select 'profiles', count(*)::text from public.profiles
order by 1;
SQL
)

if [ -n "$DOCKER_DB" ]; then
  docker exec "$DOCKER_DB" psql "${PG_USER_ARG[@]}" -q -tA -F'|' -d "$SRC" -c "$CHECK_SQL" > "$OUT_DIR/drill-src.txt"
  docker exec "$DOCKER_DB" psql "${PG_USER_ARG[@]}" -q -tA -F'|' -d "$DST" -c "$CHECK_SQL" > "$OUT_DIR/drill-dst.txt"
else
  psql "${PG_USER_ARG[@]}" -d "$SRC" -q -tA -F'|' -c "$CHECK_SQL" > "$OUT_DIR/drill-src.txt"
  psql "${PG_USER_ARG[@]}" -d "$DST" -q -tA -F'|' -c "$CHECK_SQL" > "$OUT_DIR/drill-dst.txt"
fi

echo "== 对比（源库 vs 恢复库）"
if diff -u "$OUT_DIR/drill-src.txt" "$OUT_DIR/drill-dst.txt"; then
  echo "PASS：备份恢复后关键数据一致（$(wc -l < "$OUT_DIR/drill-src.txt") 项检查）"
  echo "    dump: $DUMP ($(du -h "$DUMP" | cut -f1))"
else
  echo "FAIL：恢复库数据与源库不一致，禁止用于回滚点。" >&2
  exit 1
fi
