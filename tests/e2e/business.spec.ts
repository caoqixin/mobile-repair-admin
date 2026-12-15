import { expect, test } from "@playwright/test";
import {
  adminClient,
  dbStock,
  login,
  seedFixtures,
  seedUsers,
  selectOption,
  type E2EFixtures,
} from "./helpers";

let admin: ReturnType<typeof adminClient>;
let fixtures: E2EFixtures;

test.beforeAll(async () => {
  admin = adminClient();
  await seedUsers(admin);
  fixtures = await seedFixtures(admin);
});

test("零售多商品结账：服务端金额、库存、流水、收入一致", async ({ page }) => {
  await login(page, "front_desk");
  await page.goto("/sales/create");
  await page.getByTestId("product-search").fill(`E2E-I-${fixtures.suffix}`);
  await page.getByTestId(`product-E2E-I-${fixtures.suffix}`).click();
  await page.getByTestId(`product-E2E-I-${fixtures.suffix}`).click();
  await page.getByTestId("checkout").click();

  await expect(page.locator(".ant-notification")).toContainText(
    /completat|creat|salvat|aggiorn|eliminat|riuscit|success|成功|已/i,
  );

  const { data: order } = await admin
    .from("sales_orders")
    .select("id, total_amount")
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  expect(Number(order?.total_amount)).toBe(20);
  expect(await dbStock(admin, "inventory_items", fixtures.itemId)).toBe(3);

  const { data: ledger } = await admin
    .from("stock_entries")
    .select("source_kind, source_id")
    .eq("source_id", order?.id);
  expect(ledger?.[0]?.source_kind).toBe("sale");

  const { data: income } = await admin
    .from("transactions")
    .select("amount, source_kind")
    .eq("sales_order_id", order?.id);
  expect(income).toHaveLength(1);
  expect(Number(income?.[0]?.amount)).toBe(20);
});

test("网络异常不落库；同键重试只成交一次", async ({ page }) => {
  await login(page, "front_desk");
  await page.goto("/sales/create");
  await page.getByTestId("product-search").fill(`E2E-I-${fixtures.suffix}`);
  await page.getByTestId(`product-E2E-I-${fixtures.suffix}`).click();

  const { count: before } = await admin
    .from("sales_orders")
    .select("id", { count: "exact", head: true });

  await page.route("**/rest/v1/rpc/api_sales_checkout", (route) =>
    route.abort("failed"),
  );
  await page.getByTestId("checkout").click();
  await expect(page.locator(".ant-notification")).toContainText(
    /rete|network|网络|失败|Errore|Operazione fallita/i,
  );

  const { count: afterFail } = await admin
    .from("sales_orders")
    .select("id", { count: "exact", head: true });
  expect(afterFail).toBe(before);

  await page.unroute("**/rest/v1/rpc/api_sales_checkout");
  await page.getByTestId("checkout").click();
  await expect(page.locator(".ant-notification")).toContainText(
    /completat|creat|salvat|aggiorn|eliminat|riuscit|success|成功|已/i,
  );

  const { count: afterRetry } = await admin
    .from("sales_orders")
    .select("id", { count: "exact", head: true });
  expect(afterRetry).toBe((before ?? 0) + 1);
});

test("库存调整：盘盈入库与盘亏（管理员）", async ({ page }) => {
  await login(page, "admin");

  const stockBefore = await dbStock(
    admin,
    "inventory_components",
    fixtures.componentId,
  );

  await page.goto("/supply-chain/entries/create");
  await page.locator("#reference_number").fill("E2E 盘盈");
  await page.locator("#reason").fill("E2E 盘盈");
  await selectOption(page, "#items_0_product_id", `E2E Part ${fixtures.suffix}`);
  await page.locator("#items_0_quantity").fill("2");
  await page.getByTestId("stock-entry-save").click();
  await expect(page.locator(".ant-notification")).toContainText(
    /completat|creat|salvat|aggiorn|eliminat|riuscit|success|成功|已/i,
  );
  expect(await dbStock(admin, "inventory_components", fixtures.componentId)).toBe(
    stockBefore + 2,
  );

  await page.goto("/supply-chain/entries/create");
  await page.locator("#reference_number").fill("E2E 盘亏");
  await page.locator("#reason").fill("E2E 盘亏");
  // 方向选项文案随语言变化（E2E 为 it-IT）：按关键字匹配「出库/Scarico」
  await page.locator("[data-testid=stock-direction]").click({ force: true });
  await page.waitForTimeout(300);
  await page
    .locator(".ant-select-item-option")
    .filter({ hasText: /Scarico|出库/ })
    .first()
    .click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  await selectOption(page, "#items_0_product_id", `E2E Part ${fixtures.suffix}`);
  await page.locator("#items_0_quantity").fill("1");
  await page.getByTestId("stock-entry-save").click();
  await expect(page.locator(".ant-notification")).toContainText(
    /completat|creat|salvat|aggiorn|eliminat|riuscit|success|成功|已/i,
  );
  expect(await dbStock(admin, "inventory_components", fixtures.componentId)).toBe(
    stockBefore + 1,
  );
});

test("维修建单（备注/手工总价/配件）→完成→交付", async ({ page }) => {
  page.on("response", async (res) => {
    if (res.url().includes("/rpc/")) console.log("RPC", res.status(), await res.text().catch(() => ""));
  });
  await login(page, "technician");
  await page.goto("/repairs/create");

  await selectOption(page, "#customer_id", `E2E Customer ${fixtures.suffix}`);
  await page.getByTestId("repair-next").click();
  await selectOption(page, "#model_id", `E2E Model ${fixtures.suffix}`);
  await selectOption(page, "#problem_description", `E2E Fault ${fixtures.suffix}`);
  await page.locator("#additional_notes").fill("E2E 备注：保留贴膜");
  await page.getByTestId("repair-next").click();
  const addPart = page.getByRole("button", { name: /Aggiungi Ricambio/i });
  await expect(addPart).toBeVisible();
  await addPart.click();
  await expect(page.locator("#parts_0_component_id")).toBeVisible();
  await selectOption(
    page,
    "#parts_0_component_id",
    `E2E-P-${fixtures.suffix}`,
  );
  await page.locator("#parts_0_quantity").fill("2");
  await page.locator("#parts_0_unit_price").fill("20");
  await page.locator("#total_price").fill("500");
  await page.locator("#deposit").fill("100");
  await page.getByTestId("repair-next").click();
  await page.getByTestId("repair-submit").click();

  await expect(page).toHaveURL(/\/repairs$/);

  const { data: order } = await admin
    .from("repair_orders")
    .select("id, readable_id, additional_notes, total_price, parts_subtotal, version")
    .eq("customer_id", fixtures.customerId)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  expect(order?.additional_notes).toBe("E2E 备注：保留贴膜");
  expect(Number(order?.total_price)).toBe(500);
  expect(Number(order?.parts_subtotal)).toBe(40);

  const stockBefore = await dbStock(
    admin,
    "inventory_components",
    fixtures.componentId,
  );
  await page.goto(`/repairs/edit/${order?.id}`);
  await page.getByTestId("repair-edit-ready").waitFor({ state: "attached" });
  await selectOption(page, "[data-testid=repair-status]", "Completato");
  await page.getByTestId("repair-save").click();
  await expect(page).toHaveURL(/\/repairs$/);

  const { data: completed } = await admin
    .from("repair_orders")
    .select("status")
    .eq("id", order?.id)
    .single();
  expect(completed?.status).toBe("completed");
  expect(await dbStock(admin, "inventory_components", fixtures.componentId)).toBe(
    stockBefore - 2,
  );

  await page.goto(`/repairs/edit/${order?.id}`);

  await page.getByTestId("repair-edit-ready").waitFor({ state: "attached" });
  await selectOption(page, "[data-testid=repair-status]", "Consegnato");
  await page.getByTestId("repair-save").click();
  await expect(page).toHaveURL(/\/repairs$/);

  const { data: warranty } = await admin
    .from("warranties")
    .select("id")
    .eq("repair_order_id", order?.id);
  expect(warranty).toHaveLength(1);

  const { data: income } = await admin
    .from("transactions")
    .select("amount")
    .eq("repair_order_id", order?.id);
  expect(income).toHaveLength(1);
  expect(Number(income?.[0]?.amount)).toBe(500);
});

test("手工收支写入财务流水", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/finance/transactions/create");
  await page.locator("#amount").fill("15");
  await page.locator("#category").click();
  await page.keyboard.type("E2E");
  await page.keyboard.press("Enter");
  await page.getByTestId("transaction-save").click();
  await expect(page.locator(".ant-notification")).toContainText(
    /completat|creat|salvat|aggiorn|eliminat|riuscit|success|成功|已/i,
  );

  const { data } = await admin
    .from("transactions")
    .select("amount, source_kind")
    .eq("source_kind", "manual")
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  expect(Number(data?.amount)).toBe(15);
});
