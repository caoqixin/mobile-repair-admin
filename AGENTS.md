# Mobile Repair Admin Web 仓库协作指引

适用本仓库。审查基线为 `3965bf0`；后续变更请以当前代码、锁文件、已部署结构和用户确认的业务规则为准。

## 当前任务边界

第一阶段交付本文件及 `docs/audit/` 五份 Markdown。第二阶段（安全性、稳定性与工程基础）记录在 `docs/PROGRESS.md`：A13、A22、A02、A08、A18 已实现并验证；A01 提案与权限测试已验证；`create-user` 已在 `supabase/functions/` 内实现并加固（管理员校验 + 角色白名单 + 服务端写档案），触发器提案本身仍待批准；A17 的 Node/Docker 基础与容器验收已完成，Cloudflare 侧待核；CI 已添加但尚未推送运行。第三阶段（P0–P4）实现事务基座与受控 RPC（9 个迁移、`src/services/*`、页面开关）。第四阶段（4.1–4.5）在隔离环境实现并验证：新增 4 个迁移（`202603*`）、A12 保修生命周期、A15 配件+机型原子保存、A16 统计口径与成本快照、A09/A10/A24/A28 权限与路由对齐；新增 `api_warranty_void`、`api_component_save`、`api_component_delete`，并新增构建期开关 `VITE_TX_CATALOG`。第四阶段收尾在**本地 Supabase（PostgreSQL 17.12）+ Docker**上完成了完整回归：`supabase db reset`（15 迁移）、`supabase test db`（13 文件/184 断言）、集成 14、Playwright 23/23、纯 PG runner 109、容器验收（含 `docker build --no-cache`）、增量升级（11→15 迁移）。第五阶段（5.0–5.7，代码质量与架构优化）在隔离环境完成并验证：新增 `supabase gen types` 生成类型与四层类型分离、RPC 参数/返回类型化与运行时校验、业务逻辑下沉 `src/lib/*`、采购快速建档弹窗复用、统一缓存失效（`useTxInvalidation`）、清理未接入注册页与 2 个无用依赖（含 292 个传递依赖）；**ESLint 0 错误 / 0 警告、单元 124 用例、pgTAP 184、集成 14、纯 PG 109、Playwright 23/23、容器验收通过**，未新增迁移。第六阶段（6.0–6.7，UI/UX 全面重构）完成并验证：新增 `src/theme` 设计系统与 `src/components/ui` 公共组件、分组导航与顶栏、维修/收银/Dashboard/财务/报价页重排、三态反馈与响应式；Playwright 增至 **29** 用例（含响应式/主题/角色），lint 0/0、单元 126、pgTAP 184、集成 14、纯 PG 109、容器验收通过，**未新增迁移**。第七阶段（7.0–7.7，性能/安全/生产准备）在隔离环境完成：新增 4 个迁移（单号不截断、53 索引、维修搜索存储列、权限纵深），
列表/详情/RLS 查询提升 20–475×、搜索 95–134×（合成数据）；交付生产无损迁移教程、分批执行器、对账与备份演练脚本；
**28 迁移、pgTAP 22/304、单元 161、集成 14、纯 PG 208、E2E 29、容器通过**。生产数据库**已迁移到 28 个迁移**（2026-12-12，含 P4），前端已由 Cloudflare Pages 部署；结构/权限指纹与全新建库**零差异**。
**未推送、未应用生产迁移、未改 Cloudflare**。本机注意：WSL 空闲会被回收（长测试需保持 `wsl -- sleep` 会话）；Windows Hyper-V 端口保留可能占用 54321–54323（管理员 `net stop winnat && net start winnat` 可恢复），此时本地 Supabase 端口整体 +1000，跑 `db:reset`/`test:db` 前需临时对齐 `supabase/config.jsonc`（跑完恢复）。详见 `docs/PROGRESS.md`、`docs/TESTING.md`、`docs/design/PHASE5_PLAN.md`、`docs/design/PHASE6_PLAN.md`、`docs/design/DESIGN_SYSTEM.md`。

数据库迁移、授权/角色变更、部署与运行配置、历史数据修复，仍必须先分析影响并取得确认后再执行。`supabase/proposals/` 里的 SQL 不会被 Supabase CLI 执行；`supabase/migrations/` 的迁移已在本地验证，但生产库未执行。审查发现与本地验证都不构成修改线上服务的授权。

## 先找到正确的入口

| 工作内容 | 建议一起阅读 |
| --- | --- |
| 页面、菜单或权限 | `src/App.tsx`、`src/resources.tsx`、`src/providers/accessControlProvider.ts`、对应 `src/pages/<module>/`、`schema.sql` 的 RLS。`device_models` 是资源名（菜单「手机品牌与机型」）：列表 = `brands`（含机型数），`/settings/models/show/:id` = 该品牌的机型管理（`models`，弹窗增删改）。品牌没有 `created_at` 列，别再查它。产品分类按 `type` 分两个 Tab（`component` 维修配件 / `item` 前台配件），新建时带当前 Tab 的类型。 |
| 登录、员工建号及 MFA | `src/providers/auth.ts`、`src/providers/supabase-client.ts`、`src/stores/authStore.ts`、`src/components/pages/auth/`、`src/pages/profiles/`、`src/pages/my-profile/`、`src/lib/staff.ts`。认证页品牌/偏好切换在 `src/components/pages/auth/components/auth-chrome.tsx`（`AuthBrand`/`AuthPreferences`）：**不要**使用 refine 的 `ThemedTitle`，登录页只显示本系统品牌，右上角保留语言与主题切换。建号走 `supabase/functions/create-user/`（本仓库实现：网关 `verify_jwt` + 函数内校验 `profiles.role='admin'` + 角色白名单 + 服务端写档案）；本地用 `supabase functions serve create-user --env-file supabase/functions/.env.local`。云端还需关闭公开注册。 |
| 维修/保修 | `src/pages/repair-orders/`、`src/pages/warranties/`、`src/components/buttons/create-return.tsx`，以及 `schema.sql` 中维修状态、返修及收入触发器。 |
| 进销存/账务 | `src/pages/purchase-orders/`、`src/pages/stock-entries/`、两种 `inventory-*` 页面、`src/pages/sales-orders/`、`src/pages/transactions/` 及对应 SQL 表、触发器、汇总视图。 |
| 类型、显示与报表 | `src/types/database.generated.ts`（生成，禁止手改）、`src/types/db.ts`（别名）、`src/interface/index.d.ts`（业务实体/视图）、`src/constants/`、`src/lib/`、`src/components/charts/`、`src/pages/dashboard/` 以及两套 `public/locales/{zh,it}/common.json`。 |
| UI 设计系统与布局 | `src/theme/{tokens.ts,index.ts,global.css}`（令牌/主题/全局样式）、`src/components/ui/*`（PageHeader/PageShell/ListPage/DetailPage/FormPage/SectionCard/StatCard/StatusTag/States/Toolbar/ResponsiveTable/MoneyText）、`src/components/layout/*`（外壳/顶栏/分组导航/快速新建）。规范文档：`docs/design/DESIGN_SYSTEM.md`。 |
| 视觉验收与截图 | `scripts/capture-ui.mjs`（`--label before|after`）、`tests/e2e/responsive.spec.ts`。截图输出到 `docs/ui-review/`，该目录**不入库**（体积大、可随时重生，`.gitignore` 已排除）；需要留证时在 PR 描述里附图。 |
| 性能与索引 | `scripts/bench/*`（合成数据、EXPLAIN A/B）、`docs/PERFORMANCE.md`、`20260402000000_p7_performance_indexes.sql`、`20260403000000_p7_repair_search_index.sql`、`scripts/prod/backfill-repair-search-text.sql`。 |
| 生产迁移与发布 | `docs/migrations/PRODUCTION_MIGRATION_GUIDE.md`（教程）、`PRODUCTION_CHECKLIST.md`、`docs/deploy/{RELEASE_PLAN,ROLLBACK_PLAN}.md`、`scripts/prod/*`（只读核对/分批执行/对账/备份演练/本机生产模拟）。 |
| 数据库结构与迁移 | `supabase/migrations/`（安装/升级入口）、`supabase/proposals/`（待批准 SQL，CLI 不执行）、`supabase/rollbacks/`（回滚脚本）、`supabase/tests/`（pgTAP）、`docs/migrations/README.md`、`docs/migrations/PRODUCTION_CHECKLIST.md`。`schema.sql` 只是基线快照，不再作为安装入口。 |
| 测试与验证 | `tests/e2e/`（Playwright，需本机 Supabase）、`tests/unit/`（Vitest）、`tests/integration/`（只连本机 Supabase）、`supabase/tests/`（pgTAP）、`supabase/harness/`（无 Docker 的纯 PG 验证）、`scripts/verify-container.sh`、`docs/TESTING.md`。 |
| 构建与部署 | `Dockerfile`（多阶段，Node 20，`serve -s` SPA 回退）、`.dockerignore`、`public/_redirects`、`public/_headers`、`version.json`（构建期生成）、`docs/deploy/CLOUDFLARE_PAGES.md`、`.github/workflows/ci.yml`（检查，不部署）。 |
| 通知与错误文案 | `src/hooks/useMutationNotify.ts`、`src/lib/notify.ts`、`src/providers/notificationProvider.ts`（4 秒自动关闭、顶点下方）、`src/services/errors.ts`（错误码 → i18n）。页面不要再依赖 refine 默认通知。 |
| 系统设置与备份/恢复 | `src/pages/settings/system.tsx`、`src/lib/backup.ts`、`src/services/backup.ts`、`supabase/migrations/20260406000000_p7_6_backup_restore.sql`（`api_backup_catalog/export/restore`，admin-only）。恢复是**合并语义**：`on conflict (id) do nothing`，临时禁用本表触发器避免重复记账/扣库存，环形外键（`repair_orders.warranty_id`、`transactions.reversal_of`）导入后回填。单表上限 20000 行；不导出 `profiles`（绑定 auth.users）。 |
| 事务写入实现 | `src/services/`（client/errors/requestKey/flags/business）、`supabase/migrations/202602*`、`supabase/tests/050–080`。页面在 `VITE_TX_*=rpc` 时走 RPC，默认 legacy。RPC 参数/返回值由生成的 `Functions` 推导，返回值经 `parseRpcEnvelope` 校验。 |
| 业务逻辑复用 | `src/lib/{sales-cart,purchase-order,stock-entry,dashboard,stats,repair-order,component,warranty,finance}.ts`（纯函数 + 单测）、`src/hooks/{useTranslatedOptions,useTxInvalidation,useInventoryOptions}.ts`、`src/components/purchase-orders/`（采购快速建档弹窗）。 |
| 保修与统计规则 | `src/lib/warranty.ts`（有效期/状态，与 `app_warranty_effective_status` 同口径）、`src/lib/finance.ts`（分类键/状态分组/毛利）、`supabase/migrations/20260301000000_p4_1_warranty_lifecycle.sql`、`20260303000000_p4_3_reporting.sql`。 |
| 配件档案原子保存 | `src/lib/component.ts`、`src/pages/inventory-components/`、`api_component_save` / `api_component_delete` / `api_component_set_active`（`20260302000000`、`20260408000000`）。有历史引用时删除改为**停用**（`is_active`），列表支持库存/启用筛选。`VITE_TX_CATALOG=rpc` 时走 RPC。 |
| 角色与可见范围 | `src/providers/accessControlProvider.ts`（CASL 矩阵）、`src/components/guards/resource-guard.tsx`（逐路由守卫）、`20260304000000_p4_4_access.sql`（RLS/伙伴视图/改价守卫）、`src/providers/auth.ts`（角色刷新与 AAL）。 |
| 事务/写入路径设计 | `docs/design/TRANSACTION_ARCHITECTURE.md`（RPC/幂等/状态机/账本）、`docs/design/BUSINESS_RULES.md`（待确认规则）、`docs/design/IMPLEMENTATION_PLAN.md`（P0–P4）。现状写入代码：`src/pages/repair-orders/`、`sales-orders/create.tsx`、`purchase-orders/edit|show.tsx`、`stock-entries/create.tsx`；数据库副作用：`supabase/migrations/20260101000000_baseline_schema.sql` 第 8 节。 |

## 运行与检查

- Node 统一为 20：`package.json` 的 `engines`、`.nvmrc`、`.node-version`、Dockerfile 与 CI 一致。锁定的 Refine Core、React Router、Supabase JS 要求 Node ≥20。环境变量名以 `src/providers/supabase-client.ts` 和 `src/lib/env.ts` 为准：`VITE_SUPABASE_URL` 和 `VITE_SUPABASE_PUBLISHABLE_KEY`，示例见 `.env.example`。`VITE_` 是客户端配置，不能用于保存服务端特权凭据。
- 开发入口 `npm run dev`；`npm run build` 执行类型检查并写入 `dist/`；`npm start` 在此 Vite 项目预览构建产物。生产静态服务需 SPA 回退（容器用 `serve -s`，Cloudflare 见部署说明）。
- 已安装依赖时，可在仓库根执行以下检查（`lint:fix`、依赖安装和构建产物会写文件）：

```sh
npm run check       # typecheck + lint + 单元测试（当前基线：0 错误 / 0 警告，161 用例）
npm run build       # 生产构建
npm test            # 仅单元测试
npm run db:verify   # 纯 PostgreSQL：安装/重放/增量/回滚/并发/原子性/权限/生产升级演练（208 断言）
                    # 注意：需要与目标库版本匹配的 psql/pg_dump；Supabase 容器为 PG17 时用 DOCKER_DB 模式
WITH_INDEX=1 SCALE=3 bash scripts/bench/run-bench.sh        # 性能基线（隔离库，仅本地）
bash scripts/prod/drill-local-migration.sh                  # 本机模拟生产库分批升级 + 对账
DOCKER_DB=<pg容器> bash scripts/prod/backup-restore-drill.sh <库>  # 备份恢复演练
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
- 静态托管必须配置 SPA 回退（容器已用 `serve -s`；Cloudflare **Pages** 读取 `public/_redirects`，见 `docs/deploy/CLOUDFLARE_PAGES.md`）；新增页面路由后要在容器或预览环境直接刷新深链验证。
- 关键写操作已收敛到 `public.api_*`（幂等请求键 + 唯一事件键 + 状态机 + 版本）。新增写路径必须沿用同一模式，不要再自行组合多次表写入。
- 新增/修改业务逻辑时：**先写 `src/lib/` 纯函数 + 单测**，页面只做取值与渲染；不要使用显式 `any`、`as never` 或双重断言，`as unknown as` 仅允许在 i18next 重载、`import.meta.env` 等类型边界并注明原因。
- **备份/恢复（系统设置）**：只导出 `app_backup_tables()` 白名单内的业务表；恢复必须是合并且幂等（`p_request_key`），不得改成“清表重灌”；不要在导入时开启业务触发器（会重复记账/扣库存）。新增业务表要同步 `app_backup_tables()`、`api_backup_restore` 的顺序清单与 `src/pages/settings/system.tsx` 的展示名。
- **向导内“快速新建”弹窗**（维修建单里新建客户/机型/故障）：`useModalForm` 要设 `successNotification: false, errorNotification: false`，由页面弹一条更具体的提示（否则 refine 默认通知 + 页面提示会弹两条）；同时把新建的记录存进 `newCustomerOption/newModelOption/newFaultOptions`，传给 `DeviceStep`（合并进下拉）与 `ReviewStep`（核对页回显），否则最后一步显示“—/未知机型”。
- **库存出库（不绑定维修单）**：走 `api_stock_adjust`（direction=out，仅 admin）。原因与分类必填：`reason_code` 取 `scrap / internal_use / repair_use / supplier_return / loan / other`（`src/lib/stock-entry.ts` 的 `STOCK_REASON_OPTIONS`），`reason` 写入 `stock_entries.note`、分类写入 `reason_code`。原因选 `repair_use`（维修使用）时可选带 `income_amount` + `payment_method`，出库后会按 `repair_income` 口径记一笔维修收入（不关联维修单，其他原因/入库带收入会被 BS004 拒绝）。列表页的出库入口是 `StockOutButton`（维修配件库 / 零售商品库，仅 RPC 模式）。不要新增直接改 `stock_quantity` 的路径。
- **配件下拉必须用 `componentOptionLabel`（`名称 · SKU`）与 `componentSearchFilters`（按名称/SKU 搜索）**（`src/lib/component.ts`）：`useSelect` 不传 `optionLabel` 会退化成显示 UUID（维修建单曾因此只显示 id）；`Select` 侧要 `showSearch filterOption={false}` 交给服务端搜索。维修建单、维修编辑、入库表单已统一。
- **列表操作列统一 `<RowActions>`**（`src/components/ui/row-actions.tsx`）：统一 6px 间距、可换行；按钮用 `size="small"`，全局 CSS 把表格内操作按钮放大到 32px。不要在操作列自己写 `<Space size={0}>` 造成尺寸/间距不一致。
- **CRUD 通知统一走 `useMutationNotify()`**（`src/hooks/useMutationNotify.ts`）：页面给 `useForm/useCreate/useUpdate` 注入 `...notify.form|create|update|delete("<resource>")`，`<DeleteButton>` 也要传同样属性。不要在页面里直接写 refine 默认提示（会拼出 `sales_order` 这类资源标识与英文原始错误）。新增资源要在 `src/lib/notify.ts` 的 `ENTITY_KEYS` + 两套语言 `notify.entities.*` 补名称；错误文案靠 `toServiceError()` 映射（数据库约束码 23503/23505/23502 已映射）。
- **生产操作脚本默认只读/演练**：`scripts/prod/*` 拒绝 supabase.co/pooler 主机名；生产备份、迁移、repair、推送必须逐项获得授权，禁止把连接串/密钥写入仓库或日志。
- 维修列表搜索字段是 `repair_orders.search_text`（触发器维护，20260403）；不要改回计算函数 `repair_orders_search_text` 作为筛选条件（会退化为全表扫描）。新增搜索列必须同步触发器与回填脚本。
- 新增加索引优先用 `create index if not exists`（小表）/`concurrently`（大表，不能在事务内）；回滚脚本放 `supabase/rollbacks/`。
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

[项目概述](docs/audit/PROJECT_OVERVIEW.md) · [架构与数据模型](docs/audit/ARCHITECTURE.md) · [业务流程](docs/audit/BUSINESS_LOGIC.md) · [问题登记](docs/audit/CODE_AUDIT.md) · [优化路线](docs/audit/OPTIMIZATION_PLAN.md) · [A01/A02 安全核对](docs/audit/SECURITY_A01_A02.md) · [事务架构设计](docs/design/TRANSACTION_ARCHITECTURE.md) · [业务规则清单](docs/design/BUSINESS_RULES.md) · [事务实施计划](docs/design/IMPLEMENTATION_PLAN.md) · [第五阶段计划与复核](docs/design/PHASE5_PLAN.md) · [第六阶段计划与验收](docs/design/PHASE6_PLAN.md) · [设计系统](docs/design/DESIGN_SYSTEM.md) · [第七阶段计划](docs/design/PHASE7_PLAN.md) · [性能](docs/PERFORMANCE.md) · [安全复核](docs/SECURITY_REVIEW.md) · [生产迁移教程](docs/migrations/PRODUCTION_MIGRATION_GUIDE.md) · [发布计划](docs/deploy/RELEASE_PLAN.md) · [回滚计划](docs/deploy/ROLLBACK_PLAN.md) · [迁移机制](docs/migrations/README.md) · [生产迁移检查清单](docs/migrations/PRODUCTION_CHECKLIST.md) · [测试基础](docs/TESTING.md) · [Cloudflare Pages 部署](docs/deploy/CLOUDFLARE_PAGES.md) · [第二/四阶段进展](docs/PROGRESS.md) · [第四阶段计划与复核](docs/design/PHASE4_PLAN.md)
