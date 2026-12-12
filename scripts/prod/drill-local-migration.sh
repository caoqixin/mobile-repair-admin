#!/usr/bin/env bash
# =============================================================================
# 本机“模拟生产库”迁移演练（第七阶段 7.5/7.7）
#
# 流程（全部在本机隔离库，不触碰生产）：
#   1) 建库 + Supabase 兼容层 + 基线 + A02（模拟“已上线第二阶段结构”的旧库）
#   2) 写入合成历史业务数据（客户/配件/工单/流水）
#   3) reconcile before（core 快照）
#   4) 用 scripts/prod/apply-migrations.sh 按批次 1→4 执行增量迁移
#   5) reconcile after + diff（历史事实必须无差异）
#   6) 校验：search_text 回填、索引存在、库存/金额不变、单号不重复
#
# 用法：
#   PGHOST=... PGPORT=... PGUSER=... PGPASSWORD=... \
#     bash scripts/prod/drill-local-migration.sh [库名]
#
# 退出码：0 = 全部通过；1 = 有检查失败（停止，不得用于生产）。
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/../.."

DB_NAME="${1:-p7_drill}"
URL="postgresql://${PGUSER:-postgres}:${PGPASSWORD:-postgres}@${PGHOST:-127.0.0.1}:${PGPORT:-5432}/${DB_NAME}"
FAIL=0
ok() { printf 'PASS  %s\n' "$*"; }
bad() { printf 'FAIL  %s\n' "$*" >&2; FAIL=$((FAIL + 1)); }
q() { psql "$URL" -X -q -tA -c "$1"; }
expect() { # expect <expected> <actual> <label>
  if [ "$1" = "$2" ]; then ok "$3"; else bad "$3（期望 $1，实际 $2）"; fi
}

echo "== 1) 重建旧库 $DB_NAME（基线 + A02，模拟已部署结构）"
dropdb --if-exists "$DB_NAME"
createdb "$DB_NAME"
psql "$URL" -X -q -v ON_ERROR_STOP=1 -f supabase/harness/00_supabase_shim.sql >/dev/null
psql "$URL" -X -q -v ON_ERROR_STOP=1 -f supabase/migrations/20260101000000_baseline_schema.sql >/dev/null
psql "$URL" -X -q -v ON_ERROR_STOP=1 -f supabase/migrations/20260102000000_a02_readable_id_hardening.sql >/dev/null
ok "旧库结构与 A02 就绪"

echo "== 2) 写入合成历史数据"
psql "$URL" -X -q -v ON_ERROR_STOP=1 <<'SQL' >/dev/null
insert into public.customers (full_name, phone)
values ('Drill 客户甲', '+390000000101'), ('Drill 客户乙', '+390000000102');
insert into public.suppliers (name) values ('Drill 供应商');
insert into public.categories (name, type) values ('Drill 配件分类', 'component'), ('Drill 商品分类', 'item');
insert into public.brands (name) values ('Drill 品牌');
insert into public.models (brand_id, name)
  select id, 'Drill 型号' from public.brands where name = 'Drill 品牌';
insert into public.inventory_components (sku, name, quality, stock_quantity, cost_price, suggested_repair_price)
  values ('DR-P1', 'Drill 屏幕', 'compatibile', 5, 10, 30),
         ('DR-P2', 'Drill 电池', 'originale', 3, 20, 50);
insert into public.inventory_items (sku, name, stock_quantity, cost_price, retail_price)
  values ('DR-I1', 'Drill 商品', 4, 5, 20);
insert into public.repair_orders (customer_id, model_id, problem_description, status, total_price, deposit)
  select c.id, m.id, 'Drill 换屏', 'completed', 120, 20
  from public.customers c, public.models m
  where c.full_name = 'Drill 客户甲' and m.name = 'Drill 型号';
insert into public.repair_order_parts (repair_order_id, component_id, quantity, unit_price)
  select ro.id, ic.id, 2, 10
  from public.repair_orders ro, public.inventory_components ic
  where ro.problem_description = 'Drill 换屏' and ic.sku = 'DR-P1';
insert into public.transactions (type, amount, category, payment_method)
  values ('expense', 15, 'Altro', 'cash');
SQL
ok "合成历史数据写入（1 客户工单 / 2 配件 / 1 商品 / 1 流水）"

BEFORE_RO="$(q 'select count(*) from public.repair_orders')"
BEFORE_CUST="$(q 'select count(*) from public.customers')"
BEFORE_STOCK="$(q "select string_agg(sku || '=' || stock_quantity, ',' order by sku) from public.inventory_components")"
BEFORE_AMOUNT="$(q 'select total_price from public.repair_orders limit 1')"
BEFORE_TX="$(q 'select count(*) from public.transactions')"

echo "== 3) reconcile before"
bash scripts/prod/reconcile.sh before "$URL" >/dev/null
ok "before 快照已生成"

echo "== 4) 分批执行迁移（1 → 4）"
for batch in 1 2 3 4; do
  echo "   - 批次 $batch"
  bash scripts/prod/apply-migrations.sh --db "$URL" --batch "$batch" --apply \
    --lock-timeout 5s --statement-timeout 10min >/dev/null
done
ok "四个批次全部应用成功"

echo "== 5) reconcile after + diff"
bash scripts/prod/reconcile.sh after "$URL" >/dev/null
if bash scripts/prod/reconcile.sh diff >/dev/null 2>&1; then
  ok "历史事实对账无差异（行数/金额/库存/角色/单号）"
else
  bad "对账出现差异，见 scripts/prod/out/reconcile-*.txt"
fi

echo "== 6) 升级后不变量校验"
expect "$BEFORE_RO" "$(q 'select count(*) from public.repair_orders')" "维修单数量不变"
expect "$BEFORE_CUST" "$(q 'select count(*) from public.customers')" "客户数量不变"
expect "$BEFORE_STOCK" "$(q "select string_agg(sku || '=' || stock_quantity, ',' order by sku) from public.inventory_components")" "库存结存不变"
expect "$BEFORE_AMOUNT" "$(q 'select total_price from public.repair_orders limit 1')" "历史金额不变"
expect "$BEFORE_TX" "$(q 'select count(*) from public.transactions')" "流水笔数不变（无重复记账）"
expect "0" "$(q 'select count(*) from public.repair_orders where search_text is null')" "search_text 全部回填"
expect "t" "$(q "select search_text = public.repair_orders_search_text(ro) from public.repair_orders ro limit 1")" "回填内容与原搜索函数一致"
expect "t" "$(q "select to_regclass('public.repair_orders_customer_id_idx') is not null")" "维修外键索引存在"
expect "t" "$(q "select to_regclass('public.transactions_created_at_idx') is not null")" "流水时间索引存在"
expect "0" "$(q "select count(*) from (select readable_id from public.repair_orders group by readable_id having count(*) > 1) d")" "单号无重复"
expect "f" "$(q "select has_table_privilege('authenticated','public.repair_orders','INSERT')")" "P4 后旧表写入已收口"
expect "0" "$(q 'select count(*) from public.api_requests')" "未产生伪造的幂等请求"

echo
if [ "$FAIL" -gt 0 ]; then
  printf '演练失败：FAIL=%d。不得将该批次用于生产。\n' "$FAIL" >&2
  exit 1
fi
printf '演练通过：模拟生产库增量升级无数据丢失，索引/搜索列/权限均符合目标状态。\n'
