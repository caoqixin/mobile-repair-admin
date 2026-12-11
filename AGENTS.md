# Mobile Repair Admin Web 仓库协作指引

适用本仓库。审查基线为 `3965bf0`；后续变更请以当前代码、锁文件、已部署结构和用户确认的业务规则为准。

## 当前任务边界

第一阶段交付本文件及 `docs/audit/` 五份 Markdown。第二阶段（安全性、稳定性与工程基础）记录在 `docs/PROGRESS.md`：A13、A22、A02、A08、A18 已实现并验证；A01 提案与权限测试已验证但**应用阻塞**于外部 `create-user`；A17 的 Node/Docker 基础与容器验收已完成，Cloudflare 侧待核；CI 已添加但尚未推送运行。第三阶段（P0–P4）实现事务基座与受控 RPC（9 个迁移、`src/services/*`、页面开关）。第四阶段（4.1–4.5）在隔离环境实现并验证：新增 4 个迁移（`202603*`）、A12 保修生命周期、A15 配件+机型原子保存、A16 统计口径与成本快照、A09/A10/A24/A28 权限与路由对齐；新增 `api_warranty_void`、`api_component_save`、`api_component_delete`，并新增构建期开关 `VITE_TX_CATALOG`。第四阶段收尾在**本地 Supabase（PostgreSQL 17.12）+ Docker**上完成了完整回归：`supabase db reset`（15 迁移）、`supabase test db`（13 文件/184 断言）、集成 14、Playwright 23/23、纯 PG runner 109、容器验收（含 `docker build --no-cache`）、增量升级（11→15 迁移）。第五阶段（5.0–5.7，代码质量与架构优化）在隔离环境完成并验证：新增 `supabase gen types` 生成类型与四层类型分离、RPC 参数/返回类型化与运行时校验、业务逻辑下沉 `src/lib/*`、采购快速建档弹窗复用、统一缓存失效（`useTxInvalidation`）、清理未接入注册页与 2 个无用依赖（含 292 个传递依赖）；**ESLint 0 错误 / 0 警告、单元 124 用例、pgTAP 184、集成 14、纯 PG 109、Playwright 23/23、容器验收通过**，未新增迁移。第六阶段（6.0–6.7，UI/UX 全面重构）完成并验证：新增 `src/theme` 设计系统与 `src/components/ui` 公共组件、分组导航与顶栏、维修/收银/Dashboard/财务/报价页重排、三态反馈与响应式；Playwright 增至 **29** 用例（含响应式/主题/角色），lint 0/0、单元 126、pgTAP 184、集成 14、纯 PG 109、容器验收通过，**未新增迁移**。**未推送、未应用生产迁移、未改 Cloudflare**。本机注意：WSL 空闲会被回收（长测试需保持 `wsl -- sleep` 会话）；Windows Hyper-V 端口保留可能占用 54321–54323（管理员 `net stop winnat && net start winnat` 可恢复），此时本地 Supabase 端口整体 +1000，跑 `db:reset`/`test:db` 前需临时对齐 `supabase/config.jsonc`（跑完恢复）。详见 `docs/PROGRESS.md`、`docs/TESTING.md`、`docs/design/PHASE5_PLAN.md`、`docs/design/PHASE6_PLAN.md`、`docs/design/DESIGN_SYSTEM.md`。

数据库迁移、授权/角色变更、部署与运行配置、历史数据修复，仍必须先分析影响并取得确认后再执行。`supabase/proposals/` 里的 SQL 不会被 Supabase CLI 执行；`supabase/migrations/` 的迁移已在本地验证，但生产库未执行。审查发现与本地验证都不构成修改线上服务的授权。

## 先找到正确的入口

| 工作内容 | 建议一起阅读 |
| --- | --- |
| 页面、菜单或权限 | `src/App.tsx`、`src/resources.tsx`、`src/providers/accessControlProvider.ts`、对应 `src/pages/<module>/`、`schema.sql` 的 RLS。`device_models` 是资源名，底层用 brands 和 models。 |
| 登录、员工建号及 MFA | `src/providers/auth.ts`、`src/providers/supabase-client.ts`、`src/stores/authStore.ts`、`src/components/pages/auth/`、`src/pages/profiles/`、`src/pages/my-profile/`。外部 create-user 的源码在本仓库不可见。 |
| 维修/保修 | `src/pages/repair-orders/`、`src/pages/warranties/`、`src/components/buttons/create-return.tsx`，以及 `schema.sql` 中维修状态、返修及收入触发器。 |
| 进销存/账务 | `src/pages/purchase-orders/`、`src/pages/stock-entries/`、两种 `inventory-*` 页面、`src/pages/sales-orders/`、`src/pages/transactions/` 及对应 SQL 表、触发器、汇总视图。 |
| 类型、显示与报表 | `src/types/database.generated.ts`（生成，禁止手改）、`src/types/db.ts`（别名）、`src/interface/index.d.ts`（业务实体/视图）、`src/constants/`、`src/lib/`、`src/components/charts/`、`src/pages/dashboard/` 以及两套 `public/locales/{zh,it}/common.json`。 |
| UI 设计系统与布局 | `src/theme/{tokens.ts,index.ts,global.css}`（令牌/主题/全局样式）、`src/components/ui/*`（PageHeader/PageShell/ListPage/DetailPage/FormPage/SectionCard/StatCard/StatusTag/States/Toolbar/ResponsiveTable/MoneyText）、`src/components/layout/*`（外壳/顶栏/分组导航/快速新建）。规范文档：`docs/design/DESIGN_SYSTEM.md`。 |
| 视觉验收与截图 | `scripts/capture-ui.mjs`（`--label before|after`）、`docs/ui-review/phase6/`、`tests/e2e/responsive.spec.ts`。 |
| 数据库结构与迁移 | `supabase/migrations/`（安装/升级入口）、`supabase/proposals/`（待批准 SQL，CLI 不执行）、`supabase/rollbacks/`（回滚脚本）、`supabase/tests/`（pgTAP）、`docs/migrations/README.md`、`docs/migrations/PRODUCTION_CHECKLIST.md`。`schema.sql` 只是基线快照，不再作为安装入口。 |
| 测试与验证 | `tests/e2e/`（Playwright，需本机 Supabase）、`tests/unit/`（Vitest）、`tests/integration/`（只连本机 Supabase）、`supabase/tests/`（pgTAP）、`supabase/harness/`（无 Docker 的纯 PG 验证）、`scripts/verify-container.sh`、`docs/TESTING.md`。 |
| 构建与部署 | `Dockerfile`（多阶段，Node 20，`serve -s` SPA 回退）、`.dockerignore`、`public/_redirects`、`wrangler.jsonc.example`、`docs/deploy/CLOUDFLARE_WORKERS.md`、`.github/workflows/ci.yml`（检查，不部署）。 |
| 事务写入实现 | `src/services/`（client/errors/requestKey/flags/business）、`supabase/migrations/202602*`、`supabase/tests/050–080`。页面在 `VITE_TX_*=rpc` 时走 RPC，默认 legacy。RPC 参数/返回值由生成的 `Functions` 推导，返回值经 `parseRpcEnvelope` 校验。 |
| 业务逻辑复用 | `src/lib/{sales-cart,purchase-order,stock-entry,dashboard,stats,repair-order,component,warranty,finance}.ts`（纯函数 + 单测）、`src/hooks/{useTranslatedOptions,useTxInvalidation,useInventoryOptions}.ts`、`src/components/purchase-orders/`（采购快速建档弹窗）。 |
| 保修与统计规则 | `src/lib/warranty.ts`（有效期/状态，与 `app_warranty_effective_status` 同口径）、`src/lib/finance.ts`（分类键/状态分组/毛利）、`supabase/migrations/20260301000000_p4_1_warranty_lifecycle.sql`、`20260303000000_p4_3_reporting.sql`。 |
| 配件档案原子保存 | `src/lib/component.ts`、`src/pages/inventory-components/`、`api_component_save` / `api_component_delete`（`20260302000000`）。`VITE_TX_CATALOG=rpc` 时走 RPC。 |
| 角色与可见范围 | `src/providers/accessControlProvider.ts`（CASL 矩阵）、`src/components/guards/resource-guard.tsx`（逐路由守卫）、`20260304000000_p4_4_access.sql`（RLS/伙伴视图/改价守卫）、`src/providers/auth.ts`（角色刷新与 AAL）。 |
| 事务/写入路径设计 | `docs/design/TRANSACTION_ARCHITECTURE.md`（RPC/幂等/状态机/账本）、`docs/design/BUSINESS_RULES.md`（待确认规则）、`docs/design/IMPLEMENTATION_PLAN.md`（P0–P4）。现状写入代码：`src/pages/repair-orders/`、`sales-orders/create.tsx`、`purchase-orders/edit|show.tsx`、`stock-entries/create.tsx`；数据库副作用：`supabase/migrations/20260101000000_baseline_schema.sql` 第 8 节。 |

## 运行与检查

- Node 统一为 20：`package.json` 的 `engines`、`.nvmrc`、`.node-version`、Dockerfile 与 CI 一致。锁定的 Refine Core、React Router、Supabase JS 要求 Node ≥20。环境变量名以 `src/providers/supabase-client.ts` 和 `src/lib/env.ts` 为准：`VITE_SUPABASE_URL` 和 `VITE_SUPABASE_PUBLISHABLE_KEY`，示例见 `.env.example`。`VITE_` 是客户端配置，不能用于保存服务端特权凭据。
- 开发入口 `npm run dev`；`npm run build` 执行类型检查并写入 `dist/`；`npm start` 在此 Vite 项目预览构建产物。生产静态服务需 SPA 回退（容器用 `serve -s`，Cloudflare 见部署说明）。
- 已安装依赖时，可在仓库根执行以下检查（`lint:fix`、依赖安装和构建产物会写文件）：

```sh
npm run check       # typecheck + lint + 单元测试（当前基线：0 错误 / 0 警告，126 用例）
npm run build       # 生产构建
npm test            # 仅单元测试
npm run db:verify   # 纯 PostgreSQL 16：安装/重放/增量/回滚/并发/原子性/P4+4.4 权限（109 断言）+ 13 个 pgTAP 文件（184 断言）
npm run test:e2e     # Playwright Chromium 29 用例（需本地 Supabase + TEST_SUPABASE_*；webServer 注入 RPC 开关）
node scripts/capture-ui.mjs --label after   # UI 截图（需先启动带 RPC 开关的前端，默认 5188）
                     # 本机 5173 可能被占用：E2E_PORT=5188 npm run test:e2e
```

- 数据库类型：`npm run db:types` 从**本机** Supabase 生成 `src/types/database.generated.ts`（禁止手工修改；生成后再跑 `npm run check`）。端口非默认时用 `SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:<port>/postgres npm run db:types`。
- 数据库/集成测试需要本机 Docker：`npm run db:start`、`db:reset`、`test:db`、`test:integration`（Supabase CLI 固定 3.6.0）。`db:reset`/`test:db` 读取 `supabase/config.jsonc` 的端口，运行端口被占用改过时需临时对齐（跑完恢复）。集成测试强制只连 `localhost`/`127.0.0.1`，未配置 `TEST_SUPABASE_*` 时整组跳过；不要把线上地址或密钥写进测试环境。
- 容器验收：`npm run container:verify`（需要 Docker；默认使用占位公开配置）。CI 见 `.github/workflows/ci.yml`，只做检查与本地数据库验证，不部署、不推送迁移、不连接生产。

## 维护业务行为

- Refine 数据提供器直连 Supabase。检查前端请求顺序时，同时阅读同表 INSERT/UPDATE 触发器；多个浏览器请求各有事务边界。任何会改库存、收入、保修或状态的改动，核对中断、重试、并发及历史单据。
- 目前 completed 扣维修配件，delivered 处理保修并记维修收入；零售头触发收入、行触发扣货；采购更新为 received 才入库。确认未来规则时保留“原单保修”和“返修引用保修”的两条不同外键。
- 授权应同时核对路由、CASL、基础表/列权限、RLS 和高权限函数。正式角色是 admin、technician、front_desk、partner。会话、邮箱、电话、IMEI、临时密码和环境值不得写入审查样例或日志。
- 修改页面字段时，逐项核对 AntD Form 的 name、提交对象、数据库列/默认值、查询和回显。手写 interface 可能落后于 DDL。维修建单载荷集中在 `src/lib/repair-order.ts`，新增字段要同时改表单、构造器、详情回显、`IRepairOrder` 与两套语言键。新增页面操作要兼顾中/意翻译、深浅主题、店员小屏/打印等相关入口。
- 数据库结构变化后必须重新生成类型（`npm run db:types`）并提交生成文件；不得手改生成文件，也不得用 `as` 掩盖字段差异。
- 数据库变更只写 `supabase/migrations/`，不改 `schema.sql` 快照；需业务确认的授权/角色 SQL 放 `supabase/proposals/`，回滚脚本放 `supabase/rollbacks/`。线上升级前先做结构/ACL 只读取证、在隔离副本演练并准备回滚，详见 `docs/migrations/README.md` 与 `docs/migrations/PRODUCTION_CHECKLIST.md`。【禁止】把基线迁移推送到已部署库。
- 静态托管必须配置 SPA 回退（容器已用 `serve -s`，Cloudflare 见 `docs/deploy/CLOUDFLARE_WORKERS.md`）；新增页面路由后要在容器或预览环境直接刷新深链验证。
- 关键写操作已收敛到 `public.api_*`（幂等请求键 + 唯一事件键 + 状态机 + 版本）。新增写路径必须沿用同一模式，不要再自行组合多次表写入。
- 新增/修改业务逻辑时：**先写 `src/lib/` 纯函数 + 单测**，页面只做取值与渲染；不要使用显式 `any`、`as never` 或双重断言，`as unknown as` 仅允许在 i18next 重载、`import.meta.env` 等类型边界并注明原因。
- **`Form.useWatch` 不要用于“保存后立即客户端跳转”的页面**：实测会让 `list()`/`go()` 静默失效（采购/库存 E2E 回归发现）。合计类派生值保留 `onValuesChange` + `useState`，计算放 `lib`。
- 事务成功后统一用 `src/hooks/useTxInvalidation.ts` 失效相关资源；不要在各页面自行拼 `invalidate({ resource, invalidates })`。
- 查询失败与“确实为空/为 0”必须分开呈现（Dashboard、收银商品列表、故障统计已按此处理）。
- **UI 一律使用设计系统**：页面骨架用 `PageShell`/`ListPage`/`FormPage`/`DetailPage`，标题区不要自己拼；颜色/间距/圆角只用 `src/theme` 令牌或 `var(--ant-*)`，不要写死十六进制；状态用 `StatusTag`（文字 + 色调，不能只靠颜色）；表格用 `ResponsiveTable`（窄屏隐藏次要列）；加载/空/失败用 `PageLoading`/`EmptyState`/`ErrorState`。
- 新增/修改 i18n 键必须同时补 `public/locales/{zh,it}/common.json`；金额 `it-IT` 欧元、日期 `DD/MM/YYYY`、数量与金额用等宽数字（`.numeric`）。
- 小屏（<992px）走抽屉导航；固定定位元素必须用 `var(--ant-color-bg-elevated)` 等变量以支持暗色模式；改动后至少在 390/834/1440 三个宽度检查整页无横向溢出。
- 自动化依赖的 `data-testid`（`repair-next/repair-submit/repair-save/repair-edit-ready/repair-cancel/repair-void/repair-status/checkout/product-*/stock-entry-save/transaction-save/component-*-save/language-switch/user-menu/theme-toggle/mobile-menu/quick-create`）不要重命名。
- 采购列表/详情的 `profiles` 嵌入必须显式指定外键（`creator:profiles!purchase_orders_created_by_fkey`）：`purchase_orders` 同时有 `created_by`/`received_by` 指向 `profiles`，否则 PostgREST 返回 300。
- 内部副作用函数一律保持 `app_*` 私有（仅 `postgres/service_role`）；只有供 `security_invoker` 视图使用的纯函数（`app_finance_category_key`、`app_warranty_effective_status`）对 `authenticated` 开放。新增内部函数必须显式 `revoke` 并固定 `search_path`。
- 财务统计口径（第四阶段确认）：收入 = 已确认流水（维修交付 + 零售 + 手工），按 `Europe/Rome` 业务日；“待取机订单额”“库存估值”是独立指标；历史成本缺失处标记 unknown，不得用当前采购价补算。
- 权限变更需同时修改 CASL（`accessControlProvider.ts`）、路由守卫（`ResourceGuard`）、RPC 角色校验与 RLS，并用 `tests/unit/access-control.test.ts` + `supabase/tests/130_*` 锁定。
- P4 之后旧表写权限已撤销；**切换/回滚顺序**：先应用迁移（P0–P3）→ 部署默认 legacy 前端 → 将 `VITE_TX_*` 改为 `rpc` 并重新部署 → 最后应用 P4。P4 后 legacy 页面会失败。
- `schema.sql` 是基线快照：它本身仍含循环外键与非幂等策略声明，**不要**按它安装或重放；安装/升级一律走 `supabase/migrations/`。涉及生产变更时先比对部署结构并验证迁移路径（`docs/migrations/PRODUCTION_CHECKLIST.md`）。生成目录 `dist/`、`node_modules/` 及历史 `bundle-stats.html` 不能作为构建成功的证明，请以 `npm run build`/CI 输出为准。

## 审查资料

[项目概述](docs/audit/PROJECT_OVERVIEW.md) · [架构与数据模型](docs/audit/ARCHITECTURE.md) · [业务流程](docs/audit/BUSINESS_LOGIC.md) · [问题登记](docs/audit/CODE_AUDIT.md) · [优化路线](docs/audit/OPTIMIZATION_PLAN.md) · [A01/A02 安全核对](docs/audit/SECURITY_A01_A02.md) · [事务架构设计](docs/design/TRANSACTION_ARCHITECTURE.md) · [业务规则清单](docs/design/BUSINESS_RULES.md) · [事务实施计划](docs/design/IMPLEMENTATION_PLAN.md) · [第五阶段计划与复核](docs/design/PHASE5_PLAN.md) · [第六阶段计划与验收](docs/design/PHASE6_PLAN.md) · [设计系统](docs/design/DESIGN_SYSTEM.md) · [迁移机制](docs/migrations/README.md) · [生产迁移检查清单](docs/migrations/PRODUCTION_CHECKLIST.md) · [测试基础](docs/TESTING.md) · [Cloudflare 部署](docs/deploy/CLOUDFLARE_WORKERS.md) · [第二/四阶段进展](docs/PROGRESS.md) · [第四阶段计划与复核](docs/design/PHASE4_PLAN.md)
