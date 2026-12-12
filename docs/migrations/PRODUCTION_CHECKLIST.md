# 生产迁移检查清单（A02 / P0–P4 / 4.x / 7.x）

本清单面向获授权的运维/DBA。仓库本身**不连接生产**、不自动推送迁移。所有命令都应由执行人在受控终端、对已确认的项目执行。

> **第七阶段更新**：完整步骤见 [生产迁移教程](PRODUCTION_MIGRATION_GUIDE.md)；
> 批次划分、执行脚本（`scripts/prod/apply-migrations.sh`）、对账（`scripts/prod/reconcile.sh`）、
> 备份演练（`scripts/prod/backup-restore-drill.sh`）与本地生产模拟演练
> （`scripts/prod/drill-local-migration.sh`）均已提供并实测。
> 本清单保留逐项勾选与取证 SQL，两者配合使用。

## 0.0 第七阶段批次（21 个迁移）

| 批次 | 文件 | 前置 | 验收 | 回滚 |
| --- | --- | --- | --- | --- |
| 1 兼容扩展 | `20260102000000` + `20260201000000`…`00400` + `20260202000000` + `20260203000000` + `20260204000000` | 只读核对 + 备份 | `api_requests`/`document_events`/version 列存在；单号函数客户端不可执行 | A02 回滚脚本；P0–P3 关闭开关 |
| 3 第四阶段 | `20260301000000`…`20260304000000` | 批次 1；合作商前端版本确认 | 伙伴视图存在且 anon 无 SELECT；category_key 已回填 | 加法迁移，无脚本（不删列） |
| 4 第七阶段 | `20260401000000`…`20260404000000` | 批次 1；`pg_trgm` 可用 | 索引存在；search_text 无空值/无漂移；TRUNCATE 已收回 | 各自的 rollback 脚本（搜索列需与前端成对回滚） |
| 2 收口 | `20260205000000` (P4) | **新版前端已全部 rpc 并验证** | authenticated 无交易表写权限；单号无重复 | P4 回滚脚本 |

> 顺序说明：**P4 必须在最后**。批次 3/4 可放在前端切换之前（加法/收紧，旧前端不受影响）。

## 0.1 第三阶段（P0–P4）执行顺序

1. 只读核对（第 1 节）后，按 `docs/migrations/README.md` 顺序应用 P0 → P1 → P2 → P3。
2. 灰度部署默认 legacy 前端，确认旧路径正常。
3. 逐模块把 Cloudflare 构建环境 `VITE_TX_*=rpc` 并重新部署，按第 5 节验收。
4. 全部模块切换并观察后，再应用 P4（唯一单号、约束 VALIDATE、权限收口）。
5. P4 前必须完成开关切换，否则 legacy 页面会被拒绝；回滚用 P4 回滚脚本并恢复开关。
6. 历史数据补平只用 `api_opening_balance_register`（只登记不改结存），需财务签认。

## 0.2 第四阶段（4.1–4.4）执行顺序与核对

顺序：`20260301000000` → `20260302000000` → `20260303000000` → `20260304000000`。

在所有生产步骤之前确认：

- [ ] 4.1 之前：核对 `warranties` 中 `status='claimed'` 但无进行中返修单的记录（历史取消未释放），
      决定是否需要管理员逐条作废/释放；迁移**不会**自动改写这些记录。
- [ ] 4.2 之前：核对 `inventory_components` 中无 `component_compatibility` 行的配件（迁移后会在列表显示为“未关联机型”）。
- [ ] 4.3 之前：只读统计 `transactions` 的分类文本分布，确认 `app_finance_category_key` 映射结果符合预期；
      历史自由文本会归入 `other`（界面仍显示原文）。
- [ ] 4.3 之前：确认 `dashboard_*` 视图未被外部报表/BI 依赖旧列顺序（新列只追加在末尾，`dashboard_category_stats` 重建）。
- [ ] 4.4 之前：与合作商确认报价只需“是否有货 + 伙伴价 + 品牌/机型”；
      同时确认后台仍有账号代合作商取数的手段（不再能直接读配件表）。
- [ ] 4.4 之前：确认采购收货/盘盈入库不受“改价仅管理员”守卫影响（迁移内已用会话标记放行，需在隔离副本验证一次收货）。

4.4 的安全收口需额外确认（只读）：

- [ ] 当前是否有客户端直接调用 `app_*` 内部函数（PostgREST 日志中 `/rpc/app_` 请求）；
      迁移后会返回 42501，如有外部脚本依赖必须先改造为调用 `api_*`。
- [ ] 是否有报表/BI 直接查询 `dashboard_category_stats` 的旧列 `category`（迁移保留该列）。
- [ ] 合作商账号改造：报价页从直连 `inventory_components` 改为 `partner_inventory_view`
      （新前端已内置，旧前端在应用 4.4 后将读不到配件）。

只读核对 SQL（在副本执行）：

```sql
-- 保修占用异常
select w.id, w.readable_id, w.status, w.claimed_at
from warranties w
where w.status = 'claimed'
  and not exists (
    select 1 from repair_orders ro
    where ro.warranty_id = w.id and ro.status not in ('cancelled','delivered')
  );

-- 无兼容机型的配件
select c.id, c.sku, c.name, c.stock_quantity
from inventory_components c
where not exists (select 1 from component_compatibility cc where cc.component_id = c.id);

-- 财务分类文本分布
select coalesce(category_key, category) as bucket, type, count(*), sum(amount)
from transactions group by 1, 2 order by 4 desc;

-- 成本快照缺失规模（迁移后为 NULL）
select (select count(*) from repair_order_parts where cost_price is null) as parts,
       (select count(*) from sales_order_items where cost_price is null) as sales;
```

验收（隔离副本）：

- [ ] 4.1：返修占用 → 取消 → 保修回到 `active` 且 `claim_count` 不变；管理员作废后返修被拒。
- [ ] 4.2：建配件 + 机型一次成功；任一机型无效时主档不落库；被维修引用的配件删除返回 `BS008`。
- [ ] 4.3：一笔维修交付 + 一笔零售 + 一笔手工收入 → Dashboard“本年已确认收入”等于三笔之和；
      退掉/取消未完成订单不改变收入；“待取机订单额”只统计 `completed`。
- [ ] 4.4：合作商只能看到伙伴价与“是否有货”；前台访问 `/finance/transactions/create` 被拒且写入被 RPC 拒绝；
      员工改价被 `BS005` 拒绝，管理员可以。

回滚：

| 迁移 | 回滚方式 | 说明 |
| --- | --- | --- |
| 4.1–4.4 | 无专门回滚脚本（加法迁移） | 关闭前端相关入口 / 恢复旧函数定义即可；**不要**删除 `category_key`、成本快照列或审计事件，它们已参与统计与追溯 |
| 4.4 权限收紧 | 重新授予旧策略/权限（单独脚本，需评审） | 会重新暴露合作商成本与员工财务写入，应尽快修复并重新收紧 |

## 0. 原则

- 一次只应用一个迁移；**绝不对已部署库重放基线** `20260101000000_baseline_schema.sql`（它会按快照重建策略/触发器，覆盖线上增量修改）。
- 先取证、再备份、再演练、最后发布；任何一步与预期不符即停止。
- 迁移期间暂停业务写入入口（或选择低峰），避免迁移与在途请求交错。
- 记录执行人、时间、目标项目、迁移文件名、备份位置与验证结果（见文末模板）。
- 不把数据库密码、service_role key、会话、客户数据写进工单或日志。

## 1. 前置取证（只读）

在只读连接或 SQL 控制台执行，结果脱敏保存：

```sql
select version();
select p.proname, p.prosecdef, p.proconfig, r.rolname as owner, p.proacl
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
join pg_roles r on r.oid = p.proowner
where n.nspname = 'public'
  and p.proname in ('generate_tech_id','set_readable_id_trigger','get_my_role','handle_new_user');
select schemaname, tablename, policyname, cmd, roles
from pg_policies where schemaname = 'public' order by 2, 3;
select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' order by 1, 2, 3;
select * from supabase_migrations.schema_migrations order by version;  -- 若不存在说明库不是由 CLI 迁移创建
```

必须确认：

- [ ] `generate_tech_id` 的所有者（`SECURITY DEFINER` 的实际权限来源）。
- [ ] 线上 `generate_tech_id` 的 ACL 是否确实对 `anon/authenticated` 开放（A02 的实际暴露面）。
- [ ] 线上策略与 `schema.sql` 快照的差异（尤其 `profiles` 自助建档策略）。
- [ ] Postgres 主版本（本地验证为 16；`supabase/config.jsonc` 默认 17）。
- [ ] 序列 `seq_<prefix>_<year>` 命名是否为小写（新迁移会复用）。

## 2. 备份与回滚点

- [ ] 触发托管商备份/快照（记录时间点 ID），或 `supabase db dump`（结构与数据分开）。
- [ ] 在隔离副本恢复备份并验证可查询（证明备份可用）。
- [ ] 准备回滚脚本：`supabase/rollbacks/20260102000000_a02_readable_id_hardening.rollback.sql`。
- [ ] 明确回滚决策人、回滚窗口与业务通知方式。

## 3. 隔离演练（测试项目或恢复副本）

- [ ] 按第 4 节顺序执行 A02。
- [ ] 跑 `supabase test db` 与 `npm run test:integration`（只连本地/测试项目）。
- [ ] 新建维修、零售、采购、保修各一张，确认单号格式与序号。
- [ ] 执行第 5 节验收查询。
- [ ] 执行回滚脚本，确认权限恢复、仍能建单；再次升级，确认加固恢复。
- [ ] 记录演练差异（若与本地验证不一致，先查清原因再上生产）。

## 4. 执行顺序（生产）

> 生产库已有全部对象，**唯一需要应用的是 A02 增量**。基线只用于空库。

**方式 A（推荐，有 CLI 迁移历史时）**

1. 确认项目：`npx supabase link --project-ref <ref>`（只使用当前项目的受控凭据）。
2. 查看差异：`npx supabase migration list --linked`。
3. 把基线标记为已应用（避免 `db push` 重放基线）：
   `npx supabase migration repair --status applied 20260101000000 --linked`
   （仅当线上确定与基线一致；若不一致，先记录差异并停止。）
4. 部署前确认待推送列表只有 A02：`npx supabase migration list --linked`。
5. 应用：`npx supabase db push --linked`。
6. 立即执行第 5 节验收。

**方式 B（无迁移历史/不允许 CLI 直连）**

1. 将 `supabase/migrations/20260102000000_a02_readable_id_hardening.sql` 交给 DBA 审核。
2. 在维护窗口内以单事务执行（SQL 编辑器通常自动提交，需确认）：

   ```sql
   begin;
   \i 20260102000000_a02_readable_id_hardening.sql
   -- 或粘贴文件内容
   commit;
   ```

3. 若任一句失败，执行 `rollback;` 并按第 6 节处理。
4. 记录实际执行的 SQL 版本（文件哈希）。

## 5. 上线后验收

- [ ] 员工账号新建维修单、零售单、采购单各一张：单号格式 `PREFIX-YYYY-NNNN`，序号大于上一张。
- [ ] 员工页面正常加载（触发器仍能生成单号 → 证明收紧 EXECUTE 未破坏插入路径）。
- [ ] 用 anon key 直接 RPC 调用 `generate_tech_id` 被拒绝（403/42501）。
- [ ] 用 authenticated（非 service_role）直接 RPC 调用被拒绝。
- [ ] 保修单生成（交付流程）正常。
- [ ] 近 24 小时无新增 5xx/权限错误；业务方确认无异常。
- [ ] 记录结果与截图/查询输出（脱敏）。

只读验收 SQL：

```sql
-- 加固是否生效
select p.prosecdef, p.proconfig from pg_proc p
where p.oid = 'public.generate_tech_id(text,integer)'::regprocedure;
select has_function_privilege('anon','public.generate_tech_id(text,integer)','EXECUTE') as anon_exec,
       has_function_privilege('authenticated','public.generate_tech_id(text,integer)','EXECUTE') as authenticated_exec;

-- 最近单号
select readable_id, created_at from public.repair_orders order by created_at desc limit 5;
select readable_id, created_at from public.sales_orders order by created_at desc limit 5;
```

## 6. 回滚

触发条件（任一）：员工无法建单且错误确认为函数权限、单号生成异常、业务方要求立即恢复。

1. 暂停相关写入口，记录出现问题的请求与单据。
2. 执行 `supabase/rollbacks/20260102000000_a02_readable_id_hardening.rollback.sql`。
3. 验证：`has_function_privilege('authenticated', ...)` 为 true；新建一张维修单成功；序号没有从 1 重新开始。
4. 通知业务方恢复；保留事件记录，排查后再决定是否重新应用加固。
5. 注意：回滚会重新暴露 A02 的注入与权限风险，必须尽快安排修复。

## 7. A01（单独执行，当前阻塞）

A01 不能与 A02 一起上线，必须先解除阻塞：

- [ ] 取得外部 `create-user` 源码/行为证据（见 `docs/audit/SECURITY_A01_A02.md`）。
- [ ] 在 Supabase 控制台确认公开注册已关闭。
- [ ] 明确建号流程：谁创建账号、谁设置角色、新账号在授权前无权限的沟通方案。
- [ ] 隔离环境应用提案 → 跑 `supabase test db supabase/tests-proposed` → 管理员走查。
- [ ] 上线后立即验证：管理员可登录、可编辑员工角色；新建员工在设角色前无业务权限。
- [ ] 回滚脚本：`supabase/rollbacks/20260103000000_a01_signup_role_hardening.rollback.sql`。

## 8. 禁止事项

- 不要把基线迁移推到已部署库。
- 不要在 CI 里执行生产迁移或触发 Cloudflare Pages 部署（Pages 由生产分支 push 自动构建）。
- 不要通过界面提示“重试”来补偿失败的库存/收入写入。
- 不要修改历史单据来“对齐”迁移结果；差异另行列账并单独审批。

## 9. 记录模板

```
日期/时间（含时区）：
执行人：
目标项目/环境：
Postgres 版本：
迁移文件与哈希：
备份位置/时间点：
演练结果：
生产执行结果：
验收结果（逐项）：
异常与处理：
回滚点是否保留：
```
