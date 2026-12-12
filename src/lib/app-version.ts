/**
 * 构建版本标识（第七阶段 7.6）。
 *
 * 由 `vite.config.ts` 在构建期注入（Cloudflare Pages 提供 CF_PAGES_COMMIT_SHA）：
 * - 在界面上显示，便于确认"线上实际部署的是哪个提交"；
 * - 与 `/version.json` 对比，检测长时间未刷新的旧客户端。
 */

declare const __APP_VERSION__: string | undefined;

export const APP_VERSION: string =
  typeof __APP_VERSION__ === "string" && __APP_VERSION__.length > 0
    ? __APP_VERSION__
    : "dev";
