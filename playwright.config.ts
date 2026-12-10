import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 5173);
const BASE_URL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`;

const supabaseUrl = process.env.TEST_SUPABASE_URL;
const supabaseKey =
  process.env.TEST_SUPABASE_ANON_KEY ?? process.env.TEST_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    "E2E 需要 TEST_SUPABASE_URL 与 TEST_SUPABASE_ANON_KEY（本地 Supabase）。",
  );
}
if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?/.test(supabaseUrl)) {
  throw new Error("E2E 只允许连接本机 Supabase。");
}

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
  ],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    locale: "it-IT",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 180_000,
    env: {
      VITE_SUPABASE_URL: supabaseUrl,
      VITE_SUPABASE_PUBLISHABLE_KEY: supabaseKey,
      VITE_TX_SALES: "rpc",
      VITE_TX_REPAIR: "rpc",
      VITE_TX_PURCHASE: "rpc",
      VITE_TX_STOCK: "rpc",
      VITE_TX_TRANSACTION: "rpc",
      VITE_TX_CATALOG: "rpc",
    },
  },
});
