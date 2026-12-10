# 第二阶段进展记录 · 安全性、稳定性与工程基础

基线 `3965bf0`。本文件记录本轮任务的状态、改动、验证证据与剩余风险，并严格区分**已实现 / 已验证 / 待验证 / 阻塞**。

**范围声明**：本轮只修改本地代码、迁移、测试与配置；**没有**连接或修改生产数据库、生产 Supabase 项目、Cloudflare 部署环境及历史数据，**没有**推送迁移，**没有**提交任何生产凭据。CI 工作流只做检查与本地数据库验证，不部署。

## 总览

| 编号 | 任务 | 状态 | 说明 |
| --- | --- | --- | --- |
| A01 | 注册角色信任客户端元数据 | 提案+测试**已验证**；应用仍**阻塞** | 业务规则已确认（封闭开户）；外部 `create-user` 源码不可得，无法确认兼容性 |
| A02 | 单号函数拼接动态 SQL | **已实现并验证**（本地 Supabase + 纯 PG）；未上云 | 迁移、权限收紧、回滚脚本均实测 |
| A13 | 接机备注丢失 | **已实现并验证** | 单元 + pgTAP + 集成测试 |
| A08 | 数据库迁移机制 | **已实现并验证**（空库安装/重放/增量/回滚） | 迁移在本地 Supabase 与普通 PostgreSQL 16 均执行通过 |
| A18 | 核心业务测试 | **已实现并验证** | 单元 24、pgTAP 28、集成 9 全部通过 |
| A17 | 部署基础 | 部分实现/容器已验证；云端待验证 | Node 统一 20、Dockerfile/.dockerignore、SPA 回退、容器验收 |
| A22 | ESLint 错误 | **已修复并验证** | 0 错误 / 115 警告 |
| — | CI | **已实现**；首次运行待推送验证 | GitHub Actions：检查 + 本地数据库 + 容器，不含部署 |
| — | 配置隔离 | 已加固并验证 | `.env*` 不入库/不入镜像；集成测试强制本机 |

## 验证环境（全部为隔离环境）

| 环境 | 用途 | 说明 |
| --- | --- | --- |
| WSL Ubuntu 24.04 + PostgreSQL 16.16 + pgTAP 1.3.2 | 纯 PostgreSQL 验证 | 无需 Docker；模拟 `auth` schema/角色/`auth.uid()`，不模拟 PostgREST/GoTrue |
| Supabase CLI 3.6.0 + Docker 29.1.3（WSL 内） | 真实本地 Supabase | `supabase db reset`、`supabase test db`、`supabase-js` 集成测试 |
| Windows Node 24.19.0 / npm 11.17.0 | 类型检查、lint、单元测试、构建、干净安装 | 仓库锁文件基线 |
| GitHub Actions（配置见 `.github/workflows/ci.yml`） | CI | 未推送，尚未产生运行记录 |
| 生产 Supabase / Cloudflare | 未访问 | 无凭据、无授权；所有线上结论仍标为待核 |

## A01 · 封闭开户与角色分配

**业务规则（已确认）**：禁止公开注册；员工与合作伙伴账号只能由管理员创建；角色必须由可信服务端分配，客户端不得指定或提权。

**已实现**：

- 前端 `register()` 不再上传 `role`（`src/providers/auth.ts`）。
- 提案 `supabase/proposals/20260103000000_a01_signup_role_hardening.proposed.sql`：
  - 建档触发器忽略客户端元数据 role，新档案 `role = NULL`；
  - `profiles.role` 删除默认值（漏写角色 = 无权限，fail closed）；
  - 删除自助建档策略，新增“只能读自己档案”策略；
  - `role` 变更守卫（非管理员连接即使绕过 RLS 也会被拒绝；`auth.uid()` 为空的可信后端放行）；
  - 撤销触发器函数的客户端执行权限。
- 权限测试 `supabase/tests-proposed/090_a01_signup_role.test.sql`（11 个断言）。
- 回滚脚本 `supabase/rollbacks/20260103000000_a01_signup_role_hardening.rollback.sql`。

**已验证**：

- 提案在真实本地 Supabase 上 `supabase db reset` 应用成功，090 测试 11/11 通过。
- 应用提案后，原有 9 个集成测试仍全部通过（角色由 service_role 写入，等价 `create-user` 场景 B）。
- 回滚脚本实测：应用后 `Users can insert own profile` 策略消失；回滚后策略与 `front_desk` 默认值恢复（证明回滚可用）。
- 普通 PostgreSQL harness 同样通过（含“非管理员绕过 RLS 改角色被守卫拒绝”“service_role 可分配角色”“管理员仍能读写全部档案”）。

**阻塞（未假设、未跳过）**：

- 外部 `create-user` 的实现不在本仓库，无法确认它属于以下哪种情况：
  - **A** 只创建 Auth 用户，角色由管理员在 `/settings/staff` 设置 → 完全兼容；
  - **B** 创建后自行写 `profiles.role`（可信后端）→ 兼容（已用 service_role 模拟验证）；
  - **C** 依赖注册元数据 `role` 让触发器建档 → 应用后账号将无角色，必须改 `create-user`。
- 需要资料（任一）：`create-user` 源码/部署版本；其调用记录（是否传 role、是否更新 profiles）；或运维确认“建号后管理员手工设角色”的现行流程。
- **未验证**：Supabase 控制台的注册开关是否确实关闭（A01 的另一半边界）。提案不能替代该设置。

**应用条件**：取得上述资料 → 判断兼容性 → 在隔离环境应用提案并跑 090 → 通知管理员“新建账号需授权” → 上线后立即用管理员账号验证导航与员工编辑。

## A02 · 单号生成函数加固

**已实现**：`supabase/migrations/20260102000000_a02_readable_id_hardening.sql`

- 固定 `search_path = ''`，动态 SQL 只用 `%I/%L` 且 schema 限定；
- prefix 白名单 `^[A-Z]{2,4}$`（覆盖 RO/SO/PO/WAR）；
- `digits` 归一到 4–10，避免 `lpad` 截断；
- advisory lock + `CREATE SEQUENCE IF NOT EXISTS` 处理跨年并发；保留历史序列的小写命名，不复位计数；
- `set_readable_id_trigger` 改为 SECURITY DEFINER；
- 撤销 `PUBLIC/anon/authenticated` 对两个函数的 EXECUTE，保留 `postgres/service_role`。

**已验证（本地 Supabase + 纯 PostgreSQL 16）**：

- 迁移从空库应用成功；
- `authenticated` 直接调用被拒（42501）；员工通过触发器插入维修单/销售单仍成功（前缀与格式正确、序号递增）；
- 迁移重复执行不重置序列（`MC-…-0001 → 0002`）；
- 新前缀并发 12 会话只创建一个序列、得到 12 个唯一单号；
- 12 个并发销售单得到 12 个唯一 SO 单号；
- 回滚脚本恢复 PUBLIC 执行权限后仍能建单，之后可再次应用加固迁移；
- 单请求内失败（配件数量非法）使整个 `UPDATE` 回滚：状态未变、无出库单、库存未扣。

**剩余风险 / 待验证**：

- 线上函数所有者、表/列 GRANT、策略漂移未取证；若 `generate_tech_id` 所有者不是 `postgres`，`SECURITY DEFINER` 的实际权限需复核。
- 线上 Postgres 主版本未知（本地为 16，Supabase 默认配置为 17）。

## A13 · 接机备注

**已实现**：`src/lib/repair-order.ts` 构造建单载荷；create 页使用；show 页回显；`IRepairOrder.additional_notes`；中/意各 +1 语言键。

**已验证**：单元测试 7 个用例；pgTAP 3 个（写入/读回、未填为 NULL、显式清空）；集成测试写后读；构建通过。

**剩余风险**：历史工单缺失备注无法还原；编辑页仍不提供备注修改（保持现状）。

## A08 · 迁移机制

**已实现**：

- `supabase/config.jsonc`（CLI 3.6.0 固定为开发依赖，关闭 seed）。
- `supabase/migrations/20260101000000_baseline_schema.sql`：由 `schema.sql` 派生，只修可重放性——循环外键改为建表后按存在性追加、策略前补 `DROP POLICY IF EXISTS`、`pg_cron` 缺失容错。
- `supabase/rollbacks/`：A02 / A01 回滚脚本。
- `supabase/harness/`：纯 PostgreSQL 兼容层与 runner（见 `docs/TESTING.md`）。
- `schema.sql` 标注为快照，不再作为安装入口。

**已验证**：

- 本地 Supabase `supabase db reset`：两次迁移依次应用成功（真实 `auth` schema、角色、pg_cron）。
- 纯 PostgreSQL 16：空库安装、基线重放、增量升级、增量重放、A02 回滚→再升级全部通过（runner 44 项断言）。
- 迁移与回滚脚本通过外层 SQL 语法解析（libpg_query）。

**待验证**：生产结构/ACL 差异、主版本、扩展、函数所有者；升级演练（见检查清单）。

## A18 · 测试

| 层 | 数量 | 结果 |
| --- | --- | --- |
| 单元（Vitest） | 4 文件 / 24 用例 | 通过 |
| pgTAP（`supabase/tests`） | 4 文件 / 28 断言 | 本地 Supabase 与纯 PG 均通过 |
| pgTAP 提案（A01） | 1 文件 / 11 断言 | 应用提案后通过 |
| 集成（supabase-js） | 3 文件 / 9 用例 | 本地 Supabase 通过（基线状态与应用 A01 后各跑一次） |
| 纯 PG runner | 44 项 | 通过（安装/升级/回滚/并发/原子性） |
| 容器验收 | 首页/2 个深链/静态资源/.env 检查 | 通过 |

集成测试有硬性安全边界：只接受 `localhost`/`127.0.0.1`/`::1`，未配置 `TEST_SUPABASE_*` 时整组跳过（跳过不计为通过）。

## A17 · 部署基础

**已实现**：

- Node 统一为 20：`engines.node >= 20`、`.nvmrc`、`.node-version`、Dockerfile `node:20-bookworm-slim`、CI `node-version: 20`。
- Dockerfile 多阶段：deps（`npm ci`）→ builder（构建期必填 `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`，缺失立即失败）→ runner（非 root `node` 用户 + `serve -s` SPA 回退）。
- `.dockerignore`：排除 `node_modules`、`dist`、`.git`、`.env*`、`supabase/`、`tests/`、`docs/` 等。
- `public/_redirects`（`/* /index.html 200`）供 Cloudflare Pages 使用；`wrangler.jsonc.example` + `docs/deploy/CLOUDFLARE_WORKERS.md` 说明 Workers 的 `not_found_handling` 配置（未添加真实 `wrangler.jsonc`，避免覆盖未知的线上 Worker 名称）。
- `scripts/verify-container.sh` / `npm run container:verify`：构建、启动、首页与深链、静态资源、镜像内无 `.env`。

**已验证（WSL Docker 29.1.3）**：

- `docker build` 成功（Node 20）；缺少 build-arg 时构建失败并给出明确错误。
- 容器启动后 `/`、`/repairs/create`、`/settings/staff` 均返回 200 且包含应用外壳；`/assets/*.js` 返回 200。
- 镜像内不存在 `.env`；构建上下文中放置的哨兵凭据没有进入产物。
- 干净目录 `npm ci`（锁文件未变）+ `npm run build` 通过。

**待验证**：

- Cloudflare Workers/Pages 的实际绑定、构建环境变量名称、深链线上行为；本仓库无法访问控制台。
- 生产镜像的构建参数由谁注入、上一版回退流程。

## CI

`.github/workflows/ci.yml`（GitHub，仓库 `caoqixin/mobile-repair-admin`）：

| Job | 内容 |
| --- | --- |
| `quality` | Node 20 → `npm ci` → typecheck → lint → 单元测试 → build → 断言 `dist/_redirects` 存在 |
| `database` | Node 20 + Supabase CLI 3.6.0 → `supabase start` → `db reset` → `supabase test db` → 导出**本地**连接 → `test:integration` |
| `container` | Docker build（占位公开配置）→ 启动 → 首页/两个深链/`.env` 检查 |

- `permissions: contents: read`；不引用任何 secrets；不执行 `wrangler deploy`、不跑生产迁移、不连接生产数据库。
- 触发：push 到 `master`/`main`、PR、手动。
- **未验证**：工作流尚未推送，因此没有 GitHub 运行记录；首次运行需要确认 `supabase/setup-cli@v1` 拉取 3.6.0 与镜像拉取时间。

## ESLint

0 错误 / 115 警告（显式 `any` 为主）。`src/components/charts/faults-stats.tsx` 的 4 个错误已修复（未使用导入、空 catch）。

## 本轮命令与结果（摘要）

| 命令 | 结果 |
| --- | --- |
| `npm run check`（typecheck + lint + 单元测试） | 通过（0 错误 / 24 用例） |
| `npm run build` | 通过 |
| 干净目录 `npm ci && npm run build` | 通过，锁文件未变 |
| `supabase db reset`（本地 Supabase） | 通过（2 个迁移） |
| `npm run test:db`（本地 Supabase） | 4 文件 / 28 断言通过 |
| `npm run test:integration`（本地 Supabase） | 3 文件 / 9 用例通过 |
| A01 提案 + `supabase test db supabase/tests-proposed` | 11 断言通过；应用后集成测试仍通过 |
| `bash supabase/harness/run-plain-postgres.sh`（PG 16） | 44 PASS / 0 FAIL |
| `bash scripts/verify-container.sh` | 通过 |
| `.github/workflows/ci.yml` YAML 解析 | 通过（未在 GitHub 运行） |

## 待确认 / 阻塞事项

1. **A01 应用阻塞**：需要外部 `create-user` 的源码/行为证据；同时需在 Supabase 控制台确认“禁止公开注册”已生效。
2. **生产迁移批准**：A02 与后续 A01 的上线窗口、执行人、备份与回滚演练；检查清单见 [生产迁移检查清单](migrations/PRODUCTION_CHECKLIST.md)。
3. **线上取证**：函数所有者/ACL、表级 GRANT、策略漂移、Postgres 主版本。
4. **CI 首次运行**：推送后确认三个 job 通过；如 `supabase start` 超时需调整 timeout 或缓存镜像。
5. **Cloudflare 深链**：确认实际是 Pages 还是 Workers，并按 `docs/deploy/CLOUDFLARE_WORKERS.md` 配置 `not_found_handling`，部署后手工访问深层路由。

完成以上确认前，本阶段到此停止，不进入第三阶段。
