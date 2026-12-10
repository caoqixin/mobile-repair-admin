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
  },
});
