/**
 * 功能开关：构建期配置（VITE_*），修改后需要重新构建/部署。
 * 默认 legacy，保证“先上数据库、再发布前端”的兼容顺序。
 */
export type TxModule = "sales" | "repair" | "purchase" | "stock" | "transaction";

const moduleEnvKey = (module: TxModule): string =>
  `VITE_TX_${module.toUpperCase()}`;

const readEnv = (): Record<string, unknown> => {
  const meta = import.meta as unknown as {
    env?: Record<string, unknown>;
  };
  return meta.env ?? {};
};

export const txMode = (
  module: TxModule,
  env: Record<string, unknown> = readEnv(),
): "legacy" | "rpc" => {
  const value = env[moduleEnvKey(module)];
  return value === "rpc" ? "rpc" : "legacy";
};

export const isRpcEnabled = (module: TxModule): boolean =>
  txMode(module) === "rpc";
