# 第四阶段：业务逻辑与功能完善（4.0 复核 → 4.6 验收）

基线：`a09af1d`（第三阶段 P0–P4 已实现并在本地验证；生产未迁移、未部署）。
本文件是第四阶段的实施计划与 4.0 复核结论。所有证据均来自当前仓库代码，行号对应当前提交。

关联：[业务规则](BUSINESS_RULES.md)、[事务架构](TRANSACTION_ARCHITECTURE.md)、[实施计划](IMPLEMENTATION_PLAN.md)、[问题登记](../audit/CODE_AUDIT.md)、[进展记录](../PROGRESS.md)、[测试基础](../TESTING.md)。

## 0. 复核结论摘要

第三阶段建立的事务基座（`api_*` RPC、幂等请求键、事件键账本、状态机、版本号、P4 权限收口）在本轮**全部保留**，第四阶段只在其上做业务补充：

| 领域 | 第三阶段已解决 | 第四阶段仍需处理 |
| --- | --- | --- |
| 维修事务 | A03/A04/A05/A06/A14 的原子性与状态机 | 取消/冲销的 UI 入口、返修取消、保修联动 |
| 库存与账本 | A07/A11/A25/A27 的过账与去重 | 配件+兼容机型原子保存（A15）、成本快照 |
| 保修 | 返修占用（行锁 + 部分唯一索引）、业务日函数 | A12 全套：状态一致性、取消释放、作废、打印、到期 |
| 财务统计 | 事件键收入过账（维修/零售）、手工收支 RPC | A16 口径统一、稳定分类键、成本与毛利 |
| 权限 | RPC 内显式角色校验、P4 表级写权限收口 | A09/A10/A24/A28：路由/菜单/CASL/RLS 语义统一 |

**环境约束（重要）**：本机无 Docker（WSL 内 `dockerd` 未运行，`sudo` 需密码），`supabase start` / `supabase test db` / 集成测试 / Playwright E2E **本轮无法执行**。可执行：`npm run typecheck`、`npm run lint`、`npm test`（Vitest）、`npm run build`、pgTAP（`pg_prove` 直连独立 PostgreSQL 16）、纯 PG runner（`npm run db:verify`）。无法执行的项一律在文档中标注“未执行”，不得记为通过。

## 1. 4.0 复核：剩余问题清单

编号 `F<模块>-n` 为本轮新增登记，用于替代散落在审查文档中的描述性结论。

### 1.1 A12 保修（4.1）

| 编号 | 问题 | 证据 | 影响 |
| --- | --- | --- | --- |
| F12-1 | 返修单取消不释放保修：`app_repair_apply_effects` 的 `cancelled` 分支只写 `cancelled_at`，保修永久停在 `claimed` | `20260203000000_p2_repair_transactions.sql:126-128` | 保修无法再返修（`app_warranty_claim` 要求 `active`），客户第二次送修被系统拒绝 |
| F12-2 | 到期判断三处不一致：服务端 `end_date < app_business_date()`（含结束日）；列表 `dayjs().isAfter(dayjs(end_date))`；详情同一判断 | `…p2:198,715`、`warranties/list.tsx:149`、`warranties/show.tsx:49` | 到期日当天列表/凭证显示“已过期”，服务端仍接受返修 |
| F12-3 | 作废状态取错值：详情与打印判断 `status === "void"`，枚举为 `voided` | `warranties/show.tsx:86,162`、基线 `warranty_status` | 已作废保修可被打印成“ATTIVO（生效中）”的纸质凭证 |
| F12-4 | 详情/打印未处理 `claimed`，落入默认“生效中” | `warranties/show.tsx:79-102` | 返修期间凭证状态错误 |
| F12-5 | `check_and_expire_warranties()` 无调度（cron 语句被注释），列表状态列读 `status`，进度条读 `end_date` | 基线 `:951-960`、`warranties/list.tsx:136-181` | 同一行同时显示 `active` 标签与过期进度条 |
| F12-6 | 返修确认文案使用不存在的字段 `claimed_count`；legacy 路径只在 `status === "claimed"` 时禁用 | `create-return.tsx:52-58,110` | 确认框次数恒为 0；已过期/非 active 保修仍可点击 |
| F12-7 | 保修列表的返修按钮只看 `status === "active"`，不看到期 | `warranties/list.tsx:207` | 过期保修可点击，点击后服务端拒绝（体验缺陷，无数据风险） |
| F12-8 | 无“作废保修”入口与 RPC；`voided` 状态无法由任何正常流程产生 | 全仓库无 `voided` 写入 | 无法处理的错误保修只能改库 |
| F12-9 | 可追溯性缺失：保修详情不列返修单，返修单详情不显示来源保修 | `warranties/show.tsx`、`repair-orders/show.tsx` | 无法从凭证回溯返修历史 |
| F12-10 | 返修期间保修到期后交付：交付直接把 `status='active'`，即使 `end_date` 已过 | `…p2:118-124` | 可能出现“已过期却又 active”的保修记录 |

### 1.2 A15 配件与机型（4.2）

| 编号 | 问题 | 证据 | 影响 |
| --- | --- | --- | --- |
| F15-1 | 建配件与兼容机型分两次请求（`onMutationSuccess` 再 `useCreateMany`） | `inventory-components/create.tsx:15-26` | 第二步失败留下“无兼容行”的配件 |
| F15-2 | 列表/详情用 `component_compatibility!inner` | `inventory-components/list.tsx:44`、`show.tsx:28` | 上述配件在列表、详情、报价中全部不可见，但仍占库存 |
| F15-3 | 编辑页关系行用 `useList` 默认分页（10 行）取，再按差集删/建 | `inventory-components/edit.tsx:20-73` | 关系 >10 行时差集错误；保存被拆成 3 次请求，可部分成功 |
| F15-4 | 编辑页 `!inner` 让无关系行配件无法打开编辑页 | `inventory-components/edit.tsx:41` | 上述损坏记录无法自助修复 |
| F15-5 | `useInventoryOptions({ initialBrandId: Data?.brand_id })`，而 `brand_id` 不是表列 | `edit.tsx:83` | 初始联动依赖后续 `useEffect` 补救，回显时序脆弱 |
| F15-6 | 配件删除无引用保护/停用语义；`stock_quantity` 由 P4 冻结但行本身可删 | 基线 `:193-197`、P4 `:262-266` | 历史维修/采购引用的配件删除会直接报外键错误；无“停用”替代 |
| F15-7 | 维修行无成本快照（`repair_order_parts` 只有 `unit_price`），完成过账写 `cost_price=0` | 基线 `:231-236`、`…p2:26-45` | 维修配件成本与毛利无法回溯（A16 前置） |
| F15-8 | 价格语义分散：`cost_price`/`suggested_repair_price`/`partner_repair_price`/行 `unit_price` | 基线 `:170-192` | 无明确“报价 vs 实收”关系，报表只能近似 |

### 1.3 A16 财务与经营统计（4.3）

| 编号 | 问题 | 证据 | 影响 |
| --- | --- | --- | --- |
| F16-1 | Dashboard 年度/月度“收入”= `SUM(total_price)` 按 `created_at` 计所有非取消单 | 基线 `:396-419`、`dashboard/list.tsx:268-296` | 未取机订单被当收入，且与财务页（流水）口径不同 |
| F16-2 | 零售收入完全不进 Dashboard；`dashboard_financial_summary` 只读 `transactions` | 基线 `:457-465` | 首页看不到零售与手工收入结构 |
| F16-3 | `dashboard_status_stats` 无 `approved` 分组，饼图也未映射 | 基线 `:438-443`、`dashboard/list.tsx:200-224` | 已批准待修订单从状态分布中消失 |
| F16-4 | 统计用 `date_trunc(..., created_at)`（UTC 会话时区） | 基线 `:457-465` | 与门店业务日（Europe/Rome）跨日/跨月偏差 |
| F16-5 | 手工收支分类是自由文本，预设值写入**当前界面语言** | `transactions/create.tsx:143-168` | 中/意切换后同类资金分裂成两个分类 |
| F16-6 | 无冲销/退款路径：`transactions.reversal_of` 列存在但无写入 | P0 `:54-58` | 统计无法排除“已冲销”收入 |
| F16-7 | 库存价值 = `cost_price * stock_quantity`（当前成本） | 基线 `:421-435` | 期末估值可接受，但不能当历史成本 |
| F16-8 | Dashboard 年份/月份取浏览器本地时间 | `dashboard/list.tsx:112,268` | 与 DB 业务日可能差一天，跨年时取错年份 |

### 1.4 A09/A10/A24/A28 权限（4.4）

| 编号 | 问题 | 证据 | 影响 |
| --- | --- | --- | --- |
| F24-1 | `<CanAccess>` 未传 `resource/action`，`accessControlProvider` 在 `resource` 为空时直接放行 | `App.tsx:348`、`accessControlProvider.ts:88-92` | 路由级保护形同不存在，只有菜单被隐藏（直接输入 URL 可进入） |
| F24-2 | CASL 矩阵与 P4 后的数据库写权限不一致（`warranties` 可 edit、`repair_orders` 可 delete、`transactions` 未定义但路由存在） | `accessControlProvider.ts:33-58`、P4 `:255-266` | 按钮可见但写入被拒；或隐瞒入口 |
| F24-3 | partner 只能 `list quote`，但报价页依赖 `models` 表，RLS 未授权 partner 读 `models` | `quote/list.tsx:34-52`、基线 `:1169-1173` | 合作商报价功能实际不可用（A09 原始问题） |
| F24-4 | `profiles` SELECT 策略把全部档案（含邮箱）开放给 technician/front_desk/partner | 基线 `:1186-1188` | 员工可读同事邮箱等个人信息 |
| F24-5 | MFA 只在浏览器检查 AAL；`get_my_role()`/RLS 不校验 AAL | `auth.ts:25-33,203-213`、基线 `:1026-1030` | 二次验证可被绕过（A10），是否服务端强制需确认 |
| F24-6 | `/update-password` 位于“未登录用户”路由组，恢复链接建立 session 后被 `NavigateToResource` 带走 | `App.tsx:461-492` | 密码恢复流程可能无法完成（A24） |
| F24-7 | A28 资源/操作映射错误：faults 页探测 `device_models` + `create`；device-models 页 edit/delete 探测 `create`；维修建单页“新增机型/故障”同 | `faults/list.tsx:16-28`、`device-models/list.tsx:17-28`、`repair-orders/create.tsx:351-407` | 按钮错显/错隐 |
| F24-8 | 角色缓存：`check()` 只在 store 为空时读 `profiles`，角色变更后旧角色长期有效 | `auth.ts:216-247`、`authStore.ts:10-30` | 降权/停用后前端仍按旧角色显示（服务端仍兜底） |
| F24-9 | 无账号停用语义（`profiles` 无 `disabled` 列），停用=删除档案 | 基线 `:92-100` | 会话仍有效，无审计 |

### 1.5 4.5 功能完整性（抽查结论）

| 编号 | 问题 | 证据 |
| --- | --- | --- |
| F45-1 | 采购编辑页状态选择器含全部状态，RPC 模式下非 draft 会被拒但 UI 未限制 | `purchase-orders/edit.tsx`（P3 RPC 分支） |
| F45-2 | 维修编辑页状态下拉仍是全部 8 种，非法迁移由服务端拒绝（`BS002`），UI 无提示哪些可选 | `repair-orders/edit.tsx:49-56,286-313` |
| F45-3 | 维修列表/详情的取消、冲销入口缺失（RPC 已具备） | `repair-orders/list.tsx:233-243`、`show.tsx` |
| F45-4 | 打印/凭证缺少“作废”水印与返修标注 | `warranties/show.tsx` |
| F45-5 | `calculateProgress` 在 `end==start` 时除零 → `NaN` | `lib/utils.ts:120-125` |

## 2. 第四阶段子阶段与交付

| 子阶段 | 内容 | 迁移 | 服务层/页面 | 测试 |
| --- | --- | --- | --- | --- |
| 4.1 A12 | 保修状态统一、取消释放、作废 RPC、到期口径、凭证与追溯 | `20260301000000_p4_1_warranty_lifecycle.sql` | `services/business.ts`、`warranties/*`、`create-return.tsx`、`repair-orders/show.tsx` | pgTAP `100`、单元（状态映射/日期）、runner |
| 4.2 A15 | 配件+兼容机型原子保存、无关系行可见/可修复、成本快照、删除保护 | `20260302000000_p4_2_component_atomic.sql` | `inventory-components/*`、`services/business.ts` | pgTAP `110`、单元（差集） |
| 4.3 A16 | 统计口径统一（业务日）、稳定分类键、成本/毛利、冲销对统计影响 | `20260303000000_p4_3_reporting.sql` | `dashboard/*`、`transactions/*`、`constants`、语言包 | pgTAP `120`、单元（分类映射/日期） |
| 4.4 A09/10/24/28 | 路由守卫、CASL 与 RLS 对齐、partner 报价、档案最小可见、密码恢复、A28 修正 | `20260304000000_p4_4_access.sql`（视确认结果） | `App.tsx`、`accessControlProvider.ts`、`providers/auth.ts`、`faults|device-models` 页 | 单元（权限矩阵）、pgTAP `130` |
| 4.5 | 模块级业务校验与入口补全（状态下拉、取消/冲销按钮、表单校验、双语） | 视需要 | 各页面 | 单元 + pgTAP |
| 4.6 | 联合验收：全量回归 + 新增场景 | — | — | runner/pgTAP/unit/build；Supabase/E2E 标注未执行 |

顺序：4.1 → 4.2 → 4.3 → 4.4 → 4.5 → 4.6（按用户指定）。

## 3. 待确认业务规则（阻塞实施）

| 编号 | 问题 | 推荐方案 | 备选 | 影响 |
| --- | --- | --- | --- | --- |
| Q1 | 保修到期日当天是否仍可返修 | 含结束日（`end_date >= 业务日`，与现有服务端一致，UI 改为按日比较） | 不含结束日（生效期恰为 `duration_days` 天，需改服务端与历史展示） | 决定 `app_warranty_claim` 边界与所有凭证/列表判断 |
| Q2 | 返修单取消后保修如何处理 | 释放为 `active`，`claim_count` 不回退（返修事实仍记入 `document_events`） | 释放并回退计数 / 保持 `claimed` 等人工处理 | 决定取消路径副作用与计数口径 |
| Q3 | 作废保修（`voided`）的能力范围 | 新增管理员 RPC `api_warranty_void`（必填原因、仅 active/claimed 可作废、作废后禁止返修、凭证显示 ANNULLATO） | 只统一显示、不提供入口 / 允许前台作废 | 决定 A12 交付范围与权限 |
| Q4 | 统计“收入”口径 | Dashboard 收入 = 已确认财务流水（交付维修 + 零售 + 手工），另列“待取机订单额”“库存估值”独立指标 | 保留订单额口径但改名，新增实际收入指标 | 决定 4.3 视图/字段与 Dashboard 语义 |

## 4. 明确不做

- 不重做事务架构、不更换技术栈、不升级依赖。
- 不做零售折扣/退货、部分收货、采购退货、定金独立入账（第三阶段决定保持）。
- 不做法定会计/税务处理（IVA、利润申报），不把内部流水当税务凭证。
- 不批量修改历史数据；历史成本缺失处标注“无法计算”，不用当前采购价伪造。
- 不连接或修改生产数据库、Cloudflare、不推送 GitHub。

## 5. 实施结果（第四阶段 4.1–4.6）

### 5.1 新增迁移

| 顺序 | 文件 | 内容 |
| --- | --- | --- |
| 12 | `20260301000000_p4_1_warranty_lifecycle.sql` | 保修有效状态函数、作废列与 `api_warranty_void`、取消释放、交付过期处理、可选到期维护、`v_warranty_claim_chain` |
| 13 | `20260302000000_p4_2_component_atomic.sql` | `api_component_save`（主档 + 兼容机型同事务）、`api_component_delete`（引用保护）、维修行成本快照触发器 |
| 14 | `20260303000000_p4_3_reporting.sql` | `category_key` 与映射、零售成本快照、业务日统计视图、毛利/概览视图、Dashboard 口径重建 |
| 15 | `20260304000000_p4_4_access.sql` | 合作商机型读取 + 伙伴视图（definer、最小字段）、员工财务只读、客户不可删除、改价守卫、手工收支仅管理员、档案自我读取 |

### 5.2 问题 → 结果

| 编号 | 结果 | 证据 |
| --- | --- | --- |
| F12-1/8/10 | 返修取消释放保修（计数不回退）、管理员作废 RPC、过保交付不再回写 active | pgTAP `100`（27 断言） |
| F12-2/3/4/5/6/7 | 前后端统一 Europe/Rome 业务日与“含结束日”；修正 `void`→`voided`；claimed 显示；到期日当天不再误判；进度条去掉 NaN | `src/lib/warranty.ts`、单元 `warranty.test.ts`（15 用例） |
| F12-9 | 保修详情列返修记录、维修详情显示来源/本单保修链接 | `warranties/show.tsx`、`repair-orders/show.tsx` |
| F15-1/3/4 | 配件与兼容机型一次事务保存；编辑页用完整关系集合做差集；无兼容行配件可打开编辑/详情 | pgTAP `110`（18 断言）、单元 `component.test.ts`（9 用例） |
| F15-6/7 | 有历史引用的配件禁止删除；维修行保存成本快照（历史缺失为 NULL） | 同上 + pgTAP `120` |
| F15-2 | 列表默认 left join 展示“未关联机型”，仅在按品牌/机型筛选时使用 inner | `inventory-components/list.tsx` |
| F16-1/3/4/8 | Dashboard 收入改为已确认流水口径；状态分布覆盖 approved；统计按 Europe/Rome 业务日 | pgTAP `120`（31 断言）、单元 `finance.test.ts` |
| F16-5 | 财务分类稳定键 + 中/意 i18n；历史文本映射；未知自由文本原样显示 | `src/lib/finance.ts`、`transactions/*` |
| F16-6/7 | 零售销售成本快照与毛利视图；成本缺失标记 unknown、毛利为 NULL 而非伪造 | `v_repair_order_margins`、`v_retail_order_margins` |
| F24-1 | 移除“始终放行”的全局 `CanAccess`，改为逐路由 `ResourceGuard`（资源 + 动作） | `App.tsx`、`components/guards/resource-guard.tsx` |
| F24-2/3 | CASL 与 P4/4.4 数据库权限对齐（无 delete、保修只读、财务只读、手工收支/冲销/作废/改价仅管理员） | `accessControlProvider.ts`、单元 `access-control.test.ts` |
| F24-4 | 合作商只读机型/品牌；配件仅伙伴视图（无成本、无精确库存）；档案只能读自己 | pgTAP `130`（19 断言） |
| F24-5 | MFA 保持浏览器端：AAL 查询失败 fail closed；登录/校验/退出清理一致；服务端不强制（已确认） | `providers/auth.ts` |
| F24-6 | `/update-password` 移出“已登录即跳转”的路由组，恢复链接不再被带走 | `App.tsx` |
| F24-7 | A28：故障/机型/分类页按真实资源与动作判断；维修建单页“新增机型/故障”按权限显示 | 对应页面 |
| F24-8/9 | 每次 `check()` 重新读取档案，角色变更/账号不存在即时生效；账号停用列**未实现**（需确认语义） | `providers/auth.ts` |
| F45-1/2/3/5 | 采购状态选项按 RPC 合法动作收敛；维修状态下拉只显示合法迁移；新增取消/冲销入口；进度计算除零修复 | `lib/repair-status.ts`、`components/buttons/repair-actions.tsx`、单元 `repair-status.test.ts` |

### 5.3 本轮验证结果（隔离环境）

| 检查 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npm run lint` | 0 错误 / 119 警告（显式 any 为主） |
| `npm run test`（Vitest） | 9 文件 / **82 用例**通过 |
| `npm run build` | 通过（21s，含类型检查） |
| pgTAP（`pg_prove`，13 个文件） | 全部通过：010/020/030/040/050/060/070/080/090/100/110/120/130；提案 A01 仍通过 |
| 纯 PostgreSQL runner（`npm run db:verify`） | **105 PASS / 0 FAIL**（含新迁移的应用/重放/升级/回滚/并发/原子性/P4 权限） |
| pgTAP（本地 Supabase PG 17.12） | **通过**：13 文件 / 184 断言（`pg_prove` 直连 54322） |
| 集成测试（supabase-js） | **通过**：4 文件 / 14 用例 |
| Playwright E2E | **通过 23/23**：auth 5、business 5、phase4 8、regression 5（`E2E_PORT=5188`） |
| 增量升级（第三阶段 11 迁移 → 第四阶段 15 迁移） | 在本机 Supabase PG17 上按序应用成功 |
| `supabase db reset` / `supabase test db` / 容器验收 | **未执行**：Docker socket 需要 root（用户不在 `docker` 组、`sudo` 需密码） |

### 5.4 明确未完成（不标记为通过）

- 账号停用（`profiles` 无 disabled 列）与"停用即失效"服务端校验：需确认停用语义与历史档案处理。
- 采购/零售冲销、退货、部分收货、定金独立入账：仍按第三阶段决定不做。
- 财务：IVA、法定利润与税务口径、采购支出的确认时点：未定义，仍只在内部流水层面统计。
- 生产迁移、Cloudflare 开关切换、CI 首次运行：均未执行（保留为阻塞项）。
- 合作商"伙伴价为空"的商品是否隐藏、库存粒度是否需要数量：当前实现为“是否有货”，如需数量需再确认。


## 6. 收尾回归发现并修复的问题（本轮）

| 编号 | 问题 | 影响 | 修复 |
| --- | --- | --- | --- |
| R-1 | 采购列表/详情 `profiles(full_name)` 嵌入在 P0 增加 `received_by` 后变成歧义关系，PostgREST 返回 300 | 采购列表与详情自 P0 起空白（浏览器从未覆盖该页） | 显式外键 `creator:profiles!purchase_orders_created_by_fkey` |
| R-2 | P1–P3 的 `app_*` 内部函数默认 `PUBLIC EXECUTE` | 登录用户可直接 RPC 调用副作用函数，绕过状态机/版本/角色校验 | 4.4 收回为 `postgres/service_role`（保留视图所需两个纯函数）；固定 `search_path`；`anon` 收回业务/报表视图 SELECT |
| R-3 | 维修编辑页状态下拉在加载期为空 | 选择被静默丢弃，完成/交付未生效 | 加载期保留全量选项 + 禁用；新增 `repair-edit-ready` 标记 |
| R-4 | 配件档案 RPC 保存成功后不跳转 | 用户停留并可能重复保存 | 显式 `window.location.assign` |
| R-5 | 4.3 重建 `dashboard_category_stats` 丢失旧列 `category` | 未升级前端财务分类空白 | 保留原列顺序，追加 `category_key`/`entry_count` |
| R-6 | 4.4 策略创建不可重放 | 迁移重复执行失败 | 补 `drop policy if exists` |

结论：R-1/R-2 属第三阶段遗留的真实缺陷（本轮新增浏览器/安全断言才暴露），R-3/R-4 为第四阶段引入，R-5/R-6 为兼容性与可重放性修正；均已修复并有测试锁定。
