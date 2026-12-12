#!/usr/bin/env bash
# =============================================================================
# 性能基线（第七阶段 7.0）——只在本机/隔离数据库运行
#
# 用途：在全新的隔离库中应用全部迁移，灌入合成数据，测量关键查询与视图的
# 执行计划与耗时；可选地在应用“性能索引迁移”后再测一次做对比。
#
# 前置：
#   - 可连接的 PostgreSQL（默认使用本地 Supabase 的数据库容器）
#   - psql / createdb / dropdb
#   - 环境变量 PGHOST/PGPORT/PGUSER/PGPASSWORD（默认 127.0.0.1:54322 postgres）
#
# 用法：
#   bash scripts/bench/run-bench.sh                 # scale=1，仅基线
#   SCALE=3 bash scripts/bench/run-bench.sh         # 3 倍数据量
#   WITH_INDEX=1 bash scripts/bench/run-bench.sh    # 先基线，再应用索引迁移后复测
#
# 输出：scripts/bench/out/<timestamp>-{before,after}.log
# =============================================================================
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

DB_NAME="${DB_NAME:-perf_p7}"
SCALE="${SCALE:-1}"
WITH_INDEX="${WITH_INDEX:-0}"
PSQL=(psql -v ON_ERROR_STOP=1 --no-psqlrc)
PSQL_DB=("${PSQL[@]}" -d "$DB_NAME")
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_DIR="scripts/bench/out"
mkdir -p "$OUT_DIR"

echo "== 重建隔离库 $DB_NAME"
dropdb --if-exists "$DB_NAME"
createdb "$DB_NAME"

echo "== 安装 Supabase 兼容层 + 第七阶段之前的迁移（A/B 基线）"
"${PSQL_DB[@]}" -q -f supabase/harness/00_supabase_shim.sql >/dev/null
for f in supabase/migrations/*.sql; do
  case "$f" in
    *20260402*|*20260403*) continue ;;  # 索引与搜索列只在 after 阶段应用
  esac
  echo "   - $f"
  "${PSQL_DB[@]}" -q -f "$f" >/dev/null
done

echo "== 灌入合成数据（scale=$SCALE）"
"${PSQL_DB[@]}" -q -v scale="$SCALE" -f scripts/bench/seed-perf.sql

echo "== 基线测量"
"${PSQL[@]}" -d "$DB_NAME" -f scripts/bench/queries.sql > "$OUT_DIR/$STAMP-before.log" 2>&1
echo "   -> $OUT_DIR/$STAMP-before.log"

if [ "$WITH_INDEX" = "1" ]; then
  echo "== 应用性能索引迁移"
  for f in supabase/migrations/202604*.sql; do
    echo "   - $f"
    "${PSQL_DB[@]}" -q -f "$f" >/dev/null
  done
  "${PSQL_DB[@]}" -q -c "analyze"
  echo "== 索引后测量"
  {
    "${PSQL[@]}" -d "$DB_NAME" -f scripts/bench/queries.sql
    "${PSQL[@]}" -d "$DB_NAME" -f scripts/bench/queries-p7.sql
  } > "$OUT_DIR/$STAMP-after.log" 2>&1
  echo "   -> $OUT_DIR/$STAMP-after.log"
  echo
  echo "== 对比（Execution Time）"
  paste \
    <(grep -E '^== |Execution Time' "$OUT_DIR/$STAMP-before.log" | sed 's/Execution Time: /  /' ) \
    <(grep -E 'Execution Time' "$OUT_DIR/$STAMP-after.log" | sed 's/Execution Time: /  /') \
    | sed 's/\t/  ->  after: /'
fi

echo
echo "完成。库 $DB_NAME 保留用于复查（dropdb $DB_NAME 可删除）。"
