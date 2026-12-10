import { defineConfig } from "vitest/config";

/**
 * 集成测试：连接本机 Supabase（supabase start 之后）。
 *
 * 必须显式提供 TEST_SUPABASE_URL / TEST_SUPABASE_ANON_KEY /
 * TEST_SUPABASE_SERVICE_ROLE_KEY，且地址只能是 localhost / 127.0.0.1。
 * 没有提供变量时测试会整体跳过，不会连接任何线上环境。
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // 集成测试共用同一个本地库，串行执行避免互相干扰。
    fileParallelism: false,
  },
});
