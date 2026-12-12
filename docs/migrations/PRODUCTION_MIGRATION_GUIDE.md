# 生产 Supabase 无损迁移教程（第七阶段 7.5）

目标：把本仓库的 **19 个版本化迁移**安全应用到**已有真实业务数据**的生产 Supabase，
保留全部业务事实（客户、工单、库存、流水、保修、账号），尽可能无感升级。

> 本教程只描述步骤，**不授权执行**。连接生产、备份、迁移、GitHub 推送、Cloudflare 部署
> 都需要用户逐项确认。仓库脚本默认拒绝生产主机名，且不会自动 repair 迁移历史。

相关文档：`PRODUCTION_CHECKLIST.md`（逐项勾选）、`docs/deploy/RELEASE_PLAN.md`（发布顺序）、
`docs/deploy/ROLLBACK_PLAN.md`（失败与回滚）、`docs/PERFORMANCE.md`（新增索引的影响）。

---

## 0. 现状与前提

| 项 | 现状 |
| --- | --- |
| 前端 | GitHub 生产分支 → **Cloudflare Pages** 自动构建部署（保持；构建 `npm run build`、输出 `dist`） |
| 数据库 | Supabase 官方托管，已有真实业务数据与账号；**未应用任何本仓库迁移** |
| 迁移 | 19 个（baseline + A02 + P0×5 + P1 + P2 + P3 + P4 + 4.1–4.4 + 7.1–7.4） |
| 本地验证 | `db reset` 21 迁移、pgTAP 16 文件/241 断言、集成 14、纯 PG runner 175、E2E 29、容器通过 |

**假设不确定时一律停下来取证**，不要"按经验"跳过。生产若有 SQL Editor 手工改过的结构，
第 3 步的只读核对会显示差异，必须逐条评估后再决定是否 repair/桥接。

---

## 1. 角色与工具准备

| 角色 | 职责 |
| --- | --- |
| 授权人（店主/负责人） | 批准维护窗口、GO/NO-GO、业务暂停与恢复 |
| 执行人（运维/DBA） | 备份、迁移、验证、记录 |
| 业务验证人（店员/前台） | 迁移后立即跑真实业务冒烟（建单/收银/收货/交付） |

工具：

```sh
# Supabase CLI 固定版本（与仓库一致）
npx supabase --version          # 期望 3.6.0
# PostgreSQL 客户端（pg_dump 版本必须 >= 生产服务端版本，Supabase 目前为 17）
psql --version
pg_dump --version
```

> 若本地 `pg_dump` 版本低于生产，请用 Supabase Dashboard 的备份/`supabase db dump`，
> 或在同版本容器中执行（见 `scripts/prod/backup-restore-drill.sh` 的 `DOCKER_DB` 模式）。

**记录模板**（每次操作都填）：

```
日期/时间（含时区）：
执行人：
目标项目 ref：
当前迁移批次/文件：
备份位置与时间点：
验证结果（对账 diff / 冒烟结论）：
异常与处理：
```

---

## 2. 项目连接（CLI）

```sh
# 只读登录（令牌不要写进 shell 历史，可用环境变量 SUPABASE_ACCESS_TOKEN）
npx supabase login
npx supabase link --project-ref <PROJECT_REF>
```

- 项目 ref 在 Dashboard → Project Settings → General。
- `link` 会在本地生成 `supabase/.temp/`（已 gitignore）；
- **不要**执行 `supabase db pull`：它会用生产结构覆盖本地迁移历史，破坏版本化路径。
- 如果不能使用 CLI（网络/权限限制），全流程都可以在 Dashboard SQL Editor 手工执行，
  但迁移历史无法自动登记，见第 4 步的"无历史库"处理。

---

## 3. 生产只读核对（第一步，不改任何东西）

### 3.1 Dashboard 方式

1. Dashboard → **SQL Editor** → New query；
2. 打开 `scripts/prod/readonly-audit.sql`，**分段**执行（文件里用 `[0] [1] …` 标注）；
3. 把每节结果保存（CSV 或截图），脱敏后附到工单。

重点看：

| 节 | 看什么 | 期望 |
| --- | --- | --- |
| [0] | PostgreSQL 版本、扩展 | 17.x；`pg_trgm` 可用（第七阶段索引需要） |
| [1] | `supabase_migrations.schema_migrations` | 存在且内容可解释；不存在 → 第 4 步"无历史" |
| [3] | `generate_tech_id` 的所有者与 ACL | 所有者应为 `postgres`；客户端无 EXECUTE |
| [4] | `app_*` 是否对客户端开放 | 0 行（4.4 之前可能非 0，属预期） |
| [5] | `anon/authenticated` 表级权限 | 交易表写权限应为 0（P4 后） |
| [7] | 外键缺索引 | 第七阶段前会有大量行，属基线现状 |
| [9][10] | 行数、单号重复、序列 | **重复单号必须为 0**，否则先在副本评估 |
| [11] | 数据异常（负库存、空单、重复收入…） | 记录数量；**不自动修复** |
| [12] | auth 用户与 profiles 对应 | 无档案用户/无用户档案应为 0（否则登录会失败） |

### 3.2 CLI 方式（可选，只读）

```sh
npx supabase migration list --linked     # 生产已登记 vs 本地待应用
npx supabase db dump --linked -f prod-schema.sql --schema public   # 结构（不含数据）
```

> `db dump` 输出到本地文件，不要提交到 Git；包含结构信息，按敏感资料处理。

### 3.3 必须停止迁移的情况

- 存在重复 `readable_id`（P4 的唯一索引会失败）；
- `auth.users` 与 `profiles` 不对应（会导致登录/RLS 异常，属历史问题，需要业务决定）；
- 生产结构与基线差异巨大（例如缺表/缺列）且无法解释来源；
- 生产已有同名对象但定义不同（策略/触发器/函数），且无法判断是否有外部脚本依赖。

---

## 4. Baseline 与迁移历史对齐（7.5.3）

三种情况，处理方式不同：

### A. 生产由 Supabase 迁移创建，但没有本仓库的 baseline 记录

（最常见：库是用 `schema.sql`/SQL Editor 建的，或由其他工具建库后接手的）

若第 3 步确认生产**已具备基线结构**（表/视图/函数/触发器/策略齐全，且与 baseline 语义一致），
可以**只登记版本、不执行基线 SQL**：

```sh
# 方式 1：CLI（推荐，会写入 supabase_migrations.schema_migrations）
npx supabase migration repair --status applied 20260101000000 --linked

# 方式 2：本仓库脚本（等价，需双开关；会做存在性检查）
bash scripts/prod/apply-migrations.sh --db "$PROD_DB" --repair-baseline --confirm
```

**禁止**：对已有业务库执行 `20260101000000_baseline_schema.sql`（它会重建策略/触发器，
覆盖线上手工修改，且可能与现有数据冲突）。

### B. 生产已有部分迁移（例如手工跑过 A02）

用 `migration list --linked` 对照，只登记"确实已执行且结构一致"的版本。
若不确定某个版本是否执行过，用第 3 步的结构查询核对它的标志性对象，例如：

| 版本 | 标志 |
| --- | --- |
| `20260102000000`（A02） | `generate_tech_id` 的 `proconfig` 含 `search_path=` 且客户端无 EXECUTE |
| `20260201000100`（P0 基座） | 存在 `api_requests`、`document_events`，`repair_orders.version` 列 |
| `20260205000000`（P4） | `repair_orders` 上 `authenticated` 无 INSERT 权限 |
| `20260304000000`（4.4） | 存在 `partner_inventory_view` 且 `anon` 无 SELECT |
| `20260402000000`（7.2） | 存在 `repair_orders_customer_id_idx` |

### C. 生产结构与本仓库不一致（有手工列/函数/策略）

- 先记录差异（只读）；
- 评估差异是否与本仓库迁移冲突（同名对象、同列不同类型、同名策略不同语义）；
- 若冲突：写**桥接迁移**（在 `supabase/migrations/` 之后追加一个兼容迁移，先 `drop` 冲突对象再建，
  或在迁移里做存在性判断），在隔离副本演练后再上生产；
- **不要**用 `db pull` 覆盖本地迁移，也不要在生产先手工改结构再 repair。

---

## 5. 备份与恢复（7.5.5）

### 5.1 先确认套餐能力

Dashboard → **Database → Backups**：

- [ ] 是否有每日自动备份、保留天数；
- [ ] 是否启用 **PITR**（付费附加），可恢复到的时间粒度；
- [ ] 备份是否包含 Auth 用户、Storage 对象（通常分开）；
- [ ] Edge Functions 与项目配置不在数据库备份内（需单独记录）。

### 5.2 迁移前必须有两份备份

1. **平台备份/PITR 时间点**：记录时间（含时区）与保留期；
2. **逻辑备份**（可离线校验）：

```sh
# 结构 + 数据（推荐，异地保存；不要提交 Git）
npx supabase db dump --linked -f backup-schema.sql
npx supabase db dump --linked -f backup-data.sql --data-only
# 或本仓库脚本（本机/副本演练；生产请用 Dashboard/CLI 备份）
DOCKER_DB=<pg17-container> bash scripts/prod/backup-restore-drill.sh <源库>
```

### 5.3 恢复演练（隔离副本，必做）

```sh
# 在本机 Supabase 或独立 PostgreSQL 17 中恢复逻辑备份，并运行对账
psql "$RESTORE_DB" -f backup-schema.sql
psql "$RESTORE_DB" -f backup-data.sql
bash scripts/prod/reconcile.sh after "$RESTORE_DB"   # 与生产 before 快照对比
```

**RPO / RTO 说明**：

| 项 | 现实值（取决于套餐） |
| --- | --- |
| RPO（可接受丢多少数据） | 每日备份：最多 24h；有 PITR：分钟级 |
| RTO（多久恢复） | 平台恢复通常 10–60 分钟；逻辑恢复取决于库大小 |
| 迁移窗口内新写入 | 若必须恢复旧备份，窗口内的新单据会丢失 → **优先用 PITR 恢复到"迁移前一刻"**，或暂停写入 |

**若迁移失败但数据未损坏**：不要整库恢复（会丢新单据），按 `ROLLBACK_PLAN.md` 回滚迁移本身
（索引/函数/权限都有回滚脚本）。

---

## 6. 迁移前对账快照

```sh
# 只读；生成 scripts/prod/out/reconcile-before.txt
bash scripts/prod/reconcile.sh before "$PROD_DB"
```

同时记录：行数、已确认收入/支出合计、库存合计、单号最大值、角色分布（脚本已覆盖）。
**把这些值抄到工单**，迁移后逐项对比。

---

## 7. 分批迁移（Expand → Migrate → Contract）

### 7.1 批次划分

| 批次 | 文件 | 性质 | 前置 | 旧前端影响 |
| --- | --- | --- | --- | --- |
| **1 兼容扩展** | `20260102000000`(A02) + `20260201000000`…`20260201000400` + `20260202000000` + `20260203000000` + `20260204000000` | 加法（新表/列/函数/事件键），单号函数加固 | 无 | 无（旧页面继续可用） |
| **2 收口** | `20260205000000`(P4) | 唯一单号、约束 VALIDATE、撤销旧表写权限 | **前端已全部切到 RPC 并验证** | **会失败**（设计如此） |
| **3 第四阶段** | `20260301000000` … `20260304000000` | 加法 + 收紧（保修/配件/报表/权限） | 批次 1 | 旧前端需能容忍新列；伙伴报价改走视图 |
| **4 第七阶段** | `20260401000000`(单号不截断) + `20260402000000`(索引) + `20260403000000`(搜索列) + `20260404000000`(权限纵深) | 函数替换 / 索引 / 新列+触发器 / 权限收紧 | 批次 1 | 无（旧搜索函数保留） |

> 与旧文档的差异：批次 3（第四阶段）**可以放在前端切换之前**，因为它是加法+策略收紧，
> 只要旧前端不依赖被收紧的能力（伙伴直读配件表、员工财务写）。若当前线上前端版本未知，
> 先确认前端版本再决定 3 与 2 的先后。

### 7.2 执行（逐批、逐文件）

```sh
# 先 dry-run，确认文件清单
bash scripts/prod/apply-migrations.sh --db "$PROD_DB" --batch 1 --list

# 执行（每个文件单事务 + lock_timeout/statement_timeout，失败即停）
bash scripts/prod/apply-migrations.sh --db "$PROD_DB" --batch 1 --apply \
  --lock-timeout 5s --statement-timeout 15min
```

脚本行为：

- 连接串从 `--db` 传入，**不要**写进脚本或 Git；
- 每个文件 `-1`（单事务）+ `set local lock_timeout/statement_timeout`；
- 失败时打印文件名并退出，**不会**继续下一批；
- 若库有 `supabase_migrations.schema_migrations`，成功后幂等登记版本。

**Dashboard 等价操作**：SQL Editor 打开对应文件 → Run。注意 Dashboard 不能设置
`lock_timeout`，建议先执行：

```sql
set lock_timeout = '5s';
set statement_timeout = '15min';
-- 然后粘贴单个迁移文件内容
```

### 7.3 每批的前置与验收

#### 批次 1（兼容扩展）

- 前置：第 3 步只读核对通过；备份完成。
- 验证（SQL）：

```sql
select to_regclass('public.api_requests') is not null as has_api_requests,
       to_regclass('public.document_events') is not null as has_events,
       exists (select 1 from information_schema.columns
               where table_schema='public' and table_name='repair_orders' and column_name='version') as has_version;
select has_function_privilege('authenticated','public.generate_tech_id(text,integer)','EXECUTE'); -- 期望 false
```

- 冒烟：**旧前端**建一张维修单、开一单零售、做一次入库。
- 回滚：A02 回滚脚本（`supabase/rollbacks/20260102000000_*.rollback.sql`）；P0–P3 为加法，
  回滚以关闭功能开关/恢复触发器函数为主（数据不回滚）。

#### 批次 3（第四阶段）

- 前置：批次 1 通过；已确认线上前端版本能接受新增列（旧前端读旧列，视图保留旧列）；
  已确认合作商报价页版本（旧版直读配件表会在 4.4 后不可用）。
- 只读预检（迁移前）：

```sql
-- claimed 但无进行中返修的保修
select count(*) from public.warranties w
where w.status='claimed' and not exists (
  select 1 from public.repair_orders ro
  where ro.warranty_id=w.id and ro.status not in ('cancelled','delivered'));
-- 无兼容机型的配件
select count(*) from public.inventory_components c
where not exists (select 1 from public.component_compatibility cc where cc.component_id=c.id);
-- 财务分类文本分布
select coalesce(category_key, category), type, count(*), sum(amount)
from public.transactions group by 1,2 order by 3 desc;
```

- 验证：`partner_inventory_view` 存在且 `anon` 无 SELECT；`warranties` 有 `voided_at/void_reason`；
  `transactions.category_key` 已回填；`v_business_overview` 可查询。
- 冒烟：管理员作废一张保修；合作商账号登录报价页。
- 回滚：加法迁移无专门回滚脚本；**不要**删列（已参与统计）；必要时关闭前端入口。

#### 批次 4（第七阶段）

- 前置：批次 1/3 通过；`pg_trgm` 可用（不可用时脚本会跳过 trigram 索引，功能不受影响）。
- 执行注意：
  - 索引创建需要 **SHARE 锁**（不阻塞读、阻塞写）；小表毫秒级，大表请在低峰执行；
  - 若 `repair_orders`/`transactions` 超过百万行，建议改用 `CREATE INDEX CONCURRENTLY`
    （不能在事务块内执行，需在 SQL Editor 逐条执行，或由 DBA 维护窗口执行）；
  - `20260403` 的回填是**一条可重入 UPDATE**；大表请先在低峰执行
    `scripts/prod/backfill-repair-search-text.sql`（分批），再执行迁移（迁移只处理剩余行）。
- 验证：

```sql
select to_regclass('public.repair_orders_customer_id_idx') is not null as fk_idx,
       to_regclass('public.repair_orders_search_text_trgm_idx') is not null as search_idx,
       count(*) filter (where search_text is null) as missing_search_text,
       count(*) filter (where search_text is distinct from public.repair_orders_search_text(ro)) as mismatched
from public.repair_orders ro;
```

- 回滚：`supabase/rollbacks/2026040{1,2,3,4}000000_*.rollback.sql`（索引/列/权限；基线与数据不受影响）。

#### 批次 2（P4 收口）

- 前置（**必须全部满足**）：
  - 新前端已部署且所有 `VITE_TX_*` 构建为 `rpc`；
  - 生产验证：维修建单/保存/交付、零售结账、采购收货、库存调整、手工收支全部走 RPC 成功；
  - 旧前端已无在线用户（缓存/书签会过期，但最好在维护窗口执行）；
  - 已确认没有外部脚本/BI 直接写交易表。
- 验证：

```sql
select has_table_privilege('authenticated','public.repair_orders','INSERT');  -- false
select count(*) from (select readable_id from public.repair_orders group by readable_id having count(*)>1) d; -- 0
```

- 回滚：`supabase/rollbacks/20260205000000_p4_closing.rollback.sql`（恢复表级写权限；
  单号唯一索引保留，不影响业务）。

### 7.4 失败处理

- 任何一批失败：**停止**，不要继续下一批；
- 单文件事务会整体回滚，数据库保持该文件执行前的状态；
- 查看 `scripts/prod/out/` 与 psql 错误；区分：
  - 锁超时（`55P03`）：等低峰或降低锁竞争后重试同一文件；
  - 语句超时（`57014`）：拆分（大表索引改 `concurrently`）；
  - 数据冲突（唯一/非空/检查约束）：先只读定位冲突行，写桥接迁移或人工决策，**不要**删数据；
- 需要整库回退时按 `ROLLBACK_PLAN.md` 评估（优先 PITR 到迁移前一刻，其次逻辑恢复 + 重放窗口内单据）。

---

## 8. 前端发布（GitHub → Cloudflare **Pages**）

**不要**把数据库迁移放进 Cloudflare 构建命令或每次 push 的自动流程。

推荐顺序（详见 `docs/deploy/RELEASE_PLAN.md`）：

1. 批次 1 + 3 + 4 完成并验证（此时旧前端仍可工作）；
2. Cloudflare 构建环境变量确认：`VITE_SUPABASE_URL`、`VITE_SUPABASE_PUBLISHABLE_KEY`、
   `VITE_TX_SALES=REPAIR=PURCHASE=STOCK=TRANSACTION=CATALOG=rpc`；
3. 推送生产分支 → Cloudflare 自动构建（**这是第一次允许的 push**）；
4. 验证实际部署版本（页面构建号/`document.title`/首页资源哈希）与业务冒烟；
5. 批次 2（P4）收口；
6. 观察 24–48h，处理旧客户端残留（提示刷新、缓存版本）。

若第 2 步发现新版前端有阻塞问题：**回滚前端**（Cloudflare 回退到上一版本），
数据库保持加法状态，业务继续用旧前端（此时尚未执行 P4，legacy 仍可用）。

---

## 9. 迁移后验证（7.5.7）

```sh
bash scripts/prod/reconcile.sh after "$PROD_DB"
bash scripts/prod/reconcile.sh diff        # 必须无差异（允许新增的只有审计/幂等/新列）
```

再人工核对：

- [ ] Dashboard 收入 = 迁移前记录的已确认收入（允许迁移窗口内新增）；
- [ ] 库存合计（配件/商品）与迁移前一致（允许窗口内业务变化）；
- [ ] 随便打开 3 张历史工单：明细、金额、保修、状态一致；
- [ ] 客户搜索、维修搜索（新前端）能命中历史客户与历史单号；
- [ ] 合作商账号只能看到伙伴价与"是否有货"；
- [ ] 前台无法访问 `/settings/staff`、`/finance/transactions/create`（路由 + 数据库双重）；
- [ ] Cloudflare 构建产物与本地 `npm run build` 的哈希一致（或构建日志可解释）。

---

## 10. GO / NO-GO

**GO（全部满足）**

- [ ] 第 3 步只读核对完成，重复单号 0、auth/profile 对应完整；
- [ ] 备份完成并已在隔离副本恢复验证；
- [ ] 批次 1/3/4 在**隔离副本的完整演练**（含数据）通过；
- [ ] 维护窗口与业务暂停已确认（建议 30–60 分钟）；
- [ ] 回滚脚本、执行人、验证人、联系渠道就绪；
- [ ] 前端版本与 `VITE_TX_*` 目标值确认。

**NO-GO（任一出现即停止）**

- [ ] 发现重复单号/负库存/重复收入且业务未确认处理方式；
- [ ] 生产结构与基线差异无法解释或有外部依赖；
- [ ] 备份不能恢复；
- [ ] 生产 `pg_trgm` 不可用且不接受无搜索索引（可延后批次 4）；
- [ ] 维护窗口内仍有必做的业务写入且无法暂停；
- [ ] 前端开关或版本不确定。

---

## 11. 时间窗估算（仅供参考）

| 步骤 | 预计 |
| --- | --- |
| 只读核对 + 记录 | 30–60 min |
| 备份 + 恢复演练 | 20–40 min（取决于库大小） |
| 批次 1 | 1–3 min |
| 批次 3 | 1–3 min |
| 批次 4（10 万行以下） | 5–15 min（回填 + 索引） |
| 前端构建 + 部署 | 5–15 min（Cloudflare） |
| 批次 2（P4） | 1–5 min（约束 VALIDATE 视数据量） |
| 业务冒烟 + 对账 | 20–30 min |

> 大表（> 100 万行）请把批次 4 拆成多个低峰时段，使用 `CREATE INDEX CONCURRENTLY`，
> 并把 `search_text` 回填脚本提前执行。
