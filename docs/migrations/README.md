# 数据库迁移机制（A08）

基线 `3965bf0` 只有一个 `schema.sql` 快照：按文件顺序执行时，`repair_orders` 在创建时引用了尚未创建的 `warranties`，两者互相引用形成循环外键；多条 `CREATE POLICY` 没有先处理同名对象，重放会中断。本目录把数据库变成**有顺序、可重放、可在隔离环境验证**的迁移集合，并提供回滚脚本与生产执行清单。

**验证状态（第七阶段）**：**21 个迁移**已在本地 Supabase（CLI 3.6.0 + PG 17.12）与纯 PostgreSQL 16 实测：
`db reset` 21 迁移、pgTAP 16 文件/241 断言、纯 PG runner 175 断言（含"模拟生产库增量升级 + 数据保真"演练）、
集成 14、Playwright 29。生产库未访问；升级按 [生产迁移指南](PRODUCTION_MIGRATION_GUIDE.md) 与
[检查清单](PRODUCTION_CHECKLIST.md) 执行。

## 目录与权威性

| 路径 | 作用 |
| --- | --- |
| `supabase/migrations/` | 唯一的安装/升级入口。按文件名时间戳顺序执行，已应用的迁移视为不可修改。 |
| `supabase/proposals/` | 待审批 SQL（A01 角色加固）。CLI 不执行，批准后移到 `migrations/`。 |
| `supabase/rollbacks/` | 对应迁移的回滚脚本（A02、A01），已在隔离环境实测。 |
| `supabase/tests/` | pgTAP 回归，`supabase test db` 执行（4 个文件 28 断言）。 |
| `supabase/tests-proposed/` | 需先应用提案才执行的测试（A01，11 断言）。 |
| `supabase/harness/` | 无 Docker 时的纯 PostgreSQL 兼容层与验证 runner（21 迁移 + 生产升级演练）；P4 预检脚本。 |
| `scripts/prod/` | 生产只读核对 SQL、分批迁移执行器、对账、备份恢复演练、本机生产模拟演练（全部默认拒绝生产主机）。 |
| `scripts/bench/` | 性能基线与索引 A/B 测量（合成数据，仅本地）。 |
| `supabase/config.jsonc` | 本地 CLI 配置（`project_id`、端口、迁移开关）。CLI 固定为开发依赖 `supabase@3.6.0`：`config.jsonc` 格式与 CLI 大版本绑定。 |
| `schema.sql`（根目录） | 基线快照，仅用于对照阅读，不再是安装入口。 |

## 第三阶段新增迁移（P0–P4）

`20260201000000` 枚举 → `20260201000100` 基座 → `20260201000200` 内部函数 → `20260201000300` 回填 → `20260201000400` 权限 → `20260202000000` 零售 → `20260203000000` 维修 → `20260204000000` 采购/库存 → `20260205000000` 收口。回滚：`supabase/rollbacks/20260205000000_p4_closing.rollback.sql`（P4，已实测）；P0–P3 为加法迁移，回滚以关闭开关/恢复触发器函数为主，数据不回滚。

## 第七阶段新增迁移（7.1–7.4）

| 文件 | 内容 | 风险 |
| --- | --- | --- |
| `20260401000000_p7_readable_id_no_truncation.sql` | 单号超过 digits 时保留完整序号（A25 残余；基准 24k 单复现冲突） | 低：函数替换，格式在 ≤9999 时不变 |
| `20260402000000_p7_performance_indexes.sql` | 53 个索引（外键、排序、状态过滤、trigram 搜索） | 中：创建时 SHARE 锁（不阻塞读），大表用 CONCURRENTLY |
| `20260403000000_p7_repair_search_index.sql` | `repair_orders.search_text` 存储列 + 触发器 + 回填 + trigram 索引；原计算函数保留 | 中：新增列与回填；旧前端不受影响 |
| `20260404000000_p7_security_hardening.sql` | 撤销客户端 TRUNCATE/REFERENCES/TRIGGER 与视图写权限 | 低：纯授权收口 |

回滚脚本：`supabase/rollbacks/2026040*`。搜索列回滚必须与前端版本成对执行。

## 第四阶段新增迁移（4.1–4.4）

| 文件 | 内容 | 依赖 |
| --- | --- | --- |
| `20260301000000_p4_1_warranty_lifecycle.sql` | 保修有效状态函数、`voided_at/void_reason`、`api_warranty_void`、取消释放、过保交付处理、`v_warranty_claim_chain` | P2 |
| `20260302000000_p4_2_component_atomic.sql` | `api_component_save`/`api_component_delete`、`repair_order_parts.cost_price` 快照与触发器 | P4（列级授权） |
| `20260303000000_p4_3_reporting.sql` | `transactions.category_key`（含映射与回填）、`sales_order_items.cost_price` 快照、业务日统计/毛利/概览视图、重建 `dashboard_*` | P0–P4 |
| `20260304000000_p4_4_access.sql` | 合作商机型/品牌读取、`partner_inventory_view`（definer + 最小字段）、员工财务只读、客户不可删除、改价守卫、`api_transaction_create` 仅管理员 | P4、4.1–4.3 |

均为**加法 + 收紧**迁移，可重复执行（`create or replace` / `if not exists` / `drop policy if exists` / 幂等回填）。
统计视图保留原列顺序并追加新列（`dashboard_category_stats` 亦保留旧列 `category`），未升级的前端不会因缺列空白。

4.4 额外做安全收口：除 `app_finance_category_key`、`app_warranty_effective_status`（供 security_invoker 视图使用）外，
所有 `app_*` 内部函数收回 `PUBLIC/anon/authenticated` 的 EXECUTE；固定相关函数 `search_path`；
`anon` 收回全部业务/报表视图的 SELECT。

**升级验证（本机 Supabase PostgreSQL 17.12）**：第三阶段库（11 个迁移）按序应用 4.1 → 4.2 → 4.3 → 4.4 成功，
随后 13 个 pgTAP 文件 184 断言通过；纯 PostgreSQL 16 runner 109 PASS（含安装/重放/回滚/并发/权限）。

## 执行顺序

| 顺序 | 文件 | 内容 | 风险级别 |
| --- | --- | --- | --- |
| 1 | `migrations/20260101000000_baseline_schema.sql` | 由 `schema.sql` 派生的完整基线：建枚举/表/视图/函数/触发器/RLS。只修可重放性：循环外键拆成建表后按存在性 `ALTER TABLE`、策略前补 `DROP POLICY IF EXISTS`、`pg_cron` 缺失时跳过扩展 | 只用于空库；**禁止**重放到已有库 |
| 2 | `migrations/20260102000000_a02_readable_id_hardening.sql` | A02：加固 `generate_tech_id`（固定 `search_path`、前缀白名单、`digits` 归一、advisory lock 建序列）并收紧 EXECUTE | 中：影响四类单号插入；已实测 |
| 待批准 | `proposals/20260103000000_a01_signup_role_hardening.proposed.sql` | A01：建档不采用客户端 role、删除自助建档策略、role 变更守卫、删除默认角色 | 高：影响开户流程；**阻塞于外部 create-user** |

## 空库安装与验证

```sh
# 方式 A：完整本地 Supabase（需要 Docker）
npm run db:start
npm run db:reset        # 顺序应用全部迁移
npm run test:db         # pgTAP：结构 / A02 / 备注 / 插入路径（28 断言）
npm run test:integration  # 需要 TEST_SUPABASE_*（见 .env.example）

# 方式 B：纯 PostgreSQL 16（无需 Docker；需要 psql、pg_prove、pgTAP）
npm run db:verify       # 44 项断言：安装/重放/升级/回滚/并发/原子性
```

`db:verify` 使用 `supabase/harness/00_supabase_shim.sql` 模拟 Supabase 的角色、`auth.users`、`auth.uid()` 与表级授权；它**不**模拟 PostgREST/GoTrue，因此不能替代集成测试。

本地验证结果（2026-12-10）：

- 本地 Supabase：`db reset` 应用 2 个迁移成功；`supabase test db` 4 文件/28 断言通过；集成测试 9/9 通过。
- 纯 PostgreSQL 16：runner 44 PASS / 0 FAIL（含基线重放、A02 重放不重置序列、A02 回滚后再升级、并发 12 会话单号唯一、失败请求整体回滚）。
- A01 提案：在本地 Supabase 应用成功，`tests-proposed` 11 断言通过；应用后集成测试仍 9/9 通过。

## 已部署库的升级

生产库已有全部对象，**唯一需要应用的是增量迁移**。完整步骤、只读取证 SQL、验收与回滚触发条件见 [生产迁移检查清单](PRODUCTION_CHECKLIST.md)。

关键点：

1. 不要用 `supabase db push` 直接推送全部迁移——它会把基线也当成待应用迁移。先把基线在迁移历史中标记为已应用（`supabase migration repair --status applied 20260101000000`），确认待推送列表只剩 A02；若线上结构与基线不一致，先记录差异并停止。
2. 没有迁移历史/不允许 CLI 直连时，由 DBA 在维护窗口内单事务执行 A02 文件。
3. 升级前做可恢复备份，并在隔离副本演练一遍（应用 → 验收 → 回滚 → 再升级）。
4. A01 与 A02 不同批：A01 需先解除 `create-user` 阻塞并确认注册已关闭。

## 兼容性说明

- **单号格式不变**：`PREFIX-YYYY-NNNN`。旧实现用未加引号的动态 SQL 建序列，实际名为小写 `seq_ro_2026`；新实现显式 `lower(...)`，复用同一序列，不从 1 重新计数（已验证：重放迁移后 `MC-…-0001 → 0002`）。
- **`digits` 语义**：旧实现 `lpad` 在序号超长时截断；新实现把 `digits` 归一到 4–10，默认仍 4 位，序号超过 9999 时不再截断（A25 的一部分）。
- **`prefix` 收紧**：仅允许 2–4 位大写字母（现有 `RO`/`SO`/`PO`/`WAR` 均符合）；其他前缀直接调用会收到 `22023`。
- **执行权限**：A02 撤销 `anon`/`authenticated`/`PUBLIC` 对 `generate_tech_id` 与 `set_readable_id_trigger` 的 EXECUTE，触发器函数改为 `SECURITY DEFINER`；已验证员工插入仍成功、直接调用被拒。
- **RLS/策略**：基线只增加 `DROP POLICY IF EXISTS`，策略内容与 `schema.sql` 一致，不改变现有可见范围。
- **`pg_cron`**：扩展不可用时只提示并跳过；保修过期调度仍是注释，部署状态待核实（A12）。
- **循环外键**：`ALTER TABLE` 使用默认约束名（`repair_orders_warranty_id_fkey`、`warranties_repair_order_id_fkey`），并用存在性检查包裹，使基线可重放。
- **A01 兼容性**：见 `SECURITY_A01_A02.md`；`create-user` 若依赖元数据 role，需要同步改造。

## 回滚方案

| 迁移 | 回滚脚本 | 已实测 |
| --- | --- | --- |
| 基线 | 空库：删除/重建（`npm run db:reset`）；已有库：从升级前快照恢复，**不要**重放基线 | — |
| A02 | `supabase/rollbacks/20260102000000_a02_readable_id_hardening.rollback.sql`（恢复旧函数体与 PUBLIC 权限） | 是：回滚后仍能建单、可再次升级 |
| A01 | `supabase/rollbacks/20260103000000_a01_signup_role_hardening.rollback.sql`（恢复旧触发器、默认角色、自助建档策略） | 是：策略与默认值恢复 |

回滚不会删除 `seq_*` 序列，也不修改历史 `readable_id`。A02 回滚会重新暴露注入/权限风险，应尽快重新加固。

## 未验证事项

- 生产 Supabase 的 Postgres 主版本（本地 16；Supabase 默认配置 17）、扩展、函数所有者、表/列 GRANT、策略漂移。
- 生产迁移工具链（`supabase link/db push/migration repair`）在该项目上的实际可用性。
- 线上保修过期调度（`pg_cron`）的实际状态。
