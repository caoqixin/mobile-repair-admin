#!/usr/bin/env node
/**
 * UI 截图采集（第六阶段验收用）。
 *
 * 用途：在重构前后各跑一次，得到同一组页面在桌面/平板/手机三种尺寸下的截图，
 * 用于视觉对比与验收留档（不参与 CI，不写入 dist）。
 *
 * 前置：
 *   - 本机 Supabase 已启动并应用迁移（数据库里至少有 E2E 种子用户）；
 *   - 前端 dev server 或 `vite preview` 已在本机运行；
 *   - 环境变量：TEST_SUPABASE_URL / TEST_SUPABASE_ANON_KEY（供 dev server 使用）、
 *     E2E_BASE_URL（默认 http://127.0.0.1:5188）、E2E_ADMIN_EMAIL/E2E_ADMIN_PASSWORD、
 *     E2E_PARTNER_EMAIL/E2E_PARTNER_PASSWORD（可选，用于合作商视角）。
 *
 * 用法：
 *   node scripts/capture-ui.mjs --label before
 *   node scripts/capture-ui.mjs --label after
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const labelIndex = args.indexOf("--label");
const label = labelIndex >= 0 ? args[labelIndex + 1] : "current";
if (!/^[a-z0-9-]+$/.test(label)) {
  console.error("--label 只能是字母/数字/连字符");
  process.exit(1);
}

const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:5188";
const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? "e2e-admin@example.test",
  password: process.env.E2E_ADMIN_PASSWORD ?? "E2e-Password-2026",
};
const PARTNER = {
  email: process.env.E2E_PARTNER_EMAIL ?? "e2e-partner@example.test",
  password: process.env.E2E_PARTNER_PASSWORD ?? "E2e-Password-2026",
};

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 834, height: 1112 },
  { name: "mobile", width: 390, height: 844 },
];

/** 页面清单：path + 文件名 + 需要的角色。 */
const PAGES = [
  { path: "/", file: "dashboard", role: "admin" },
  { path: "/repairs", file: "repairs-list", role: "admin" },
  { path: "/repairs/create", file: "repair-create", role: "admin" },
  { path: "/sales", file: "sales-list", role: "admin" },
  { path: "/sales/create", file: "cashier", role: "admin" },
  { path: "/warranties", file: "warranties-list", role: "admin" },
  { path: "/customers", file: "customers-list", role: "admin" },
  { path: "/supply-chain/orders", file: "purchase-list", role: "admin" },
  { path: "/supply-chain/orders/create", file: "purchase-create", role: "admin" },
  { path: "/inventory_components", file: "components-list", role: "admin" },
  { path: "/inventory_items", file: "items-list", role: "admin" },
  { path: "/supply-chain/entries", file: "stock-entries", role: "admin" },
  { path: "/finance/transactions", file: "transactions", role: "admin" },
  { path: "/settings/models", file: "settings-models", role: "admin" },
  { path: "/settings/staff", file: "settings-staff", role: "admin" },
  { path: "/my", file: "my-profile", role: "admin" },
  { path: "/quote", file: "quote-partner", role: "partner" },
];

const OUTPUT_DIR = path.join("docs", "ui-review", "phase6", label);

const login = async (page, { email, password }) => {
  await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.endsWith("/login"), {
      timeout: 30_000,
    }),
    page.locator("button[type=submit]").click(),
  ]);
  await page.getByTestId("user-menu").waitFor({ state: "visible" });
};

const settle = async (page) => {
  // 等查询完成（networkidle 不含 websocket），再等骨架/spinner 全部消失
  await page
    .waitForLoadState("networkidle", { timeout: 15_000 })
    .catch(() => undefined);
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const pending = await page
      .locator(
        ".ant-skeleton:visible, .ant-spin-spinning:visible, .ant-card-loading:visible",
      )
      .count();
    if (pending === 0) break;
    await page.waitForTimeout(300);
  }
  // 图表有入场动画，留一点时间让布局稳定
  await page.waitForTimeout(700);
};

const main = async () => {
  await mkdir(OUTPUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const report = [];

  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      locale: "it-IT",
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(String(error)));

    let currentRole = null;
    for (const entry of PAGES) {
      if (entry.role !== currentRole) {
        // 切换角色：清空会话后重新登录
        await context.clearCookies();
        await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
        await page.evaluate(() => window.localStorage.clear());
        await login(page, entry.role === "partner" ? PARTNER : ADMIN);
        currentRole = entry.role;
      }
      consoleErrors.length = 0;
      await page.goto(`${BASE_URL}${entry.path}`, {
        waitUntil: "domcontentloaded",
      });
      await settle(page);

      const file = `${viewport.name}__${entry.file}.png`;
      await page.screenshot({
        path: path.join(OUTPUT_DIR, file),
        fullPage: true,
      });

      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        bodyText: document.body.innerText.length,
      }));
      report.push({
        viewport: viewport.name,
        path: entry.path,
        file,
        horizontalOverflow: metrics.scrollWidth > metrics.clientWidth + 1,
        consoleErrors: [...new Set(consoleErrors)].slice(0, 5),
      });
      console.log(`captured ${viewport.name} ${entry.path} -> ${file}`);
    }

    await context.close();
  }

  await browser.close();
  await writeFile(
    path.join(OUTPUT_DIR, "report.json"),
    `${JSON.stringify(report, null, 2)}\n`,
    "utf8",
  );

  const problems = report.filter(
    (row) => row.horizontalOverflow || row.consoleErrors.length > 0,
  );
  console.log(`\n${report.length} screenshots in ${OUTPUT_DIR}`);
  if (problems.length > 0) {
    console.log("需要关注：");
    problems.forEach((row) =>
      console.log(
        `  ${row.viewport} ${row.path}` +
          `${row.horizontalOverflow ? " 横向溢出" : ""}` +
          `${row.consoleErrors.length ? ` 控制台错误 ${row.consoleErrors.length}` : ""}`,
      ),
    );
  }
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
