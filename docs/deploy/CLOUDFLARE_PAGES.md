# Cloudflare Pages 部署说明（A17 / 第七阶段 7.6）

**实际部署方式**：GitHub 生产分支收到推送 → **Cloudflare Pages 自动构建并部署**。
本仓库的 CI（`.github/workflows/ci.yml`）只做检查与本地数据库验证，**不部署、不持有 Cloudflare 凭据**。

本文件只记录仓库侧的构建契约与控制台需要确认的配置；不包含账号、域名或密钥。

---

## 1. Pages 构建设置（控制台，需核对一次）

| 项 | 值 |
| --- | --- |
| Production branch | `master`（与仓库实际一致；如已改名以控制台为准） |
| Framework preset | None / Vite |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node version | 20（`NODE_VERSION=20`；仓库已提供 `.node-version`/`.nvmrc`/`engines`） |
| Root directory | 仓库根 |

构建产物必须包含：

| 文件 | 作用 | 仓库来源 |
| --- | --- | --- |
| `index.html` + `assets/*` | 应用与带哈希的静态资源 | Vite 构建 |
| `_redirects` | SPA 深链回退 `/* /index.html 200` | `public/_redirects` |
| `_headers` | 缓存与基础安全头 | `public/_headers` |
| `version.json` | 线上版本标识（供旧客户端检测） | `vite.config.ts` 构建期生成 |
| `locales/*` | 中/意语言包（运行时按需加载） | `public/locales` |

CI 会断言 `dist/_redirects`、`dist/_headers`、`dist/version.json`、`dist/index.html` 存在。

---

## 2. 环境变量（构建期，公开值）

在 Pages → **Settings → Environment variables** 配置，**Production 与 Preview 分开设置**：

| 变量 | 说明 | 生产值 |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Supabase 项目 URL | 生产项目 URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | 可公开的 anon/publishable key | 生产 key |
| `VITE_TX_SALES/REPAIR/PURCHASE/STOCK/TRANSACTION/CATALOG` | 写路径开关 | 切换后为 `rpc`（迁移指南批次 2 前置） |
| `VITE_APP_NAME` / `VITE_APP_STORE_NAME` / `VITE_APP_STORE_ADDRESS` / `VITE_APP_STORE_TEL` | 门店展示信息 | 按实际填写 |
| `CF_PAGES_COMMIT_SHA` | **由 Pages 自动注入**，用于 `version.json` 与界面版本号 | 不需要手工配置 |

**Preview 环境**（每个非生产分支/PR 都会生成预览 URL）：

- **不得**使用生产数据库（预览构建里的 `VITE_SUPABASE_URL` 会进入浏览器，任何人都能用预览站点写生产数据）；
- 推荐指向一个独立的 Supabase 测试项目；如果暂时没有，至少：
  - 不把生产 `VITE_*` 复制到 Preview；
  - 或关闭非生产分支的自动部署（Pages → Settings → Builds & deployments → 仅 Production）。
- 预览站点的账号/数据都是测试用途，不得放真实客户信息。

**禁止**写入任何 `VITE_*` 的保密值：`service_role` key、数据库密码、SMTP/短信凭据。
`VITE_` 变量会打包进浏览器，任何人都能看到。

---

## 3. SPA 深链与缓存

- `public/_redirects` 已提供回退：`/repairs/show/<id>`、`/settings/staff` 等直接刷新返回应用；
- `public/_headers`：
  - `/assets/*` → `max-age=31536000, immutable`（文件名带哈希，重新部署换名）；
  - `/index.html`、`/version.json` → 每次重新校验（`max-age=0` / `no-store`），避免用户长期停留旧版本；
- 自定义域名/SSL 在 Pages → Custom domains 配置；切换域名后需重新验证深链与登录回调。

---

## 4. 版本标识与旧客户端

- 构建时 `vite.config.ts` 把 `CF_PAGES_COMMIT_SHA`（前 7 位）注入前端，并输出 `/version.json`；
- 界面：用户菜单显示 `v<版本>`，`<html data-app-version="…">` 便于核对；
- 旧标签页聚焦时（以及每 15 分钟）读取 `/version.json`，与当前版本不一致时顶栏出现
  **“有新版本”** 按钮，点击刷新即可；
- 部署后核对：Pages → Deployments 里的 Commit SHA 与页面版本号/`view-source` 资源哈希一致。

---

## 5. 发布顺序（数据库与前端）

完整顺序见 `docs/deploy/RELEASE_PLAN.md`，要点：

1. 数据库批次 1（兼容）、3（第四阶段）、4（第七阶段）先应用并验证；
2. Pages 构建变量设为 `VITE_TX_*=rpc`；
3. 推送生产分支 → Pages 自动部署 → 验证版本与业务；
4. 最后应用数据库批次 2（P4 收口）；
5. 观察期：旧客户端提示刷新，P4 之后旧写入路径按设计失败。

> 数据库迁移**不**加入 Pages 构建命令，也不随每次 push 自动执行。

---

## 6. 回滚（Pages）

1. Pages → 项目 → **Deployments**；
2. 选择上一个稳定部署（Production 环境）→ **Rollback**（或 Redeploy）；
3. 验证首页、登录、深链、关键页面；
4. 数据库保持现状（批次 1/3/4 是加法/收紧）；若已应用 P4 且需要旧前端写表，
   按 `docs/deploy/ROLLBACK_PLAN.md` 同时执行 P4 回滚脚本。

> 回滚不会删数据，也不会撤销数据库迁移；数据库回滚与前端回滚是两件独立的事。

---

## 7. 待核对（控制台侧，本仓库无法验证）

- [ ] 生产分支名、构建命令、输出目录、Node 版本
- [ ] Production/Preview 环境变量是否分离（Preview 不指向生产库）
- [ ] 自定义域名、SSL、`_redirects`/`_headers` 是否生效（`curl -I` 查看响应头）
- [ ] 缓存规则是否覆盖 Pages 默认（若另配 Cache Rules，确保 `index.html` 不被长缓存）
- [ ] 是否启用 Pages 的 "Preview deployments" 以及谁能访问预览 URL
