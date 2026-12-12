import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig, type Plugin } from "vite";

/**
 * 构建版本号 + version.json（第七阶段 7.6）。
 *
 * Cloudflare Pages 在构建环境中提供 CF_PAGES_COMMIT_SHA；本地/其它 CI 回退到
 * GITHUB_SHA 或 "dev"。版本号会：
 *   - 通过 define 注入前端（页脚/用户菜单显示，用于确认线上实际版本）；
 *   - 作为一个静态文件 /version.json 输出，供已打开页面检测"有新版本"。
 */
const buildVersion = (
  process.env.CF_PAGES_COMMIT_SHA ||
  process.env.GITHUB_SHA ||
  "dev"
).slice(0, 7);

const emitVersionFile = (version: string): Plugin => ({
  name: "emit-version-file",
  apply: "build",
  generateBundle() {
    this.emitFile({
      type: "asset",
      fileName: "version.json",
      source: JSON.stringify({ version, builtAt: new Date().toISOString() }),
    });
  },
});

/**
 * 生产构建配置。
 *
 * 分包策略（A20）：把体积稳定、变动少的三方库单独成块，
 * 业务代码块才有独立的缓存键。
 *
 * `npm run build:analyze`（= `vite build --mode analyze`）才会生成
 * bundle-stats.html；报告是构建产物，已加入 .gitignore。
 *
 * 部署目标：Cloudflare Pages（构建命令 `npm run build`，输出 `dist`）。
 * 构建产物包含：index.html、assets/*、_redirects（SPA 回退）、_headers（缓存与安全头）、
 * version.json（线上版本标识）。见 docs/deploy/CLOUDFLARE_PAGES.md。
 */
export default defineConfig(({ mode }) => {
  const analyze = mode === "analyze";

  return {
    define: {
      __APP_VERSION__: JSON.stringify(buildVersion),
    },
    plugins: [
      react(),
      emitVersionFile(buildVersion),
      ...(analyze
        ? [
            visualizer({
              filename: "bundle-stats.html",
              gzipSize: true,
              template: "treemap",
            }),
          ]
        : []),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            "vendor-react": [
              "react",
              "react-dom",
              "react-router",
              "@refinedev/react-router",
            ],
            "vendor-antd-refine-lib": [
              "antd",
              "@ant-design/icons",
              "@ant-design/v5-patch-for-react-19",
              "@refinedev/core",
              "@refinedev/antd",
            ],
            "vendor-charts": ["recharts"],
            "vendor-utils": ["dayjs", "i18next", "react-i18next", "zustand"],
          },
        },
      },
      // 调高警告阈值（仅关闭体积黄字，不代表包体已优化）
      chunkSizeWarningLimit: 2000,
    },
  };
});
