# Cloudflare Workers / Pages 部署说明（A17）

当前发布方式是“推送到 GitHub 后由 Cloudflare 自动部署”，**本仓库的 CI 不做任何部署**（见 `.github/workflows/ci.yml`）。本文件只记录让 SPA 深链和静态资源正确工作所需的配置，不包含真实账号、域名或密钥。

## 现状与缺口

- 仓库里没有 `wrangler.jsonc`、`_headers` 或部署脚本，部署配置在 Cloudflare 控制台侧，本仓库无法验证线上行为。
- 应用使用 `BrowserRouter`（`src/App.tsx`）。静态托管必须把所有未命中的路径回退到 `index.html`，否则刷新 `/repairs/create` 这类深链会 404。
- 已新增 `public/_redirects`（`/* /index.html 200`）。Cloudflare Pages 会读取它；**Workers 静态资源不会读取 `_redirects`**，需要用 `not_found_handling` 配置。

## Workers（Static Assets）

Workers Builds 需要在仓库根放 `wrangler.jsonc`。为避免覆盖线上已有 Worker 名称，本仓库只提供模板 `wrangler.jsonc.example`：

1. 复制为 `wrangler.jsonc`，把 `name` 改成**线上现有 Worker 的名称**（不要新建同名之外的工作器）。
2. 确认构建设置：
   - Build command：`npm run build`
   - Deploy command：`npx wrangler deploy`
   - 输出目录：`dist`（与 `assets.directory` 一致）
3. 在 Workers 的构建环境变量里提供 `VITE_SUPABASE_URL`、`VITE_SUPABASE_PUBLISHABLE_KEY` 和门店展示项；它们会在构建期进入浏览器产物。
4. 部署后验证：
   - `https://<域名>/` 返回应用；
   - 直接访问 `https://<域名>/repairs/create`、`/settings/staff` 刷新不 404；
   - 静态资源（`/assets/*.js`）返回 200 且带正确 `Content-Type`。

`not_found_handling: "single-page-application"` 是关键项，缺省行为会对未知路径返回 404。

## Pages（如果实际是 Pages）

- `public/_redirects` 已覆盖 SPA 回退，构建输出目录设为 `dist` 即可。
- 环境变量同样在 Pages 项目设置的构建环境中配置。

## 配置与安全

- 只把公开值放进构建环境：Supabase URL、publishable/anon key、门店名称/地址/电话。
- `service_role` key、数据库密码、SMTP 凭据不得出现在 Cloudflare 构建变量中（`VITE_*` 会进入浏览器）。
- 生产环境变量由 Cloudflare 控制台维护，本仓库不保存其值；`.env*` 已被 `.gitignore` 与 `.dockerignore` 排除。
- CI 只做静态检查、单元测试、构建和本地数据库测试，不使用 Cloudflare 凭据，也不执行 `wrangler deploy`。

## 未验证

- 线上 Worker/Pages 的实际绑定、域名、缓存规则、构建环境变量名称。
- 深链回退是否已在线上生效（需要在部署后手工访问上述路径确认）。
- 如实际使用 Workers 且暂时不添加 `wrangler.jsonc`，深链问题只能通过在控制台配置或使用 Pages 解决。
