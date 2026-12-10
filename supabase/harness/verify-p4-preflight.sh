#!/usr/bin/env bash
# 验证 P4 迁移前检查与对账视图（合成脏数据，仅在隔离数据库运行）
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"
DB="${DB:-p4_preflight}"

PSQL=(psql -X -q -v ON_ERROR_STOP=1 -d "$DB")

dropdb --if-exists "$DB" >/dev/null 2>&1 || true
createdb "$DB"

"${PSQL[@]}" -f supabase/harness/00_supabase_shim.sql
"${PSQL[@]}" -f supabase/migrations/20260101000000_baseline_schema.sql
"${PSQL[@]}" -f supabase/migrations/20260102000000_a02_readable_id_hardening.sql

"${PSQL[@]}" <<'SQL'
insert into customers(id,full_name) values ('a0000000-0000-0000-0000-000000000001','Dirty');
insert into brands(id,name) values (800001,'DirtyBrand');
insert into models(id,brand_id,name) values (800001,800001,'DirtyModel');
insert into repair_orders(id,readable_id,customer_id,model_id,status) values
 ('b0000000-0000-0000-0000-000000000001','DUP-1','a0000000-0000-0000-0000-000000000001',800001,'delivered'),
 ('b0000000-0000-0000-0000-000000000002','DUP-1','a0000000-0000-0000-0000-000000000001',800001,'approved');
insert into repair_order_parts(repair_order_id,component_id,quantity,unit_price)
values ('b0000000-0000-0000-0000-000000000001',null,null,10);
insert into inventory_components(id,name,sku,stock_quantity)
values ('c0000000-0000-0000-0000-000000000001','Neg','NEG-1',-5);
insert into sales_orders(id,readable_id,total_amount)
values ('d0000000-0000-0000-0000-000000000001','EMPTY-1',0);
insert into transactions(type,category,amount,repair_order_id) values
 ('income','Repair Service',10,'b0000000-0000-0000-0000-000000000001'),
 ('income','Repair Service',10,'b0000000-0000-0000-0000-000000000001');
SQL

for f in \
  20260201000000_p0_stock_entry_type_sale \
  20260201000100_p0_ledger_foundation \
  20260201000200_p0_internal_functions \
  20260201000300_p0_backfill_events \
  20260201000400_p0_permissions \
  20260202000000_p1_sales_checkout \
  20260203000000_p2_repair_transactions \
  20260204000000_p3_purchase_stock; do
  "${PSQL[@]}" -f "supabase/migrations/${f}.sql"
done

echo "== P4 应在脏数据上失败"
if "${PSQL[@]}" -f supabase/migrations/20260205000000_p4_closing.sql >/tmp/p4.out 2>&1; then
  echo "FAIL: P4 unexpectedly succeeded"
  exit 1
fi
grep -q "P4 preflight" /tmp/p4.out || { echo "FAIL: missing preflight message"; tail -5 /tmp/p4.out; exit 1; }
echo "PASS  预检拒绝脏数据：$(grep -o 'P4 preflight:.*' /tmp/p4.out | head -1)"

echo "== 修正脏数据后 P4 应成功"
"${PSQL[@]}" -c "delete from repair_order_parts where quantity is null; delete from repair_orders where id='b0000000-0000-0000-0000-000000000002';"
"${PSQL[@]}" -f supabase/migrations/20260205000000_p4_closing.sql >/dev/null

issues="$("${PSQL[@]}" -tAq -c "select issue from public.v_reconciliation_issues group by issue order by issue")"
for expected in negative_stock empty_sales_order repair_income_count; do
  if grep -qx "$expected" <<<"$issues"; then
    echo "PASS  对账视图发现 $expected"
  else
    echo "FAIL  对账视图缺少 $expected" >&2
    exit 1
  fi
done

echo "P4 预检与对账验证通过"
