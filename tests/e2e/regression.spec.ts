import { expect, test } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import {
  E2E_PASSWORD,
  adminClient,
  dbStock,
  login,
  seedFixtures,
  seedUsers,
  selectOption,
  type E2EFixtures,
} from "./helpers";

/**
 * 第四阶段补充回归（浏览器 + 数据库双核对）：
 *   1. 采购创建 → 编辑 → 下单 → 收货（含已收货锁定）
 *   2. 双会话并发编辑（版本冲突）
 *   3. Dashboard 统计与财务流水核对
 *   4. 双语与 VITE_TX_CATALOG 开关（主档 + 兼容机型原子保存）
 *   5. P4 库 + legacy 写入路径的兼容行为
 */

let admin: ReturnType<typeof adminClient>;
let fixtures: E2EFixtures;
let supplierName: string;
let categoryName: string;

test.beforeAll(async () => {
  admin = adminClient();
  await seedUsers(admin);
  fixtures = await seedFixtures(admin);

  supplierName = `E2E Supplier ${fixtures.suffix}`;
  categoryName = `E2E Category ${fixtures.suffix}`;

  const { error: supplierError } = await admin
    .from("suppliers")
    .insert({ name: supplierName });
  if (supplierError) throw new Error(supplierError.message);

  const { error: categoryError } = await admin
    .from("categories")
    .insert({ name: categoryName, type: "component" });
  if (categoryError) throw new Error(categoryError.message);

  const { data: model, error: modelError } = await admin
    .from("models")
    .select("brand_id")
    .eq("id", fixtures.modelId)
    .single();
  if (modelError || !model) throw new Error("model lookup failed");

  const { error: brandError } = await admin
    .from("brands")
    .select("id")
    .eq("id", model.brand_id)
    .single();
  if (brandError) throw new Error("brand lookup failed");
});

test("采购：创建草稿 → 改数量并下单 → 收货入库（金额/库存/成本一致）", async ({
  page,
}) => {
  await login(page, "admin");
  await page.goto("/supply-chain/orders/create");

  await selectOption(page, "#supplier_id", supplierName);
  await page.getByRole("button", { name: /Aggiungi Ricambio/i }).click();
  await expect(page.locator("#items_0_component_id")).toBeVisible();
  await selectOption(page, "#items_0_component_id", `E2E Part ${fixtures.suffix}`);
  await page.locator("#items_0_quantity").fill("3");
  await page.locator("#items_0_unit_cost").fill("7");
  await page.getByTestId("purchase-create-save").click();
  await expect(page).toHaveURL(/\/supply-chain\/orders$/);

  const { data: draft } = await admin
    .from("purchase_orders")
    .select("id, status, total_estimated_cost")
    .eq("supplier_id", (
      await admin
        .from("suppliers")
        .select("id")
        .eq("name", supplierName)
        .single()
    ).data?.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();

  expect(draft?.status).toBe("draft");
  expect(Number(draft?.total_estimated_cost)).toBe(21);

  const { data: draftLines } = await admin
    .from("purchase_order_items")
    .select("quantity, unit_cost")
    .eq("purchase_order_id", draft?.id);
  expect(draftLines).toHaveLength(1);
  expect(draftLines?.[0]?.quantity).toBe(3);

  // 编辑：改数量并下单
  await page.goto(`/supply-chain/orders/edit/${draft?.id}`);
  await page.locator("#items_0_quantity").fill("4");
  await selectOption(page, "#status", "Ordinato");
  await page.getByTestId("purchase-edit-save").click();
  await expect(page).toHaveURL(/\/supply-chain\/orders$/);

  const { data: ordered } = await admin
    .from("purchase_orders")
    .select("id, status, total_estimated_cost")
    .eq("id", draft?.id)
    .single();
  expect(ordered?.status).toBe("ordered");
  expect(Number(ordered?.total_estimated_cost)).toBe(28);

  const { data: orderedLines } = await admin
    .from("purchase_order_items")
    .select("quantity")
    .eq("purchase_order_id", draft?.id);
  expect(orderedLines?.[0]?.quantity).toBe(4);

  // 收货
  const stockBefore = await dbStock(
    admin,
    "inventory_components",
    fixtures.componentId,
  );
  await page.goto(`/supply-chain/orders/show/${draft?.id}`);
  await page.getByRole("button", { name: /Ricevuto|收货|确认/i }).click();
  await page
    .locator(".ant-popconfirm")
    .getByRole("button", { name: /OK|Conferma|确定|S[iì]/i })
    .click();
  await expect(page.locator(".ant-notification")).toContainText(
    /success|completat|creat|salvat|aggiornat|ricevut|eliminat|成功|已|magazzino|ok/i,
  );

  const { data: received } = await admin
    .from("purchase_orders")
    .select("status, received_at")
    .eq("id", draft?.id)
    .single();
  expect(received?.status).toBe("received");
  expect(received?.received_at).not.toBeNull();

  expect(await dbStock(admin, "inventory_components", fixtures.componentId)).toBe(
    stockBefore + 4,
  );

  const { data: component } = await admin
    .from("inventory_components")
    .select("cost_price")
    .eq("id", fixtures.componentId)
    .single();
  expect(Number(component?.cost_price)).toBe(7);

  const { data: entries } = await admin
    .from("stock_entries")
    .select("source_kind, event_key")
    .eq("source_id", draft?.id)
    .eq("source_kind", "purchase_receipt");
  expect(entries).toHaveLength(1);

  // 已收货锁定：编辑页无法保存（不跳转、数据与版本不变）
  const { data: beforeLock } = await admin
    .from("purchase_orders")
    .select("status, version, total_estimated_cost")
    .eq("id", draft?.id)
    .single();

  await page.goto(`/supply-chain/orders/edit/${draft?.id}`);
  await page.getByTestId("purchase-edit-save").click();
  await page.waitForTimeout(3000);

  expect(page.url()).toContain(`/edit/${draft?.id}`);
  const { data: afterLock } = await admin
    .from("purchase_orders")
    .select("status, version, total_estimated_cost")
    .eq("id", draft?.id)
    .single();
  expect(afterLock?.status).toBe("received");
  expect(Number(afterLock?.version)).toBe(Number(beforeLock?.version));
  expect(Number(afterLock?.total_estimated_cost)).toBe(
    Number(beforeLock?.total_estimated_cost),
  );
});

test("双会话并发编辑：后保存的会话收到版本冲突，数据不被覆盖", async ({
  page,
}) => {
  const { data: order, error } = await admin
    .from("repair_orders")
    .insert({
      customer_id: fixtures.customerId,
      model_id: fixtures.modelId,
      problem_description: "E2E 并发",
      status: "approved",
      total_price: 100,
      version: 0,
    })
    .select("id")
    .single();
  if (error || !order) throw new Error(`repair seed failed: ${error?.message}`);

  const browser = page.context().browser();
  if (!browser) throw new Error("browser unavailable");
  const contextA = await browser.newContext({ locale: "it-IT" });
  const contextB = await browser.newContext({ locale: "it-IT" });
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  try {
    await login(pageA, "technician");
    await login(pageB, "technician");

    await pageA.goto(`/repairs/edit/${order.id}`);
    await pageA.getByTestId("repair-edit-ready").waitFor({ state: "attached" });
    await pageB.goto(`/repairs/edit/${order.id}`);
    await pageB.getByTestId("repair-edit-ready").waitFor({ state: "attached" });

    await pageA.locator("#total_price").fill("300");
    await pageA.getByTestId("repair-save").click();
    await expect(pageA).toHaveURL(/\/repairs$/);

    // B 的版本已过期
    await pageB.locator("#total_price").fill("200");
    await pageB.getByTestId("repair-save").click();
    await expect(pageB.locator(".ant-notification")).toContainText(
      /versione|版本|conflitt|aggiornat|modificat|冲突/i,
    );

    const { data: after } = await admin
      .from("repair_orders")
      .select("total_price, version")
      .eq("id", order.id)
      .single();
    expect(Number(after?.total_price)).toBe(300);
    expect(Number(after?.version)).toBeGreaterThanOrEqual(1);

    const { data: events } = await admin
      .from("document_events")
      .select("event")
      .eq("entity_id", order.id)
      .eq("event", "save");
    expect(events?.length).toBeGreaterThanOrEqual(1);
  } finally {
    await contextA.close();
    await contextB.close();
  }
});

test("Dashboard 统计与数据库流水一致", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/");
  await expect(page.locator("body")).toContainText(/Panoramica gestionale|经营概览/);

  const { data: overview } = await admin
    .from("v_business_overview")
    .select("*")
    .single();

  const { data: ledger } = await admin
    .from("v_finance_ledger")
    .select("type, amount, source_kind, business_date");

  const yearStart = `${new Date().getFullYear()}-01-01`;
  const yearIncome = (ledger ?? [])
    .filter(
      (row) =>
        row.type === "income" &&
        String(row.business_date).slice(0, 10) >= yearStart,
    )
    .reduce((sum, row) => sum + Number(row.amount), 0);
  const repairIncome = (ledger ?? [])
    .filter(
      (row) =>
        row.type === "income" &&
        row.source_kind === "repair_income" &&
        String(row.business_date).slice(0, 10) >= yearStart,
    )
    .reduce((sum, row) => sum + Number(row.amount), 0);

  expect(Number(overview?.year_income)).toBeCloseTo(yearIncome, 2);
  expect(Number(overview?.year_repair_income)).toBeCloseTo(repairIncome, 2);

  // 页面展示的维修收入与库内一致（金额格式由浏览器区域决定：
  // 可能是 "€1.000,00" 前缀式或 "1.000,00 €" 后缀式，两种都接受）
  const card = page.locator(".ant-card").filter({ hasText: /Composizione ricavi|收入结构/ });
  await expect(card.first()).toContainText(/Ricavi riparazioni \(anno\)/);
  await expect(card.first()).toContainText(/[\d.,]+\s*€|€\s*[\d.,]+/);

  const cardText = await card.first().innerText();
  const displayedRaw = cardText.match(
    /Ricavi riparazioni \(anno\)[\s\S]{0,40}?(?:€\s*)?([\d.]+,\d{2}|[\d,]+.\d{2})/,
  );
  expect(displayedRaw).not.toBeNull();
  expect(parseDisplayedNumber(displayedRaw?.[1] ?? "")).toBeCloseTo(
    repairIncome,
    2,
  );
});

/** 解析 "2,300.00" / "2.300,00" 两种显示格式。 */
const parseDisplayedNumber = (raw: string): number => {
  const cleaned = raw.replace(/[^\d.,]/g, "");
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  let integerPart = cleaned;
  let decimalPart = "";
  if (lastComma > lastDot) {
    integerPart = cleaned.slice(0, lastComma);
    decimalPart = cleaned.slice(lastComma + 1);
  } else if (lastDot >= 0) {
    integerPart = cleaned.slice(0, lastDot);
    decimalPart = cleaned.slice(lastDot + 1);
  }
  return Number(`${integerPart.replace(/[.,]/g, "")}.${decimalPart || "0"}`);
};

test("双语与配件档案开关：RPC 原子保存主档 + 兼容机型", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/inventory_components/create");

  const sku = `E2E-CAT-${fixtures.suffix}`;
  await page.locator("#sku").fill(sku);
  await page.locator("#name").fill("E2E 开关配件");
  await selectOption(page, "#category_id", categoryName);
  await selectOption(page, "#supplier_id", supplierName);

  // 品牌（多选）→ 机型
  await selectOption(page, "#brand_id", `E2E Brand ${fixtures.suffix}`);
  await selectOption(page, "#model_id", `E2E Model ${fixtures.suffix}`);
  await page.getByTestId("component-create-save").click();
  await expect(page).toHaveURL(/\/inventory_components(\?|$)/);

  const { data: created } = await admin
    .from("inventory_components")
    .select("id, stock_quantity")
    .eq("sku", sku)
    .single();
  expect(created?.id).toBeTruthy();
  expect(Number(created?.stock_quantity)).toBe(0);

  const { data: compat } = await admin
    .from("component_compatibility")
    .select("model_id")
    .eq("component_id", created?.id);
  expect(compat).toHaveLength(1);
  expect(compat?.[0]?.model_id).toBe(fixtures.modelId);

  // 双语：切换语言后关键文案变化
  await page.goto("/warranties");
  await expect(page.locator("body")).toContainText(/Gestione Garanzie|保修管理/);
  await page.getByTestId("language-switch").click();
  await page.getByText("简体中文").last().click();
  await expect(page.locator("body")).toContainText(/保修管理/);
});

test.describe("legacy 写入路径（P4 库）", () => {
  const LEGACY_PORT = Number(process.env.E2E_LEGACY_PORT ?? 5190);
  const legacyUrl = `http://127.0.0.1:${LEGACY_PORT}`;
  let server: ChildProcess | undefined;

  test.beforeAll(async () => {
    const env = {
      ...process.env,
      VITE_SUPABASE_URL: process.env.TEST_SUPABASE_URL ?? "",
      VITE_SUPABASE_PUBLISHABLE_KEY: process.env.TEST_SUPABASE_ANON_KEY ?? "",
      VITE_TX_SALES: "legacy",
      VITE_TX_REPAIR: "legacy",
      VITE_TX_PURCHASE: "legacy",
      VITE_TX_STOCK: "legacy",
      VITE_TX_TRANSACTION: "legacy",
      VITE_TX_CATALOG: "legacy",
    };
    server = spawn(
      "npm",
      ["run", "dev", "--", "--host", "127.0.0.1", "--port", String(LEGACY_PORT)],
      { cwd: process.cwd(), shell: true, env, stdio: "ignore" },
    );

    const deadline = Date.now() + 120_000;
    for (;;) {
      try {
        const response = await fetch(legacyUrl);
        if (response.ok) break;
      } catch {
        // 等待 dev server 就绪
      }
      if (Date.now() > deadline) throw new Error("legacy dev server not ready");
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  });

  test.afterAll(async () => {
    server?.kill();
  });

  test("P4 库上 legacy 零售写表被拒绝，且不产生单据", async ({ page }) => {
    await page.goto(`${legacyUrl}/login`);
    await page.locator("#email").fill("e2e-front_desk@example.test");
    await page.locator("#password").fill(E2E_PASSWORD);
    await Promise.all([
      page.waitForURL((url) => !url.pathname.endsWith("/login"), {
        timeout: 30_000,
      }),
      page.locator("button[type=submit]").click(),
    ]);

    const { count: before } = await admin
      .from("sales_orders")
      .select("id", { count: "exact", head: true });

    await page.goto(`${legacyUrl}/sales/create`);
    await page.getByTestId("product-search").fill(`E2E-I-${fixtures.suffix}`);
    await page.getByTestId(`product-E2E-I-${fixtures.suffix}`).click();
    await page.getByTestId("checkout").click();

    await expect(page.locator(".ant-notification")).toContainText(
      /permess|denied|权限|negat|Errore|失败|non consentito/i,
    );

    const { count: after } = await admin
      .from("sales_orders")
      .select("id", { count: "exact", head: true });
    expect(after).toBe(before ?? 0);
  });
});
