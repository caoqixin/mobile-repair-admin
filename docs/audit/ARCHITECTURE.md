# 系统架构与数据模型

基线 `3965bf0`。前端按 Refine 资源拆页面，数据库按业务单据和明细拆表。一次页面保存可能发出多次独立的数据库请求；每次请求内部触发器引起的写入才和该次请求共享事务。这决定了哪些步骤能够一起回滚。

> **第三阶段更新**：关键写操作新增受控 RPC 层（`public.api_*` + `src/services/*`），默认通过 `VITE_TX_*` 开关切换，旧表写路径保留到 P4 收口。详见 `docs/design/TRANSACTION_ARCHITECTURE.md` 与 `docs/PROGRESS.md`。

> **第五阶段更新**：契约由数据库生成类型驱动，前端分四层（数据库行 → 业务实体 → 表单模型 → 写入载荷），
> 详见下方「类型与代码分层」。RPC 参数/返回值不再手写，见 `docs/design/PHASE5_PLAN.md`。

## 运行时边界

```mermaid
flowchart TD
  App["React / BrowserRouter"] --> Routes["Authenticated · CanAccess · 各业务页面"]
  Routes --> Hooks["Refine 表单、列表、查询缓存"]
  Routes --> Auth["Auth / MFA / Edge Functions 客户端"]
  Hooks --> Provider["Supabase dataProvider"]
  Provider --> API["数据 API / PostgREST"]
  API --> DB["PostgreSQL 表、RLS、视图"]
  DB --> Trigger["触发器"]
  Trigger --> DB
  DB -.已发布表的变更.-> Live["Supabase Realtime"]
  Live -.刷新.-> Hooks
  Auth --> Identity["Supabase Auth"]
  Auth --> Edge["create-user · 实现位于仓库之外或未交付"]
  Identity --> Profile["profiles"]
  Profile --> Store["Zustand 用户档案"]
  Store --> Routes
```

- 挂载与异常边界。`src/index.tsx:9–16` 使用 StrictMode、Suspense 和全屏加载页。`src/App.tsx:317–353` 注入数据、鉴权、国际化、路由、通知和实时 provider，主区使用 `Authenticated` 与 `CanAccess`。懒加载提供拆包入口，Suspense 处理加载。错误提示由具体查询、表单及通知处理。
- 资源不一定等于表名。`src/resources.tsx:81–149,160–213` 的 `inventory`、`settings` 用来分组。`device_models` 是 UI 资源，列表读 `brands`，详情读该品牌下的 `models`。`quote` 和 `dashboard` 各自组合查询。修改菜单、权限、路由或表名时应同时检查这四处映射。
- 认证有两份状态。Supabase 持久化会话，Zustand 另存 `IProfile`。`src/providers/auth.ts:207–285` 根据会话和 MFA 级别检查登录，并在本地用户为空时读取档案。CASL 取缓存角色控制导航。Supabase 是否允许真正的读写取决于数据库对象权限、RLS、函数执行身份和已部署配置。
- Realtime 用 `liveMode: "auto"`。**本地 `supabase_realtime` 发布为空**（`pg_publication_tables` 无行），因此本地订阅不会收到事件；
  生产是否启用未知，第五阶段**未删除** `liveProvider`（删除属于行为变更）。缓存失效改由 `src/hooks/useTxInvalidation.ts`
  集中声明（每个业务动作 → 实际被写入的资源）。
- `src/i18n.ts:27–41` 按需请求语言 JSON。`src/components/layout/` 管理外壳、断点、侧栏和标题；业务表格、收银台布局、打印内容仍由具体页面负责。

## 类型与代码分层（第五阶段）

```mermaid
flowchart TD
  DB["PostgreSQL（15 个迁移）"] -->|"npm run db:types"| Gen["src/types/database.generated.ts"]
  Gen --> Alias["src/types/db.ts（Row/Insert/ViewRow/Enum/RpcArgs）"]
  Alias --> Entity["src/interface/index.d.ts（业务实体 + 视图）"]
  Entity --> Forms["lib/* 表单模型与构造函数"]
  Forms --> Payload["src/services/types.ts 写入载荷"]
  Payload --> RPC["src/services/business.ts → callRpc"]
  RPC -->|"parseRpcEnvelope"| Envelope["RpcEnvelope（运行时校验）"]
  Entity --> View["lib/{finance,dashboard,stats}.ts 展示模型"]
  View --> Pages["页面 / 组件"]
```

| 层 | 位置 | 约束 |
| --- | --- | --- |
| 数据库模型 | `src/types/database.generated.ts` | 由 `supabase gen types` 生成，**不手工修改**；`npm run db:types` 可重复生成 |
| 别名层 | `src/types/db.ts` | 只做 `Tables/Views/Functions/Enums` 的短路径，避免生成格式变化扩散 |
| 业务实体 | `src/interface/index.d.ts` | 数据库行 + 页面关联（`customers`/`models`/`profiles`/`*_items`）；可空列保持 `null` |
| 表单模型 | `src/lib/*`、页面局部 interface | 允许不完整、`labelInValue`、`dayjs` 等表单形态 |
| 写入载荷 | `src/services/types.ts` | 白名单字段（如 `PurchaseHeaderInput` 不允许传库存），与 RPC `Json` 参数相容 |
| 展示模型 | `src/lib/{finance,dashboard,stats}.ts` | 归一可空列、分组、状态文案键、解析报表 JSON |

写入路径的职责边界（行为与第三/四阶段一致，只是类型收紧）：

1. 页面收集表单值 → 2. `lib/*` 构造载荷（纯函数、有单测）→ 3. `hooks/useTxInvalidation` 声明事务后要失效的资源
→ 4. `services/business.ts` 调用 `api_*`（幂等请求键）→ 5. 数据库事务 → 6. 成功后失效缓存/导航。

`Form.useWatch` 不可用于“保存后立即客户端跳转”的场景（实测会让 `list()`/`go()` 静默失效），
合计类派生状态保留 `onValuesChange` + `useState`，计算逻辑仍在 `lib`。

## UI 分层（第六阶段）

```mermaid
flowchart TD
  Tokens["theme/tokens.ts（色板/间距/字号/度量）"] --> Theme["theme/index.ts（AntD Token + cssVar）"]
  Theme --> Provider["contexts/color-mode（浅/深色 + ConfigProvider）"]
  Provider --> Shell["layout/*（外壳/顶栏/分组导航/抽屉）"]
  Shell --> Pages["pages/*"]
  Pages --> UI["components/ui/*（PageShell/StatCard/StatusTag/States/Table）"]
  Pages --> Feature["components/{charts,buttons,stats,purchase-orders}"]
  UI --> AntD["Ant Design 5"]
```

| 层 | 位置 | 约束 |
| --- | --- | --- |
| 设计令牌 | `src/theme/tokens.ts` | 唯一色板/间距/圆角/字号来源；页面禁止写死色值 |
| 主题 | `src/theme/index.ts` | AntD 全局 Token + 组件 Token + `cssVar`（`--ant-*`） |
| 全局样式 | `src/theme/global.css` | 只放 Token 表达不了的内容（滚动条、表格密度、焦点、打印、响应式细节） |
| 公共 UI | `src/components/ui/*` | 页面骨架、指标卡、状态标签、三态、表格、金额/字段 |
| 业务组件 | `src/components/{charts,buttons,stats,purchase-orders}` | 组合公共 UI + 业务取数，不放页面级布局 |
| 页面 | `src/pages/*` | 只做“取数 → 组合 → 交互”，业务逻辑在 `src/lib/*`、写入在 `src/services/*` |

## 数据模型

依据 `schema.sql:92–349`。字典类多用 `serial`，主要业务实体和明细用 UUID，金额多为 `numeric(10,2)`，保修采用日期，单据创建时间采用带时区时间戳。

| 领域 | 关系、约束与业务语义 |
| --- | --- |
| 身份和往来 | `auth.users.id → profiles.id` 共用主键，删除身份时级联删除档案；创建人、技师和销售员外键引用档案。`customers.phone` 唯一且可空；维修主单必须关联客户、型号。`suppliers` 被配件和采购头引用。 |
| 机型与目录 | `brands → models` 一对多。`faults` 是选择字典，维修单保存拼接文本。`categories.type` 可为 component/item。`inventory_components` 有成本、建议维修价、伙伴价、库存、供应商；`inventory_items` 有成本、零售价、库存。两表各自约束 SKU 唯一。`component_compatibility` 关联配件和型号，二元组唯一。 |
| 维修与保修 | `repair_orders → repair_order_parts → inventory_components`，删头级联删耗材行。`warranties.repair_order_id` 唯一，表示普通原单生成的一张保修；`repair_orders.warranty_id` 表示返修引用的原保修，多次返修可指向同一保修。这两条外键方向相反。`end_date` 由起始日和天数生成。 |
| 采购与库存 | `purchase_orders → purchase_order_items`，明细有成本、数量、名称快照以及配件/商品两个可空外键。收货写 `stock_entries → stock_entry_items`，流水头保存文本参考号；库存变动用有符号数量。两类明细均缺少“恰好一个目标”的数据库约束。 |
| 零售与财务 | `sales_orders → sales_order_items → inventory_items`。销售头存总额、支付方式和销售员，行存销售时单价和数量。`transactions` 存收入/支出、分类、金额、支付方式，可关联维修单或销售单；手工流水可两者皆空。 |
| 人类可读单号 | 维修、采购、零售、保修在 INSERT 前由表名确定前缀，按年取序列并填充位数（`schema.sql:497–577`）。实际关联应以 UUID 为准；库存参考号是文本，维修扣件去重依赖该文本。 |

```mermaid
erDiagram
  BRANDS ||--o{ MODELS : contains
  MODELS ||--o{ COMPONENT_COMPATIBILITY : fits
  INVENTORY_COMPONENTS ||--o{ COMPONENT_COMPATIBILITY : supports
  CUSTOMERS ||--o{ REPAIR_ORDERS : requests
  REPAIR_ORDERS ||--o{ REPAIR_ORDER_PARTS : uses
  INVENTORY_COMPONENTS ||--o{ REPAIR_ORDER_PARTS : supplies
  REPAIR_ORDERS ||--o| WARRANTIES : original
  WARRANTIES o|--o{ REPAIR_ORDERS : return_claim
  PURCHASE_ORDERS ||--o{ PURCHASE_ORDER_ITEMS : contains
  STOCK_ENTRIES ||--o{ STOCK_ENTRY_ITEMS : records
  SALES_ORDERS ||--o{ SALES_ORDER_ITEMS : contains
  INVENTORY_ITEMS ||--o{ SALES_ORDER_ITEMS : sold
  REPAIR_ORDERS o|--o{ TRANSACTIONS : linked
  SALES_ORDERS o|--o{ TRANSACTIONS : linked
```

图表示业务归属。实际 FK 可空性、唯一性和删除行为以 SQL 定义为准，例如明细的父单外键多处允许空值。

## 写入路径与数据流

| 用户操作 | 客户端请求边界 | 对应数据库事件 |
| --- | --- | --- |
| 维修创建与编辑 | 建单先写头，成功后另写耗材。编辑先更新头，再比较并可能删旧、插新耗材。 | 进入 completed 时记完成时间并按库中当时的耗材建负数流水；进入 delivered 时生成/恢复保修并记收入。详见 `schema.sql:738–857,926–1013`。 |
| 销售结账 | 先 POST 销售头，再批量 POST 行；购物车金额由浏览器计算。 | 头 INSERT 立即记收入，行 INSERT 直接减商品库存（`schema.sql:715–735,974–1019`）。没有对应的销售库存流水行。 |
| 采购与手工调整 | 采购建头后另写行；详情收货只更新头状态。手工库存头成功后另写流水行。 | `handle_po_receipt` 读已存采购行，写库存头/行；流水行 INSERT 更新目标库存并在成本大于零时写最新成本（`schema.sql:581–689`）。 |
| 返修 | 保修列表调用 `CreateReturnButton` 建新维修单，复用客户、型号、串号，带 `warranty_id`。 | 新单 INSERT 将原保修设为 claimed；返修交付恢复 active 并增加次数。到期函数只扫描 active 记录。 |
| 员工开户 | `src/pages/profiles/create.tsx:37–67` 调用名为 `create-user` 的函数；普通编辑由 Refine 写 profiles。 | Auth 用户创建触发器写档案，RLS 的 `get_my_role` 读取该档案。函数端对调用者和角色的校验没有随仓库提供。 |

## 读模型及授权差异

`schema.sql:356–488` 定义八个 `dashboard_*` 普通视图和一个 `partner_inventory_view`，均声明 `security_invoker`。年/月视图按维修创建时间汇总未取消订单，财务视图按流水时间汇总收入/支出。故障视图拆分描述并按故障、机型聚合。现行报价页面查询 `models` 和嵌套的 `component_compatibility`，没有走伙伴视图。

| 身份 | CASL / 登录落点 | 仓库 SQL 的实际范围举例 |
| --- | --- | --- |
| admin | 全资源管理，落点 `/` | 业务表的管理员策略全部放行。 |
| technician / front_desk | 使用相同员工操作集，分别落点 `/repairs`、`/sales/create` | 主要业务表使用 FOR ALL，含财务流水；供应商和基础字典主要为 SELECT。客户端财务菜单和若干删除操作范围更窄。 |
| partner | 仅报价资源，落点 `/quote` | 可读取配件、兼容、分类、品牌及档案；仓库 models 的 SELECT 策略没有伙伴。报价检索和预期的最小数据范围均需对齐。 |

证据为 `src/providers/accessControlProvider.ts:29–108`、`src/providers/auth.ts:24–54` 和 `schema.sql:1028–1134`。表级/列级 GRANT、外部函数、云端策略差异不能由前端环境键名证明。具体风险见 [代码审查](CODE_AUDIT.md)。
