import { createClient } from "@refinedev/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readSupabaseConfig } from "../lib/env";
import type { Database } from "../types/db";

const { url, publishableKey } = readSupabaseConfig(
  import.meta.env as unknown as Record<string, unknown>,
);

/**
 * 带数据库类型的客户端（第五阶段 5.1）：`.rpc()` / `.from()` 的参数与返回
 * 都由 `src/types/database.generated.ts` 校验，字段漂移在编译期暴露。
 */
export const supabaseClient: SupabaseClient<Database> = createClient<
  Database
>(url, publishableKey, {
  db: {
    schema: "public",
  },
  auth: {
    persistSession: true,
  },
});
