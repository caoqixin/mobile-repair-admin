import { defineConfig } from "vitest/config";

/**
 * 单元测试：纯函数、角色矩阵、常量与语言键。
 * 不需要数据库或网络，是 PR/提交前默认执行的检查。
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    reporters: ["default"],
    // 单元测试不连数据库：给客户端配置占位值，避免依赖开发者本机的 .env
    // （CI 没有 .env，import services/client 会触发环境校验而失败）。
    env: {
      VITE_SUPABASE_URL: "http://127.0.0.1:54321",
      VITE_SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
    },
  },
});
