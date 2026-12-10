/**
 * 客户端环境配置校验
 *
 * VITE_* 变量会被打进浏览器产物，只能放公开配置（Supabase URL、publishable key、
 * 门店展示信息）。service_role key 等特权凭据不得出现在任何 VITE_ 变量中。
 *
 * 这里只校验必要项，不打印具体值，避免把配置写进控制台或错误上报。
 */
export interface SupabaseConfig {
  url: string;
  publishableKey: string;
}

const REQUIRED_KEYS = [
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
] as const;

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

export const readSupabaseConfig = (
  env: Record<string, unknown>,
): SupabaseConfig => {
  const missing = REQUIRED_KEYS.filter((key) => !isNonEmptyString(env[key]));

  if (missing.length > 0) {
    throw new Error(
      `缺少客户端环境变量: ${missing.join(", ")}。请参考 .env.example 配置本地环境；` +
        "VITE_ 变量会发送到浏览器，只能包含公开配置。",
    );
  }

  const url = (env.VITE_SUPABASE_URL as string).trim();
  const publishableKey = (env.VITE_SUPABASE_PUBLISHABLE_KEY as string).trim();

  if (!/^https?:\/\/[^\s]+$/i.test(url)) {
    throw new Error(
      "VITE_SUPABASE_URL 必须是 http(s) 地址（例如本地 http://127.0.0.1:54321）。",
    );
  }

  return { url, publishableKey };
};
