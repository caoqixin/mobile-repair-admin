# 第七阶段计划与验收 · 性能、安全与生产发布准备

基线：`189acca`（第六阶段完成，本地全绿）。
本阶段目标：在不改变业务规则/权限语义/事务架构的前提下，完成**性能优化、安全复核、
生产数据库无损迁移方案与发布准备**；生产操作一律等待用户授权。

范围声明：新增 4 个**本地已验证**的迁移（`20260401`–`20260404`），未连接或修改生产环境，
未推送 GitHub，未触发 Cloudflare 部署，未执行生产备份/恢复。

---

## 1. 7.0 性能审查（结论）

方法与原始数据见 [PERFORMANCE](../PERFORMANCE.md)。要点：

| 发现 | 证据 | 影响 |
| --- | --- | --- |
| **几乎没有外键/排序/过滤索引** | 基线 37 个索引，其中 0 个外键索引 | 列表/详情页随数据量线性退化（24k 单时维修列表 19ms、RLS 191ms） |
| **维修搜索不可索引** | 搜索字段是计算函数（跨表拼接） | 8k 单 79ms、24k 单 240ms，且随数据量增长 |
| **单号截断（A25 残余）** | `lpad('10000',4,'0')='1000'` | 同年前缀 >9999 时重复单号，P4 唯一索引会拒绝写入；基准 24k 单时复现 |
| **客户端持有 TRUNCATE / 视图写权限** | Supabase 默认 `GRANT ALL` | RLS 不防护 TRUNCATE；纵深防御缺口（PostgREST 不暴露） |
| **收银搜索每键一次请求** | 无防抖 | 连续输入产生多余查询 |
| **弹窗表单未连接** | `useModalForm` 与常驻/卸载策略冲突 | 开发期警告 + 字段 id 冲突风险 |
| **Dashboard 聚合全表扫描** | 视图无预聚合 | 24k 单时 20–60ms（可接受，未改架构） |

---

## 2. 实施（7.1–7.4）

### 7.1 前端

- 收银台搜索 300ms 防抖；维修列表搜索改走 `search_text` 索引列，并停止 select 计算函数；
- 快速建档弹窗：常驻挂载 + `<Form name>` 前缀（消除 useForm 警告、避免 id 冲突）；
- 采购/库存的创建编辑页统一 `FormPage`（标题/描述/保存/返回/加载态），小屏自适应；
- 复用第六阶段设计系统，未新增依赖、未做 UI 重设计。

### 7.2 数据库（4 个迁移，全部本地验证）

| 迁移 | 内容 | 回滚 |
| --- | --- | --- |
| `20260401000000` | 单号不再截断（`greatest(digits, length(...))`） | `rollbacks/20260401000000_*` |
| `20260402000000` | 53 个索引（外键/排序/状态/trigram） | `rollbacks/20260402000000_*` |
| `20260403000000` | `search_text` 列 + 触发器 + 幂等回填 + trigram 索引，原函数保留 | `rollbacks/20260403000000_*` |
| `20260404000000` | 撤销客户端 TRUNCATE/REFERENCES/TRIGGER 与视图写权限 | `rollbacks/20260404000000_*` |

验证：`db reset` 21 迁移；pgTAP 16 文件/241 断言（新增 140：索引、搜索列一致性、单号不截断、权限）；
纯 PG runner 175 断言（新增生产升级演练）；索引前后 A/B 见 PERFORMANCE。

### 7.3 稳定性与可观测性

- 复核：网络异常同键重试、幂等、缓存失效（第五/六阶段已建立）不变；
- 错误信息只输出本地化键（`ServiceError.translationKey`），不输出 SQL/载荷/会话；
- 关闭状态的弹窗表单不再产生 React 警告（影响开发诊断噪声）；
- Realtime 生产配置未知 → **保留** `liveProvider`，只在文档标注待核；
- 旧客户端：P4 后 legacy 写入按设计失败，发布计划中包含"提示刷新/强刷"与顺序（P4 最后）。

### 7.4 安全复核

见 [SECURITY_REVIEW](../SECURITY_REVIEW.md)。结论：本地无新的提权路径；
新增收口 1 项（TRUNCATE/视图写权限）；A01、账号停用、服务端 MFA 仍为外部阻塞/待确认，
**未**标记为已解决。

---

## 3. 7.5 生产无损迁移方案（交付物）

| 文档/脚本 | 内容 |
| --- | --- |
| [PRODUCTION_MIGRATION_GUIDE](../migrations/PRODUCTION_MIGRATION_GUIDE.md) | 逐步教程：Dashboard + CLI、只读核对、历史对齐、备份/恢复、批次、验证、GO/NO-GO |
| [PRODUCTION_CHECKLIST](../migrations/PRODUCTION_CHECKLIST.md) | 逐项勾选 + 取证 SQL（含第七阶段批次） |
| [migrations/README](../migrations/README.md) | 21 个迁移的依赖/回滚/验证入口 |
| `scripts/prod/readonly-audit.sql` | 只读核对（SQL Editor 可直接跑） |
| `scripts/prod/apply-migrations.sh` | 分批执行（单文件单事务、lock/statement timeout、失败即停、可选 history repair） |
| `scripts/prod/reconcile.sh` + `reconcile-core/extra.sql` | 迁移前后对账与 diff |
| `scripts/prod/backup-restore-drill.sh` | 逻辑备份/恢复演练（数据一致性 14 项） |
| `scripts/prod/backfill-repair-search-text.sql` | 大表分批回填（可重复执行） |
| `scripts/prod/drill-local-migration.sh` | 本机模拟生产库（旧结构+数据）→ 四批次升级 → 对账 → 不变量校验 |

批次：1 兼容扩展（A02+P0–P3）→ 3 第四阶段 → 4 第七阶段 → **2 P4 收口（最后）**。

---

## 4. 7.6 发布准备

[RELEASE_PLAN](../deploy/RELEASE_PLAN.md) + [ROLLBACK_PLAN](../deploy/ROLLBACK_PLAN.md)：
GitHub → **Cloudflare Pages** 自动部署保持不变（构建 `npm run build`、输出 `dist`、`_redirects`/`_headers`/`version.json`）；CI 先行（非生产分支），前端开关 `VITE_TX_*=rpc`；
数据库批次在推送前完成（P4 最后）；前端回滚与数据库回滚分别定义，含"旧客户端/P4 之后"的场景。

---

## 5. 验收（7.7）

| 检查 | 结果 |
| --- | --- |
| typecheck / lint | 通过 / **0 错误 0 警告** |
| 单元测试 | 13 文件 / **126** |
| `npm run build` | 通过 |
| `supabase db reset` | 通过（**19** 迁移） |
| `supabase test db` | **16 文件 / 241 断言** |
| 集成测试 | 4 文件 / **14** |
| 纯 PostgreSQL runner | **165 PASS / 0 FAIL**（含生产升级演练） |
| Playwright E2E | **29/29** |
| 容器验收 | 通过 |
| 性能 A/B | 见 PERFORMANCE（列表/详情 20–475×；搜索 95–134×） |
| 大数据/并发 | scale=3（24k 单）测量；并发单号/结账沿用 runner 12 会话用例 |
| 备份/恢复演练 | 14 项一致性通过 |
| 模拟生产升级 | `drill-local-migration.sh` 全绿（行数/金额/库存/单号/权限/回填） |

---

## 6. 剩余风险 / 未完成

1. **A20 的部分收益依赖生产体量**：聚合视图仍全表扫描；未做物化/预聚合（架构变更）。
2. **A26**：故障自由文本建模未做（需业务确认）。
3. **生产只读核对未执行**（无授权）：函数所有者/ACL、Auth 配置、Storage/Realtime、Edge Functions 待核。
4. **A01/create-user、账号停用、服务端 MFA**：未实施，保持待确认。
5. **CI 首次运行**：工作流未推送，无记录。
6. **`npm audit`**：本机无网络，未执行。
7. 大表索引建议用 `CREATE INDEX CONCURRENTLY`（指南已写，未在本地模拟百万行）。
