#!/usr/bin/env bash
# ==============================================================================
# 纯 PostgreSQL 验证 runner（无需 Docker / Supabase CLI）
#
# 用途: 在隔离的本地 PostgreSQL 16 上验证:
#   1. 空库安装 + 同一迁移重复执行（幂等）
#   2. 增量升级（基线 -> A02）与再次执行
#   3. pgTAP 结构/权限/备注测试
#   4. A01 提案 + 提案测试（独立库）
#   5. A02 回滚脚本（恢复权限后可再次升级）
#   6. 单号并发唯一性、单请求内失败回滚
#
# 前置:
#   - PostgreSQL >= 14，已安装 pgTAP（Debian/Ubuntu: postgresql-16-pgtap）
#   - 以具备 CREATEDB 的角色连接（本地默认 postgres）
#   - pg_prove 在 PATH 中
#   - 通过 PGHOST/PGPORT/PGUSER/PGPASSWORD 指定连接（默认本机 socket）
#
# 用法:
#   bash supabase/harness/run-plain-postgres.sh
#   DB_BASE=mr_verify bash supabase/harness/run-plain-postgres.sh
#
# 注意: 仅用于本地/CI 的空库验证，不要指向任何生产或共享数据库。
# ==============================================================================
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

PSQL="${PSQL:-psql}"
DB_BASE="${DB_BASE:-mr_verify}"

BASELINE="supabase/migrations/20260101000000_baseline_schema.sql"
A02="supabase/migrations/20260102000000_a02_readable_id_hardening.sql"
P0_SALE="supabase/migrations/20260201000000_p0_stock_entry_type_sale.sql"
P0_LEDGER="supabase/migrations/20260201000100_p0_ledger_foundation.sql"
P0_FUNCS="supabase/migrations/20260201000200_p0_internal_functions.sql"
P0_BACKFILL="supabase/migrations/20260201000300_p0_backfill_events.sql"
P0_PERMS="supabase/migrations/20260201000400_p0_permissions.sql"
P1="supabase/migrations/20260202000000_p1_sales_checkout.sql"
P2="supabase/migrations/20260203000000_p2_repair_transactions.sql"
P3="supabase/migrations/20260204000000_p3_purchase_stock.sql"
P4="supabase/migrations/20260205000000_p4_closing.sql"
P41="supabase/migrations/20260301000000_p4_1_warranty_lifecycle.sql"
P42="supabase/migrations/20260302000000_p4_2_component_atomic.sql"
P43="supabase/migrations/20260303000000_p4_3_reporting.sql"
P44="supabase/migrations/20260304000000_p4_4_access.sql"
P7_ID="supabase/migrations/20260401000000_p7_readable_id_no_truncation.sql"
P7_IDX="supabase/migrations/20260402000000_p7_performance_indexes.sql"
P7_SEARCH="supabase/migrations/20260403000000_p7_repair_search_index.sql"
P7_SEC="supabase/migrations/20260404000000_p7_security_hardening.sql"
P75_PAY="supabase/migrations/20260405000000_p7_5_deliver_payment.sql"
P76_BACKUP="supabase/migrations/20260406000000_p7_6_backup_restore.sql"
P77_CASCADE="supabase/migrations/20260407000000_p7_7_warranty_void_cascade.sql"
P78_DEACTIVATE="supabase/migrations/20260408000000_p7_8_component_deactivate.sql"
P79_PARTNER_CATEGORY="supabase/migrations/20260409000000_p7_9_partner_view_category.sql"
P710_VIEWGRANTS="supabase/migrations/20260410000000_p7_10_view_grant_hardening.sql"
P711_ANON="supabase/migrations/20260411000000_p7_11_revoke_anon_writes.sql"
P712_REASON="supabase/migrations/20260412000000_p7_12_stock_adjust_reason.sql"
P713_INCOME="supabase/migrations/20260413000000_p7_13_stock_out_income.sql"

apply_p0_p4() {
    local db="$1"
    db_apply "$db" "$P0_SALE"
    db_apply "$db" "$P0_LEDGER"
    db_apply "$db" "$P0_FUNCS"
    db_apply "$db" "$P0_BACKFILL"
    db_apply "$db" "$P0_PERMS"
    db_apply "$db" "$P1"
    db_apply "$db" "$P2"
    db_apply "$db" "$P3"
    db_apply "$db" "$P4"
    db_apply "$db" "$P41"
    db_apply "$db" "$P42"
    db_apply "$db" "$P43"
    db_apply "$db" "$P44"
    db_apply "$db" "$P7_ID"
    db_apply "$db" "$P7_IDX"
    db_apply "$db" "$P7_SEARCH"
    db_apply "$db" "$P7_SEC"
    db_apply "$db" "$P75_PAY"
    db_apply "$db" "$P76_BACKUP"
    db_apply "$db" "$P77_CASCADE"
    db_apply "$db" "$P78_DEACTIVATE"
    db_apply "$db" "$P79_PARTNER_CATEGORY"
    db_apply "$db" "$P710_VIEWGRANTS"
    db_apply "$db" "$P711_ANON"
    db_apply "$db" "$P712_REASON"
    db_apply "$db" "$P713_INCOME"
}
A01="supabase/proposals/20260103000000_a01_signup_role_hardening.proposed.sql"
SHIM="supabase/harness/00_supabase_shim.sql"
ROLLBACK_A02="supabase/rollbacks/20260102000000_a02_readable_id_hardening.rollback.sql"
ROLLBACK_P4="supabase/rollbacks/20260205000000_p4_closing.rollback.sql"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

PASS=0
FAIL=0

log() { printf '\n=== %s\n' "$*"; }
ok() { PASS=$((PASS + 1)); printf 'PASS  %s\n' "$*"; }
bad() { FAIL=$((FAIL + 1)); printf 'FAIL  %s\n' "$*" >&2; }

assert_eq() {
    local expected="$1" actual="$2" message="$3"
    if [[ "$expected" == "$actual" ]]; then ok "$message"; else bad "$message (expected [$expected], got [$actual])"; fi
}

assert_contains() {
    local haystack="$1" needle="$2" message="$3"
    if [[ "$haystack" == *"$needle"* ]]; then ok "$message"; else bad "$message (missing [$needle])"; fi
}

db_reset() {
    dropdb --if-exists "$1" >/dev/null 2>&1 || true
    createdb "$1"
}

db_query() {
    "$PSQL" -X -tAq -v ON_ERROR_STOP=1 -d "$1" -c "$2"
}

db_apply() {
    local db="$1" file="$2" out
    if ! out="$("$PSQL" -X -q -v ON_ERROR_STOP=1 -d "$db" -f "$file" 2>&1)"; then
        printf '%s\n' "$out" >&2
        bad "执行失败: $file"
        return 1
    fi
    if grep -q '^ERROR' <<<"$out"; then
        printf '%s\n' "$out" >&2
        bad "执行包含错误: $file"
        return 1
    fi
    ok "应用 $file"
}

db_apply_expect_failure() {
    local db="$1" file="$2" out
    if out="$("$PSQL" -X -q -v ON_ERROR_STOP=1 -d "$db" -f "$file" 2>&1)"; then
        bad "预期失败但执行成功: $file"
        return 1
    fi
    ok "预期失败: $file"
}

grant_api_roles() {
    db_query "$1" "
        grant usage on schema public to anon, authenticated, service_role;
        grant all on all tables in schema public to anon, authenticated, service_role;
        grant all on all sequences in schema public to anon, authenticated, service_role;
    " >/dev/null
}

prepare_baseline() {
    local db="$1"
    db_reset "$db"
    db_apply "$db" "$SHIM"
    db_apply "$db" "$BASELINE"
}

run_pgtap() {
    local db="$1"
    shift
    local out
    if ! out="$(pg_prove -d "$db" "$@" 2>&1)"; then
        printf '%s\n' "$out" >&2
        bad "pgTAP 失败: $*"
        return 1
    fi
    ok "pgTAP 通过: $*"
}

# ------------------------------------------------------------------------------
log "[1/8] 空库安装 + 幂等重放（${DB_BASE}_install）"
DB_INSTALL="${DB_BASE}_install"
db_reset "$DB_INSTALL"
db_apply "$DB_INSTALL" "$SHIM"
db_apply "$DB_INSTALL" "$BASELINE"
db_apply "$DB_INSTALL" "$BASELINE"   # 重复执行基线
db_apply "$DB_INSTALL" "$A02"
db_apply "$DB_INSTALL" "$A02"        # 重复执行增量
apply_p0_p4 "$DB_INSTALL"
grant_api_roles "$DB_INSTALL"
# grant_api_roles 模拟 Supabase 平台默认授权（真实环境里默认授权先于迁移生效），
# 因此只需重放「纯授权收紧」的迁移；不要重放 4.1–4.4，否则会把
# 7.7 等后续版本替换过的函数改回旧实现（曾导致 pgTAP 170 误报）。
db_apply "$DB_INSTALL" "$P4" >/dev/null            # 交易表写入收口
db_apply "$DB_INSTALL" "$P7_SEC" >/dev/null        # TRUNCATE/视图写/app_* 收口
db_apply "$DB_INSTALL" "$P710_VIEWGRANTS" >/dev/null
db_apply "$DB_INSTALL" "$P711_ANON" >/dev/null
assert_eq "45" "$(db_query "$DB_INSTALL" "
    select count(*) from information_schema.tables
    where table_schema = 'public' and table_type in ('BASE TABLE','VIEW')
")" "基线安装后 public 表/视图数量为 45（4.1 新增 1 个、4.3 新增 9 个视图）"

assert_eq "t" "$(db_query "$DB_INSTALL" "select to_regclass('public.repair_orders_customer_id_idx') is not null")" \
    "第七阶段：维修单外键索引存在"
assert_eq "t" "$(db_query "$DB_INSTALL" "select to_regclass('public.transactions_created_at_idx') is not null")" \
    "第七阶段：流水时间索引存在"
assert_eq "t" "$(db_query "$DB_INSTALL" "
    select exists (
      select 1 from information_schema.columns
      where table_schema='public' and table_name='repair_orders' and column_name='search_text'
    )")" "第七阶段：维修搜索列存在"

id_before="$(db_query "$DB_INSTALL" "select public.generate_tech_id('MC')")"
db_apply "$DB_INSTALL" "$A02" >/dev/null
id_after="$(db_query "$DB_INSTALL" "select public.generate_tech_id('MC')")"
assert_eq "MC-$(date +%Y)-0002" "$id_after" "重放 A02 不重置单号序列（$id_before -> $id_after）"
# 重放 A02 会把 generate_tech_id 换回 A02 版本，这里恢复最新（第七阶段）版本，
# 与生产迁移顺序一致：A02 在前，第七阶段在后。
db_apply "$DB_INSTALL" "$P7_ID" >/dev/null

run_pgtap "$DB_INSTALL" supabase/tests/*.test.sql

# ------------------------------------------------------------------------------
log "[2/8] 增量升级：已部署基线 -> A02"
DB_UPGRADE="${DB_BASE}_upgrade"
prepare_baseline "$DB_UPGRADE"
BEFORE_HARDENED="$(db_query "$DB_UPGRADE" "
    select count(*) from pg_proc p
    where p.oid = 'public.generate_tech_id(text,integer)'::regprocedure
      and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%'
")"
assert_eq "0" "$BEFORE_HARDENED" "升级前函数没有固定 search_path（代表已部署状态）"
assert_eq "t" "$(db_query "$DB_UPGRADE" "select has_function_privilege('authenticated','public.generate_tech_id(text,integer)','EXECUTE')")" \
    "升级前 authenticated 可执行单号函数"
db_apply "$DB_UPGRADE" "$A02"
apply_p0_p4 "$DB_UPGRADE"
assert_eq "1" "$(db_query "$DB_UPGRADE" "
    select count(*) from pg_proc p
    where p.oid = 'public.generate_tech_id(text,integer)'::regprocedure
      and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%'
")" "升级后函数固定 search_path"
assert_eq "f" "$(db_query "$DB_UPGRADE" "select has_function_privilege('authenticated','public.generate_tech_id(text,integer)','EXECUTE')")" \
    "升级后 authenticated 不能直接执行单号函数"
db_apply "$DB_UPGRADE" "$A02"
ok "增量迁移可重复执行"

# ------------------------------------------------------------------------------
log "[3/8] A02 回滚脚本 + 重新升级"
DB_ROLLBACK="${DB_BASE}_rollback"
prepare_baseline "$DB_ROLLBACK"
db_apply "$DB_ROLLBACK" "$A02"
apply_p0_p4 "$DB_ROLLBACK"
db_apply "$DB_ROLLBACK" "$ROLLBACK_A02"
assert_eq "t" "$(db_query "$DB_ROLLBACK" "select has_function_privilege('authenticated','public.generate_tech_id(text,integer)','EXECUTE')")" \
    "回滚后恢复 authenticated 执行权限"
db_query "$DB_ROLLBACK" "
    insert into public.customers (full_name) values ('回滚测试客户');
    insert into public.brands (name) values ('回滚测试品牌');
    insert into public.models (brand_id, name)
      select id, '回滚测试型号' from public.brands where name = '回滚测试品牌';
    insert into public.repair_orders (customer_id, model_id, problem_description)
      select c.id, m.id, '屏幕' from public.customers c, public.models m
      where c.full_name = '回滚测试客户' and m.name = '回滚测试型号';
" >/dev/null
assert_contains "$(db_query "$DB_ROLLBACK" "select readable_id from public.repair_orders limit 1")" \
    "RO-" "回滚后维修单仍能生成单号"
db_apply "$DB_ROLLBACK" "$A02"
assert_eq "f" "$(db_query "$DB_ROLLBACK" "select has_function_privilege('authenticated','public.generate_tech_id(text,integer)','EXECUTE')")" \
    "回滚后可再次应用 A02"

# ------------------------------------------------------------------------------
log "[4/8] A01 提案 + 提案测试"
DB_A01="${DB_BASE}_a01"
prepare_baseline "$DB_A01"
db_apply "$DB_A01" "$A02"
db_apply "$DB_A01" "$A01"
grant_api_roles "$DB_A01"
run_pgtap "$DB_A01" supabase/tests-proposed/090_a01_signup_role.test.sql

# ------------------------------------------------------------------------------
log "[5/8] 并发：新前缀首次建序列 + 并行插入单号唯一"
DB_CONC="${DB_BASE}_concurrency"
prepare_baseline "$DB_CONC"
db_apply "$DB_CONC" "$A02"
grant_api_roles "$DB_CONC"
PARALLEL=12
seq "$PARALLEL" | xargs -P "$PARALLEL" -I{} "$PSQL" -X -tAq -d "$DB_CONC" \
    -c "select public.generate_tech_id('ZZ')" >"$TMP_DIR/zz.txt"
ZZ_COUNT="$(sort -u "$TMP_DIR/zz.txt" | wc -l | tr -d ' ')"
assert_eq "$PARALLEL" "$ZZ_COUNT" "并发调用同一新前缀得到 $PARALLEL 个唯一单号"
assert_eq "0" "$(grep -vcE '^ZZ-[0-9]{4}-[0-9]{4,}$' "$TMP_DIR/zz.txt" || true)" "并发单号格式全部合法"

db_query "$DB_CONC" "
    insert into public.customers (full_name) values ('并发测试客户');
    insert into public.brands (name) values ('并发测试品牌');
    insert into public.models (brand_id, name)
      select id, '并发测试型号' from public.brands where name = '并发测试品牌';
" >/dev/null

seq "$PARALLEL" | xargs -P "$PARALLEL" -I{} "$PSQL" -X -tAq -d "$DB_CONC" -c "
    insert into public.sales_orders (total_amount)
    select 1 from public.customers where full_name = '并发测试客户'
    returning readable_id
" >"$TMP_DIR/so.txt"
SO_COUNT="$(sort -u "$TMP_DIR/so.txt" | wc -l | tr -d ' ')"
assert_eq "$PARALLEL" "$SO_COUNT" "并发插入销售单得到 $PARALLEL 个唯一 SO 单号"

# ------------------------------------------------------------------------------
log "[6/8] 单请求内失败回滚（状态与库存不被部分写入）"
DB_ATOMIC="${DB_BASE}_atomic"
prepare_baseline "$DB_ATOMIC"
db_apply "$DB_ATOMIC" "$A02"
db_query "$DB_ATOMIC" "
    insert into public.customers (full_name) values ('原子性测试客户');
    insert into public.brands (name) values ('原子性测试品牌');
    insert into public.models (brand_id, name)
      select id, '原子性测试型号' from public.brands where name = '原子性测试品牌';
    insert into public.inventory_components (name, sku, stock_quantity)
    values ('原子性测试配件', 'ATOM-1', 5);
    insert into public.repair_orders (customer_id, model_id, problem_description, status)
    select c.id, m.id, '屏幕', 'repairing'
    from public.customers c, public.models m
    where c.full_name = '原子性测试客户' and m.name = '原子性测试型号';
    insert into public.repair_order_parts (repair_order_id, component_id, quantity, unit_price)
    select ro.id, ic.id, null, 10
    from public.repair_orders ro, public.inventory_components ic
    where ro.problem_description = '屏幕' and ic.sku = 'ATOM-1';
" >/dev/null

ORDER_ID="$(db_query "$DB_ATOMIC" "select id from public.repair_orders where problem_description = '屏幕'")"
if "$PSQL" -X -q -v ON_ERROR_STOP=1 -d "$DB_ATOMIC" \
    -c "update public.repair_orders set status = 'completed' where id = '$ORDER_ID'" >/dev/null 2>&1; then
    bad "完成的更新应因配件数量为 NULL 而失败"
else
    ok "配件数量非法时完成操作失败（未静默成功）"
fi
assert_eq "repairing" "$(db_query "$DB_ATOMIC" "select status::text from public.repair_orders where id = '$ORDER_ID'")" \
    "失败后订单状态未被部分更新"
assert_eq "0" "$(db_query "$DB_ATOMIC" "
    select count(*) from public.stock_entries se
    join public.repair_orders ro on se.reference_number = ro.readable_id
    where ro.id = '$ORDER_ID'
")" "失败后没有留下出库单"
assert_eq "5" "$(db_query "$DB_ATOMIC" "select stock_quantity from public.inventory_components where sku = 'ATOM-1'")" \
    "失败后库存未被扣减"

# ------------------------------------------------------------------------------
log "[7/8] P4 权限收口回滚 + 重新收紧"
DB_P4="${DB_BASE}_p4"
prepare_baseline "$DB_P4"
apply_p0_p4 "$DB_P4"
grant_api_roles "$DB_P4"
db_apply "$DB_P4" "$P4"
assert_eq "f" "$(db_query "$DB_P4" "select has_table_privilege('authenticated','public.repair_orders','INSERT')")"     "P4 收口后 authenticated 不能直接写维修单"
db_apply "$DB_P4" "$ROLLBACK_P4"
assert_eq "t" "$(db_query "$DB_P4" "select has_table_privilege('authenticated','public.repair_orders','INSERT')")"     "P4 回滚恢复表级写权限"
db_apply "$DB_P4" "$P4"
assert_eq "f" "$(db_query "$DB_P4" "select has_table_privilege('authenticated','public.repair_orders','INSERT')")"     "重新应用 P4 后再次收紧"
db_apply "$DB_P4" "$P7_SEC" >/dev/null
assert_eq "f" "$(db_query "$DB_P4" "select has_table_privilege('authenticated','public.repair_orders','TRUNCATE')")"   "第七阶段：authenticated 无 TRUNCATE 权限"
assert_eq "f" "$(db_query "$DB_P4" "select has_table_privilege('anon','public.transactions','TRUNCATE')")"            "第七阶段：anon 无流水 TRUNCATE 权限"
assert_eq "f" "$(db_query "$DB_P4" "select has_table_privilege('authenticated','public.v_business_overview','INSERT')")" "第七阶段：业务视图不可写"


# ------------------------------------------------------------------------------
log "[8/8] 模拟生产库增量升级（已有业务数据 → 第七阶段）+ 单号不截断"
DB_PRODLIKE="${DB_BASE}_prodlike"
prepare_baseline "$DB_PRODLIKE"
db_apply "$DB_PRODLIKE" "$A02"
# 模拟“已上线第二阶段结构 + 真实业务数据”的库
db_query "$DB_PRODLIKE" "
    insert into public.brands (id, name) values (770001, '升级品牌');
    insert into public.models (id, brand_id, name) values (770001, 770001, '升级型号');
    insert into public.customers (id, full_name, phone)
      values ('77000000-0000-0000-0000-000000000001', '升级客户甲', '+390770000001');
    insert into public.inventory_components (id, sku, name, quality, stock_quantity, cost_price)
      values ('77000000-0000-0000-0000-000000000011', 'UP-P-1', '升级配件', 'compatibile', 5, 10);
    insert into public.inventory_items (id, sku, name, stock_quantity, cost_price, retail_price)
      values ('77000000-0000-0000-0000-000000000021', 'UP-I-1', '升级商品', 10, 5, 20);
    insert into public.repair_orders (id, customer_id, model_id, imei_sn, problem_description, status, total_price, deposit)
      values ('77000000-0000-0000-0000-000000000031', '77000000-0000-0000-0000-000000000001',
              770001, 'UP-IMEI-1', '升级工单屏幕', 'completed', 120, 20);
    insert into public.repair_order_parts (repair_order_id, component_id, quantity, unit_price)
      values ('77000000-0000-0000-0000-000000000031', '77000000-0000-0000-0000-000000000011', 2, 10);
    insert into public.transactions (type, amount, category, payment_method)
      values ('expense', 15, 'Altro', 'cash');
" >/dev/null

BEFORE_RO="$(db_query "$DB_PRODLIKE" "select count(*) from public.repair_orders")"
BEFORE_CUSTOMERS="$(db_query "$DB_PRODLIKE" "select count(*) from public.customers")"
BEFORE_STOCK="$(db_query "$DB_PRODLIKE" "select stock_quantity from public.inventory_components where sku = 'UP-P-1'")"
BEFORE_TX="$(db_query "$DB_PRODLIKE" "select count(*) from public.transactions")"

# 一次性应用第二至第七阶段全部增量迁移（生产演练：逐个文件、按序）
apply_p0_p4 "$DB_PRODLIKE" >/dev/null

assert_eq "$BEFORE_RO" "$(db_query "$DB_PRODLIKE" "select count(*) from public.repair_orders")" \
    "升级后维修单数量不变（历史数据保留）"
assert_eq "$BEFORE_CUSTOMERS" "$(db_query "$DB_PRODLIKE" "select count(*) from public.customers")" \
    "升级后客户数量不变"
assert_eq "$BEFORE_STOCK" "$(db_query "$DB_PRODLIKE" "select stock_quantity from public.inventory_components where sku = 'UP-P-1'")" \
    "升级不改动实际库存结存"
assert_eq "120.00" "$(db_query "$DB_PRODLIKE" "select total_price from public.repair_orders where imei_sn = 'UP-IMEI-1'")" \
    "升级不改写历史金额"
assert_eq "0" "$(db_query "$DB_PRODLIKE" "select count(*) from public.repair_orders where search_text is null")" \
    "升级回填 search_text（无遗漏）"
assert_eq "t" "$(db_query "$DB_PRODLIKE" "select search_text = public.repair_orders_search_text(ro) from public.repair_orders ro where ro.imei_sn = 'UP-IMEI-1'")" \
    "回填内容与原搜索函数一致"
assert_eq "t" "$(db_query "$DB_PRODLIKE" "select to_regclass('public.repair_orders_search_text_trgm_idx') is not null")" \
    "升级后搜索索引存在"
assert_eq "f" "$(db_query "$DB_PRODLIKE" "select has_table_privilege('authenticated','public.repair_orders','INSERT')")" \
    "升级到 P4 后旧表写入权限已收口（需先切 RPC 开关）"
assert_eq "0" "$(db_query "$DB_PRODLIKE" "select count(*) from public.api_requests")" \
    "升级过程未产生伪造的幂等请求记录"
assert_eq "$(db_query "$DB_PRODLIKE" "select count(*) from public.transactions")" "$BEFORE_TX" \
    "升级未重复记账/新增流水"

# 单号：序号超过 4 位时保留完整数字（A25 残余）
db_query "$DB_PRODLIKE" "select public.generate_tech_id('PY', 4)" >/dev/null
db_query "$DB_PRODLIKE" "select setval(
    (select format('public.%I', sequencename)::regclass from pg_sequences
      where schemaname='public' and sequencename = lower('seq_PY_' || to_char(now(), 'YYYY'))),
    10000, true)" >/dev/null
assert_eq "PY-$(date +%Y)-10001" "$(db_query "$DB_PRODLIKE" "select public.generate_tech_id('PY', 4)")" \
    "单号超过 9999 时不再截断（生成 5 位序号）"

# ------------------------------------------------------------------------------
log "汇总"
printf 'PASS=%d FAIL=%d\n' "$PASS" "$FAIL"
if [[ "$FAIL" -gt 0 ]]; then
    exit 1
fi
printf '纯 PostgreSQL 验证全部通过。\n'
