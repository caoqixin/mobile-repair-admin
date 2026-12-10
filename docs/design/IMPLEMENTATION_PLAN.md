# 事务架构实施计划（3.0 设计 → 3.1+ 实施）

状态：**设计阶段的实施计划**。本文件不创建迁移、不修改代码。所有迁移文件名、函数签名与阶段划分都是待确认的提案；实施前需先完成 [业务规则](BUSINESS_RULES.md) 的确认。

关联：[事务架构](TRANSACTION_ARCHITECTURE.md)、[业务规则](BUSINESS_RULES.md)、[生产迁移检查清单](../migrations/PRODUCTION_CHECKLIST.md)、[测试基础](../TESTING.md)。

## 0. 实施结果（3.1–3.4，已完成）

P0–P4 已按本计划实现，实际迁移文件与测试见 `docs/PROGRESS.md`。仅 P4 提供并实测回滚脚本；P0–P3 以开关回退/恢复触发器函数为主，未做完整降级演练。与计划的主要差异：

- P0 先把 `stock_entry_type` 新值单独迁移；历史事件回填实现为 `20260201000300_p0_backfill_events.sql`。
- P1–P3 的 RPC 与旧触发器共用内部过账/状态机函数，用 `app.rpc_managed` 避免重复副作用；旧路径在 P4 前保留。
- P4 新增 `api_opening_balance_register`（期初只登记不改结存）、对账视图与表级权限收口；P4 回滚脚本已实测。
- 未实现：部分收货、零售折扣/退货、定金单独入账、采购/零售冲销（按已确认规则不做或后续）。
- 前端开关为构建期 `VITE_TX_*`，默认 legacy；P4 前必须切换。

## 1. 实施原则

1. **先加法、后收紧**：先加列/表/函数/审计，保持旧行为；再按模块切换前端；最后撤销旧写入权限。
2. **一次只切换一个模块**：维修、零售、采购/库存各自独立开关与回滚，避免同时暴露多个变更面。
3. **数据库先行**：Cloudflare 自动部署可能让前端先上线，因此数据库迁移必须向后兼容，前端必须默认关闭新路径。
4. **不重写历史**：历史差异只读核对；需要补平时用“期初/冲销”事件，经审批后写入。
5. **每个阶段可独立验证与回滚**：回滚优先用前端开关和函数定义回退，不删除新对象。
6. **测试先行**：每个 RPC 的 pgTAP 用例（含幂等、并发、权限、状态机）在切换前必须通过。

## 2. 阶段总览

| 阶段 | 主题 | 关联问题 | 依赖 | 规模 |
| --- | --- | --- | --- | --- |
| P0 | 事务基座：账本/事件键/幂等/审计/服务层骨架/开关 | A07 基础、A25 准备 | 无 | M |
| P1 | 零售结账原子化 + 销售库存流水 | A04、A07、A27（零售） | P0 | M |
| P2 | 维修保存/状态机/完成扣件/交付收入/返修占用 | A03、A05、A14、A25（维修） | P0 | L |
| P3 | 采购草稿/下单/收货 + 手工调整 + 结存守卫 | A06、A07、A11、A27 | P0（P1 的记账/流水组件可复用） | L |
| P4 | 收口：唯一单号、期初补平、撤销旧写入、对账与文档 | A25、A07 收尾 | P1–P3 | M |

P1 与 P2 可以并行实施（不同页面/函数），但都要先完成 P0。P3 依赖 P0，建议在 P1 的结账流水验证后再开始收货链路。

## 3. P0 · 事务基座

### 范围

- 新增表：`api_requests`、`document_events`。
- 现有表加列：`stock_entries`（source_kind/source_id/event_key/note）、`transactions`（source_kind/source_id/event_key/reversal_of）、`repair_orders`/`purchase_orders`（version 等）。
- 事件键唯一索引、明细 XOR/数量约束（先 `NOT VALID`）。
- 内部函数骨架：`app_stock_post`、`app_finance_post`、`app_business_date`、`app_assert_role`、`app_next_version`。
- 幂等模式（api_requests）与错误码常量（文档 + service 映射）。
- 服务层骨架：`src/services/client.ts`、`errors.ts`、`requestKey.ts`、`types.ts`；功能开关（默认 legacy）。
- 测试：pgTAP 基座用例、并发原型脚本（纯 PG runner 增加场景）。

### 明确不做

- 不改变任何现有触发器行为（旧页面行为不变）。
- 不切换任何页面到 RPC。
- 不启用库存守卫/流水不可变（会破坏现有库存编辑页，放到 P3）。

### 迁移文件（提案）

| 顺序 | 文件 | 内容 | 兼容性 |
| --- | --- | --- | --- |
| 1 | `20260201000000_p0_enums.sql` | `stock_entry_type` 增加 `sale`（单独文件） | 加法；旧代码不感知 |
| 2 | `20260201000100_p0_event_ledger.sql` | 新表/新列/唯一索引/审计表 | 加法、可空 |
| 3 | `20260201000200_p0_internal_functions.sql` | 内部过账/校验/业务日函数（不挂触发器） | 未被旧路径调用 |
| 4 | `20260201000300_p0_backfill_event_keys.sql` | 按 `TRANSACTION_ARCHITECTURE.md` 5.4.1 回填：能确定业务事件的用业务键，重复/未匹配的用 `legacy:<id>` 并产出差异清单 | 只更新新列，不动业务字段；可重复执行 |
| 5 | `20260201000400_p0_constraints_not_valid.sql` | 明细 XOR/数量/金额约束（`NOT VALID`） | 只影响新写入 |

### 验收标准

- 现有集成测试（9 个）与 pgTAP（28+）全部继续通过；旧页面行为无变化。
- 历史 `stock_entries`/`transactions` 的 `event_key` 全部非空且唯一。
- 回填报告：mapped / unmatched / duplicate 数量与明细；所有可映射的维修完成、采购收货、交付收入、零售收入都拿到业务事件键。
- 抽样验证：对已完成的维修单再次执行完成动作不会新增出库（业务键已存在）；对已收货采购再次收货不会重复入库。
- 新写入（旧路径）自动带 `event_key` 的机制**尚未启用**（P1/P2 才启用），避免 P0 引入行为变化。
- 幂等模式在纯 PG runner 中复现：同键两次只执行一次、并发同键同结果、失败不登记。
- 服务层单元测试：请求键生成/复用、错误码映射、`PGRST202` 处理。
- 开关默认 `legacy`，构建与类型检查通过。

### 回滚

- 新表/新列保留（可空，无行为影响）；删除内部函数与索引即可。
- 回填只写新列，回滚不影响业务字段。

## 4. P1 · 零售结账（A04 / A07 / A27 零售）

### 技术变更

- `trg_decrease_inventory_on_sale` 改为写库存流水（`source_kind='sale'`，事件键 `sales:<id>:checkout`），由 `app_stock_post` 统一扣减；旧 UI 直接插销售行也会产生流水。
- 新增 `api_sales_checkout(p_request_key, p_payment_method, p_lines)`：
  - 校验行数 ≥1、数量/价格、角色；
  - 锁商品行、按 `retail_price` 重算；
  - 条件扣减（默认禁止负库存，规则未确认前保持“允许负库存但记录告警”？见风险）；
  - 建头行 → 过账 `sale` → 记收入 `sales:<id>:checkout` → 审计 → 返回。
- 前端：`sales.ts` + 收银页在开关 `VITE_TX_SALES=rpc` 时调用 RPC；按钮 loading 防重复；成功后失效商品/库存/流水查询。
- 旧路径保留：直接插头/行仍可用（触发器适配器产生同一流水/收入，事件键防止重复）。

### 验收标准

- 同一请求键重复提交（含并发 12 次）只生成一张销售单、一次库存流水、一笔收入。
- 12 个并发不同请求键卖 5 件库存：5 成功、7 因库存不足失败，结存不为负，无多余流水/收入。
- 任一行失败时无头、无收入、无库存变化（单事务）。
- 旧 UI 路径（直接插表）与新 RPC 产生的流水/收入数量一致（除预期的“重复提交不重复记账”）。
- 金额以服务端重算为准；客户端传错总额被拒绝。
- 权限：partner 调用返回 `BS005`；未登录返回 `BS005`。

### 回滚

- 开关切回 `legacy`；函数保留。
- 若流水写入有缺陷：禁用触发器适配器（恢复旧直接扣减）需单独回滚迁移；已产生的流水用冲销脚本处理（经审批）。

### 风险

- 负库存规则未确认（BR-12）：P1 默认行为是“拒绝负库存”，若门店需要允许，需在实现前决定；否则会出现收银失败。
- 旧前端仍直接插表：没有请求键，重复点击可能创建两张销售单（事件键只能防止库存/收入重复，不能防止重复单据）。切换 RPC 前依赖按钮 loading 与人工核对；这是迁移期的已知残留。
- 购物车页只加载 12 个商品（A21）与本次无关，但会影响可用性，暂不处理。

## 5. P2 · 维修（A03 / A05 / A14 / A25 维修）

### 技术变更

- 内部函数 `app_repair_transition_internal(p_order_id, p_to_status, p_actor, p_request_key, p_reason)`：
  - 校验迁移矩阵；锁头；写 `document_events`；
  - completed：按**当前事务内已保存的最终明细**过账 `repair:<id>:completion`；写 `completed_at`；
  - delivered：保修 `insert ... on conflict do nothing`、收入 `repair:<id>:delivery`、`delivered_at`；返修单恢复保修 active + 计数；
  - cancelled：未完成 → 仅状态；已完成 → 需 `api_document_void` 生成 `completion_reversal`；已交付 → 拒绝。
- 新增 RPC：`api_repair_create`、`api_repair_save`、`api_repair_transition`、`api_repair_create_return`。
- `trg_repair_status_change` 改为调用上述内部函数（旧页面改状态同样受状态机约束）。
- `trg_warranty_claim_start` 改为占用函数 + 部分唯一索引（一个保修同时一个进行中返修）。
- `trg_repair_income` 改为 `app_finance_post`（交付收入幂等）。
- 价格：服务端保存 `parts_subtotal` 快照；`total_price` 以客户端提交为准，服务端校验 `0 <= deposit <= total`，不自动覆盖（BR-05/06/07 未确认前不新增定金流水）。
- 前端：`repair.ts` + 建单/编辑页在 `VITE_TX_REPAIR=rpc` 时使用 RPC；检查页字段不变；成功后跳转详情。

### 验收标准

- 改件并完成：库存扣减等于最终明细；不存在“显示两块、扣一块”。
- 完成过程中任一步失败：状态不变、无出库单、库存不变。
- 非法迁移（如 delivered → repairing）被拒（`BS002`）；重复交付只记一次收入；重复完成不重复扣件；历史已完成工单（已回填业务键）重复完成同样不重复扣件。
- 取消：完成前取消不动库存；完成后取消按确认规则产生冲销或拒绝；交付后取消被拒。
- 返修：同一保修并发只创建一个进行中返修；取消后按规则释放/不释放；交付后计数与状态正确。
- 备注（A13）继续写入并在详情回显。
- 总价/定金：手工总价不被保存覆盖；`deposit > total` 被拒。

### 回滚

- 开关回退 `legacy`；触发器适配器保留旧行为（但状态机约束仍在，需确认是否接受）。
- 如需完全恢复旧行为：用回滚迁移恢复旧触发器函数（`supabase/rollbacks/` 新增）。

### 风险

- 状态机与取消/冲销规则未确认（BR-01/04），是 P2 的最大前置条件。
- 旧页面“任意改状态”的习惯会被拒绝，需要提前沟通与 UI 提示。

## 6. P3 · 采购、收货与库存（A06 / A07 / A11 / A27）

### 技术变更

- `api_purchase_save`（draft，头行原子）、`api_purchase_order`（冻结）、`api_purchase_receive`（按最终行、幂等、版本校验）。
- `trg_po_receipt` 改为调用收货内部函数；`trg_lock_received_po` 修正 DELETE 分支并锁明细；新增 `purchase_order_items` 锁触发器。
- `api_stock_adjust`：方向 + 正数量 → 有符号流水；原因必填；事件键 `stock_adjust:<request_key>`；权限按 BR-11。
- 库存守卫：`inventory_*` 的 `stock_quantity` 只能由 `app_stock_post`（会话变量 `app.stock_posting=on`）修改；档案编辑页移除库存输入，改为“调整”入口（UI 文案/入口需确认）。
- 流水不可变：`stock_entries`/`stock_entry_items`/`transactions` 禁止 UPDATE/DELETE（维护例外）。
- 约束：明细 XOR、数量/金额、已收货行只读；`purchase_orders.version`。
- 前端：`purchase.ts`、`stock.ts`；采购编辑页只允许 draft；收货按钮调用 RPC；手工调整表单方向化（`adjust`/`return` + 正数量）。

### 验收标准

- 草稿改 1→2 后下单/收货：单据与入库都是 2；明细失败不留下已过账头。
- 重复收货（同键/并发）只入库一次；空单不能下单/收货。
- 已收货头/行不可改删；版本冲突返回 `BS001`。
- 手工调整：盘盈/盘亏方向正确；负数需要授权；流水可追溯到请求。
- 库存结存 = 期初 + 流水汇总（对账视图差异 0，历史差异已单独登记）。
- 档案页无法直接改结存（接口返回 `BS008`）。

### 回滚

- 开关回退；守卫/不可变触发器如导致业务阻塞，可用回滚迁移临时停用（记录原因）。

### 风险

- 直接改库存的历史习惯需要改为调整流程，门店需接受多一步操作。
- 采购部分收货/退货规则未确认（BR-10），P3 默认不支持分批收货。

## 7. P4 · 收口与历史数据

### 内容

- 单号唯一：先只读核对重复，再用部分唯一索引；如存在重复，业务确认展示/保留方式，不做自动改号。
- 期初补平：冻结库存快照，按 SKU 生成 `opening_balance` 流水（差异 = 结存 - 历史流水汇总）；需财务/门店签认。
- 撤销旧写入：按模块撤销 `authenticated` 对交易表的 INSERT/UPDATE/DELETE（保留 SELECT），只允许 RPC；观察旧客户端错误率后再执行。
- 对账视图与运维查询入库（`v_stock_ledger_balance` 等）。
- 文档：更新 `docs/audit` 状态、`docs/migrations/README`、生产检查清单、AGENTS。

### 验收标准

- 单号唯一索引创建成功；历史重复号有清单与处理决定。
- 库存对账差异 = 0（或差异均已登记、有负责人）。
- 撤销旧写入后：四种角色走查通过；旧客户端（若有）得到明确错误而非错误数据。
- 冲销/期初记录可审计；无 UPDATE/DELETE 历史流水。

### 回滚

- 权限撤销可回滚（恢复 GRANT/策略）；索引可删除；期初流水只能通过反向事件撤销（经审批）。

## 8. 问题 → 阶段 → 验收对照

| 问题 | 阶段 | 主要交付 | 验收样例 |
| --- | --- | --- | --- |
| A03 维修改件完成按旧明细扣件 | P2 | `api_repair_save/transition` + 原子过账 | 改件并完成：库存 = 最终明细 |
| A04 零售头行/收入/库存非原子 | P1 | `api_sales_checkout` + 销售流水 | 并发最后一件只成功一次；失败无残留 |
| A05 状态跳转/取消/重复交付 | P2 | 状态机 + 事件键 + 冲销 | 非法迁移拒绝；重复交付一次收入；取消按规则 |
| A06 采购草稿改行丢变更 | P3 | `api_purchase_save/order/receive` | 改 1→2 后下单/收货均为 2 |
| A07 台账/已收货保护不全 | P0/P3/P4 | 流水唯一事件键、XOR、不可变、结存守卫、对账 | 结存 = 期初 + 流水；已收货行不可改 |
| A11 手工调整默认值/盘亏 | P3 | `api_stock_adjust` + 方向映射 | 盘盈/盘亏方向正确；默认值合法 |
| A14 总价覆盖/定金校验 | P2 | 服务端价格校验 + 快照 | 手工总价不被覆盖；超额定金拒绝 |
| A25 单号碰撞 | P2/P4 | 事件键 + 唯一索引 | 重复单号无法写入；历史清单 |
| A27 头行分开提交 | P1–P3 | 三个创建/保存 RPC | 无空单；失败无残留 |

## 9. 数据核对（只读，实施前执行）

在只读副本/生产只读连接执行，结果脱敏保存，不直接修数：

```sql
-- 1) 可读单号重复
select 'repair' as kind, readable_id, count(*) from public.repair_orders
where readable_id is not null group by readable_id having count(*) > 1
union all
select 'sales', readable_id, count(*) from public.sales_orders
where readable_id is not null group by readable_id having count(*) > 1
union all
select 'purchase', readable_id, count(*) from public.purchase_orders
where readable_id is not null group by readable_id having count(*) > 1
union all
select 'warranty', readable_id, count(*) from public.warranties
where readable_id is not null group by readable_id having count(*) > 1;

-- 2) 负库存
select 'component' as kind, id, sku, stock_quantity from public.inventory_components where stock_quantity < 0
union all
select 'item', id, sku, stock_quantity from public.inventory_items where stock_quantity < 0;

-- 3) 已交付维修单的收入笔数（>1 说明可能重复记账）
select ro.id, ro.readable_id, count(t.id) as income_rows, sum(t.amount) as income_total, ro.total_price
from public.repair_orders ro
left join public.transactions t on t.repair_order_id = ro.id and t.type = 'income'
where ro.status = 'delivered'
group by ro.id, ro.readable_id, ro.total_price
having count(t.id) <> 1;

-- 4) 维修出库与明细数量不一致（同一单号多次/数量不符）
select ro.id, ro.readable_id, sum(sei.quantity) as deducted, sum(rop.quantity) as parts_expected
from public.repair_orders ro
left join public.stock_entries se on se.reference_number = ro.readable_id and se.type = 'repair'
left join public.stock_entry_items sei on sei.entry_id = se.id
left join public.repair_order_parts rop on rop.repair_order_id = ro.id
where ro.status in ('completed','delivered')
group by ro.id, ro.readable_id
having coalesce(sum(sei.quantity),0) <> -coalesce(sum(rop.quantity),0);

-- 5) 空头/空单
select 'sales' as kind, count(*) from public.sales_orders so
where not exists (select 1 from public.sales_order_items where sales_order_id = so.id)
union all
select 'purchase', count(*) from public.purchase_orders po
where not exists (select 1 from public.purchase_order_items where purchase_order_id = po.id);

-- 6) 库存台账覆盖：结存 vs 流水汇总
with ledger as (
  select coalesce(component_id, item_id) as inv_id,
         sum(quantity) as qty
  from public.stock_entry_items group by 1
)
select ic.id, ic.sku, ic.stock_quantity, coalesce(l.qty,0) as ledger_qty
from public.inventory_components ic
left join ledger l on l.inv_id = ic.id
where ic.stock_quantity <> coalesce(l.qty,0);
```

结果用途：确认历史差异规模、决定是否需要“期初补平”、评估切换窗口。**不自动修数**。

## 10. 兼容、发布与回滚（Cloudflare 自动部署）

### 10.1 发布顺序（每个模块）

| 步骤 | 操作 | 验证 | 回滚 |
| --- | --- | --- | --- |
| 1 | 应用 P0/Px 加法迁移（生产检查清单） | 旧页面回归；pgTAP | 回滚迁移（保留新列） |
| 2 | 合并前端改造（开关默认 legacy），推送 GitHub | Cloudflare 自动部署后行为不变 | revert 提交 |
| 3 | 在 Cloudflare 构建环境把 `VITE_TX_<MODULE>` 设为 `rpc`，触发重新部署 | 冒烟：创建/结账/收货；错误码可读 | 改回 `legacy` 并重新部署 |
| 4 | 观察 1–3 个业务日；核对流水/收入/库存 | 对账视图差异 0；无重复事件 | 同上 |
| 5 | 撤销旧表写权限（P4，单独窗口） | 四种角色走查；旧客户端错误提示 | 恢复 GRANT/策略 |

### 10.2 版本兼容规则

- 数据库只做加法；旧函数保留到新前端稳定。
- 前端遇到 `PGRST202`（函数不存在）显示“系统升级中”，不自动回退到旧写路径（避免双写）；由开关决定路径。
- 不兼容的返回结构变化使用新函数名（`*_v2`），不修改已发布函数的签名。
- 旧前端缓存窗口按“至少一个完整发布周期”保留表级写权限与触发器兼容；观察错误日志后再收口。

### 10.3 回滚优先级

1. 前端开关回退（分钟级，Cloudflare 重新部署）。
2. 函数定义回退（迁移文件，保留表结构）。
3. 触发器行为回退（仅当旧路径必须恢复）。
4. 数据修正：只允许经审批的反向事件/冲销，不 UPDATE/DELETE 已过账流水。

### 10.4 生产迁移清单增补

在 `docs/migrations/PRODUCTION_CHECKLIST.md` 中为每个 Px 增加：

- 待应用迁移文件与哈希。
- 只读核对 SQL（第 9 节）与基线快照。
- 开关状态与回滚命令。
- 验收：同一业务动作在新旧路径各执行一次，流水/收入笔数一致。
- 回滚决策人与通知对象。

## 11. 测试计划

| 层 | 新增内容 | 验收 |
| --- | --- | --- |
| pgTAP | 每个 `api_*`：权限、校验、状态机、幂等（同键两次）、事件唯一、流水/收入笔数、不可变、版本冲突 | 全部通过；本地 Supabase + 纯 PG |
| 并发 | 扩展纯 PG runner/CI：同键并发、不同键抢库存、并发收货、并发返修 | 单号/流水/库存符合不变量 |
| 集成 | 每模块：happy path、重复请求、非法迁移、库存不足、旧路径与新路径各一次 | 9 → 20+ 用例 |
| 单元 | service 请求键/错误映射、payload 构造器 | 通过 |
| 回归 | 现有 UI 功能：建单、改件、结账、收货、调整、打印、双语 | 手工走查清单 |

CI 计划：现有 `quality`/`database`/`container` 保持不变；在 `database` job 增加并发脚本（`npm run test:concurrency`），在 `quality` 增加 service 单元测试。CI 不部署、不连生产。

## 12. 工作量与依赖（粗估）

| 阶段 | 规模 | 主要不确定性 |
| --- | --- | --- |
| P0 | M | 历史回填与约束命名；原型已验证核心机制 |
| P1 | M | 负库存/折扣规则确认 |
| P2 | L | 状态机/取消冲销/定金规则确认；返修占用规则 |
| P3 | L | 采购收货/部分收货/调整权限确认；库存 UI 改动 |
| P4 | M | 生产只读核对与补平审批；旧权限撤销窗口 |

建议顺序：确认 BR-01/02/03/04/10/11/12 → P0 → P1（零售）→ P2（维修）→ P3（采购/库存）→ P4。P1 与 P2 可在 P0 验收后并行，但同一迭代只切换一个模块。

## 13. 出口条件（本阶段）

- 三份设计文档评审通过。
- `BUSINESS_RULES.md` 的阻塞项（BR-01/04/05/06/07/09/10/11/12/16/18）有明确答复或书面接受“默认建议”。
- 生产迁移清单补充了每个阶段的具体命令、核对 SQL 与回滚责任人。
- 未确认前不进入 3.1，不创建任何迁移或业务代码。

## 14. 明确不做

- 不引入新框架/服务（Edge Functions、队列、状态库）。
- 不重构 UI/路由/国际化。
- 不修改生产数据库、部署环境、历史数据。
- 不处理 A09/A10/A12/A16/A20/A21（另行排期）。
