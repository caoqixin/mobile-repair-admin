import { createClient } from "@refinedev/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readSupabaseConfig } from "../lib/env";

const { url, publishableKey } = readSupabaseConfig(
  import.meta.env as unknown as Record<string, unknown>,
);

export const supabaseClient: SupabaseClient = createClient(url, publishableKey, {
  db: {
    schema: "public",
  },
  auth: {
    persistSession: true,
  },
});
