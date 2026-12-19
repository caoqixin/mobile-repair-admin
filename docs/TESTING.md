# 测试基础设施（A18）

基线 `3965bf0` 没有测试脚本、测试目录或 CI。现在有四种互补的检查：**单元测试**（无外部依赖）、**pgTAP 数据库测试**、**supabase-js 集成测试**（本地 Supabase）、**纯 PostgreSQL harness**（无 Docker 时的 SQL 验证）。

## 分层与命令

| 层 | 命令 | 依赖 | 默认执行 |
| --- | --- | --- | --- |
| 类型检查 | `npm run typecheck` | 无 | 是（`check` 包含） |
| 数据库类型生成 | `npm run db:types`（需本地 Supabase） | 本机 Supabase/libpq | 结构变更后手动 |
| Lint | `npm run lint` | 无 | 是（`check` 包含） |
| 单元 | `npm test`（`test:watch` 监听） | 无 | 是（`check` 包含） |
| 生产构建 | `npm run build` | 无 | CI 执行 |
| pgTAP | `npm run db:reset && npm run test:db` | Docker + 本地 Supabase | CI 执行 |
| 集成 | `npm run test:integration` | 本地 Supabase + `TEST_SUPABASE_*` | CI 执行；本地无变量时整组跳过 |
| 纯 PG harness | `npm run db:verify` | PostgreSQL + pgTAP + pg_prove（无需 Docker） | 手动/可选 |
| 性能基准 | `WITH_INDEX=1 SCALE=3 bash scripts/bench/run-bench.sh` | 隔离 PostgreSQL | 手动 |
| 生产升级演练 | `bash scripts/prod/drill-local-migration.sh` | 隔离 PostgreSQL | 手动 |
| 备份恢复演练 | `DOCKER_DB=<pg> bash scripts/prod/backup-restore-drill.sh <src>` | 隔离 PostgreSQL | 手动 |
| 容器验收 | `npm run container:verify` | Docker | CI 执行 / 手动 |

提交前检查：`npm run check`（typecheck + lint + 单元测试）。

**第七阶段结果**：lint **0 错误 / 0 警告**、单元 **17 文件 / 161 用例**、pgTAP **22 文件 / 304 断言**、
集成 14、纯 PG runner **208 PASS**（含模拟生产库增量升级）、Playwright **29/29**、容器验收通过；
`db reset` **28 个迁移**（7.5 交付支付、7.6 备份恢复、7.7 保修连带作废、7.8 配件停用、7.9 报价视图分类、
7.10 视图授权、7.11 anon 写权限收口、7.12 库存出库原因分类、7.13 维修出库记收入）。另有性能基准（`scripts/bench`）、迁移/对账/备份演练（`scripts/prod`）。

**第六阶段结果**：lint **0 错误 / 0 警告**、单元 **13 文件 / 126 用例**、pgTAP 13 文件 / 184 断言、
集成 14、纯 PG runner 109、Playwright **29/29**（新增 6 个响应式/主题/角色用例）、容器验收通过；
`db reset` 15 个迁移、未新增迁移。

**第五阶段结果**：lint 0/0、单元 124、Playwright 23/23；数据库类型可重复生成（同库两次生成一致）。

**第四阶段收尾环境**：WSL 已加入 `docker` 组，本地 Supabase（PG 17.12）与 Docker 均可用，因此
`supabase db reset`（15 迁移）、`supabase test db`（13 文件/184 断言）、集成测试（14）、
Playwright 全量（23）与容器验收**均已实际执行**。

本机注意事项：

- WSL VM 空闲约 1 分钟会被回收，导致 Docker/Supabase 重启、测试出现 `ECONNREFUSED`；
  跑长测试时保持一个 `wsl -d Ubuntu-24.04 -- sleep 3600` 会话。
- Windows 的 Hyper-V 动态端口保留区间可能覆盖 54321–54323（`netsh int ipv4 show excludedportrange protocol=tcp` 可查）。
  临时办法是把 `supabase/config.jsonc` 的本地端口整体 +1000（完成后恢复）；永久办法是管理员执行 `net stop winnat && net start winnat`。
- `5173` 可能被系统占用，Playwright 使用 `E2E_PORT=5188`。
- 第五阶段实测：`supabase db reset` / `test db` 需要配置端口与运行端口一致——临时把
  `supabase/config.jsonc` 的本地端口 +1000，跑完 `git checkout -- supabase/config.jsonc` 恢复。
- 纯 PG runner 在 WSL 中若无 passwordless sudo（无法以 `postgres` 角色连原生 PG16），
  可用 Supabase 的 PostgreSQL 容器跑：
  `PGHOST=127.0.0.1 PGPORT=<db 端口> PGUSER=postgres PGPASSWORD=postgres DB_BASE=mr_p5 bash supabase/harness/run-plain-postgres.sh`。

## 第四阶段测试（4.1–4.5）

| 层 | 内容 | 状态 |
| --- | --- | --- |
| 单元 | `warranty.test.ts`（15）、`component.test.ts`（9）、`finance.test.ts`（14）、`repair-status.test.ts`（10）、`access-control.test.ts`（8，已按新矩阵更新） | 通过：9 文件 / 82 用例 |
| pgTAP | `100`（27）、`110`（18）、`120`（34）、`130`（23）；合计 13 文件 **184 断言** | 通过：本地 Supabase **PG 17.12** 与纯 PG 16 runner |
| 纯 PG runner | 15 个迁移的安装/重放/升级/回滚/并发/原子性/P4+4.4 权限 | **109 PASS / 0 FAIL** |
| 集成 | 4 文件 / 14 用例（含 4.4 合作商视图与财务只读） | 通过（本机 Supabase） |
| 浏览器 | `phase4.spec.ts`（8）+ `regression.spec.ts`（5：采购全流程、双会话并发、Dashboard 核对、双语+`VITE_TX_CATALOG`、P4+legacy） | **23/23 通过** |
| 浏览器（第六阶段） | `responsive.spec.ts`（6）：桌面侧栏/分组/无溢出、主题切换持久化、平板抽屉导航、手机列表与收银台、角色导航 | **29/29 通过** |
| 容器 | `npm run container:verify` | 通过（首页/2 个深链/静态资源/镜像无 `.env`）；另有 `docker build --no-cache` 全量构建通过 |

## 第三阶段测试（P0–P4）

- 单元：`tests/unit/services.test.ts`（开关、请求键、错误映射）。
- pgTAP：`050` 幂等/期初、`060` 零售核价/权限、`070` 维修状态机/冲销/返修、`080` 采购/库存/权限、`090` RPC 安全审计；`supabase test db` 共 9 文件 **82 断言**。
- 集成：`tests/integration/rpc-flows.test.ts` 通过 supabase-js 调用 RPC；总计 4 文件 **14 用例**。
- 纯 PG runner：**89 PASS**（含 P4 权限回滚/重新收紧）。
- 未覆盖：并发同一请求键的 HTTP 层压力、部分收货、零售退货。

## 单元测试（`tests/unit`）

| 文件 | 锁定的行为 |
| --- | --- |
| `repair-order-payload.test.ts` | A13：`additional_notes` 必进载荷、空值转 `null`、故障标签拼接、配件空行过滤、金额缺省 0 |
| `env.test.ts` | 客户端必需环境变量、错误信息不回显配置值、URL 形状 |
| `access-control.test.ts` | CASL 角色矩阵：admin/technician/front_desk/partner/未知角色 |
| `constants-i18n.test.ts` | 维修状态映射完整、建单选项是全集子集、中/意语言键集合一致、新增展示键存在、工具函数兜底 |
| `sales-cart.test.ts`（第五阶段新增，8） | 购物车：重复加入只加数量、超库存拒绝、减到 0 移除、合计、结算载荷只含 id/数量、空行归一 |
| `purchase-order.test.ts`（第五阶段新增，11） | 采购明细：配件/商品外键互斥、空行丢弃、回显 labelInValue、可比较行、日期格式化、RPC 状态机选项 |
| `stock-entry.test.ts`（第五阶段新增，6） | 手工库存变动：方向映射、目标互斥、原因回退、合计 |
| `dashboard.test.ts`（第五阶段新增，13） | Dashboard 派生（可空列归一、缺失=0）与报表行解析（数组/字符串 JSON、解析失败标记 `invalid`） |
| `services.test.ts`（第五阶段扩展，12） | 原有开关/请求键/错误映射 + `parseRpcEnvelope`（合法包、缺字段、可选字段缺失、非对象 document） |

## pgTAP（`supabase/tests`）

事务内执行并回滚；`supabase test db` 收集 `supabase/tests/*.sql`（不递归 `tests-proposed`）。

| 文件 | 覆盖 | 断言 |
| --- | --- | --- |
| `010_baseline_structure.test.sql` | 核心表/视图/函数/触发器存在，循环外键已补齐 | 13 |
| `020_a02_generate_tech_id.test.sql` | SECURITY DEFINER、固定 `search_path`、普通角色无 EXECUTE、非法前缀被拒、`digits` 归一 | 7 |
| `030_repair_notes.test.sql` | A13 备注写入/读回、未填为 NULL、显式清空 | 3 |
| `040_readable_id_insert_path.test.sql` | **关键**：收紧权限后 authenticated 仍能经触发器生成 RO/SO 单号；直接调用被拒；序号递增 | 5 |

`supabase/tests-proposed/090_a01_signup_role.test.sql`（11 断言）需要先应用 A01 提案，覆盖：元数据角色被忽略、role 无默认值、自助建档被禁、非管理员提权失败（含绕过 RLS 的守卫）、service_role 可授权、管理员读写不受影响。

## 集成测试（`tests/integration`）

通过 `@supabase/supabase-js` 直连**本机** Supabase（PostgREST + GoTrue + PostgreSQL）：

- `helpers/local-supabase.ts` 只允许 `localhost`/`127.0.0.1`/`::1`，否则抛错；缺少 `TEST_SUPABASE_URL`、`TEST_SUPABASE_ANON_KEY`、`TEST_SUPABASE_SERVICE_ROLE_KEY` 时整组跳过。
- 夹具由 service_role 现场创建（客户、品牌、型号、配件、商品），带随机后缀；测试账号使用 `example.test`。
- `repair-flow.test.ts`：A13 备注写后读、completed 扣件并生成维修出库单、delivered 生成保修与一笔维修收入。
- `inventory-sales.test.ts`：销售头记收入/行扣库存、采购收货入库并锁定已收货单。
- `access-control.test.ts`：匿名、员工、伙伴三种会话的读写边界。

这些断言记录的是**当前已部署规则**。修复 A03/A04/A05/A06 等的原子性时，要同步更新断言，让改动先在本地暴露差异。

### UI 截图与视觉验收（第六阶段）

```sh
# 需要本机 Supabase + 已登录可用的种子用户（E2E 账号）
# 1) 先启动带 RPC 开关的 dev/preview 服务（默认 http://127.0.0.1:5188）
# 2) 采集
node scripts/capture-ui.mjs --label before   # 重构前
node scripts/capture-ui.mjs --label after    # 重构后
```

- 采集 17 条路由 × 桌面 1440×900 / 平板 834×1112 / 手机 390×844，输出到
  `docs/ui-review/phase6/<label>/`，并写 `report.json`（整页横向溢出、控制台错误、页面路径）。该目录**不入库**，需要时本地重新采集。
- 仓库只保留“全部桌面 + 9 个关键页面的平板/手机”截图以控制体积；完整清单见 `report.json`。
- 脚本不参与 CI，不写入 `dist/`；使用合成数据与本地环境。

### 数据库类型生成（第五阶段）

```sh
npm run db:start
npm run db:types        # supabase gen types typescript --local --schema public
# 端口不是默认值时（例如被 Hyper-V 保留区间占用后 +1000）：
SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:55322/postgres npm run db:types
```

- 生成物 `src/types/database.generated.ts` **不要手工修改**，结构变更后重新生成；
- 脚本只接受本机连接串（`localhost`/`127.0.0.1`/`::1`），会过滤 CLI 写到 stdout 的连接提示；
- 有 `node` + `prettier` 时自动格式化，否则保留 CLI 原始输出（仍是合法 TS）并给出提示。

### 准备本地环境

```sh
npm run db:start
# 从 CLI 输出取本地 API URL 与 key（不要提交）
export TEST_SUPABASE_URL=http://127.0.0.1:54321
export TEST_SUPABASE_ANON_KEY=...
export TEST_SUPABASE_SERVICE_ROLE_KEY=...
npm run db:reset
npm run test:db
npm run test:integration
```

Windows PowerShell 用 `$env:TEST_SUPABASE_URL="..."`。

### 已验证（2026-12-10）

- `supabase db reset`：2 个迁移应用成功。
- `supabase test db`：4 文件 / 28 断言通过。
- `npm run test:integration`：3 文件 / 9 用例通过（基线状态）。
- 应用 A01 提案后：090 的 11 断言通过，集成测试仍 9/9 通过（验证 `create-user` 场景 B 的兼容路径）。
- A01 回滚脚本执行后：自助建档策略与 `front_desk` 默认值恢复。

## 本地启用 RPC 写入

本地库执行 `supabase db reset` 后已应用 P4（撤销旧表写权限）。若要在本地浏览器验证新路径，在本地 `.env` 或启动环境设置：

```sh
VITE_TX_SALES=rpc
VITE_TX_REPAIR=rpc
VITE_TX_PURCHASE=rpc
VITE_TX_STOCK=rpc
VITE_TX_TRANSACTION=rpc
VITE_TX_CATALOG=rpc   # 第四阶段：配件档案 + 兼容机型原子保存
```

无 Docker 时可直接用运行中的本地 Supabase 跑 pgTAP / 集成 / E2E（只连 127.0.0.1）：

```sh
# pgTAP（容器内的 psql 换成直连 54322）
PGHOST=127.0.0.1 PGPORT=54322 PGUSER=postgres PGPASSWORD=postgres   pg_prove -d postgres supabase/tests/*.test.sql

# 集成 + E2E（使用本地栈的标准 anon/service_role 开发密钥）
export TEST_SUPABASE_URL=http://127.0.0.1:54321
export TEST_SUPABASE_ANON_KEY=<本地 anon key>
export TEST_SUPABASE_SERVICE_ROLE_KEY=<本地 service_role key>
npm run test:integration
E2E_PORT=5188 npm run test:e2e    # 5173 在本机可能被占用
```

重新启动 `npm run dev`。默认（未设置）为 legacy，适用于尚未应用 P4 的生产环境。

## P4 迁移前检查（合成脏数据）

```sh
# Linux/WSL，以具备 CREATEDB 的角色运行
bash supabase/harness/verify-p4-preflight.sh
```

验证：重复单号/非法明细使 P4 在任何 DDL 前失败；修正后重新迁移成功；对账视图能发现负库存、空单、交付收入笔数异常。

## Playwright E2E

```sh
# 本地 Supabase 运行中，导出 TEST_SUPABASE_* 后：
npx playwright install chromium
npm run test:e2e          # Chromium；测试自动启动 Vite（VITE_TX_*=rpc）
npm run test:e2e:report   # 查看 HTML 报告
```

配置见 `playwright.config.ts`：只允许本机 Supabase；webServer 注入 `VITE_TX_*=rpc`；`test-results/` 与 `playwright-report/` 不入库。E2E 覆盖登录/角色、深链/语言、零售结账、网络中断同键重试、库存盘盈盘亏、维修建单→完成→交付、手工收支。第四阶段新增 `phase4.spec.ts`：维修取消、管理员冲销、保修返修（占用/释放）、作废保修、配件表单校验与无兼容行配件可编辑、合作商只读伙伴价、`/update-password` 可达、前台访问财务创建返回 403。**该文件在无 Docker 环境未执行**；采购流程与双会话并发仍由 pgTAP/集成层覆盖。

## 纯 PostgreSQL harness（`supabase/harness`）

无 Docker 的环境用普通 PostgreSQL 16 验证迁移 SQL、触发器、RLS 与函数权限：

```sh
# PostgreSQL 16 + pgTAP + pg_prove，以具备 CREATEDB 的角色运行
npm run db:verify
# 可选自定义库名前缀
DB_BASE=mr_verify npm run db:verify
```

Runner 会创建多个一次性数据库，依次验证：

1. 空库安装 + 基线/A02 重放（幂等）。
2. 增量升级（基线 → A02）与权限变化。
3. A02 回滚脚本 → 建单 → 再次升级。
4. A01 提案 + 提案测试。
5. 并发：新前缀 12 会话只建一个序列、12 个唯一单号；并发插入销售单单号唯一。
6. 单请求内失败回滚：配件数量非法时，状态、出库单、库存都不被部分写入。

`supabase/harness/00_supabase_shim.sql` 模拟 Supabase 的角色、`auth.users`、`auth.uid()` 和表级授权。它**不模拟** PostgREST/GoTrue，所以不能替代集成测试。

已验证结果（第四阶段收尾）：**109 PASS / 0 FAIL**（PostgreSQL 16.16 + pgTAP 1.3.2；13 个 pgTAP 文件 184 断言全部通过）。Runner 会保留 `mr_verify_*` 数据库便于排查，重复运行会自动重建；确认无用后可手动 `dropdb`。

## 容器验收（`scripts/verify-container.sh`）

```sh
npm run container:verify
```

构建镜像（占位公开配置）→ 启动 → 检查 `/`、`/repairs/create`、`/settings/staff`、`/assets/*.js` → 断言镜像内没有 `.env`。已验证通过。

## CI（`.github/workflows/ci.yml`）

- `quality`：`npm ci` → typecheck → lint → 单元测试 → build → 断言 `dist/_redirects`。
- `database`：Supabase CLI 3.6.0 → `supabase start` → `db reset` → `supabase test db` → 导出**本地**连接 → `test:integration`。
- `e2e`：本地 Supabase + Chromium Playwright（上传 `playwright-report`/`test-results`）。
- `container`：Docker 构建、启动、深链与 `.env` 检查。
- 只读权限（`contents: read`），不使用 secrets，不部署、不推送迁移、不连接生产。
- **未验证**：工作流尚未推送，首次运行结果待确认；本地 Playwright 需要 WSL/Docker 中的 Supabase 保持运行。

## 未覆盖与后续

- 触发器顺序与“头行分开提交”的原子性（A03/A04/A06/A27）：本次已验证**单个数据库请求**内失败会整体回滚；多个浏览器请求之间的原子性仍未解决，需要服务端事务/幂等键设计。
- MFA、找回密码邮件、打印与剪贴板（A10/A24/A21）：需要浏览器/邮件环境。
- 测试数据禁止真实客户电话、IMEI、员工邮箱；一律使用 `example.test` 与合成数据。

## 第七阶段新增（性能 / 生产准备）

| 层 | 内容 | 结果 |
| --- | --- | --- |
| pgTAP `140_p7_performance.test.sql` | 索引存在、搜索列触发器与一致性、单号不截断（setval 10000）、TRUNCATE/视图写权限、函数权限 | 26 断言，通过 |
| 纯 PG runner（新增段 `[8/8]`） | 模拟"旧生产结构 + 业务数据" → 批次 1–4 升级 → 行数/金额/库存不变、search_text 回填、单号不截断 | 通过（总计 **165 PASS**） |
| 性能基准 `scripts/bench` | scale=1/3；索引前后 `EXPLAIN ANALYZE` 对比 | 见 `docs/PERFORMANCE.md` |
| 备份恢复演练 `scripts/prod/backup-restore-drill.sh` | pg_dump → 新库恢复 → 14 项数据一致 | 通过 |
| 生产升级演练 `scripts/prod/drill-local-migration.sh` | 分批迁移 + `reconcile` diff + 不变量校验 | 通过 |

本机运行注意：

- 纯 PG runner 与 bench 需要与目标数据库**版本匹配**的客户端；Supabase 容器内为 PG 17，
  本机 WSL 的 `pg_dump` 为 16 时会报版本不匹配，请用 `docker exec` 或 `DOCKER_DB` 模式；
- 演练脚本会创建 `p7_drill`、`mr_p7_*`、`perf_p7` 等隔离库，结束后可 `dropdb` 清理；
- 所有生产脚本都拒绝 `supabase.co` / `pooler` / `amazonaws` 主机名。

## Cloudflare Pages 构建产物校验（第七阶段 7.6）

`npm run build` 之后 `dist/` 必须包含：

| 文件 | 检查方式 |
| --- | --- |
| `index.html` / `assets/*` | `npm run build`；容器验收访问首页与 `/assets/*.js` |
| `_redirects` | CI `test -f dist/_redirects`；容器深链刷新返回 200 |
| `_headers` | CI `test -f dist/_headers`（Pages 缓存与安全头；容器 `serve` 忽略） |
| `version.json` | CI `test -f dist/version.json`；内容为 `{version, builtAt}`，Pages 构建时 version=CF_PAGES_COMMIT_SHA 前 7 位 |
| `locales/{zh,it}/*.json` | 运行时按需加载；语言切换 E2E 覆盖 |

前端版本标识：

- 构建期 `__APP_VERSION__`（`vite.config.ts` 注入）→ 用户菜单显示 `v<版本>`；
- `<html data-app-version="…">` 供自动化/运维核对（`responsive.spec.ts` 已断言存在）；
- 旧标签页聚焦时读取 `/version.json`，不一致则顶栏出现"有新版本"。

## 手动验收环境（本机）

用于第六/七阶段功能与 UI 的人工走查（不用于自动化）。

```sh
# 1) 本机 Supabase（会重建 21 个迁移的空库）
npm run db:start
# 端口被 Hyper-V 保留占用时，按上文临时对齐 config.jsonc
npm run db:reset

# 2) 演示账号（密码统一 Demo1234!）
SUPABASE_URL=http://127.0.0.1:54321 \
SUPABASE_SERVICE_ROLE_KEY=<local service_role key> \
node scripts/demo/create-demo-users.mjs

# 3) 演示业务数据（可重复执行；只清业务表，不动账号）
docker exec -i <db-container> psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -f - < scripts/demo/seed-demo.sql

# 4) 前端（本地库已应用 P4，必须用 RPC 写入）
VITE_TX_SALES=rpc VITE_TX_REPAIR=rpc VITE_TX_PURCHASE=rpc \
VITE_TX_STOCK=rpc VITE_TX_TRANSACTION=rpc VITE_TX_CATALOG=rpc \
npx vite --host 127.0.0.1 --port 5180
```

| 账号 | 角色 | 登录落点 |
| --- | --- | --- |
| `admin@demo.test` | 管理员（全部功能，含冲销/作废/改价/手工收支） | 看板 |
| `tech@demo.test` | 技师 | 维修列表 |
| `desk@demo.test` | 前台 | 收银台 |
| `partner@demo.test` | 合作商（仅报价，伙伴价/是否有货） | 报价页 |

演示数据：12 客户 / 12 维修单（覆盖全部 8 个状态）/ 2 张已交付保修 / 3 零售单 / 3 采购单（草稿、已下单、已收货）/
4 条维修出库 + 采购入库 + 盘盈 + 退货流水 / 8 条财务流水（维修收入 2、零售收入 3、手工 3）。

> 说明：演示脚本按“完成 → 交付”“下单 → 收货”逐步更新状态，让触发器生成库存、保修与收入；
> 每一步单独事务（兼容触发器会设置事务级 `app.rpc_managed`，同事务内后续更新会被跳过）。
> 只用于本机；脚本不会连接生产（Supabase 主机校验在本机脚本中）。

## 生产一致性（指纹对比）

验证「线上库 == 仓库迁移全新建库」不要靠肉眼，用指纹对比：

1. 本地 `supabase db reset`（应用全部迁移），生产用 `.env.prod` 连 Session pooler；
2. 分别导出同一段 SQL 的指纹：列 / 函数签名 / 索引名 / 策略 / 视图 / 触发器 /
   `anon|authenticated` 表与视图授权 / RLS 开关；
3. `comm -13/-23` 比对，期望**零差异**。

本项目 2026-12-12 用该方法发现并修复了两处真实漂移（P4 在 7.4 之后创建的 4 个视图继承了
平台的 `GRANT ALL TO anon`；`anon` 仍持有全部表的写授权）。修复见迁移 7.10 / 7.11。

## 常见坑

- **dev server 端口复用**：Playwright `reuseExistingServer: true`，若本机残留一个**没有**
  `VITE_TX_*=rpc` 的旧 dev server 占着端口，E2E 会走 legacy 写入并被 P4 拒绝，表现为
  `permission denied for table sales_orders`。跑 E2E 前先确认端口空闲（或用新的 `E2E_PORT`）。
- **通知遮挡顶栏**：AntD 通知在右上角会盖住用户菜单，导致 `logout()` 点击被拦截。
  `tests/e2e/helpers.ts` 的 `dismissNotifications()` 会在点击前先关闭提示。
- **纯 PG harness 的迁移顺序**：`run-plain-postgres.sh` 在模拟平台默认授权后只重放
  「纯授权收紧」的迁移（P4 / 7.4 / 7.10 / 7.11）；**不要**重放 4.1–4.4，否则会把 7.7 之后的函数改回旧版。
