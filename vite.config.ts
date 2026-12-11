import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig } from "vite";

/**
 * 生产构建配置。
 *
 * 分包策略（A20）：把体积稳定、变动少的三方库单独成块，
 * 业务代码块才有独立的缓存键。
 *
 * `npm run build:analyze`（= `vite build --mode analyze`）才会生成
 * bundle-stats.html；报告是构建产物，已加入 .gitignore。
 */
export default defineConfig(({ mode }) => {
  const analyze = mode === "analyze";

  return {
    plugins: [
      react(),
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
