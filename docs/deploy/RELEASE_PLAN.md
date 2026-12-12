# 正式发布计划（第七阶段 7.6）

保持现状：**GitHub 生产分支 push → Cloudflare Workers 自动构建部署**；
数据库在 Supabase 托管；不重建部署架构、不更换数据库。

> 本计划只描述步骤。生产迁移、GitHub 推送、Cloudflare 部署、功能开关切换都需要用户逐项授权。
> 迁移细节见 `docs/migrations/PRODUCTION_MIGRATION_GUIDE.md`，失败处理见 `ROLLBACK_PLAN.md`。

---

## 0. 部署形态（已确认）

- 前端：GitHub 生产分支 push → **Cloudflare Pages** 自动构建部署（构建命令 `npm run build`，输出 `dist`）；
- 静态契约：`public/_redirects`（SPA 回退）、`public/_headers`（缓存/安全头）、`dist/version.json`（版本标识）；
- 控制台配置与环境变量（Production/Preview 分离）：见 `docs/deploy/CLOUDFLARE_PAGES.md`；
- 数据库迁移**不**进入 Pages 构建命令。

## 1. 发布对象与版本标识

| 项 | 内容 |
| --- | --- |
| 代码版本 | 本次发布 commit（记录 SHA） |
| 数据库版本 | 21 个迁移（`supabase/migrations/`），批次 1/3/4 在前端之前，批次 2（P4）在后 |
| 构建开关 | `VITE_TX_SALES/REPAIR/PURCHASE/STOCK/TRANSACTION/CATALOG = rpc` |
| 回滚目标 | 上一个 Cloudflare 部署 + 数据库批次 2 未执行（或 P4 回滚脚本） |

**版本标识**：前端构建产物哈希（Cloudflare 部署详情）+ `git rev-parse --short HEAD`。
发布记录写入工单（含日期、SHA、数据库批次、开关值）。

---

## 2. 发布前检查（本地，已完成/可重复）

```sh
npm run check            # typecheck + lint(0/0) + 单元 126
npm run build            # 生产构建
npm run db:reset && npm run test:db   # pgTAP 16 文件/241 断言（需本地 Supabase）
npm run test:integration              # 14 用例
npm run db:verify                     # 纯 PG runner 175 PASS（含生产升级演练）
npm run test:e2e                      # Playwright 29（需本地 Supabase）
npm run container:verify              # 容器/深链/无 .env
```

CI（`.github/workflows/ci.yml`）：quality / database / container / e2e 四个 job，**不部署**。
首次运行需要在非生产分支 push 后确认（当前尚未推送，无运行记录）。

---

## 3. 触发关系与"不得绕过 CI"

现状：Cloudflare Workers 由 GitHub 生产分支 push 触发，与 GitHub Actions 并行，互不阻塞。

因此流程要求：

1. 所有改动先推到**非生产分支**（如 `release/phase7`）→ 触发 CI；
2. CI 全绿后，用 PR 合并到生产分支（或 fast-forward push）；
3. **不直接向生产分支推未跑过 CI 的提交**；
4. 预览环境（Cloudflare Preview / 本地）**不得**指向生产数据库；
   `TEST_SUPABASE_*` 只能是本机（集成测试与 E2E 已强制本机校验）。

> 如果希望"CI 不过不许合并"，需要在 GitHub 仓库设置里开启 branch protection
> （要求 status checks）。这属于仓库设置，需授权人操作。

---

## 4. 发布步骤（12 步，与 7.6 对齐）

| # | 步骤 | 产出/验收 | 需授权 |
| --- | --- | --- | --- |
| 1 | 本地验收（§2 全部命令） | 全部通过 | 否 |
| 2 | 核对生产分支、Cloudflare 构建命令、环境变量、SPA 回退 | 记录分支名/构建命令/变量清单 | 只读 |
| 3 | 非生产分支 push，等待 CI 全绿 | CI 运行记录 | 仅非生产分支 |
| 4 | 生产只读核对 + 备份 + 恢复演练 | `readonly-audit.sql` 结果、备份 ID、恢复验证 | **是** |
| 5 | 执行兼容迁移：批次 1 → 3 → 4 | 每批验收 SQL 通过 | **是** |
| 6 | 确认数据库满足新版前端依赖（视图/RPC/搜索列） | 第 9 步的验证 SQL | **是** |
| 7 | 配置功能开关（Cloudflare 构建环境 `VITE_TX_*=rpc`） | 变量截图/记录 | **是** |
| 8 | 合并/推送到生产分支 | Cloudflare 构建开始 | **是** |
| 9 | 等待部署并验证实际版本 | 部署详情哈希 = 本地构建哈希（或可解释） | 只读 |
| 10 | 业务验证 + 数据完整性 + 旧客户端处理 | 冒烟清单 + `reconcile diff` 无差异 | 否（店内） |
| 11 | 执行剩余收口：批次 2（P4） | 权限验证通过 | **是** |
| 12 | 最终生产验收（观察 24–48h） | 无异常、对账一致 | 否 |

### 4.1 第 8 步：为什么只能推一次（或两次）

- 新版前端依赖：P0–P3 的 RPC、第四阶段的视图（Dashboard/保修）、第七阶段的 `search_text`；
- 因此推送前必须完成批次 1/3/4；
- P4（收口）必须在推送并验证之后：否则旧前端（若仍在线/缓存）无法写表；
- 若需要两次推送：第一次带 `VITE_TX_*=rpc` 的新前端，第二次只处理开关相关修复；
  **不需要**为切换开关单独推代码（改 Cloudflare 构建变量后重新部署即可，若平台要求新构建，
  可用空提交或 "Retry deployment"）。

### 4.2 第 9 步：如何验证"实际版本"

- Cloudflare → Workers & Pages → **Pages 项目** → Deployments：查看最新部署的 Commit SHA 与时间（也可在页面用户菜单看到 `v<sha>`）；
- 页面 `view-source` 检查 `assets/index-*.js` 哈希是否与本次构建产物一致；
- 登录后打开 Dashboard：应显示第六阶段的新 UI（分组侧栏、指标卡）。

### 4.3 第 10 步：旧客户端

- 旧版本 SPA 可能仍在用户浏览器里（未刷新）。因为 P4 之后旧写入路径会被拒绝，
  旧客户端在 P4 后会报错；处理方式：
  - 部署后提示"请刷新页面"（口头/群通知）；
  - 需要强刷时可改变构建哈希（新部署自动改变）并配合浏览器缓存策略；
  - **不要**为了兼容旧客户端而延迟 P4 过久（旧写入会绕过事务/幂等）。

---

## 5. 缓存与静态资源

- `index.html` 由 Cloudflare 托管，构建哈希变化即更新入口；
- 静态资源哈希文件名长缓存（`/assets/*`）无需手动清理；
- 若使用 Cloudflare Cache Rules：确保 `index.html` **不**被长缓存（`no-store` 或短 TTL），
  否则用户会长期停留在旧版本；
- `_redirects`（`/* /index.html 200`）与 `_headers` 已在 `public/` 中，Pages 会直接读取（见 `CLOUDFLARE_PAGES.md`）；
- 发布后验证深链：`/repairs/show/<id>`、`/settings/staff`、`/finance/transactions`。

---

## 6. 回滚触发条件（摘要）

立即回滚前端（Cloudflare 上一版本）当：

- 发布后 5xx 比例明显上升 / 登录失败 / 关键页面白屏；
- 收银或建单大面积失败且 15 分钟内无法定位。

立即停止并评估数据库回滚当：

- P4 后所有写入失败（说明开关未真正生效）；
- 对账出现金额/库存减少（数据完整性问题）。

详细决策树与命令见 `ROLLBACK_PLAN.md`。

---

## 7. 发布后观察（24–48h）

- [ ] 错误率/5xx、PostgREST 4xx（42501/BS00x 是否异常升高）
- [ ] 建单/收银/收货/交付的关键路径成功率
- [ ] `/rpc/app_*` 是否出现调用（应为 0）
- [ ] 旧客户端错误（P4 后 legacy 写入被拒）
- [ ] 数据对账（每日一次，与发布前快照对比）
