#!/usr/bin/env bash
# 生成数据库 TypeScript 类型（第五阶段 5.1）。
#
# 规则：
# - 生成物 src/types/database.generated.ts **不要手工修改**，重新生成会覆盖；
# - 结构变化后重新执行本脚本（npm run db:types）；
# - 只读本机/本项目的数据库，不接受生产连接串。
#
# 用法：
#   npm run db:types                                   # 本地 Supabase（supabase start 后）
#   SUPABASE_DB_URL=postgresql://... npm run db:types  # 指定本机 libpq 连接串
set -euo pipefail

cd "$(dirname "$0")/.."

OUT="src/types/database.generated.ts"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

DB_URL="${SUPABASE_DB_URL:-}"

mkdir -p "$(dirname "$OUT")"

if [ -n "$DB_URL" ]; then
  if [[ ! "$DB_URL" =~ ^postgres(ql)?://([^@/]*@)?(localhost|127\.0\.0\.1|\[::1\])[:/] ]]; then
    echo "拒绝执行：SUPABASE_DB_URL 必须指向本机数据库（localhost/127.0.0.1）。" >&2
    exit 1
  fi
  supabase gen types typescript --db-url "$DB_URL" --schema public > "$TMP"
else
  supabase gen types typescript --local --schema public > "$TMP"
fi

# CLI 会把连接提示写到 stdout，只保留从 `export type Json` 开始的部分。
awk 'found || /^export type Json/ { found = 1; print }' "$TMP" > "$OUT"

if ! grep -q "^export type Json" "$OUT"; then
  echo "生成失败：未找到 export type Json" >&2
  exit 1
fi

# prettier 目前是传递依赖；存在时才格式化，缺失则保留 CLI 原始输出（仍是合法 TS）。
if [ -x "node_modules/.bin/prettier" ] && command -v node >/dev/null 2>&1; then
  node_modules/.bin/prettier --write "$OUT" >/dev/null
else
  echo "提示：未找到 node/prettier，保留 CLI 原始输出（仍是合法 TS）；在 npm 环境执行可自动格式化。" >&2
fi

echo "已生成 $OUT ($(wc -l < "$OUT") 行)"
