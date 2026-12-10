# 测试基础设施（A18）

基线 `3965bf0` 没有测试脚本、测试目录或 CI。现在有四种互补的检查：**单元测试**（无外部依赖）、**pgTAP 数据库测试**、**supabase-js 集成测试**（本地 Supabase）、**纯 PostgreSQL harness**（无 Docker 时的 SQL 验证）。

## 分层与命令

| 层 | 命令 | 依赖 | 默认执行 |
| --- | --- | --- | --- |
| 类型检查 | `npm run typecheck` | 无 | 是（`check` 包含） |
| Lint | `npm run lint` | 无 | 是（`check` 包含） |
| 单元 | `npm test`（`test:watch` 监听） | 无 | 是（`check` 包含） |
| 生产构建 | `npm run build` | 无 | CI 执行 |
| pgTAP | `npm run db:reset && npm run test:db` | Docker + 本地 Supabase | CI 执行 |
| 集成 | `npm run test:integration` | 本地 Supabase + `TEST_SUPABASE_*` | CI 执行；本地无变量时整组跳过 |
| 纯 PG harness | `npm run db:verify` | PostgreSQL + pgTAP + pg_prove（无需 Docker） | 手动/可选 |
| 容器验收 | `npm run container:verify` | Docker | CI 执行 / 手动 |

提交前检查：`npm run check`（typecheck + lint + 单元测试）。

**第四阶段环境限制**：本轮开发机没有 Docker（WSL `dockerd` 未运行、`sudo` 需密码），因此
`supabase start/reset`、`supabase test db`、集成测试、Playwright 与容器验收**未执行**。
可执行并通过的是：typecheck、lint、Vitest、build、pgTAP（`pg_prove` 直连独立 PostgreSQL 16）与纯 PG runner。

## 第四阶段测试（4.1–4.5）

| 层 | 内容 | 状态 |
| --- | --- | --- |
| 单元 | `warranty.test.ts`（15）、`component.test.ts`（9）、`finance.test.ts`（14）、`repair-status.test.ts`（10）、`access-control.test.ts`（8，已按新矩阵更新） | 通过：9 文件 / 82 用例 |
| pgTAP | `100_p4_1_warranty.test.sql`（27）、`110_p4_2_component.test.sql`（18）、`120_p4_3_reporting.test.sql`（31）、`130_p4_4_access.test.sql`（19） | 通过（pg_prove，独立 PG 16） |
| 纯 PG runner | 12 个迁移的安装/重放/升级/回滚/并发/原子性/P4 权限 | **105 PASS / 0 FAIL** |
| 浏览器 | `tests/e2e/phase4.spec.ts`（取消、冲销、返修、作废、配件表单、合作商隔离、密码恢复、403 路由） | **已编写，未执行** |
| 本地 Supabase / 集成 / 容器 | — | **未执行（无 Docker）** |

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

已验证结果（第四阶段）：**105 PASS / 0 FAIL**（PostgreSQL 16.16 + pgTAP 1.3.2，13 个 pgTAP 文件全部通过）。Runner 会保留 `mr_verify_*` 数据库便于排查，重复运行会自动重建；确认无用后可手动 `dropdb`。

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
