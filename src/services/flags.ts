/**
 * 功能开关：构建期配置（VITE_*），修改后需要重新构建/部署。
 * 默认 legacy，保证“先上数据库、再发布前端”的兼容顺序。
 */
export type TxModule =
  | "sales"
  | "repair"
  | "purchase"
  | "stock"
  | "transaction"
  | "catalog";

const moduleEnvKey = (module: TxModule): string =>
  `VITE_TX_${module.toUpperCase()}`;

// 直接引用 import.meta.env，Vite 才能在构建期静态替换；
// 通过 `import.meta as ...` 间接访问会导致运行时 env 为空。
const buildEnv = import.meta.env as unknown as Record<string, unknown>;

export const txMode = (
  module: TxModule,
  env: Record<string, unknown> = buildEnv,
): "legacy" | "rpc" => {
  const value = env[moduleEnvKey(module)];
  return value === "rpc" ? "rpc" : "legacy";
};

export const isRpcEnabled = (module: TxModule): boolean =>
  txMode(module) === "rpc";
