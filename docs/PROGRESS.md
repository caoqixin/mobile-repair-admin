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
| 3.0 | 核心业务事务架构设计 | 完成 | `docs/design/` 三份文档 |
| 3.1–3.4 | P0 事务基座 → P1 零售 → P2 维修 → P3 采购/库存 → P4 收口 | **已实现并在本地 Supabase / 纯 PostgreSQL 验证**；未推送、未上生产 | 9 个新迁移、12 个 api_* RPC、`src/services/*`、页面开关、pgTAP/集成/Playwright/Harness 测试 |
| 5.0–5.7 | 代码质量与架构优化（A19/A22/A23） | **已实现并在本地完整回归验证**；未推送、未上生产、无新增迁移 | 生成数据库类型、类型分层、Service 类型与返回校验、逻辑下沉 `lib/`、采购弹窗复用、统一缓存失效、依赖清理；lint 0/0，单元 124，Playwright 23/23 |
| 6.0–6.7 | UI/UX 全面重构（设计系统、布局导航、业务页面、响应式） | **已实现并在本地完整回归验证**；未推送、未上生产、无新增迁移 | `src/theme` 设计系统、分组导航与顶栏、维修/收银/Dashboard 重排、29 个 Playwright 用例（含响应式）、前后截图对比 |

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
| `npx playwright test`（Chromium，本地 Supabase） | 10/10 通过 |
| `bash supabase/harness/verify-p4-preflight.sh` | 通过（脏数据被预检拒绝；修正后迁移成功；对账视图发现 3 类差异） |
| `.github/workflows/ci.yml` YAML 解析 | 通过（未在 GitHub 运行） |

## 第三阶段 3.0 · 核心业务事务架构设计（本轮）

**状态**：设计完成，未实施。没有新增/应用迁移，没有修改业务代码、生产数据库、Cloudflare 配置或历史数据。

**交付**（`docs/design/`）：

| 文档 | 内容 |
| --- | --- |
| `TRANSACTION_ARCHITECTURE.md` | 现状写入路径/触发器/约束审计；目标分层（页面 → `src/services` → `public.api_*` RPC）；幂等请求键、错误码、锁与状态机、账本与审计、旧触发器兼容矩阵、前端服务层规范、版本/Cloudflare 发布兼容；独立 PG16 原型验证结果 |
| `BUSINESS_RULES.md` | 现行规则与证据、建议默认值、待确认事项（BR-01…BR-18），重点是维修状态/取消冲销/人工费/定金收入口径/负库存/采购收货/调整方向 |
| `IMPLEMENTATION_PLAN.md` | P0 基座 → P1 零售 → P2 维修 → P3 采购/库存 → P4 收口；A03–A07/A11/A14/A25/A27 对照、只读核对 SQL、迁移顺序、验收、发布与回滚 |

**关键设计结论**：

- 采用数据库 RPC（`SECURITY DEFINER` + 固定 `search_path` + 显式角色校验），不引入新服务。
- 一个业务动作 = 一个 RPC 事务；幂等用 `api_requests(user_id, request_key)`，只登记成功响应；库存/财务用唯一事件键防重复。
- 旧触发器保留为兼容适配器，规则下沉到内部函数；迁移期旧前端仍可用，收口阶段再撤销旧表写权限。
- 历史数据只读核对 + 期初补平 + 冲销，不批量改写。

**已验证（独立环境，非生产）**：用临时 PostgreSQL 16.16 原型验证了“请求键 + 行锁 + 条件扣减 + 唯一事件键”模式：同键顺序/并发 12 次只产生 1 次库存与收入；库存不足时不留下任何记录；12 个并发不同键抢 5 件库存时恰好 5 成功、结存不为负。原型库已销毁，未进入仓库迁移。

**下一步（待确认）**：

1. 评审三份设计文档。
2. 答复 `BUSINESS_RULES.md` 的阻塞项，尤其是 BR-01/04（状态机/取消冲销）、BR-05/06/07（价格/定金/收入口径）、BR-09/10/11/12（零售、采购、调整、负库存）、BR-16/18（权限、时区）。
3. 确认后再进入 3.1（P0 基座实施）；确认前不创建迁移或业务代码。

## 第三阶段 3.1–3.4 · 核心事务重构（已实现，未上线）

**范围**：完成 P0–P4。所有迁移仅存在于仓库与本地测试环境，**没有推送、没有修改生产数据库/Cloudflare**。

### 迁移顺序（新增）

| 顺序 | 文件 | 内容 |
| --- | --- | --- |
| 1 | `20260201000000_p0_stock_entry_type_sale.sql` | 流水类型增加 `sale` |
| 2 | `20260201000100_p0_ledger_foundation.sql` | `api_requests`、`document_events`、来源/事件键/冲销列、版本/快照、NOT VALID 约束 |
| 3 | `20260201000200_p0_internal_functions.sql` | 幂等登记、库存/财务过账、权限/业务日、旧触发器改造 |
| 4 | `20260201000300_p0_backfill_events.sql` | 历史事件键映射（业务键优先，歧义/重复用 `legacy:`） |
| 5 | `20260201000400_p0_permissions.sql` | 新表权限与审计读取策略 |
| 6 | `20260202000000_p1_sales_checkout.sql` | `api_sales_checkout` |
| 7 | `20260203000000_p2_repair_transactions.sql` | 维修创建/保存/迁移/返修/冲销 + 状态机 |
| 8 | `20260204000000_p3_purchase_stock.sql` | 采购保存/下单/收货、库存调整、手工收支、不可变与结存守卫 |
| 9 | `20260205000000_p4_closing.sql` | 对账视图、单号唯一、期初登记、表级权限收口 |
| 回滚 | `supabase/rollbacks/20260205000000_p4_closing.rollback.sql` | P4 权限/视图/索引回滚（已实测） |

### RPC

`api_sales_checkout`、`api_repair_create/save/transition/create_return`、`api_document_void`、`api_purchase_save/order/receive`、`api_stock_adjust`、`api_transaction_create`、`api_opening_balance_register`。全部 `SECURITY DEFINER` + `search_path=''` + 显式角色校验；请求键绑定操作与内容哈希。

### 前端

- `src/services/{types,errors,requestKey,flags,client,business}.ts`；请求键持久化在 sessionStorage，不按 TTL 自动换键；网络错误同键重试一次。
- 中/意错误映射（`errors.*`，12 个键）。
- `VITE_TX_SALES/REPAIR/PURCHASE/STOCK/TRANSACTION` 构建期开关，默认 legacy；页面在开关为 `rpc` 时走 Service/RPC。
- 库存编辑页移除结存输入（结存只能走调整/流水）。

### 已确认业务规则（用户确认）

- 维修严格状态机；delivered 终态；完成前取消不动库存；完成后取消需管理员冲销（按原流水取反）；返工走新返修单。
- 总价人工确认为准，不自动覆盖；保存配件小计快照；`0≤deposit≤total`；交付按总价记一次收入；不新增定金流水；采购成本 >0 才覆盖。
- 零售服务端按 `retail_price` 核价；本轮不做折扣/退货；禁止负库存（授权调整除外）。
- 采购草稿可改、下单冻结、收货终局一次入库，不支持部分收货；退货入正、盘亏出负且需原因；冲销/盘亏/改价仅管理员。

### 验证结果（本地，隔离环境）

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` / `npm run build` | 通过 |
| `npm run lint` | 0 错误 / 115 警告（与第二阶段基线相同） |
| 单元测试 | 5 文件 / 32 用例通过 |
| 本地 Supabase `db reset`（11 个迁移） | 通过 |
| `supabase test db` | 9 文件 / 82 断言通过 |
| 集成测试（supabase-js + RPC） | 4 文件 / 14 用例通过 |
| 纯 PostgreSQL runner | **89 PASS / 0 FAIL**（安装/重放/增量/回滚/并发/原子性/P4 权限回滚） |
| P4 权限收口回滚 → 重新收紧 | 通过 |

RPC 测试覆盖（含 090 安全审计：所有 api_* 为 DEFINER、固定 search_path、anon 无 EXECUTE）：同键重复/不同内容、服务端核价、库存不足回滚、改件并完成、重复交付、非法迁移、过期版本、返修占用、采购最终行收货、重复收货、盘盈/盘亏权限、直接改结存/写表被拒、期初只登记不改结存、对账差异。

### 兼容与切换（Cloudflare 自动部署）

1. 先应用 P0–P3（P4 前需只读核对）；旧前端 legacy 路径仍可用。
2. 部署默认 legacy 的前端（本次代码）。
3. 在 Cloudflare 构建环境把对应 `VITE_TX_*` 改为 `rpc` 并重新部署；逐模块观察。
4. 最后应用 P4（撤销旧表写权限）。**P4 之后 legacy 页面会失败**：必须在 P4 前完成开关切换。
5. 回滚：开关改回 legacy（P4 未应用时）；P4 回滚脚本恢复表权限；API 函数为加法，不回滚数据。

### 触发器与旧路径

P4 撤销的是 `authenticated` 的表级写权限；旧触发器仍保留给 service_role/运维/测试路径，且所有旧副作用都改为事件键幂等。P4 后普通登录用户只能通过 RPC 写入，因此不会出现“新 RPC + 旧触发器”重复过账。

### 剩余风险 / 未验证

- P0–P3 为加法迁移；仅 P4 提供并实测了回滚脚本。P0–P3 的“回滚”以关闭功能开关、恢复触发器函数为主，未做完整降级演练；生产回滚优先切回 legacy（P4 未应用时）。
- 旧前端在 P4 前仍可绕开 RPC 写表（跨请求原子性未修复）；P4 后 legacy 页面会失败，必须先切开关。本地默认开关仍为 legacy。
- RPC 并发在数据库层用行锁/唯一事件键保证；HTTP 层并发压测与超时重试未做浏览器级验证。
- 页面改动仅通过类型检查、构建、容器深链验收；未做浏览器交互回归（无 E2E 环境）。
- P4 的 `VALIDATE CONSTRAINT`、唯一单号索引在历史脏数据上会中止迁移，必须先做只读核对。
- 未实现：零售折扣/退货、部分收货、采购退货、定金单独入账、采购/零售冲销（按已确认规则不做或后续）。
- Cloudflare 开关切换、生产迁移、生产权限收口均未执行。

### 未实现 / 明确保留

- 零售折扣、退货退款、部分收货、采购退货、定金单独入账（规则确认不做/后续）。
- 采购/零售冲销 RPC（仅实现维修完成后冲销）；发票/税务不涉及。
- 保修过期调度（A12）、伙伴可见性（A09）、MFA 服务端强制（A10）仍为待办。
- 未新增 `wrangler.jsonc`；Cloudflare 侧仍待配置/验证。
- 生产迁移、生产权限收口、Cloudflare 部署**均未执行**。

## 第三阶段最终验收（3.5）

### 代码审查与修复

复核 P0–P4 迁移/RPC/Service/页面后，本轮修复了以下问题：

1. **功能开关失效**：`src/services/flags.ts` 通过 `import.meta as ...` 间接读取环境变量，Vite 无法静态替换，运行时 env 为空，页面始终走 legacy（在 P4 库上表现为 42501）。改为直接引用 `import.meta.env`。已用浏览器实测 `VITE_TX_*=rpc` 生效。
2. **维修编辑自动改价（A14）**：编辑/建单的 watcher 在加载时把总价覆盖成配件小计，导致“手动报价 + 定金”被拒。RPC 模式下停用自动覆盖，保留人工总价。
3. **配件载荷 labelInValue**：`normalizePartsInput` 只接受字符串，实际表单是 `{value,label}`，导致配件被静默丢弃。已兼容两种形态并补单元测试路径。
4. **页面成功导航不可靠**：Refine `list()` 在步骤表单/编辑页未触发跳转，改为成功后显式导航；避免“已落库但页面停留”。
5. **P4 迁移前检查**：P4 先做 preflight（重复单号、明细约束），失败时在任何 DDL 之前中止；新增 `supabase/harness/verify-p4-preflight.sh` 用合成脏数据验证。
6. **错误文案缺失**：补充 `repair_orders.message.created`（zh/it），避免通知显示原始键。

### Playwright E2E（Chromium，本地 Supabase，合成数据）

| 测试 | 覆盖 |
| --- | --- |
| `auth.spec.ts`（5） | 四种角色登录落点、退出、深链刷新、中/意切换 |
| `business.spec.ts`（5） | 零售多商品结账（DB 金额/库存/流水/收入）；网络中断不落库 + 同键重试只成交一次；库存盘盈/盘亏（管理员）；维修建单（备注/手工总价/配件）→完成扣件→交付保修与收入；手工收支 |
| 结果 | **10/10 通过**；失败时保留 trace/screenshot/video/report（已加入 .gitignore） |

覆盖缺口（未浏览器化，已有 API/集成/DB 测试）：采购创建/编辑/下单/收货、维修取消/冲销、返修按钮、双会话并发编辑、多模块部分 RPC 组合。记录为未验证，不标记通过。

### 新旧兼容矩阵（实际验证）

| 组合 | 结果 |
| --- | --- |
| 第二阶段数据库（baseline+A02）+ legacy | 纯 PG harness 与 A02 回滚场景通过；旧触发器路径可用（历史测试） |
| P0–P3 + legacy | 纯 PG 升级场景可应用；旧表写入权限仍在（P4 前）。未做完整浏览器矩阵 |
| P0–P3 + RPC | RPC 函数在 P0–P3 阶段已可调用（集成测试在 P4 库验证）；未单独用 P3-only 库跑浏览器 |
| P0–P3 + 部分模块 RPC | 通过构建期开关支持；未逐组合浏览器验证 |
| P4 + 全部 RPC | **浏览器 E2E 10/10 通过** |
| P4 + legacy | pgTAP 040 断言 authenticated 直接写维修单返回 42501；runner P4 权限检查通过；浏览器 legacy 写入会失败（设计如此） |
| P4 权限回滚 + legacy 兼容 | runner 场景：回滚后表级写权限恢复，重新应用 P4 再次收紧，通过 |
| 失败自动回退 legacy | 未实现、未发生：Service 仅在网络错误时同键重试，业务错误不切路径（E2E 网络中断用例验证不落库） |

### 迁移与回滚演练

- 空库 → P4：`supabase db reset`（11 个迁移）通过。
- 第二阶段库 → P4：纯 PG runner 增量升级通过。
- 合成脏数据（重复单号、空单、负库存、重复收入、非法明细）：P4 preflight 在 DDL 前失败；修正后重新应用成功；对账视图能发现负库存/空单/交付收入笔数异常。
- P4 权限回滚 → 重新收紧：通过。
- P0–P3 完整降级演练未做；以“关闭开关/恢复触发器函数”为回退方案，新业务数据只做向前修复（冲销/期初），不删除。

### CI

新增 `e2e` job（Playwright + 本地 Supabase + 上传报告），与 quality/database/container 并列；未推送，未产生 GitHub 运行记录。

## 待确认 / 阻塞事项

1. **A01 应用阻塞**：需要外部 `create-user` 的源码/行为证据；同时需在 Supabase 控制台确认“禁止公开注册”已生效。
2. **生产迁移批准**：A02 与后续 A01 的上线窗口、执行人、备份与回滚演练；检查清单见 [生产迁移检查清单](migrations/PRODUCTION_CHECKLIST.md)。
3. **线上取证**：函数所有者/ACL、表级 GRANT、策略漂移、Postgres 主版本。
4. **CI 首次运行**：推送后确认三个 job 通过；如 `supabase start` 超时需调整 timeout 或缓存镜像。
5. **Cloudflare 深链**：确认实际是 Pages 还是 Workers，并按 `docs/deploy/CLOUDFLARE_WORKERS.md` 配置 `not_found_handling`，部署后手工访问深层路由。

以上为第二阶段遗留的生产环境事项，**仍然有效**。第三阶段 3.0 仅完成设计，等待评审与业务规则确认；确认前不进入 3.1，不实施事务改造。

## 第四阶段 · 业务逻辑与功能完善（4.0–4.6）

基线 `a09af1d`（第三阶段 P0–P4 已完成并在本地验证）。本阶段只做业务补充与权限对齐，不重做事务架构、不升级依赖、不改整体 UI 风格。**生产迁移、Cloudflare 切换、GitHub 推送均未执行。**

### 4.0 复核

新增 [第四阶段计划与复核](design/PHASE4_PLAN.md)：把第三阶段后的剩余问题登记为 F12/F15/F16/F24/F45 系列，逐条给出证据位置与影响，并把 4 个业务口径问题（保修到期日、返修取消、作废能力、收入口径）提交确认后实施。

### 新增迁移（4 个，本地/纯 PG 验证）

| 顺序 | 文件 | 内容 |
| --- | --- | --- |
| 12 | `20260301000000_p4_1_warranty_lifecycle.sql` | 保修有效状态、取消释放、管理员作废 RPC、交付过期处理、`v_warranty_claim_chain` |
| 13 | `20260302000000_p4_2_component_atomic.sql` | 配件+机型原子保存/删除 RPC、维修行成本快照 |
| 14 | `20260303000000_p4_3_reporting.sql` | 稳定财务分类键、零售成本快照、业务日统计/毛利/概览视图 |
| 15 | `20260304000000_p4_4_access.sql` | 合作商可见范围、员工财务只读、改价守卫、档案自我读取 |

### 新增 RPC

`api_warranty_void`、`api_component_save`、`api_component_delete`；`api_transaction_create` 收紧为仅管理员。
全部保持 `SECURITY DEFINER` + `search_path=''` + 显式角色校验 + 请求键幂等（090 审计测试仍通过）。

### 已确认业务规则（本轮）

| 主题 | 决策 |
| --- | --- |
| 保修到期 | 含结束日（`end_date >= 业务日`），统一 Europe/Rome |
| 返修取消 | 释放保修为 active，`claim_count` 不回退，写审计事件 |
| 作废保修 | 新增管理员 RPC，必填原因，有进行中返修时拒绝，作废后禁止返修 |
| 收入口径 | Dashboard 收入 = 已确认财务流水；另列“待取机订单额”“库存估值” |
| MFA | 仅浏览器端一致性；服务端不强制 AAL2（依赖部署策略） |
| 合作商 | 机型/品牌只读；配件仅 `partner_inventory_view`（无成本、无精确库存） |
| 财务权限 | 前台/技师只读；手工收支、冲销、盘亏、作废、改价仅管理员 |

### 前端与文档

- 新增 `src/lib/{warranty,component,finance,repair-status}.ts`；`components/buttons/{void-warranty,delete-component,repair-actions}.tsx`；`components/guards/resource-guard.tsx`。
- 路由级权限：每个资源路由用 `ResourceGuard`（资源 + 动作）包裹，直接输入 URL 也会拦截。
- 新增构建期开关 `VITE_TX_CATALOG`（配件档案原子保存），默认 legacy。
- 新增中/意语言键：保修作废、返修记录、维修取消/冲销、财务分类/来源、Dashboard 经营概览、复制失败提示等。

### 验证结果（隔离环境）

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` / `npm run build` | 通过 |
| `npm run lint` | 0 错误 / 119 警告 |
| 单元测试 | 9 文件 / **82 用例**（+50） |
| pgTAP | 13 文件全部通过（新增 `100` 27、`110` 18、`120` 31、`130` 19 断言） |
| 纯 PostgreSQL runner | **105 PASS / 0 FAIL** |
| `supabase db reset` / `test db` / 集成 / Playwright / 容器 | **未执行**：本机无 Docker |

### 未完成 / 阻塞（保持不变）

1. A01：外部 `create-user` 行为未知，提案未应用；Supabase 注册开关待人工确认。
2. 账号停用语义（无 `disabled` 列）与停用后会话失效：待确认。
3. 生产迁移（A02、P0–P4、4.1–4.4）与 Cloudflare 开关切换：未执行。
4. CI 首次运行、Cloudflare 深链：未验证。
5. Playwright 新增场景（采购、取消/冲销、返修、作废、合作商隔离、密码恢复、403 路由）已编写但未执行。

## 第四阶段收尾 · 完整回归（本机独立环境）

### 环境恢复情况（重启后补测）

| 组件 | 状态 |
| --- | --- |
| WSL `Ubuntu-24.04` | 运行中；仓库挂载在 `/mnt/d/...`。**VM 空闲约 1 分钟会被 WSL 回收**，测试期间用 `wsl -- sleep 14400` 保持会话 |
| Docker 29.1.3 | **可用**（用户已加入 `docker` 组，无需 sudo） |
| 本地 Supabase（PG 17.12） | 运行中；`supabase db reset` / `supabase test db` / 容器验收**均已执行** |
| 端口 | 重启后 Windows 的 Hyper-V 动态端口保留区间（本次为 54234–54333）占用了 54321–54323，容器无法绑定；临时把 `supabase/config.jsonc` 的本地端口整体 +1000 到 553xx 后启动，测试完成后已把该文件恢复为默认值 |
| Playwright | Chromium 1255；`5173` 被系统占用，使用 `E2E_PORT=5188` |
| 本地服务密钥 | Supabase 本地栈的标准 anon/service_role 开发密钥（仅指向 `127.0.0.1`） |

环境问题的处理记录：

- **WSL 空闲回收**：连续命令间隔 >60s 时 WSL 会关闭整个 VM，Docker/Supabase 随之重启，表现为测试中途 `ECONNREFUSED`。测试期间保持一个 `wsl -d Ubuntu-24.04 -- sleep` 会话即可。
- **Windows 端口保留**：`netsh int ipv4 show excludedportrange protocol=tcp` 可确认被保留的区间。永久恢复默认端口（需要管理员）：

```powershell
net stop winnat
net start winnat
```

- 本地 `.env` 当前指向 `http://127.0.0.1:55321`（本次为绕开端口保留而临时改的端口，文件不入库）；`supabase/config.jsonc` 已恢复默认 54321/54322，下次 `supabase start` 前先执行上面的 winnat 重启即可回到默认端口。

### 本轮执行结果

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm run lint` | **0 错误 / 106 警告**（较基线 115 减少 9，未新增） |
| 单元测试 | 9 文件 / **82 用例** 通过 |
| `npm run build` | 通过 |
| pgTAP（本地 Supabase **PostgreSQL 17.12**，`pg_prove`） | 13 文件 / **184 断言** 全部通过（含已有业务数据的环境） |
| 纯 PostgreSQL runner（PG 16.16） | **109 PASS / 0 FAIL** |
| 集成测试（supabase-js → 本机 Supabase） | 4 文件 / **14 用例** 通过 |
| Playwright E2E（Chromium，`VITE_TX_*=rpc`） | **23/23 通过**：auth 5、business 5、phase4 8、regression 5 |
| 增量升级：第三阶段库（11 迁移）→ 第四阶段（15 迁移） | 在本机 Supabase PG17 上按序 `psql -f` 应用 4 个新迁移成功 |
| `supabase db reset`（本机 Supabase） | **通过**：15 个迁移按序应用成功 |
| `supabase test db`（CLI，容器内 pg_prove） | **通过**：13 文件 / 184 断言 |
| 容器验收 `scripts/verify-container.sh` | **通过**：首页/两个深链/静态资源/无 `.env`；另做过一次 `docker build --no-cache` 全量构建（10 分 21 秒）成功 |

### 本轮发现并修复的真实问题

1. **采购列表/详情打不开（P0 起的历史回归）**：`purchase_orders` 在 P0 增加了 `received_by → profiles`，页面内的 `profiles(full_name)` 嵌入变成歧义关系，PostgREST 返回 **300**，列表与详情空白。修复：`creator:profiles!purchase_orders_created_by_fkey(full_name)`（列表与详情）。由新增的采购 E2E 发现。
2. **内部函数对客户端开放（权限提升风险）**：P1–P3 新增的 `app_*` 函数默认带 `PUBLIC EXECUTE`，登录用户可直接 RPC 调用 `app_repair_apply_effects` / `app_repair_transition_legacy` / `app_warranty_claim` / `app_purchase_receive_effects`，绕过状态机、版本校验与角色检查。修复（4.4）：除供 `security_invoker` 视图使用的纯函数外，全部收回为 `postgres/service_role`；同时固定 `app_business_date`、`app_repair_transition_allowed`、`app_finance_category_key`、`get_my_role` 的 `search_path`，并对 `anon` 收回全部业务/报表视图的 SELECT。pgTAP 130 新增 4 条断言锁定。
3. **维修编辑页状态下拉在加载期为空**：4.5 的状态机过滤在 `record` 未加载时返回空选项，用户/自动化选择被静默丢弃（保存后状态不变）。修复：加载完成前保留全量选项并禁用下拉，新增 `repair-edit-ready` 就绪标记供测试等待。
4. **配件档案保存后不跳转**：Refine `list()` 在异步 RPC 成功后未触发导航（与第三阶段同类问题）。修复：成功后显式 `window.location.assign("/inventory_components")`。
5. **分类统计视图兼容性**：4.3 原先重建 `dashboard_category_stats` 会丢失旧列 `category`，未升级的前端会显示空白。改为保留原列顺序、追加 `category_key`/`entry_count`，并补 pgTAP 断言。
6. **4.4 迁移不可重复执行**：策略 `create policy` 缺 `drop policy if exists`。已补齐，迁移可重放。

### 测试基建完善

- 新增 `tests/e2e/regression.spec.ts`：采购全流程（创建/编辑/下单/收货/已收货锁定）、双会话并发编辑（版本冲突）、Dashboard 与流水核对、双语与 `VITE_TX_CATALOG` 原子保存、P4 库 + legacy 写入被拒（第二个 dev server，全 legacy 开关）。
- `tests/e2e/helpers.ts`：`selectOption` 兼容“已选中项遮挡输入框”和“键盘输入已自动选中”的情况。
- pgTAP 汇总类断言改为**基线差分/按单据过滤**，可在有业务数据的本地 Supabase 上运行（不再要求空库）。
- 集成测试中合作商用例按 4.4 的新规则更新（伙伴视图 + 机型只读 + 财务/客户不可见 + 档案仅自己）。

### 仍未完成（阻塞/待确认，保持原状）

- `supabase db reset`、`supabase test db`、容器（Docker 构建）验收：需要用户授予 Docker/root 权限。
- A01（外部 `create-user`）、账号停用语义、MFA 服务端强制、收费返修/退款/保修期重算/IVA：未确认，未实施。
- 生产迁移、Cloudflare 开关切换、CI 首次运行、线上取证：未执行。

## 第五阶段 · 代码质量与架构优化（5.0–5.7）

基线 `3566eb0`。行为保持型重构：不改技术栈、业务规则、事务语义、权限，**无新增迁移**，
未连接/修改生产环境，未推送 GitHub。计划、复核数据与逐项实施记录见
[第五阶段计划与复核](design/PHASE5_PLAN.md)。

### 交付摘要

| 子阶段 | 内容 | 状态 |
| --- | --- | --- |
| 5.0 | 复核目录/依赖/类型/重复实现，登记 15 项问题并定优先级 | 完成 |
| 5.1 | 生成数据库类型 + 实体/表单/载荷/展示四层分离；取消手写漂移类型 | 完成 |
| 5.2 | RPC 参数与返回类型化 + 运行时返回校验；统一 uuid 空值边界 | 完成 |
| 5.3 | 购物车/采购/库存/仪表盘/故障统计逻辑下沉 `lib/`，修 updater 副作用 | 完成 |
| 5.4 | 采购“快速建档”弹窗与翻译选项复用小；颜色模式 context 拆分 | 完成 |
| 5.5 | 统一缓存失效（`useTxInvalidation`）；Dashboard/收银/故障统计区分错误与空数据 | 完成 |
| 5.6 | 删除未接入注册页、2 个无用依赖（含 292 个传递依赖）、`bundle-stats.html`、死语言键 | 完成 |
| 5.7 | 完整本地回归（check/build/db reset/pgTAP/集成/纯 PG/E2E/容器） | 完成 |

### 新增/调整的主要文件

| 文件 | 作用 |
| --- | --- |
| `src/types/database.generated.ts` | `supabase gen types` 生成（禁止手改） |
| `src/types/db.ts` | `Row/Insert/Update/ViewRow/Enum/RpcArgs` 别名 |
| `src/interface/index.d.ts` | 重写：枚举/实体/视图全部由生成类型派生 |
| `src/services/{client,business,types}.ts` | RPC 参数类型、`parseRpcEnvelope`、`nullableUuid`、`PurchaseHeaderInput` |
| `src/lib/{dashboard,stats,sales-cart,purchase-order,stock-entry}.ts` | 纯函数业务逻辑（有单测） |
| `src/hooks/{useTranslatedOptions,useTxInvalidation}.ts` | 选项翻译、事务后缓存失效 |
| `src/components/purchase-orders/{quick-component-modal,quick-item-modal}.tsx` | 采购页快速建档（替代两处重复实现） |
| `scripts/gen-db-types.sh` + `npm run db:types` | 可重复生成数据库类型（只允许本机连接串） |
| `vite.config.ts` | 去掉 `vendor-editor` 分块；`npm run build:analyze` 按需生成报告 |

### 关键修复（由 E2E 回归发现，非纯重构）

1. **RPC `p_id` 传空字符串导致 400**：类型收紧时曾用 `input.id ?? ""`，Postgres 无法把 `""` 解析成 uuid。
   改为 `nullableUuid()`（新建语义传 `NULL`），配件档案与采购保存恢复可用。
2. **快速建档弹窗与主表单字段 id 冲突**：弹窗常驻挂载会让 `supplier_id`/`brand_id`/`model_id` 重复，
   表单 label 关联与选择器都命中错误元素。改为关闭时不渲染（与重构前一致）。
3. **`Form.useWatch` 派生合计会破坏后续客户端跳转**：采购/库存保存后的 `list()`/`go()` 静默失效。
   合计回退为 `onValuesChange` + `useState`（计算仍在 `lib`），并在代码注释中标注原因。

### 验证结果（本机隔离环境，WSL + Docker + 本地 Supabase）

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm run lint` | **0 错误 / 0 警告**（基线 0/106） |
| 显式 `any` / `as never` | 94 / 11 → **0 / 0** |
| 单元测试 | **13 文件 / 124 用例**（基线 9 / 82） |
| `npm run build` | 通过（产物中不再有 `vendor-editor`） |
| `supabase db reset` | 通过（15 个迁移） |
| `supabase test db` | 通过（13 文件 / **184 断言**） |
| 集成测试 | 通过（4 文件 / **14 用例**） |
| 纯 PostgreSQL runner | **109 PASS / 0 FAIL** |
| Playwright E2E | **23/23 通过** |
| `npm run container:verify` | 通过（首页/2 深链/静态资源/无 `.env`） |
| `npm run db:types` 重复生成 | 内容一致（同一库两次生成） |

### 环境说明（本次）

- 本机 Supabase 运行在 553xx 端口（Windows Hyper-V 保留了 54321–54323）。为执行
  `supabase db reset` / `supabase test db`，临时把 `supabase/config.jsonc` 的本地端口 +1000，
  完成后已 `git checkout` 恢复，文件无改动。
- 纯 PG runner 通过 Supabase 的 PostgreSQL 容器执行（`PGHOST=127.0.0.1 PGPORT=55322 PGUSER=postgres`），
  使用独立库名 `mr_p5`，不影响 `postgres` 库；WSL 用户无 passwordless sudo，原生 PG16 无法以 `postgres` 角色连接。
- Playwright 使用 `E2E_PORT=5188`（5173 被占用）。

### 仍未完成（与第四阶段一致，未变）

- A01（外部 `create-user` 行为）、Supabase 注册开关人工确认、账号停用语义、服务端 MFA 强制、
  收费返修/退款/保修期重算/IVA：未确认，未实施。
- 生产迁移、Cloudflare 开关切换、CI 首次运行、线上取证：未执行。
- Realtime：本地 `supabase_realtime` 发布为空，生产是否启用待核；本阶段未删除 `liveProvider`。

## 第六阶段 · UI/UX 全面重构（6.0–6.7）

基线 `26e775a`（第五阶段）。行为保持型重构：技术栈、业务规则、权限、统计口径、RPC/幂等/库存账本均未改；
**无新增迁移**，未连接/修改生产环境，未推送 GitHub。设计规范见
[DESIGN_SYSTEM](../design/DESIGN_SYSTEM.md)，复核/实施/验收细节见 [PHASE6_PLAN](../design/PHASE6_PLAN.md)。

### 交付摘要

| 子阶段 | 内容 | 状态 |
| --- | --- | --- |
| 6.0 | 51 张基线截图 + 溢出/控制台采集；登记 16 项问题并排序 | 完成 |
| 6.1 | 设计令牌 + AntD 组件 Token + 全局样式 + 10 个公共 UI 组件 | 完成 |
| 6.2 | 分组侧栏、顶栏（面包屑/快速新建/语言/主题/用户）、抽屉导航、统一页面骨架 | 完成 |
| 6.3 | 维修列表 KPI/分段/行点击；建单拆分 4 步组件；编辑/详情重排 + 操作记录 | 完成 |
| 6.4 | 收银台自适应 + 加载更多 + 底部结算条/抽屉；采购/库存列表与筛选统一 | 完成 |
| 6.5 | Dashboard 四层信息结构；财务页紧凑化；报价页重构；档案/设置/登录统一 | 完成 |
| 6.6 | 三态（加载/空/失败+重试）、危险操作确认、键盘与 aria、中意双语长度 | 完成 |
| 6.7 | 29 个 E2E（新增 6 个响应式/主题/角色用例）、截图对比、全量回归 | 完成 |

### 新增/调整的主要文件

| 文件 | 作用 |
| --- | --- |
| `src/theme/{tokens.ts,index.ts,global.css}` | 设计令牌、AntD 主题（含 `cssVar`）、全局样式 |
| `src/components/ui/*` | PageHeader/PageShell/ListPage/DetailPage/FormPage/SectionCard/StatCard/StatusTag/States/Toolbar/ResponsiveTable/MoneyText |
| `src/components/layout/{index,header,sider,nav,title,quick-create}.tsx` | 应用外壳、顶栏、分组导航、品牌、快速新建 |
| `src/pages/repair-orders/components/steps.tsx` | 建单四步展示组件（编排仍在页面） |
| `src/pages/{repair-orders,sales-orders,dashboard,quote,warranties}/*` | 重点页面重排 |
| `tests/e2e/responsive.spec.ts` | 桌面/平板/手机/主题/角色导航验收 |
| `scripts/capture-ui.mjs` + `docs/ui-review/phase6/*` | 前后截图与采集报告 |

### 本轮发现并修复的真实问题

1. **侧栏权限失效**：改用 AntD `items` 后丢失 `<CanAccess>` 包裹，合作商能看到全部菜单。
   改为与 CASL 矩阵同源（`defineAbilitiesFor(role).can("list", resource)`）。
2. **保修列表出现“新建”**：该资源没有 create 路由。`ListPage` 改为按 `resources.tsx` 声明决定是否渲染新建按钮。
3. **收银台小屏不可用**：固定三栏 + 12 条无翻页 + `Pay` 硬编码英文 → 自适应栅格、加载更多、底部结算条/抽屉、i18n。
4. **手工收支无法提交**：分类 tags 下拉遮挡保存按钮（点击被拦截）。选中后自动收起。
5. **维修建单吸底操作条**：`position: sticky` 导致“下一步”在某些内容高度下不可点击；主操作移到页头右侧。
6. **第五阶段误删语言键**：`transactions.options.*` 被静态扫描判定为未使用而删除，实际由本页使用（界面上显示原始键）。
   已恢复中/意文案。
7. **暗色模式固定定位组件发白**：启用 `cssVar` 并把 26 处硬编码颜色替换为 `--ant-*` 变量。
8. **手机端配件列表整页横向溢出**：筛选栅格固定 6/4 栅格 → 响应式列，溢出为 0。

### 验证结果（本机隔离环境）

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm run lint` | **0 错误 / 0 警告** |
| 单元测试 | 13 文件 / **126 用例**（第五阶段 124 + 月度序列 2） |
| `npm run build` | 通过 |
| `supabase db reset` | 通过（15 个迁移，未新增） |
| `supabase test db` | 通过（13 文件 / 184 断言） |
| 集成测试 | 通过（4 文件 / 14 用例） |
| 纯 PostgreSQL runner | **109 PASS / 0 FAIL** |
| Playwright E2E | **29/29 通过**（含 6 个响应式/主题/角色用例） |
| `npm run container:verify` | 通过（首页/2 深链/静态资源/无 `.env`） |
| UI 截图（before/after） | 整页横向溢出 1 → **0**；有控制台告警页面 51 → 36（仅开发期 `useForm` 提示） |

### 测试定位方式调整（业务断言未降低）

- 库存入库保存按钮增加 `data-testid="stock-entry-save"`（原来用“第一个主按钮”，会被顶栏快捷新建抢到）。
- Dashboard 金额断言适配新布局（标签与数值分行，接受 `€1.000,00` 与 `1.000,00 €` 两种格式）。
- 收银台商品选择器排除 `product-search`（搜索框 testid 前缀冲突）。
- 导航断言改为按分组/角色可见性（原断言命中的是旧折叠菜单）。

### 仍未完成（与第五阶段一致）

- A20（真实体量性能测量）、A26（故障自由文本建模）、采购/库存创建编辑页的进一步重排。
- A01/create-user、账号停用、服务端 MFA 强制、收费返修/退款/保修重算/IVA。
- 生产迁移、Cloudflare 切换、CI 首次运行、线上取证；未推送 GitHub。
