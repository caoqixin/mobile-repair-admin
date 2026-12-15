#!/usr/bin/env bash
# =============================================================================
# 生产迁移分批执行器（第七阶段 7.5.6）
#
# 设计原则：
#   - 一次只执行一个迁移文件，失败立即停止；
#   - 每个文件在**单个事务**内执行，并设置 lock_timeout / statement_timeout；
#   - 默认只做 dry-run（列出待执行文件），必须显式 --apply 才写库；
#   - 不自动 repair 迁移历史，repair 需要 --repair-baseline --confirm 双开关；
#   - 不连接生产：连接串由执行人通过环境变量/参数提供，脚本不保存。
#
# 用法：
#   bash scripts/prod/apply-migrations.sh --db "$DATABASE_URL" --list
#   bash scripts/prod/apply-migrations.sh --db "$DATABASE_URL" --batch 1 --apply
#   bash scripts/prod/apply-migrations.sh --db "$DATABASE_URL" --file supabase/migrations/20260401000000_*.sql --apply
#   bash scripts/prod/apply-migrations.sh --db "$DATABASE_URL" --repair-baseline --confirm
#
# 批次划分（与 docs/deploy/RELEASE_PLAN.md 一致）：
#   1 = 兼容扩展（A02 + P0 + P1 + P2 + P3）
#   2 = 收口（P4）           —— 必须在前端全部切到 RPC 之后
#   3 = 第四阶段（4.1–4.4）
#   4 = 第七阶段（单号修复 + 索引 + 搜索列）
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/../.."

DB=""
BATCH=""
FILE=""
APPLY=0
LIST=0
REPAIR_BASELINE=0
CONFIRM=0
LOCK_TIMEOUT="${LOCK_TIMEOUT:-5s}"
STATEMENT_TIMEOUT="${STATEMENT_TIMEOUT:-15min}"

while [ $# -gt 0 ]; do
  case "$1" in
    --db) DB="${2:?}"; shift 2 ;;
    --batch) BATCH="${2:?}"; shift 2 ;;
    --file) FILE="${2:?}"; shift 2 ;;
    --apply) APPLY=1; shift ;;
    --list|--dry-run) LIST=1; shift ;;
    --repair-baseline) REPAIR_BASELINE=1; shift ;;
    --confirm) CONFIRM=1; shift ;;
    --lock-timeout) LOCK_TIMEOUT="${2:?}"; shift 2 ;;
    --statement-timeout) STATEMENT_TIMEOUT="${2:?}"; shift 2 ;;
    *) echo "未知参数: $1" >&2; exit 2 ;;
  esac
done

if [ -z "$DB" ]; then
  echo "必须提供 --db <连接串>（建议通过环境变量传入，勿写入 shell 历史）" >&2
  exit 2
fi
if [[ ! "$DB" =~ ^postgres(ql)?:// ]]; then
  echo "--db 必须是 postgres 连接串" >&2
  exit 2
fi

batch_files() {
  case "$1" in
    1) ls supabase/migrations/20260102000000_*.sql \
             supabase/migrations/20260201000000_*.sql \
             supabase/migrations/20260201000100_*.sql \
             supabase/migrations/20260201000200_*.sql \
             supabase/migrations/20260201000300_*.sql \
             supabase/migrations/20260201000400_*.sql \
             supabase/migrations/20260202000000_*.sql \
             supabase/migrations/20260203000000_*.sql \
             supabase/migrations/20260204000000_*.sql ;;
    2) ls supabase/migrations/20260205000000_*.sql ;;
    3) ls supabase/migrations/20260301000000_*.sql \
             supabase/migrations/20260302000000_*.sql \
             supabase/migrations/20260303000000_*.sql \
             supabase/migrations/20260304000000_*.sql ;;
    4) ls supabase/migrations/20260401000000_*.sql \
             supabase/migrations/20260402000000_*.sql \
             supabase/migrations/20260403000000_*.sql \
             supabase/migrations/20260404000000_*.sql \
             supabase/migrations/20260405000000_*.sql \
             supabase/migrations/20260406000000_*.sql \
             supabase/migrations/20260407000000_*.sql \
             supabase/migrations/20260408000000_*.sql \
             supabase/migrations/20260409000000_*.sql \
             supabase/migrations/20260410000000_*.sql \
             supabase/migrations/20260411000000_*.sql \
             supabase/migrations/20260412000000_*.sql \
             supabase/migrations/20260413000000_*.sql ;;
    *) echo "未知批次: $1（可用 1|2|3|4）" >&2; exit 2 ;;
  esac
}

selected_files() {
  if [ -n "$FILE" ]; then
    ls $FILE
  elif [ -n "$BATCH" ]; then
    batch_files "$BATCH"
  else
    ls supabase/migrations/2026010200*.sql supabase/migrations/202602*.sql supabase/migrations/202603*.sql supabase/migrations/202604*.sql
  fi
}

psql_db() {
  psql "$DB" -v ON_ERROR_STOP=1 --no-psqlrc -q "$@"
}

echo "== 目标数据库: $(echo "$DB" | sed -E 's#(://[^:]+:)[^@]+@#\1***@#')"
echo "== 超时设置: lock_timeout=$LOCK_TIMEOUT statement_timeout=$STATEMENT_TIMEOUT"

# 只读前置：确认连接、版本、迁移历史
psql_db -c "select current_database() as db, version() as version" || {
  echo "无法连接目标数据库，停止。" >&2; exit 1; }
HAS_HISTORY="$(psql_db -tAc "select to_regclass('supabase_migrations.schema_migrations') is not null")"
echo "== 迁移历史表: $HAS_HISTORY"

if [ "$LIST" = "1" ]; then
  echo "== 待执行文件（按顺序）"
  selected_files
  exit 0
fi

if [ "$REPAIR_BASELINE" = "1" ]; then
  if [ "$CONFIRM" != "1" ]; then
    echo "repair baseline 会把 20260101000000 登记为已应用；必须加 --confirm，且已核对线上结构与基线一致。" >&2
    exit 2
  fi
  if [ "$HAS_HISTORY" != "t" ]; then
    echo "该库没有 supabase_migrations.schema_migrations，无法登记历史；请先评估是否由 CLI 托管。" >&2
    exit 2
  fi
  psql_db -c "insert into supabase_migrations.schema_migrations (version, name)
               select '20260101000000', 'baseline_schema'
               where not exists (select 1 from supabase_migrations.schema_migrations where version = '20260101000000')"
  echo "== 已登记基线为 applied（未执行基线 SQL）"
  exit 0
fi

if [ "$APPLY" != "1" ]; then
  echo
  echo "== dry-run（未写库）。确认后加 --apply 执行上面的文件。"
  exit 0
fi

for f in $(selected_files); do
  echo
  echo "== 应用 $f"
  # 单文件单事务 + 超时；失败即整体回滚并停止
  if ! psql "$DB" -v ON_ERROR_STOP=1 --no-psqlrc -q \
      -c "set local lock_timeout = '$LOCK_TIMEOUT'; set local statement_timeout = '$STATEMENT_TIMEOUT';" \
      -1 -f "$f"; then
    echo "!! 迁移失败并已回滚: $f" >&2
    echo "!! 停止后续批次；按 docs/deploy/ROLLBACK_PLAN.md 处理。" >&2
    exit 1
  fi
  # 若由 CLI 托管，记录版本（幂等）
  if [ "$HAS_HISTORY" = "t" ]; then
    version="$(basename "$f" | cut -d_ -f1)"
    name="$(basename "$f" .sql | cut -d_ -f2-)"
    psql_db -c "insert into supabase_migrations.schema_migrations (version, name)
                select '$version', '$name'
                where not exists (select 1 from supabase_migrations.schema_migrations where version = '$version')"
  fi
done

echo
echo "== 完成。请执行：bash scripts/prod/reconcile.sh after \"\$DATABASE_URL\" 并对比 diff。"
