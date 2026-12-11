# 第五阶段计划与复核 · 代码质量与架构优化

基线：第四阶段收尾提交 `3566eb0`（15 个迁移、本地完整回归通过）。本阶段是**行为保持型重构**：
不改技术栈、不改业务规则、不改数据库事务语义、不改权限、不做第六阶段的视觉重构。

范围声明：只在本地代码与文档内改动；**没有**连接或修改生产数据库、生产 Supabase 项目、Cloudflare 配置；
**没有**新增数据库迁移；**没有**推送 GitHub。

---

## 1. 复核结论（5.0）

复核对象：`src/` 全量（约 18.9k 行）、`src/services/*`、`supabase/migrations/*`（仅读）、
`tests/*`、构建与 lint 配置。方法：`tsc`/`eslint` 基线、逐文件阅读、与生成类型的结构比对、
`npm ls` 依赖树、E2E 回归验证。

### 1.1 量化基线（第五阶段开始前）

| 指标 | 数值 |
| --- | --- |
| TypeScript | `strict: true`，0 错误；但业务类型大量为手写 interface / `as` |
| ESLint | 0 错误 / **106 警告**（`no-explicit-any` 94、`exhaustive-deps` 11、`react-refresh` 1） |
| 数据库类型 | **没有**生成类型；`src/interface/index.d.ts` 手写 394 行 |
| 单元测试 | 9 文件 / 82 用例 |
| 最大页面 | `repair-orders/create.tsx` 892、`purchase-orders/edit.tsx` 792、`purchase-orders/create.tsx` 741、`dashboard/list.tsx` 641、`sales-orders/create.tsx` 523 |
| 显式 `as` 断言 | `as never` 11 处、`as unknown as` 14 处（多数在没有类型依据的位置） |

### 1.2 已确认的问题（按影响排序）

| 编号 | 问题 | 证据 | 影响 |
| --- | --- | --- | --- |
| P5-01 | 手写实体类型与数据库结构漂移 | `IRepairOrder.readable_id: number`（实际 `text`）、声明了数据库不存在的 `labor_cost`/`parts_cost`（实际是 `parts_subtotal`）、`customer_id`/`model_id` 声明可空（实际 `NOT NULL`） | 编译期无法发现字段漂移；页面按错误假设渲染 |
| P5-02 | 没有数据库生成类型 | 无 `types/database` 文件 | RPC 参数、视图列、枚举全靠手写，与迁移无强关联 |
| P5-03 | 94 处显式 `any` | 表格列 `render(_, record: any)`、表单 `handleFinish(values: any)`、`deepEqual(obj1: any, obj2: any)`、`catch (error: any)` | 关系字段、可空数值、RPC 返回都不受检查 |
| P5-04 | RPC 调用无参数类型 | `callRpc(fn: string, payload: Record<string, unknown>)` | 参数名/类型与 `api_*` 签名不一致时只能运行时发现 |
| P5-05 | RPC 返回值裸断言 | `return data as T` | 后端协议变化（如缺 `schema_version`）会被静默接受 |
| P5-06 | 采购新建/编辑重复实现 | 两个页面各写一份“快速新建配件/商品”弹窗 + 明细构造 + 合计 + 状态过滤 | 同一逻辑两处维护，字段/必填项已经出现细微差异 |
| P5-07 | 购物车逻辑带副作用 | `addToCart`/`updateQuantity` 在 `setCart` 的 updater 内调用 `open()` 提示、依赖闭包 `translate`、`cart: any[]` | 无法单测；React 严格模式下 updater 可能重复执行 |
| P5-08 | 派生状态重复 | 采购/库存/维修页面用 `useState` + `onValuesChange` 维护“合计”，同时另有 watcher 覆盖总价 | 状态来源不唯一，容易出现“显示值与提交值不一致” |
| P5-09 | Dashboard 把失败显示成 0 | 6 个 `useList` 只取 `isLoading`，失败时回退成 `0 €`/`0 单` | 运维无法区分“业务真的为 0”和“查询失败”（A22 核心项） |
| P5-10 | 故障统计静默吞掉解析失败 | `JSON.parse` 的 `catch` 返回空明细 | 数据异常被显示成“该故障没有机型明细” |
| P5-11 | 缓存失效不一致 | 采购收货只失效采购单与配件，漏了商品库存/入库单；结账只失效商品列表 | 来回切页看到过期数据 |
| P5-12 | `exhaustive-deps` 警告 11 条 | `useMemo(..., [CONST, translate])` 中 `CONST` 是模块常量 | 无法归零 lint，也让“语言切换是否刷新”这一判断失真 |
| P5-13 | 未接入功能与依赖（A23） | `pages/register.tsx` 无路由、`@uiw/react-md-editor` 仅出现在 `manualChunks`、`react-live` 无引用、`bundle-stats.html`（2.8 MB）入库 | 构建产物含无用 eager 预加载块；仓库体积与维护面变大 |
| P5-14 | 重复类型定义 | `components/stats/index.tsx` 另写 `IFinancialSummary`/`ICategoryStat`；`quote/list.tsx` 另写伙伴行类型 | 与视图列不一致，`null` 语义丢失 |
| P5-15 | `as never` 掩盖 AntD 额外属性 | 8 处 `saveButtonProps={{..., "data-testid": ...} as never}` | 类型系统被关闭，新增字段不会被检查 |

### 1.3 未发现的问题（复核后确认保持现状）

- **无循环依赖**：`src/lib` → `src/types`/`src/services/types`，`src/services` → `src/types`，方向单一；页面只依赖 lib/services/hooks。
- **无超大 Hook**：`useInventoryOptions`（82 行）、`usePasswordGenerator`（86 行）职责清晰。
- **重复表单**：除采购“快速建档”外，客户/品牌/机型/配件选择器的差异真实存在（不同 optionLabel、搜索字段、权限），**不强行合并**。
- **legacy 写入路径**：P4 之后仍保留为发布兼容路径，**本阶段不删除**（生产尚未迁移）。
- **功能开关**（`VITE_TX_*`）：读取逻辑已正确（直接引用 `import.meta.env`），本次只收紧类型。
- **Realtime**：`liveProvider` + `liveMode: "auto"` 保留。本地 `supabase_realtime` 发布为空，生产是否启用未知，
  删除属于行为变更，**不在本阶段处理**，只在文档中标注。

### 1.4 实施优先级

| 顺序 | 内容 | 理由 |
| --- | --- | --- |
| 1 | 数据库生成类型 + 实体/视图/表单分层（5.1） | 其它改动都依赖它；漂移问题最大 |
| 2 | Service 层类型与返回校验（5.2） | 写路径安全，改动面小 |
| 3 | 提取纯函数 + 修购物车副作用 + Dashboard/故障统计错误态（5.3/5.5） | 直接消除运行时缺陷 |
| 4 | 采购弹窗与翻译选项复用（5.4） | 消除最大一处重复 |
| 5 | 清理未接入代码与依赖（5.6） | 降低构建与维护面 |
| 6 | 全量回归 + 文档（5.7） | 证明行为未变 |

### 1.5 验收标准

- `npm run typecheck`、`npm run lint`（0 错误 **0 警告**）、`npm test`、`npm run build` 全部通过；
- 业务层无显式 `any`、无 `as never`；剩余的 `as unknown as` 必须逐条说明原因（仅 i18next 重载与 `import.meta.env` 两处边界）；
- 数据库类型可重复生成（`npm run db:types`），生成文件不手工修改；
- 现有测试（单元 82、pgTAP 184、集成 14、纯 PG 109、Playwright 23）**全部保留并通过**，新增公共逻辑单测；
- 核心业务功能、权限、页面行为不变（用第四阶段 E2E 全量验证）；
- 生产构建与容器验收通过。

---

## 2. 实施记录（5.1 – 5.7）

### 5.1 TypeScript 类型系统

**新增（生成物）**

| 文件 | 说明 |
| --- | --- |
| `src/types/database.generated.ts` | `supabase gen types typescript` 输出（2056 行），**禁止手工修改** |
| `scripts/gen-db-types.sh` + `npm run db:types` | 只允许本机/本项目的连接串；去掉 CLI 写到 stdout 的连接提示；有 prettier 时格式化 |

**新增（别名层）**

`src/types/db.ts`：`Row<T>`、`Insert<T>`、`Update<T>`、`ViewRow<V>`、`Enum<E>`、`RpcArgs<F>`、`RpcReturns<F>`。
业务代码不再书写 `Database["public"]["Tables"][...]` 长路径。

**重写 `src/interface/index.d.ts`**（保持所有既有导入路径不变）

- 枚举改为数据库枚举派生（`OrderStatus = Enum<"order_status">` …），新增 `stock_entry_type` 的 `sale`；
- 实体 = 数据库行 + 页面需要的关联字段（`customers`/`models`/`profiles`/`*_items`），可空列保持 `null` 语义；
- 修正 `readable_id: string | null`，删除不存在的 `labor_cost`/`parts_cost`；
- 视图统一由生成类型派生（`IYearlyStats`、`IMonthlyStats`、`IBusinessOverview`、`IPartnerInventoryView` 等）；
- `IFaultStats` 由视图行 + 解析后的明细组成（不再手写列）。

**分层结果**

| 层 | 位置 | 职责 |
| --- | --- | --- |
| 数据库模型 | `src/types/database.generated.ts` | 唯一结构真相 |
| 业务实体 | `src/interface/index.d.ts` | 行 + 关联 + 视图，可空语义与库一致 |
| 表单模型 | `src/lib/*`（`RepairOrderFormValues`、`PurchaseFormValues`、`StockEntryFormValues`、`ComponentFormValues`）、页面局部 interface | 表单值可能不完整、含 `labelInValue` |
| 写入载荷 | `src/services/types.ts` + `src/lib/*` 构造函数 | 白名单字段，`Json` 兼容 |
| 展示模型 | `src/lib/{finance,dashboard,stats}.ts` | 归一可空列、分组、格式 |

**其它类型改进**

- `supabaseClient` 改为 `SupabaseClient<Database>`：`.rpc()`/`.from()` 编译期校验（`src/providers/supabase-client.ts`）。
- AntD 组件泛型：`useTable<QuoteRow>`、`Table<FaultStatsRow>`、`useForm<IProfile, HttpError, ProfileCreateValues>`、
  `useStepsForm` 表单值、`Select` 的 `onChange` 用 `normalizeModelIds` 归一（不再 `as unknown as number[]`）。
- 金额/数量/日期：`formatPurchaseDate`、`partsSubtotal`、`purchaseLinesTotal`、`stockEntryTotalCost`、`cartTotal`
  统一处理 `null/undefined/NaN`；日期口径仍走 `lib/warranty.ts`（Europe/Rome）。
- 业务错误：`ServiceError` + `toServiceError` + `parseRpcEnvelope`（见 5.2），未知错误只暴露 i18n 键。

### 5.2 Service 层与公共基础设施

| 项 | 变化 |
| --- | --- |
| RPC 参数类型 | `callRpc<F extends ApiRpcName>(fn: F, args: ApiRpcArgs<F>)`，参数来自生成的 `Functions`；与数据库签名不一致即编译失败 |
| RPC 返回校验 | 新增 `parseRpcEnvelope`：必须是对象且含 `schema_version: number` + `request_key: string`，`document`/`effects` 逐字段收敛；否则抛 `BS004` |
| uuid 空值 | 新增 `nullableUuid`：`p_id` 在“新建”语义下必须是 `NULL`（传 `""` 会被 Postgres 拒绝）。集中一处放宽，替代页面里的散落断言 |
| 幂等/请求键 | 行为不变（同内容复用键、成功清除、失败保留、网络错误同键重试一次） |
| 业务错误映射 | 不变（BS001–BS009 + PGRST202 → `errors.*`），新增协议错误的 `BS004` 复用 `errors.invalid_input` |
| 功能开关 | 不变（构建期 `import.meta.env`，默认 legacy） |
| 页面散落写入 | 复核后确认：关键写入已全部走 `services/business.ts`；`component_compatibility`/库存明细等**旧路径**保留在 legacy 分支（生产回滚需要） |
| 职责边界 | 页面 → `hooks/*`（状态与失效）→ `services/*`（RPC）→ `api_*`（事务）；普通 CRUD 仍走 Refine dataProvider |

新增/扩展测试：`tests/unit/services.test.ts` 增加 4 条 `parseRpcEnvelope` 用例（合法包/缺字段/可选字段缺失/非对象 document）。

### 5.3 Hooks 与业务逻辑分离

| 新模块 | 从哪来 | 单测 |
| --- | --- | --- |
| `src/lib/sales-cart.ts` | `sales-orders/create` 的购物车（含库存上限、合计、结算载荷） | `tests/unit/sales-cart.test.ts`（8） |
| `src/lib/purchase-order.ts` | `purchase-orders/{create,edit}` 的明细构造/回显/合计/状态选项/日期 | `tests/unit/purchase-order.test.ts`（11） |
| `src/lib/stock-entry.ts` | `stock-entries/create` 的方向/目标互斥/合计 | `tests/unit/stock-entry.test.ts`（6） |
| `src/lib/dashboard.ts` | `dashboard/list` 的取行与空值归一 | `tests/unit/dashboard.test.ts`（13） |
| `src/lib/stats.ts` | `charts/faults-stats` 的 JSON 解析（unknown + 类型守卫） | 同上 |
| `src/lib/repair-order.ts`（扩展） | 配件归一（去掉 `as`）、小计、回显 | 既有 7 用例保持 |
| `src/hooks/useTranslatedOptions.ts` | 9 个页面重复的“选项翻译 + useMemo” | 由 `constants-i18n` 与 E2E 覆盖 |
| `src/hooks/useTxInvalidation.ts` | 各页面/按钮自行拼装的 `invalidate({resource, invalidates})` | 由 E2E 覆盖 |

**修复的 Hooks 问题**

- 购物车 updater 内的副作用与闭包 `translate` 已移除（纯函数返回 `failure`，由组件提示）；
- `exhaustive-deps` 11 条全部消除：选项翻译统一到 `useTranslatedOptions`（依赖只有 `options` 与 `translate`）；
- **`Form.useWatch` 陷阱**：把“合计”改成 `Form.useWatch` 派生后，随后的 `list()`/`go()` 客户端跳转会静默失效
  （E2E 采购用例发现）。因此合计保留 `onValuesChange` + `useState`，计算逻辑仍在 lib，并在代码注释中写明原因。
- `typescript`/`eslint` 下不再需要 `useMemo` 包裹常量映射。

### 5.4 公共组件与表单

| 新组件 | 复用处 | 行为差异 |
| --- | --- | --- |
| `components/purchase-orders/quick-component-modal.tsx` | 采购新建/编辑的“快速新建配件” | 品牌由单选统一为多选（两处原本不一致）；兼容机型写入逻辑收敛；关闭时不渲染（避免与主表单同名字段 id 冲突） |
| `components/purchase-orders/quick-item-modal.tsx` | 采购新建/编辑的“快速新建商品” | 同上 |
| `contexts/color-mode/context.ts` | 颜色模式 context 与 Provider 拆分 | 仅修 `react-refresh/only-export-components`，行为不变 |

**没有抽取**（复核后判定不值得）：

- 客户/品牌/机型/配件选择器：optionLabel、搜索字段、`labelInValue`、权限条件各不相同，强行统一会引入新的分支；
- 状态标签：`REPAIR_STATUS_MAP`/`STOCK_ENTRIES_TYPE`/`WARRANTY_STATUS_META` 已是单一真相 + i18n 键，页面只是取值；
- 金额/数量输入：AntD `InputNumber` + `prefix="€"` 已足够，不再包一层。

### 5.5 状态与数据管理

- **服务端缓存**：Refine + TanStack Query（未引入新框架）。查询键仍由 Refine 资源名决定；本次统一了**失效策略**。
- **全局状态**：Zustand 只保存 `IProfile`（登录身份/角色），未新增全局状态。
- **页面局部状态**：购物车、合计、搜索词、分页等仍在页面；已去掉重复的服务端数据副本。
- **刷新策略**：`useTxInvalidation()` 用一张表说明“一个业务动作改了哪些资源”，页面不再各自拼接：

| 动作 | 失效资源 |
| --- | --- |
| 零售结账 | `sales_orders`(list)、`inventory_items`(list)、`transactions`(list) |
| 维修保存/迁移 | `repair_orders`(list,detail)、`inventory_components`(list) |
| 维修冲销 | 上述 + `transactions`(list)、`warranties`(list) |
| 作废保修 | `warranties`(list,detail)、`repair_orders`(detail) |
| 新建返修 | `repair_orders`(list)、`warranties`(list) |
| 采购收货 | `purchase_orders`(list,detail)、`inventory_components`(list)、`inventory_items`(list)、`stock_entries`(list) |
| 手工库存变动 | `inventory_components`、`inventory_items`、`stock_entries`(list) |
| 手工收支 | `transactions`(list) |
| 配件档案（RPC） | `inventory_components`(list,detail)、`quote`(list) |

- **失败 ≠ 空数据**（A22）：
  - Dashboard 任一报表查询 `isError` → 顶部错误提示（`dashboard.load_error`），不再把失败显示成 0 元；
  - 收银商品列表失败 → 明确错误态（`sales_orders.create.message.loadFailed`），不再显示“没有商品”；
  - 故障统计机型明细解析失败 → 提示“明细不可用”（`dashboard.fault_breakdown_invalid`），同时保留可识别部分。
- **登录/退出/角色**：`check()` 每次重新读档案、降权即时生效、`logout` 清缓存（第四阶段已确认，本次未改）。
- **Realtime**：保持 `liveProvider` + `liveMode: "auto"`；本地 `supabase_realtime` 发布为空，生产待核（见 §4 风险）。

### 5.6 代码与依赖清理

| 删除项 | 依据 |
| --- | --- |
| `src/components/pages/auth/components/register.tsx` + barrel 导出 + `AuthPage` 的 `register` 分支 + `authProvider.register` + `/register` 标题分支 | 无路由（A23）；业务规则为“禁止公开注册”，账号只能由管理员创建（A01） |
| `pages.register.*` 语言键（仅保留 `forgotPassword` 复用的 `buttons.haveAccount`）、`transactions.options.*`、`repair_orders.form.check.unkownModel` 等死键 | 全量键扫描 + 用法核对 |
| 依赖 `@uiw/react-md-editor`、`react-live` 及其 292 个传递依赖 | `npm ls` 无引用；`vendor-editor` 分块曾被 `manualChunks` 强制打进产物（eager 预加载） |
| `vite.config.ts` 的 `vendor-editor` 分块 | 同上；产物中已无该 chunk |
| `bundle-stats.html`（2.8 MB，仓库根） | 构建产物；改为 `npm run build:analyze`（`vite build --mode analyze`）按需生成，并加入 `.gitignore` |
| `as never` 全部 11 处、业务层显式 `any` 全部 94 处 | 用真实类型/变量提升替代；余额见 §3 |

**保留（明确不删）**

- `VITE_TX_*` 功能开关与 legacy 写入分支、兼容触发器、`supabase/proposals/`、`supabase/rollbacks/`；
- 旧分类文本映射（`lib/finance.ts`）与 `custom` 回退；
- 各类 Refine 默认 i18n 键（`actions.*`、`buttons.*`、`notifications.*`、`tags.*`、`pages.error.*`）——
  它们由框架按动作名动态解析，静态扫描不到但确实在用。

### 5.7 验收

见 §3「验收结果」。

---

## 3. 验收结果（本地隔离环境）

| 检查 | 基线（第四阶段） | 第五阶段 | 结果 |
| --- | --- | --- | --- |
| `npm run typecheck` | 通过 | 通过 | ✅ |
| `npm run lint` | 0 错误 / 106 警告 | **0 错误 / 0 警告** | ✅ |
| 显式 `any` | 94 处 | **0** | ✅ |
| `as never` | 11 处 | **0** | ✅ |
| `as unknown as` | 14 处 | 3 处（i18next 重载 1、`import.meta.env` 2） | ✅ 逐条说明 |
| 单元测试 | 9 文件 / 82 用例 | **13 文件 / 124 用例** | ✅ |
| `npm run build` | 通过 | 通过（无 `vendor-editor`） | ✅ |
| `supabase db reset`（15 迁移） | 通过 | 通过 | ✅ |
| `supabase test db`（pgTAP） | 13 文件 / 184 断言 | 13 文件 / **184 断言** | ✅ |
| 集成测试 | 4 文件 / 14 用例 | 4 文件 / **14 用例** | ✅ |
| 纯 PostgreSQL runner | 109 PASS | **109 PASS** | ✅ |
| Playwright E2E | 23/23 | **23/23** | ✅ |
| 容器验收 | 通过 | 通过（含深链/静态资源/无 `.env`） | ✅ |
| 数据库类型生成可重复 | — | 同一库重复生成内容一致（1160 行结构 / 2056 行格式化） | ✅ |

---

## 4. 剩余风险与阻塞（未变）

1. **A01 应用阻塞**：外部 `create-user` 行为未知；Supabase 控制台“禁止公开注册”需人工确认。
   本阶段删除的是**前端**注册入口，不改变 A01 的阻塞状态。
2. **生产迁移与 Cloudflare 切换**：未执行；本阶段没有新增迁移。
3. **Realtime**：本地 `supabase_realtime` 发布为空；生产若已启用，`liveMode: "auto"` 才有实际作用，待核。
4. **`Form.useWatch` 与客户端跳转的交互**：已在采购/库存页面回退为 `onValuesChange`；若后续重构再引入，
   必须有 E2E 覆盖保存后的跳转。
5. **CI 首次运行**：工作流未推送，无 GitHub 运行记录。
6. **A19 的“超大页面”**：`repair-orders/create.tsx`（888 行）仍偏大，本阶段只做了载荷/合计提取；
   进一步拆分建议放到第六阶段（与 UI 重构一起做，避免两次大改动互相干扰）。

---

## 5. 为第六阶段（UI/UX）打下的基础

- **类型安全的数据层**：页面拿到的是带关联与可空语义的类型，改视觉时字段误用会在编译期暴露；
- **可复用业务逻辑**：购物车、明细、合计、状态选项、失效策略都在 `lib`/`hooks`，UI 换皮不需要复制业务代码；
- **明确的错误/空/加载语义**：Dashboard 与收银已有错误态，第六阶段只需统一视觉呈现；
- **单一查询失效入口**：新增/调整页面时沿用 `useTxInvalidation`，不必猜测“该刷新谁”；
- **构建面收敛**：去掉无用 chunk（`vendor-editor`）与 294 个依赖，后续做拆包/预加载有干净的基线。

---

## 6. 未做的事（明确排除）

- 未新增数据库迁移、未改 RLS/RPC/触发器、未改业务规则；
- 未实现账号停用、服务端 MFA 强制、收费返修、退款、保修期重算、IVA；
- 未删除 legacy 写入路径与功能开关（生产尚未迁移）；
- 未做视觉/布局重构（第六阶段范围）；
- 未连接或修改任何生产环境。
