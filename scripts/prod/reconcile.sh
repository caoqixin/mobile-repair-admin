#!/usr/bin/env bash
# =============================================================================
# 迁移前后对账：before / after / diff（只读）
#
# 用法：
#   PGHOST=... PGPORT=... PGUSER=... PGPASSWORD=... \
#     bash scripts/prod/reconcile.sh before "$DATABASE_URL"
#   bash scripts/prod/reconcile.sh after  "$DATABASE_URL"
#   bash scripts/prod/reconcile.sh diff
#
# 说明：
#   - 结果保存在 scripts/prod/out/reconcile-{before,after}.txt；
#   - diff 只显示差异行（历史事实应完全一致；允许新增的计数单独列出）；
#   - 迁移期间若有真实业务写入，差异会包含这些新记录，需结合时间边界判断。
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT_DIR="scripts/prod/out"
mkdir -p "$OUT_DIR"

mode="${1:-}"
case "$mode" in
  before|after)
    db="${2:?用法: reconcile.sh $mode <DATABASE_URL>}"
    psql "$db" -v ON_ERROR_STOP=1 --no-psqlrc -q -f scripts/prod/reconcile-core.sql \
      > "$OUT_DIR/reconcile-$mode.txt"
    # 升级后才存在的视图检查：只对 after 快照执行
    if [ "$mode" = "after" ]; then
      psql "$db" -v ON_ERROR_STOP=1 --no-psqlrc -q -f scripts/prod/reconcile-extra.sql \
        >> "$OUT_DIR/reconcile-after.txt" || echo "WARN：附加对账未执行（视图缺失？）" >&2
    fi
    echo "已写入 $OUT_DIR/reconcile-$mode.txt（$(wc -l < "$OUT_DIR/reconcile-$mode.txt") 行）"
    ;;
  diff)
    if [ ! -f "$OUT_DIR/reconcile-before.txt" ] || [ ! -f "$OUT_DIR/reconcile-after.txt" ]; then
      echo "缺少 before/after 结果，先分别执行。" >&2
      exit 1
    fi
    echo "== 差异（历史业务事实应无差异；带 + 的行只允许是审计/幂等/新列相关）"
    if diff -u "$OUT_DIR/reconcile-before.txt" "$OUT_DIR/reconcile-after.txt"; then
      echo "无差异：迁移未改动任何历史业务事实。"
    else
      echo
      echo "!! 存在差异：逐行确认是否由迁移期间的真实业务写入造成；"
      echo "!! 若涉及行数/金额/库存减少，按 ROLLBACK_PLAN 停止并回滚。"
    fi
    ;;
  *)
    echo "用法: reconcile.sh before|after <DATABASE_URL> | reconcile.sh diff" >&2
    exit 1
    ;;
esac
