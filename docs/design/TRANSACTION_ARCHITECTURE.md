# 核心业务事务架构设计（3.0）

状态：**设计稿**。本轮仅做设计，没有修改业务代码、没有新增/应用迁移、没有触碰生产数据库或部署环境。设计中的关键机制已用一个独立 PostgreSQL 16 原型验证（见第 10 节）。

适用基线：`a0b394c`（第二阶段完成）。相关文档：[业务规则](BUSINESS_RULES.md)、[实施方案](IMPLEMENTATION_PLAN.md)、[问题登记](../audit/CODE_AUDIT.md)、[迁移机制](../migrations/README.md)。

## 0. 实施复核与修订（3.1 实施后）

实施中按复核意见调整了设计，以下为最终行为：

1. `api_requests` 同时保存 `operation` 与 `request_hash`；同键不同操作/内容返回 `BS009`。
2. 客户端请求键不按 TTL 自动更换；失败/结果未知保留同一键（sessionStorage），成功后清除。服务端只登记成功响应，失败随事务回滚，因此清理成功记录需远长于客户端保留期（≥90 天）。
3. 事件键粒度：单据事件（交货/结账/收货）唯一；维修完成按 `completion_count` 扩展（`repair:<id>:completion:<n>`）；冲销键为原键 + `:reversal`；期初键按库存项 + 业务日。
4. 旧前端跨请求写入仍是多次独立事务：触发器只保证单请求内的副作用幂等，不解决 A03/A04 的跨请求原子性；P4 收口前旧路径保留。
5. “结存只能由流水修改”以列级权限 + 触发器双重保护；`app.stock_posting` 会话标记只是上下文，不是唯一保护，且每次过账后立即复位。
6. 历史事件映射：只有唯一匹配才写业务键；歧义/重复/未匹配保留 `legacy:<id>`，不自动重新过账。
7. 期初登记使用 `apply_to_stock=false`：只补账本、不改结存，避免重复调整库存。
8. NOT VALID 约束对新写入立即生效；P4 才 VALIDATE，历史脏数据会阻止升级，需先只读核对。
9. `VITE_TX_*` 是构建期配置；切换/回滚需要重新构建部署，详见实施方案。
10. 触发器处理与验收以 `IMPLEMENTATION_PLAN.md` 的“实施结果”为准。

## 1. 目标与边界

解决 A03、A04、A05、A06、A07、A11、A14、A25、A27 的根因：**一次业务动作被拆成多个浏览器请求，且数据库副作用分散在触发器里，没有幂等键、版本校验和统一账本。**

设计目标：

1. 每个业务动作对应**一个数据库事务**（一个 RPC 调用），要么全部成功，要么全部回滚。
2. 同一动作重复提交/超时重试只产生一次库存与财务影响。
3. 单据、库存流水、财务流水之间可通过稳定键互相追溯。
4. 服务端是价格、数量、状态、权限的最终校验方；客户端只做即时反馈。
5. 保持技术栈与 UI：React + Refine + AntD 页面、Supabase PostgREST/RPC、PostgreSQL。不引入新的应用服务器、消息队列或工作流引擎。
6. 兼容现有生产数据与旧前端；迁移是渐进的、可回滚的。

不在本轮范围：UI 重构、性能优化（A20/A21）、伙伴可见性（A09）、MFA 服务端强制（A10）、保修过期调度（A12）、历史数据修账。

## 2. 现状审计

### 2.1 写入路径与事务边界

| 业务动作 | 现有客户端请求 | 数据库副作用 | 事务边界问题 |
| --- | --- | --- | --- |
| 维修建单 | 1) 插 `repair_orders` 2) `useCreateMany` 插 `repair_order_parts`（`src/pages/repair-orders/create.tsx:75-105`） | 单号触发器 | 第二步失败留下无配件工单；两步之间无版本/回滚 |
| 维修编辑 | 1) `onFinish` 更新头（含状态） 2) 比较后删旧配件 3) 插新配件（`src/pages/repair-orders/edit.tsx:130-177`） | 状态更新立即触发 `handle_repair_status_change`：completed 按**当时库里**的配件扣件（`20260101000000_baseline_schema.sql:779-878`） | 扣件早于最终明细；改件并完成会按旧明细扣；中途失败可留下无配件单 |
| 维修交付/取消 | 编辑页改状态（`edit.tsx:132`） | delivered 建保修 + 记收入；cancelled 直接删配件 | 状态可任意跳转；重新交付会再记收入；取消不冲回库存、丢明细（A05） |
| 零售结账 | 1) 插 `sales_orders`（立即记收入） 2) 批量插 `sales_order_items`（`src/pages/sales-orders/create.tsx:154-216`） | 头触发器记收入；行触发器直接扣库存（`:756-776`） | 头成功行失败 → 有收入无明细；无库存流水；并发可负库存；重复提交重复记账 |
| 采购建单/编辑 | 1) 更新/插入头 2) 仅在保存后仍为 draft 时全删全插明细（`src/pages/purchase-orders/edit.tsx:200-254`） | 转 received 时 `handle_po_receipt` 按旧行入库（`:673-734`） | 改数量并转 ordered 会丢行变更；明细写入失败留下已过账头 |
| 采购收货 | 详情页只改状态为 received（`src/pages/purchase-orders/show.tsx:50-66`） | 触发器遍历库里明细写 `stock_entries` | 无版本校验、无幂等；已收货明细可被继续编辑；`prevent_po_update_if_received` 的 DELETE 分支返回 NEW（A07） |
| 手工库存调整 | 1) 插 `stock_entries` 2) 批量插 `stock_entry_items`（`src/pages/stock-entries/create.tsx:60-108`） | 行触发器加减库存 | 无明细头；默认类型 `adjustment` 不在枚举内（A11）；无方向语义 |
| 库存档案编辑 | `useForm` 直接 UPDATE `stock_quantity`（`inventory-components/edit.tsx:117-130`、`inventory-items/edit.tsx:80`） | 无流水 | 结存可被任意覆盖，台账无法重建（A07） |
| 返修 | 保修列表一次插入带 `warranty_id` 的维修单（`src/components/buttons/create-return.tsx:38-62`） | 插入触发器把保修置 claimed；交付时恢复 active + 计数 | 无“占用”原子校验，可并发创建两个返修；取消不释放占用 |
| 手工收支 | Refine 直接插 `transactions` | 无 | 与单据收入同一张表但没有来源键，无法对账到单据 |

共同点：**每次浏览器请求是一个独立事务**；触发器只保证“单条语句内”的一致性，不能跨请求回滚。现有去重仅靠文本 `reference_number`（维修）或完全没有（销售、收入）。

### 2.2 触发器与副作用清单

| 触发器 / 函数 | 当前作用 | 问题 | 处理方向 |
| --- | --- | --- | --- |
| `trg_set_id_*` / `generate_tech_id` | 生成可读单号 | 已加固（A02）；无唯一约束（A25） | 保留；另加唯一索引 |
| `trg_update_inventory_on_entry` | 按流水行增减库存、更新成本 | 仅 INSERT；无目标互斥；可被直接写库存绕过 | **保留为唯一库存变更通道**，增加校验与不可变保护 |
| `trg_po_receipt` | PO→received 时按库存明细生成入库 | 按旧明细、无幂等、无版本 | 改为调用内部“收货”函数（幂等事件键） |
| `trg_lock_received_po` | 阻止已收货 PO 更新 | DELETE 分支返回 NEW，保护不完整；不锁明细 | 修正并扩展到明细 |
| `trg_decrease_inventory_on_sale` | 销售行直接扣库存 | 无流水、无库存校验、可负库存 | 改为写销售出库流水，由流水统一扣减 |
| `trg_repair_status_change` | completed 扣件、delivered 建保修、cancelled 删件 | 依赖时序、无状态机、无冲销 | 改为调用内部状态机函数；非法迁移拒绝 |
| `trg_warranty_claim_start` | 返修单插入时占用保修 | 无并发/时限校验，取消不释放 | 改为内部占用函数 + 部分唯一索引 |
| `trg_repair_income` / `trg_sales_income` | 记收入 | 重复交付重复记；无来源键 | 改为带事件键的幂等记账函数 |
| `check_and_expire_warranties` | 过期保修 | 调度未部署；日期口径见 A12 | 本轮不动，规则见业务文档 |

### 2.3 约束与索引缺口

- `repair_orders` / `sales_orders` / `purchase_orders` / `warranties` 的 `readable_id` **没有唯一约束**（A25）。
- `stock_entry_items` 与 `purchase_order_items` 的 `component_id` / `item_id` 允许同时为空或同时非空，没有“恰好一个目标”约束（A07）。
- 明细数量没有 `> 0`、金额没有 `>= 0` 约束；`repair_order_parts.quantity` 可为 NULL（已用一个失败用例验证会让完成操作整体回滚）。
- 没有 `version`/`updated_at` 乐观锁字段。
- `transactions` 与 `stock_entries` 没有来源类型、来源 ID、事件键；无法阻止同一事件重复入账，也无法从流水回到单据。
- `stock_entries.reference_number` 是文本，维修扣件去重依赖它；一旦编号重复或修改就失效。
- 更新 `inventory_* .stock_quantity` 没有任何“必须来自流水”的约束。

### 2.4 权限与 RLS

- 业务表对 `technician`/`front_desk` 使用 `FOR ALL`（含 `transactions`），写入范围宽于菜单。
- 触发器多为 `SECURITY DEFINER`，实际权限由函数所有者决定；新的 RPC 同样是 DEFINER，因此**必须在函数内显式做角色校验**，不能依赖 RLS。
- 现有策略与 ACL 的线上状态仍未取证（见第二阶段记录）。

## 3. 目标架构

```mermaid
flowchart LR
  UI["页面 / AntD 表单"] --> SVC["src/services/*（请求键、错误映射、失效刷新）"]
  SVC -->|supabase.rpc| API["public.api_*（SECURITY DEFINER）"]
  API --> CORE["内部函数：状态机 / 记账 / 库存过账"]
  CORE --> LEDGER[("库存流水 stock_entries/items")]
  CORE --> FIN[("财务流水 transactions")]
  CORE --> DOC[("业务单据与明细")]
  LEDGER --> STOCK[("库存结存（缓存）")]
  UI -->|只读：Refine dataProvider| READ["PostgREST SELECT + RLS"]
  READ --> DOC
```

### 3.1 分层与职责

| 层 | 职责 | 不做什么 |
| --- | --- | --- |
| 页面 | 表单交互、即时校验、成功/失败提示、提交后失效查询 | 不算金额、不决定库存、不拼装多步写入 |
| `src/services/*` | 生成/复用请求键、调用 RPC、把 SQLSTATE 映射成界面错误、类型化返回值 | 不重复业务规则 |
| `public.api_*` | 一个业务动作 = 一个事务：权限、校验、锁、状态机、过账、审计、幂等 | 不调用 HTTP/外部服务 |
| 内部函数 | 可复用的过账/状态机片段（库存、财务、状态迁移） | 不暴露给客户端 |
| 表与约束 | 最终防线：唯一键、外键、CHECK、不可变保护 | 不承载流程编排 |

**为什么选数据库 RPC：** 事务、锁、唯一约束、触发器都在数据库内，天然原子；不新增运行时服务与凭据；Supabase 原生支持 `rpc`；旧前端在迁移期间仍可写表。备选方案（Edge Function / Cloudflare Worker API）会引入跨服务事务、部署与环境变量副本、鉴权转发，复杂度更高，本轮不采用。

### 3.2 必须成立的不变量

| 编号 | 不变量 |
| --- | --- |
| I1 | 每个业务事件（完成、交付、结账、收货、调整、冲销）最多产生一次库存过账和一次财务记账。 |
| I2 | 库存结存只能由库存流水驱动；直接改结存必须被拒绝（迁移后）。 |
| I3 | 已过账的流水与财务记录不可修改/删除，只能由反向事件冲销。 |
| I4 | 一条流水/一笔财务记录必须能追溯到来源单据与事件。 |
| I5 | 单据状态的每次变化都经过状态机校验并写入审计表。 |
| I6 | 同一用户 + 同一请求键的重复提交返回第一次的结果，不重复执行副作用。 |
| I7 | 同一单据的并发写由行锁 + 版本号串行化；过期版本被拒绝。 |
| I8 | 客户端提交的金额、单价、库存、角色只作为输入，服务端重新计算/校验。 |

## 4. RPC 规范

### 4.1 命名与签名

- 统一前缀 `api_`，`public` schema（不新增 PostgREST 暴露 schema，避免改线上 API 配置）。
- 命名：`api_<domain>_<action>`。首批：

| RPC | 用途 | 关联问题 |
| --- | --- | --- |
| `api_repair_create(p_request_key, p_header, p_parts)` | 原子建单（头 + 配件） | A03、A27 |
| `api_repair_save(p_request_key, p_id, p_expected_version, p_header, p_parts)` | 原子保存/改件（非终态） | A03、A14 |
| `api_repair_transition(p_request_key, p_id, p_expected_version, p_to_status, p_reason)` | 状态机迁移及副作用 | A05、A03 |
| `api_repair_create_return(p_request_key, p_warranty_id, p_technician_id)` | 返修建单并占用保修 | A05、A12（占用部分） |
| `api_sales_checkout(p_request_key, p_payment_method, p_lines)` | 结账：核价、扣库存、记收入、建头行 | A04、A07、A27 |
| `api_purchase_save(p_request_key, p_id, p_expected_version, p_header, p_lines)` | 草稿头行原子保存 | A06、A27 |
| `api_purchase_order(p_request_key, p_id, p_expected_version)` | 草稿冻结为 ordered（要求有效行） | A06 |
| `api_purchase_receive(p_request_key, p_id, p_expected_version)` | 收货：最终行入库、幂等 | A06、A07 |
| `api_stock_adjust(p_request_key, p_entries)` | 手工盘盈/盘亏/退货（方向 + 正数数量） | A11、A07 |
| `api_document_void(p_request_key, p_entity, p_id, p_reason)` | 受控冲销（库存/收入反向事件） | A05、A04 |

参数一律 `p_` 前缀、显式类型；金额 `numeric`、数量 `integer`、键 `uuid`。**不接受客户端传入 actor/role**，操作者取自 `auth.uid()`。

### 4.2 返回约定

统一返回 `jsonb`，只包含界面需要的最小字段：

```json
{
  "schema_version": 1,
  "request_key": "uuid",
  "document": { "id": "uuid", "readable_id": "RO-2026-0001", "status": "completed" },
  "effects": {
    "stock_posted": 1,
    "income_posted": "180.00",
    "warnings": []
  }
}
```

- 不返回整行记录（避免把成本、他人信息带出）。
- `schema_version` 用于前端兼容未来返回值变化；新增字段只做加法。
- 只读展示仍走现有 Refine 查询（含联表），成功后由页面 `useInvalidate` 刷新。

### 4.3 函数模板（规范，不是本轮落地代码）

```sql
create or replace function public.api_sales_checkout(
  p_request_key uuid,
  p_payment_method public.payment_method,
  p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor uuid := auth.uid();
  v_role text := coalesce(public.get_my_role()::text, '');
  v_result jsonb;
begin
  -- 1) 权限（DEFINER 绕过 RLS，必须显式校验）
  if v_actor is null or v_role not in ('admin','technician','front_desk') then
    raise exception 'forbidden' using errcode = 'BS005';
  end if;

  -- 2) 幂等登记（只登记成功的请求；失败随事务回滚）
  --    并发同键由主键/行锁串行化，后来者读回第一次的响应
  -- 3) 校验输入（行数、数量、价格、支付方式）
  -- 4) 锁定并重新计算价格、检查库存
  -- 5) 写单据头行 → 过账库存 → 记收入 → 审计
  -- 6) 保存幂等响应并返回
  return v_result;
end;
$fn$;

revoke all on function public.api_sales_checkout(uuid, public.payment_method, jsonb) from public;
revoke all on function public.api_sales_checkout(uuid, public.payment_method, jsonb) from anon;
grant execute on function public.api_sales_checkout(uuid, public.payment_method, jsonb) to authenticated;
grant execute on function public.api_sales_checkout(uuid, public.payment_method, jsonb) to service_role;
```

约束：所有内部对象 schema 限定；禁止在函数里 `EXECUTE` 拼接客户端输入；异常必须带稳定错误码。

### 4.4 错误契约

| SQLSTATE | 含义 | 前端处理 | 是否可重试（同键） |
| --- | --- | --- | --- |
| `BS001` | 版本冲突/并发修改 | 刷新后重试 | 否（重新读取后用新请求） |
| `BS002` | 非法状态迁移 | 提示当前状态与允许动作 | 否 |
| `BS003` | 库存不足 | 显示缺货与剩余量 | 否 |
| `BS004` | 输入校验失败 | 字段级提示 | 修正后同键重试可以 |
| `BS005` | 无权限 | 隐藏入口/提示管理员 | 否 |
| `BS006` | 单据/明细不存在 | 刷新列表 | 否 |
| `BS007` | 请求正在处理（保留码） | 当前设计靠行锁阻塞等待，不做超时；如未来加超时再使用 | 是 |
| `BS008` | 单据已过账/不可修改 | 提示使用冲销 | 否 |

- 错误消息用中文/意大利语键映射，不直接展示 `SQLERRM`（可能含内部细节）。
- 未知错误统一为“操作失败，请联系管理员”，同时记录 `request_key` 便于查日志（不记录客户信息）。
- PostgREST 会把 SQLSTATE 放进 `error.code`；service 层按表映射。

### 4.5 幂等与请求键

新增表 `public.api_requests`：

| 列 | 说明 |
| --- | --- |
| `user_id uuid` | `auth.uid()` |
| `request_key uuid` | 客户端生成 |
| `operation text` | RPC 名 |
| `response jsonb` | 成功响应 |
| `created_at timestamptz` | 清理依据 |
| PK | `(user_id, request_key)` |

语义（已原型验证，第 10 节）：

1. 进入函数先 `insert ... on conflict do nothing`。
2. 插入成功 → 首次执行；失败时整个事务回滚，**不会留下失败登记**，因此同一键可在修复输入后重试。
3. 插入冲突 → `select ... for update` 读回第一次的响应并直接返回；并发同键请求会阻塞到第一个提交/回滚。若同一键被用于不同 `operation`，返回 `BS004`（键不能跨操作复用）。
4. 只存成功响应；响应体含 `document` 与关键 effects。
5. 清理：保留 90 天（后续用 `pg_cron` 或运维脚本），清理任务不在本轮。
6. `api_requests` 只由 RPC 内部写入：对 `anon/authenticated` 撤销所有直接权限，RLS 不开放；客户端只能通过 RPC 触发。
7. **旧表写入路径没有请求键**：迁移期旧前端的去重依赖唯一事件键（库存/收入）与按钮防重复，不能保证重复点击不建第二张单据；只有切换到 RPC 后才能获得完整的请求级幂等。

客户端规则：

- 用户点击一次 = 生成一个 `request_key`（`crypto.randomUUID()`），在请求期间与失败重试时复用；成功后丢弃。
- 为防页面刷新后重试产生新键，结账/建单的键先写入 `sessionStorage`（键名含操作与单据），成功后清除；TTL 10 分钟。
- 服务层不得对 `BS001`–`BS008` 自动换键重试；只对网络错误用同键重试。

### 4.6 事务与锁

- 一个 RPC 调用 = 一个 PostgREST 事务；函数内部**不提交/回滚**，不调用其他 API。
- 锁顺序固定：单据头 → 明细 → 库存（按 UUID 排序）→ 财务。避免交叉死锁。
- 单据头：`select ... for update` + `version` 比较。
- 库存：
  - 禁止负库存时：`update ... set stock_quantity = stock_quantity - q where id = ... and stock_quantity >= q returning stock_quantity`；无返回行 → `BS003`。
  - 允许负库存仅限明确的授权动作（待确认，见业务规则 BR-12）。
- 幂等兜底：事件键唯一索引；即使锁失效也不会重复过账。

### 4.7 状态机

状态迁移由 `api_repair_transition` / `api_purchase_*` 实现，默认矩阵（待业务确认）：

```text
维修：
pending_check  → pending_quote | approved | cancelled
pending_quote  → approved | cancelled
approved       → repairing | waiting_parts | completed | cancelled
repairing      → waiting_parts | completed | cancelled
waiting_parts  → repairing | completed | cancelled
completed      → delivered | cancelled(需冲销，管理员) | repairing(返工，需规则)
delivered      → (终态；纠错走冲销/作废流程)
cancelled      → (终态)

采购：
draft → ordered | cancelled
ordered → received | cancelled
received → (终态；退货走冲销/库存调整)
```

- 每次迁移写 `document_events`（actor、from/to、request_key、reason）。
- 非法迁移返回 `BS002`，不写任何副作用。
- 旧前端直接改状态的触发器适配器调用同一函数，因此同样受状态机约束。

### 4.8 服务端校验清单

| 字段/规则 | 校验 | 错误码 |
| --- | --- | --- |
| 行数 | 结账/收货/下单/调整至少 1 行；草稿允许 0 行（待确认） | `BS004` |
| 数量 | `quantity > 0`，整数；调整按方向映射为有符号整数且非 0 | `BS004` |
| 金额 | `unit_price >= 0`、`total >= 0`、`0 <= deposit <= total` | `BS004` |
| 零售价 | 以 `inventory_items.retail_price` 为准重算；客户端总额不一致 → 拒绝（折扣规则待确认） | `BS004`/`BS001` |
| 采购成本 | 以行 `unit_cost` 快照累加，重算 `total_estimated_cost` | `BS004` |
| 维修总价 | `total_price` 以人工确认为准；服务端计算 `parts_subtotal` 快照，**不自动覆盖总价**（A14，规则待确认） | `BS004` |
| 目标互斥 | 每条明细 `component_id`/`item_id` 恰好一个 | `BS004` |
| 角色 | 按 4.9 矩阵 | `BS005` |
| 状态 | 迁移矩阵 + 终态只读 | `BS002`/`BS008` |
| 版本 | `p_expected_version = version` | `BS001` |
| 幂等 | 请求键 | 返回原响应 |

### 4.9 权限矩阵（默认建议，待确认）

| 动作 | admin | technician | front_desk | partner |
| --- | --- | --- | --- | --- |
| 维修建单/保存/迁移 | ✅ | ✅ | ✅ | ❌ |
| 维修冲销/作废 | ✅ | ❌（待确认） | ❌ | ❌ |
| 销售结账 | ✅ | ✅ | ✅ | ❌ |
| 销售冲销/退款 | ✅ | ❌ | ❌ | ❌ |
| 采购保存/下单 | ✅ | ✅ | ✅ | ❌ |
| 采购收货 | ✅ | ✅ | ✅ | ❌ |
| 采购冲销 | ✅ | ❌ | ❌ | ❌ |
| 手工库存调整 | ✅ | 盘盈/退货（待确认） | ❌ | ❌ |
| 修改单价/总价（超权限） | ✅ | 待确认 | 待确认 | ❌ |

函数内用 `public.get_my_role()` 判定；`service_role`（测试、迁移、后台）不受 UI 角色限制，但必须通过受控脚本使用。

## 5. 数据模型增量（全部为加法，先 Nullable 后约束）

### 5.1 新表

**`public.api_requests`**：见 4.5。权限：对 `anon` / `authenticated` 执行 `revoke all`，不建 RLS 策略；只由 `SECURITY DEFINER` 的 RPC 内部读写。

**`public.document_events`**（追加型审计）：

| 列 | 说明 |
| --- | --- |
| `id bigserial pk` | |
| `entity text` | `repair_order` / `purchase_order` / `sales_order` / `warranty` |
| `entity_id uuid` | |
| `event text` | `create`/`save`/`transition`/`stock_post`/`income_post`/`void` |
| `from_state text`, `to_state text` | 状态迁移 |
| `actor uuid` | `auth.uid()` |
| `request_key uuid` | 关联 `api_requests` |
| `detail jsonb` | 差异摘要（不含个人信息） |
| `created_at timestamptz default now()` | |

索引 `(entity, entity_id, created_at)`；只允许函数插入，客户端只读（RLS）。权限：`revoke insert/update/delete from authenticated`，只给 `select`；无权删除审计行。

### 5.2 现有表新增列

| 表 | 列 | 类型 | 说明 |
| --- | --- | --- | --- |
| `stock_entries` | `source_kind` | `text` | `repair_completion`/`repair_completion_reversal`/`sale`/`sale_reversal`/`purchase_receipt`/`purchase_receipt_reversal`/`manual_adjust`/`opening_balance` |
| | `source_id` | `uuid` | 单据 ID |
| | `event_key` | `text` | 唯一；格式见 5.4 |
| | `note` | `text` | 原因（调整/冲销必填） |
| `stock_entry_items` | — | — | 增加 XOR、数量、成本约束（见 5.5） |
| `transactions` | `source_kind` | `text` | `repair_income`/`repair_income_reversal`/`sales_income`/`sales_income_reversal`/`manual`/`opening` |
| | `source_id` | `uuid` | |
| | `event_key` | `text` | 唯一（`manual` 可空） |
| | `reversal_of` | `uuid` | 自引用，指向被冲销的财务记录 |
| `repair_orders` | `version` | `int not null default 0` | 乐观锁 |
| | `parts_subtotal` | `numeric(10,2)` | 保存时的配件小计快照（非权威） |
| | `delivered_at` | `timestamptz` | 事件时间 |
| `purchase_orders` | `version` | `int not null default 0` | 乐观锁 |
| | `received_at` | `timestamptz` | 收货时间 |
| | `received_by` | `uuid` | 收货人 |
| `sales_orders` | — | — | 结账一次性写入，无需版本 |
| `warranties` | `claimed_at` | `timestamptz` | 占用时间（可选） |

`stock_entry_type` 需要新增 `sale`（当前只有 purchase/repair/return/adjust）。**枚举值必须单独一个迁移文件添加**，后续函数在下一个迁移中使用，避免同事务使用新枚举值的限制。

迁移期字段映射（保持旧报表/UI 可用）：

| `source_kind` | `stock_entries.type` | 同时写入的旧字段 |
| --- | --- | --- |
| `repair_completion` / `_reversal` | `repair` | `reference_number = repair_orders.readable_id` |
| `sale` / `_reversal` | `sale` | `reference_number = sales_orders.readable_id` |
| `purchase_receipt` / `_reversal` | `purchase` | `reference_number = purchase_orders.readable_id` |
| `manual_adjust` | 入库 `return` / 出库 `adjust`（按方向） | `reference_number` 使用表单参考号 |
| `opening_balance` | `adjust` | `reference_number = 'OPENING-<date>'` |

同样，新写入的 `transactions` 在设置 `source_kind/source_id` 的同时继续写 `repair_order_id`/`sales_order_id`，保证旧查询与报表在迁移期仍能联表；两个旧列不清除、不改名。

### 5.3 唯一与幂等键

- `stock_entries.event_key`：`unique`（部分索引 `where event_key is not null`）。
- `transactions.event_key`：同上。
- `api_requests`：`(user_id, request_key)` 主键。
- 单号：`repair_orders.readable_id`、`sales_orders.readable_id`、`purchase_orders.readable_id`、`warranties.readable_id` 增加部分唯一索引 `where readable_id is not null`（先去重，见实施计划）。
- 返修占用：`repair_orders(warranty_id)` 部分唯一索引 `where warranty_id is not null and status not in ('cancelled','delivered')`（一个保修同时只有一个进行中返修；是否允许并行返修待确认）。

### 5.4 事件键格式

| 事件 | 事件键 |
| --- | --- |
| 维修完成 | `repair:<order_uuid>:completion` |
| 完成冲销 | `repair:<order_uuid>:completion_reversal` |
| 维修交付 | `repair:<order_uuid>:delivery` |
| 交付冲销 | `repair:<order_uuid>:delivery_reversal` |
| 零售结账 | `sales:<order_uuid>:checkout` |
| 零售冲销 | `sales:<order_uuid>:checkout_reversal` |
| 采购收货 | `purchase:<order_uuid>:receipt` |
| 收货冲销 | `purchase:<order_uuid>:receipt_reversal` |
| 手工调整 | `stock_adjust:<request_uuid>` |
| 期初 | `opening:<component\|item>:<inventory_uuid>:<snapshot_date>` |

事件键由服务端生成（基于单据 UUID + 事件类型），客户端无法指定，避免伪造幂等键绕过检测。

### 5.4.1 历史流水的事件键回填（防止“上线后重复过账”）

旧流水没有事件键。如果只用 `legacy:<id>` 回填，历史已完成的维修/已收货的采购在切换后再次触发同类事件时，会因为找不到业务事件键而**重复扣件/重复入库/重复记账**。因此回填必须尽量映射到**同一业务事件键**：

| 历史数据 | 映射规则 | 失败处理 |
| --- | --- | --- |
| 维修出库（`stock_entries.type='repair'`，`reference_number = repair_orders.readable_id`） | `repair:<order_id>:completion` | 匹配不到/多匹配 → 保留 `legacy:<id>` 并登记待核 |
| 维修收入（`transactions.repair_order_id` 非空） | `repair:<order_id>:delivery` | 同一单多条收入：最早一条用业务键，其余 `legacy:<id>` 并列入差异清单 |
| 采购入库（`type='purchase'`，`reference_number = purchase_orders.readable_id`） | `purchase:<po_id>:receipt` | 同上 |
| 零售收入（`transactions.sales_order_id` 非空） | `sales:<order_id>:checkout` | 同上 |
| 手工调整/历史无来源流水 | `legacy:<id>` | 保留并在对账视图中标记 |

约束与验收：

- 回填脚本先做只读匹配报告（mapped / unmatched / duplicate），**不自动删除或修改重复业务记录**。
- 业务键只授予一条记录；其余重复记录保留 `legacy:<id>`，并在差异清单中说明（例如同一交付被记两次收入）。
- P2/P3 启用事件键过账前，先断言“历史事件键已覆盖所有可映射记录”；否则可能重复过账。
- 回填可以分批、可重复执行（只填空值），失败不影响旧业务字段。

### 5.5 约束（先 `NOT VALID`，清理后再 `VALIDATE`）

- `stock_entry_items`：`(component_id is null) <> (item_id is null)`；`quantity <> 0`；`cost_price >= 0`。
- `purchase_order_items`：同上目标互斥；`quantity > 0`；`unit_cost >= 0`。
- `sales_order_items`：`quantity > 0`；`unit_price >= 0`。
- `repair_order_parts`：`quantity > 0`；`unit_price >= 0`。
- `repair_orders`：`deposit >= 0`；`total_price >= 0`；`deposit <= total_price`（规则待确认后再加）。
- 库存结存非负约束：仅在确认“禁止负库存”后添加（先 `NOT VALID`）。
- 级联删除：库存流水/财务流水禁止 `ON DELETE CASCADE` 清理（当前 `stock_entry_items` 依赖 `entry_id` 级联，应改为限制并加不可变触发器）。

### 5.6 不可变保护

- `stock_entries`、`stock_entry_items`、`transactions` 增加 `BEFORE UPDATE OR DELETE` 触发器：除非 `current_setting('app.ledger_maintenance', true) = 'on'`（仅迁移/运维脚本），否则拒绝。
- `inventory_components` / `inventory_items` 增加 `BEFORE UPDATE` 守卫：`stock_quantity` 变化时要求 `current_setting('app.stock_posting', true) = 'on'`（由库存流水触发器设置），阻止页面直接覆盖结存。
- 已收货采购头/行：`BEFORE UPDATE OR DELETE` 拒绝（修正现有 DELETE 分支缺陷）。

## 6. 旧触发器处理矩阵

原则：**触发器不再是业务规则的第二份实现，而是旧写入路径的兼容适配器**。所有规则下沉到内部函数；旧路径与新 RPC 都调用同一内部函数，用同一事件键保证只执行一次。

| 触发器 | 处理 | 迁移阶段 | 行为变化 |
| --- | --- | --- | --- |
| `trg_set_id_*` | 保留不动 | — | 无 |
| `trg_update_inventory_on_entry` | 保留，作为唯一库存变更通道；增加校验/守卫 | P0 | 目标互斥、非零数量 |
| `trg_po_receipt` | 改为调用 `app_purchase_receive_internal()`；保留触发器供旧 UI 改状态 | P3 | 重复收货不重复入库；空单拒绝 |
| `trg_lock_received_po` | 修正 DELETE 分支；增加明细锁触发器 | P3 | 已收货行不可改/删 |
| `trg_decrease_inventory_on_sale` | 改为写销售出库流水（事件键 `sales:<id>:checkout`），不再直接改结存 | P2 | 产生库存流水；负库存按规则拒绝 |
| `trg_repair_status_change` | 改为调用 `app_repair_transition_internal()`；迁移矩阵生效 | P2 | 非法跳转拒绝；completed 按最终明细；取消不再删件/冲销 |
| `trg_warranty_claim_start` | 改为 `app_warranty_claim_internal()`；加部分唯一索引 | P2 | 并发双返修只允许一个；取消可释放（规则） |
| `trg_repair_income` / `trg_sales_income` | 改为 `app_finance_post_internal()`（事件键） | P1/P2 | 重复交付不再重复记收入 |
| 新增：流水不可变、库存守卫、PO 明细锁 | 新增 | P0/P3 | 直接改库存/流水被拒 |

迁移期间**不删除**旧触发器，避免旧前端（可能缓存数小时～数天）失效；只有在旧写入权限被撤销且确认无旧客户端后才考虑移除。

冲销的取材规则：反向库存流水必须**复制被冲销事件的原始 `stock_entry_items` 行并取反**，不能按当前配件/订单明细重算（否则配件已改会让冲销金额与数量不一致）。财务冲销同理：复制原金额并标记 `reversal_of`。

## 7. 可追溯性

```mermaid
erDiagram
  REPAIR_ORDERS ||--o{ STOCK_ENTRIES : "source_kind=repair_completion"
  SALES_ORDERS ||--o{ STOCK_ENTRIES : "source_kind=sale"
  PURCHASE_ORDERS ||--o{ STOCK_ENTRIES : "source_kind=purchase_receipt"
  STOCK_ENTRIES ||--o{ STOCK_ENTRY_ITEMS : contains
  STOCK_ENTRY_ITEMS }o--|| INVENTORY_COMPONENTS : component
  STOCK_ENTRY_ITEMS }o--|| INVENTORY_ITEMS : item
  REPAIR_ORDERS ||--o{ TRANSACTIONS : "source_kind=repair_income"
  SALES_ORDERS ||--o{ TRANSACTIONS : "source_kind=sales_income"
  TRANSACTIONS ||--o| TRANSACTIONS : reversal_of
  REPAIR_ORDERS ||--o{ DOCUMENT_EVENTS : audit
  PURCHASE_ORDERS ||--o{ DOCUMENT_EVENTS : audit
```

对账视图（只读，用于核对与验收）：

- `v_stock_ledger_balance`：按 `component_id`/`item_id` 汇总 `stock_entry_items.quantity`；与结存比较；差异 = 历史直接改结存/缺失流水。
- `v_document_ledger`：单据 → 流水头（`source_kind/source_id/event_key`）→ 行 → 数量与成本。
- `v_document_income`：单据 → 财务记录（含冲销）→ 净额。
- `v_repair_audit`：状态迁移、完成扣件、交付收入、冲销记录的合并视图。

对账规则：

1. `单据数量/金额 = 流水汇总`（排除未过账草稿）。
2. `结存 = 期初 + 全部流水`；历史缺口以 `opening_balance` 事件在切换日补平（需业务签认与冻结快照）。
3. 财务：`delivered` 维修单净收入 = `total_price - 冲销`；零售单净收入 = `total_amount - 冲销`；手工流水不参与单据对账。

## 8. 前端服务层规范

目录与职责：

```
src/services/
  client.ts        # 调用 supabase.rpc、超时/网络重试（同键）、错误解析
  errors.ts        # SQLSTATE → i18n 键、ServiceError 类型
  requestKey.ts    # 生成/复用 sessionStorage 请求键（TTL）
  repair.ts        # create/save/transition/createReturn
  sales.ts         # checkout
  purchase.ts      # save/order/receive
  stock.ts         # adjust
  types.ts         # RPC 入参/返回类型（与 SQL 契约一一对应）
```

- 页面只调用 service，不再自行 `useCreate`/`useCreateMany` 组合写操作。
- 成功后 `invalidate` 相关资源（单据、库存、流水、仪表盘），并展示 RPC 返回的单号。
- 失败：`ServiceError.code` → 本地化提示；版本冲突引导刷新；库存不足显示剩余量。
- 请求键：点击时生成，`sessionStorage` 保存至成功；重复点击复用同一键（或按钮 loading 禁用）。
- 不做乐观写入（库存/金额不得先改后撤）。
- 兼容：service 在 `PGRST202`（函数不存在）时返回“系统升级中，请稍后重试”，不落到旧路径自动重试（避免双写）。

接口契约草图（设计层面，实施时再定稿类型）：

```ts
// src/services/types.ts
export interface RpcEnvelope<T> {
  schema_version: number;
  request_key: string;
  document?: { id: string; readable_id: string; status: string };
  effects?: { stock_posted?: number; income_posted?: string; warnings?: string[] };
  data?: T;
}

export interface CheckoutLineInput {
  item_id: string;
  quantity: number; // 服务端重新核价，客户端不上送金额
}

// src/services/sales.ts
export async function checkout(input: {
  paymentMethod: PaymentMethod;
  lines: CheckoutLineInput[];
}): Promise<RpcEnvelope<{ id: string; readable_id: string }>>;

// src/services/client.ts
export async function callRpc<T>(
  fn: string,
  args: Record<string, unknown>,
  options?: { requestKey?: string },
): Promise<T>; // 内部：请求键、supabase.rpc、错误映射、网络重试（仅同键）

export class ServiceError extends Error {
  code: string; // BS001…，或 PGRST202 等
  field?: string;
  retryable: boolean;
}
```

页面用法（不新增状态库）：`const result = await checkout(...)` → `open` 通知 → `invalidate({ resource: "sales_orders" })` / `inventory_items` / `transactions`。提交中禁用按钮，失败后可重试；`useCreate`/`useCreateMany` 不再用于事务型写操作。

单元测试（不连数据库）：请求键生成/复用/TTL、错误码映射、`PGRST202` 处理、载荷构造（`src/services` 纯函数）。集成测试（本地 Supabase）：调用真实 RPC 验证契约。

## 9. 版本与部署兼容

Cloudflare Workers 在推送 GitHub 后自动构建部署，**前端可能先于/晚于数据库迁移上线**。因此：

| 阶段 | 数据库 | 前端 | 兼容性 |
| --- | --- | --- | --- |
| A | 加法迁移：新表/列/内部函数/触发器适配器；旧路径行为保持 | 不变 | 旧前端正常；新对象未被使用 |
| B | 不变 | 合入 service 与页面改造，**功能开关默认 off**（仍走旧路径） | 部署即安全，行为不变 |
| C | 不变 | 打开某模块开关（Cloudflare 构建环境变量），重新部署 | 该模块走 RPC；旧页面逻辑作为回退 |
| D | 撤销旧的表级写权限/策略（按模块） | 开关保持 on | 旧缓存页面写失败但不会写错；提示刷新 |
| E（可选） | 移除兼容触发器 | — | 需要确认无旧客户端 |

技术点：

- 功能开关是构建期 `VITE_TX_<MODULE>=legacy|rpc`；Cloudflare 修改环境变量后需重新部署才生效。**推送一次只做一件事**：B 阶段只部署关闭状态，C 阶段单独改环境变量并触发部署。
- 数据库函数按“新增版本”演进：不兼容变更 → `api_sales_checkout_v2`，旧函数保留一个发布周期。返回体 `schema_version` 供前端判断。
- 旧前端在 D 阶段之后仍可能被缓存：表级写权限撤销前，至少保留一个完整发布周期并观察错误率；如无法确认，保留旧触发器兼容更久。
- 回滚优先级：前端开关回退（分钟级）→ 函数定义回退（迁移文件）→ 数据补偿（仅经批准的反向事件）。不删除新列/新表。
- 生产迁移执行仍按 `docs/migrations/PRODUCTION_CHECKLIST.md`；本设计不授权任何生产操作。

## 10. 原型验证（独立 PostgreSQL 16）

为降低“幂等 + 并发 + 行锁”方案风险，在隔离的 PostgreSQL 16.16 上做了最小原型（临时库，已销毁；不是生产 schema，也未进入仓库迁移）：

- 模拟：`item(stock)`、`ledger(event_key unique)`、`income(event_key unique)`、`requests(user_id, request_key)`。
- 函数 `proto.checkout(p_key, p_item, p_qty, p_user)`：请求键登记 → 行锁 → 条件扣减 → 写库存/财务流水（唯一事件键）→ 保存响应。

结果：

| 场景 | 结果 |
| --- | --- |
| 同一请求键连续调用两次 | 两次返回同一 `document`；库存只扣一次；流水/收入各 1 条；请求表 1 行 |
| 库存不足 | 返回错误；库存、流水、请求表均无变化；修正数据后同一键可成功重试 |
| 12 个并发请求，同一请求键 | 12 个全部成功返回同一单据；库存只扣 1；流水/收入各 1 条 |
| 12 个并发请求，不同请求键，库存 5 | 5 个成功、7 个因库存不足失败；结存 0，流水/收入各 5 条，无负库存 |

结论：以“成功才登记 + 主键冲突行锁 + 唯一事件键 + 条件更新”实现幂等和并发安全是可行的，且不依赖应用层重试逻辑。

未验证：PostgREST/GoTrue 真实链路下的错误码与超时行为、Cloudflare 缓存旧前端的影响、生产数据规模下的锁等待——分别列入实施计划的验收与观察项。

## 11. 风险与依赖

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 状态机/价格/取消规则未确认 | 实现后的行为可能与门店预期不符 | 先完成 `BUSINESS_RULES.md` 的确认清单，再冻结函数签名 |
| 旧客户端缓存 | 迁移后仍写旧路径 | 加法迁移、保留触发器与旧权限一个发布周期 |
| 历史数据缺口（直接改库存、重复收入） | 对账不一致 | 只读核对 + `opening_balance` 补平 + 冲销记录，不批量改写 |
| 库存负值/退单规则 | 条件更新策略不同 | 规则确认后再启用约束 |
| 函数权限/搜索路径 | 提权风险 | `SECURITY DEFINER` + `search_path=''` + 显式角色校验 + 撤销 PUBLIC/anon |
| 事件键重复/编号碰撞 | 拒绝写入 | 唯一索引 + 先清理重复单号 |
| 迁移窗口与 Cloudflare 自动部署错位 | 前端调用不存在的函数 | 开关默认 legacy；A 阶段先上库；错误提示可恢复 |

## 12. 交付边界

本文件只是设计。没有新增迁移、函数或业务代码；没有修改生产数据库、Cloudflare 配置或历史数据。实现顺序、依赖、验收与回滚见 [实施方案](IMPLEMENTATION_PLAN.md)，需用户确认的业务规则见 [业务规则](BUSINESS_RULES.md)。
