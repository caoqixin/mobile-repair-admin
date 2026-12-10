# 现行业务流程与规则

基线 `3965bf0`。以下按门店人员的操作顺序描述仓库可验证的行为。涉及营业收入口径、返修资格和可逆状态的部分，另列门店需确认的决定。

> **第三阶段更新**：写入路径已按确认规则实现为受控 RPC（维修状态机、零售核价/禁止负库存、采购终局收货、库存方向调整、事件账本与权限收口），默认开关为 legacy，切换与回滚见 `docs/design/IMPLEMENTATION_PLAN.md`。

## 功能清单

| 工作区域 / 页面路径 | 已接入功能 | 主要源码 |
| --- | --- | --- |
| 仪表盘 `/`、财务 `/finance/transactions` | 年/月维修额、单量、库存资产、状态/故障/机型分布、快捷操作；财务页含流水列表、收支汇总、类别分布及手工录入 | `src/pages/dashboard/list.tsx`、`src/components/charts/`、`src/components/stats/index.tsx`、`src/pages/transactions/` |
| 客户 `/customers`、维修 `/repairs` | 客户档案、电话/姓名检索、客户维修历史；分步开单、编辑、单据详情、进行中/历史页签和跨字段检索 | `src/pages/customers/`、`src/pages/repair-orders/` |
| 保修 `/warranties` | 电话检索、保修日期/状态、发起返修、保修凭证与打印，含意大利语和可选中文 | `src/pages/warranties/`、`src/components/buttons/create-return.tsx` |
| 零售 `/sales` | 查找有货商品、购物车增减、支付方式、结账、单据列表和小票打印 | `src/pages/sales-orders/` |
| 库存 `/inventory_components`、`/inventory_items` | 配件和零售商品分建档；配件维护适配机型、等级和伙伴价；零售商品维护零售价 | `src/pages/inventory-components/`、`src/pages/inventory-items/`、`src/hooks/useInventoryOptions.ts` |
| 供应链 `/supply-chain/orders`、`/supply-chain/entries`、`/suppliers` | 供应商档案、采购草稿/订单、确认收货、手工库存调整及流水检索/详情 | `src/pages/purchase-orders/`、`src/pages/stock-entries/`、`src/pages/suppliers/` |
| 目录、报价 `/settings/models`、`/settings/categories`、`/settings/faults`、`/quote` | 品牌及其型号、分类、故障字典与故障导出；按型号选配件，看报价和库存，复制 SKU | `src/pages/device-models/`、`src/pages/categories/`、`src/pages/faults/`、`src/pages/quote/list.tsx` |
| 员工与账户 `/settings/staff`、`/my` | 管理员建号/编辑档案和角色；登录、找回密码、个人密码修改、TOTP 绑定/验证/解绑 | `src/pages/profiles/`、`src/pages/my-profile/index.tsx`、`src/components/pages/auth/` |

## 接机、报价、维修与交付

1. 前台/技师选择客户 → 型号、串号与故障 → 单据状态、配件、数量、单价、定金与总价 → 核对提交。新客户成功后回填，下拉菜单还提供新型号和新故障入口，后两者的授权取决于角色。故障存逗号分隔的文字。备注（`additional_notes`）随创建载荷写入并在详情页回显（A13 已修复）；历史工单缺失的备注无法从系统还原。见 `src/pages/repair-orders/create.tsx`、`src/lib/repair-order.ts`。
2. 页面新建默认 `approved`，也提供待检测、待报价、维修中、等配件；SQL 默认 `pending_check`。配件小计由数量乘单价求和；员工可手改总价。没有独立持久化的人工费字段。编辑页面回填配件后也会重算总价，详见 A14。详情显示待收金额 `total_price - deposit`。
3. “进行中”包含 `pending_check / pending_quote / approved / repairing / waiting_parts / completed`，“历史”包含 `delivered / cancelled`。搜索使用 SQL 计算字段，连接单号、串号、客户姓名和电话。见 `src/pages/repair-orders/list.tsx:35–79` 和 `schema.sql:1137–1146`。
4. 编辑页列出全部八种状态；没有逐状态的合法迁移矩阵。以下表格为**进入某状态时执行的效果**，不能据此推定每张单必定经过所有阶段。

| 事件 | 库存 | 财务、时间与保修 |
| --- | --- | --- |
| 更新进入 completed（修完） | 用可读单号和 repair 类型查已有流水；首次按数据库里已有耗材写负数明细 | 写 `completed_at`。本步没有自动开保修或收入。 |
| 普通单更新进入 delivered（取机） | 此分支没有扣件逻辑 | 按原单唯一约束创建保修，起始日期为数据库当日，默认 90 天；另一个触发器以总价写一笔维修收入。 |
| 返修单更新进入 delivered | 若此前进过 completed，其领件规则同普通维修 | 原保修恢复 active，增加次数与最近返修日期；财务触发器同样按该单总价记账。 |
| 更新进入 cancelled | 删除该单耗材明细；已发生的库存变动没有对应冲销 | 脚本未同步撤回已记收入或恢复返修占用。 |

因此，若待修单直接取机，会出现有收入和保修、没有完成扣件的路径。列表对历史单隐藏编辑按钮；数据库触发器自身没有终态不可逆约束。证据为 `schema.sql:747–825,938–968`、`src/pages/repair-orders/edit.tsx:130–175,215–243`。

## 采购、收货与库存

- 采购新单可为 `draft` 或 `ordered`；一行选配件或零售商品，留存名称快照、数量和单价。浏览器计算预估总成本，先写采购头，成功后另写明细。草稿可以改行，编辑逻辑只在**保存后的状态仍是 draft** 时同步行。详见 `src/pages/purchase-orders/create.tsx:83–95,182–198,246–262` 及 `src/pages/purchase-orders/edit.tsx:200–255`。
- 详情页仅在 ordered 时显示确认收货按钮，按钮更新头为 received；编辑页的状态选择器包含全部采购状态。SQL 对从非 received 进入 received 的更新生成采购库存头，再遍历已存行写库存明细。已收货采购头的后续更新/删除被触发器拒绝。锁覆盖范围、草稿删除和同次改行转状态问题见 A06、A07。采购入库函数没有自动生成财务支出。
- 手工库存页提供 adjust、return 两个选项，SQL 还允许内部使用 purchase、repair。仓库库存变动规则是有符号数量累加；当流水成本大于零时覆盖当前成本。手工表单实际默认值和数量输入限制与这套规则不一致（A11）。档案编辑又可直接改库存余额，销售行走单独的扣减函数，因此不能仅靠 `stock_entries` 重建全部库存。
- 配件可适配多个机型，零售商品没有该关联。配件页先写主档，再写关系；编辑采用删后重建。报价先搜 `models`，再按型号找兼容行和配件。页面读取建议价、伙伴价和确切库存；伙伴可见字段政策需由业务与数据库授权共同确认。

## 销售、收款与经营指标

| 场景 | 金额口径和发生时点 | 对账含义 |
| --- | --- | --- |
| 零售 | 购物车按零售价 × 数量求和。`sales_orders` 插入时即按总额记收入；`sales_order_items` 插入才扣库存。 | 小票使用已存单头/明细。头成功而行失败会留下已记收入的单头。见 `src/pages/sales-orders/create.tsx:146–216`。 |
| 维修 | 开单可录定金，取机按 `total_price` 一次记收入。仓库中没有单独的定金现金流水事件。 | 订单余额与期间收款是两种读数。是否需要在收定金日记账，须由财务确认后设计，不能直接把取机收入改成尾款。 |
| 杂项收支 | 财务表单可录收入或支出，默认支出、现金。类别可手输，预设类别写入当前语言的展示文字。 | 按 category 分组时，同义的中/意类别可能分组不同。自动流水另用固定类别 `Repair Service` 与 `Retail Sales`。 |
| 首页与财务页 | 首页年/月按未取消维修单创建日期、总价聚合。财务页按流水发生日期汇总收入/支出；分类视图按类型/类别聚合全部记录。 | 首页“年度总收入”可能包含尚未交付的维修、且不含零售。财务总收入可含零售及手工收入。两者不宜直接比对。 |

## 保修及返修

原单交付创建保修，`end_date = start_date + duration_days`。列表只给 active 记录显示返修按钮，按钮用同一客户、型号和串号创建 approved 维修单，起始总价为 0，关联原保修。数据库在返修单插入时将原保修改为 claimed。返修再次交付更新次数；本地脚本没有为返修取消配置恢复策略，也没有数据库级并发占用校验。`check_and_expire_warranties` 只更新到期日早于 CURRENT_DATE 的 active 记录；`cron.schedule` 被注释。打印页的作废标识和日期判断与 SQL 有偏差，见 A12。

## 已存在但未接通、重复及待业务确认

- 注册视图和 `authProvider.register` 存在。`src/App.tsx:461–493` 无注册路由，登录页关闭注册链接。员工建号的当前入口调用外部 `create-user`。不能仅凭缺少注册页推定服务端关闭了注册。
- SQL 提供 `partner_inventory_view`，接口目录有相应类型；当前报价查询走基础表。编辑器相关包未见 src 直接引用；没有历史资料证明它们已正式废弃。
- 采购新建与编辑大段复用建配件表单和选项；身份首页逻辑在登录和 MFA 验证中分别维护；维修状态在映射表和选项列表各定义一次。详见 A19、A23。
- **待确认的业务规则**：门店允许跳过哪些维修状态、何时冲销；定金和人工费用何种口径入账；库存可否透支；收货后采用何种退货/盘亏流程；保修最后一天、已作废单和取消返修如何处理；伙伴能看到的价格和库存粒度。实施时以门店确认及历史数据核对结果为准。
