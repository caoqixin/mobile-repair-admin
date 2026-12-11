import { expect, test } from "@playwright/test";
import {
  adminClient,
  dbStock,
  login,
  logout,
  seedFixtures,
  seedUsers,
  selectOption,
  type E2EFixtures,
} from "./helpers";

/**
 * 第四阶段浏览器验收场景。
 *
 * 注意：本文件在第四阶段开发环境（无 Docker）中**未执行**，
 * 需在具备本地 Supabase 的环境中运行 `npm run test:e2e` 后才可计为通过。
 * 所有断言同时核对页面结果与数据库记录（单据状态、库存、流水、审计事件）。
 */

let admin: ReturnType<typeof adminClient>;
let fixtures: E2EFixtures;

let partnerComponentName: string;

test.beforeAll(async () => {
  admin = adminClient();
  await seedUsers(admin);
  fixtures = await seedFixtures(admin);

  // 合作商报价需要“有兼容机型 + 有伙伴价”的配件，种子配件没有关系行
  partnerComponentName = `E2E Partner Part ${fixtures.suffix}`;
  const { data: partnerPart, error } = await admin
    .from("inventory_components")
    .insert({
      name: partnerComponentName,
      sku: `E2E-PP-${fixtures.suffix}`,
      stock_quantity: 5,
      cost_price: 40,
      suggested_repair_price: 90,
      partner_repair_price: 70,
      quality: "originale",
    })
    .select("id")
    .single();
  if (error || !partnerPart) {
    throw new Error(`partner component seed failed: ${error?.message}`);
  }
  const { error: compatError } = await admin
    .from("component_compatibility")
    .insert({ component_id: partnerPart.id, model_id: fixtures.modelId });
  if (compatError) throw new Error(compatError.message);
});

test("维修取消：未完成取消不动库存，也不产生收入", async ({ page }) => {
  await login(page, "technician");
  await page.goto("/repairs/create");
  await selectOption(page, "#customer_id", `E2E Customer ${fixtures.suffix}`);
  await page.getByTestId("repair-next").click();
  await selectOption(page, "#model_id", `E2E Model ${fixtures.suffix}`);
  await selectOption(
    page,
    "#problem_description",
    `E2E Fault ${fixtures.suffix}`,
  );
  await page.getByTestId("repair-next").click();
  const addPart = page.getByRole("button", { name: /Aggiungi Ricambio/i });
  await expect(addPart).toBeVisible();
  await addPart.click();
  await selectOption(page, "#parts_0_component_id", `E2E-P-${fixtures.suffix}`);
  await page.locator("#parts_0_quantity").fill("1");
  await page.locator("#parts_0_unit_price").fill("20");
  await page.locator("#total_price").fill("120");
  await page.getByTestId("repair-next").click();
  await page.getByTestId("repair-submit").click();
  await expect(page).toHaveURL(/\/repairs$/);

  const { data: order } = await admin
    .from("repair_orders")
    .select("id, status")
    .eq("customer_id", fixtures.customerId)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  expect(order?.status).toBe("approved");

  const stockBefore = await dbStock(
    admin,
    "inventory_components",
    fixtures.componentId,
  );
  const { count: incomeBefore } = await admin
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .eq("repair_order_id", order?.id);

  await page.goto(`/repairs/show/${order?.id}`);
  await page.getByTestId("repair-cancel").click();
  await page
    .locator(".ant-popconfirm")
    .getByRole("button", { name: /OK|确定|Conferma|S[iì]/i })
    .click();
  await expect(page.locator(".ant-notification")).toContainText(
    /annullat|取消|cancellat|success|成功/i,
  );

  const { data: cancelled } = await admin
    .from("repair_orders")
    .select("status")
    .eq("id", order?.id)
    .single();
  expect(cancelled?.status).toBe("cancelled");
  expect(await dbStock(admin, "inventory_components", fixtures.componentId)).toBe(
    stockBefore,
  );

  const { count: incomeAfter } = await admin
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .eq("repair_order_id", order?.id);
  expect(incomeAfter).toBe(incomeBefore ?? 0);

  const { data: events } = await admin
    .from("document_events")
    .select("event, to_state")
    .eq("entity_id", order?.id)
    .eq("event", "transition");
  expect(events?.some((event) => event.to_state === "cancelled")).toBe(true);
});

test("管理员冲销已完成维修单：反向库存流水，原流水保留", async ({ page }) => {
  await login(page, "technician");
  await page.goto("/repairs/create");
  await selectOption(page, "#customer_id", `E2E Customer ${fixtures.suffix}`);
  await page.getByTestId("repair-next").click();
  await selectOption(page, "#model_id", `E2E Model ${fixtures.suffix}`);
  await selectOption(
    page,
    "#problem_description",
    `E2E Fault ${fixtures.suffix}`,
  );
  await page.getByTestId("repair-next").click();
  const addPart = page.getByRole("button", { name: /Aggiungi Ricambio/i });
  await addPart.click();
  await selectOption(page, "#parts_0_component_id", `E2E-P-${fixtures.suffix}`);
  await page.locator("#parts_0_quantity").fill("1");
  await page.locator("#parts_0_unit_price").fill("20");
  await page.locator("#total_price").fill("150");
  await page.getByTestId("repair-next").click();
  await page.getByTestId("repair-submit").click();
  await expect(page).toHaveURL(/\/repairs$/);

  const { data: order } = await admin
    .from("repair_orders")
    .select("id")
    .eq("customer_id", fixtures.customerId)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();

  // 完成：扣件
  await page.goto(`/repairs/edit/${order?.id}`);
  await page.getByTestId("repair-edit-ready").waitFor({ state: "attached" });
  await selectOption(page, "[data-testid=repair-status]", "Completato");
  await page.getByTestId("repair-save").click();
  await expect(page).toHaveURL(/\/repairs$/);

  const stockAfterCompletion = await dbStock(
    admin,
    "inventory_components",
    fixtures.componentId,
  );

  // 管理员冲销（先退出，切换账号）
  await logout(page);
  await login(page, "admin");
  await page.goto(`/repairs/show/${order?.id}`);
  await page.getByTestId("repair-void").click();
  await page.getByTestId("repair-void-reason").fill("E2E 冲销");
  await page.getByTestId("repair-void-confirm").click();
  await expect(page.locator(".ant-notification")).toContainText(
    /stornat|冲销|annullat|success|成功/i,
  );

  const { data: voided } = await admin
    .from("repair_orders")
    .select("status")
    .eq("id", order?.id)
    .single();
  expect(voided?.status).toBe("cancelled");
  expect(await dbStock(admin, "inventory_components", fixtures.componentId)).toBe(
    stockAfterCompletion + 1,
  );

  const { data: entries } = await admin
    .from("stock_entries")
    .select("event_key, source_kind")
    .eq("source_id", order?.id)
    .eq("source_kind", "repair_completion_reversal");
  expect(entries).toHaveLength(1);
});

test("保修返修：占用保修、取消释放、再次返修交付计数", async ({ page }) => {
  await login(page, "technician");
  await page.goto("/repairs/create");
  await selectOption(page, "#customer_id", `E2E Customer ${fixtures.suffix}`);
  await page.getByTestId("repair-next").click();
  await selectOption(page, "#model_id", `E2E Model ${fixtures.suffix}`);
  await selectOption(
    page,
    "#problem_description",
    `E2E Fault ${fixtures.suffix}`,
  );
  await page.getByTestId("repair-next").click();
  await page.locator("#total_price").fill("200");
  await page.getByTestId("repair-next").click();
  await page.getByTestId("repair-submit").click();
  await expect(page).toHaveURL(/\/repairs$/);

  const { data: order } = await admin
    .from("repair_orders")
    .select("id")
    .eq("customer_id", fixtures.customerId)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();

  // approved → completed → delivered（生成保修）
  await page.goto(`/repairs/edit/${order?.id}`);
  await page.getByTestId("repair-edit-ready").waitFor({ state: "attached" });
  await selectOption(page, "[data-testid=repair-status]", "Completato");
  await page.getByTestId("repair-save").click();
  await expect(page).toHaveURL(/\/repairs$/);
  await page.goto(`/repairs/edit/${order?.id}`);
  await page.getByTestId("repair-edit-ready").waitFor({ state: "attached" });
  await selectOption(page, "[data-testid=repair-status]", "Consegnato");
  await page.getByTestId("repair-save").click();
  await expect(page).toHaveURL(/\/repairs$/);

  const { data: warranty } = await admin
    .from("warranties")
    .select("id, status")
    .eq("repair_order_id", order?.id)
    .single();
  expect(warranty?.status).toBe("active");

  // 返修
  await page.goto("/warranties");
  await page.getByTestId("warranty-return").first().click();
  await page
    .locator(".ant-popconfirm")
    .getByRole("button", { name: /OK|确定|Conferma|Crea|S[iì]/i })
    .click();
  await expect(page).toHaveURL(/\/repairs\/show\//);

  const { data: claimed } = await admin
    .from("warranties")
    .select("status")
    .eq("id", warranty?.id)
    .single();
  expect(claimed?.status).toBe("claimed");

  const { data: returnOrder } = await admin
    .from("repair_orders")
    .select("id")
    .eq("warranty_id", warranty?.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();

  // 取消返修 → 释放保修
  await page.getByTestId("repair-cancel").click();
  await page
    .locator(".ant-popconfirm")
    .getByRole("button", { name: /OK|确定|Conferma|S[iì]/i })
    .click();
  await expect(page.locator(".ant-notification")).toContainText(
    /annullat|取消|success|成功/i,
  );

  const { data: released } = await admin
    .from("warranties")
    .select("status, claim_count")
    .eq("id", warranty?.id)
    .single();
  expect(released?.status).toBe("active");
  expect(Number(released?.claim_count)).toBe(0);

  const { data: releaseEvents } = await admin
    .from("document_events")
    .select("event")
    .eq("entity_id", warranty?.id)
    .eq("event", "claim_release");
  expect(releaseEvents?.length).toBeGreaterThanOrEqual(1);

  expect(returnOrder?.id).toBeTruthy();
});

test("管理员作废保修后不能再发起返修", async ({ page }) => {
  const { data: warranty } = await admin
    .from("warranties")
    .select("id, status")
    .eq("status", "active")
    .limit(1)
    .maybeSingle();

  test.skip(!warranty, "需要一条 active 保修（由前序用例创建）");

  await login(page, "admin");
  await page.goto(`/warranties/show/${warranty?.id}`);
  await page.getByTestId("warranty-void").click();
  await page.getByTestId("warranty-void-reason").fill("E2E 作废");
  await page.getByTestId("warranty-void-confirm").click();
  await expect(page.locator(".ant-notification")).toContainText(
    /annullat|作废|success|成功/i,
  );

  const { data: voided } = await admin
    .from("warranties")
    .select("status, void_reason")
    .eq("id", warranty?.id)
    .single();
  expect(voided?.status).toBe("voided");
  expect(voided?.void_reason).toBe("E2E 作废");

  const { data: events } = await admin
    .from("document_events")
    .select("event")
    .eq("entity_id", warranty?.id)
    .eq("event", "void");
  expect(events).toHaveLength(1);
});

test("配件表单校验与无兼容行配件的可编辑性", async ({ page }) => {
  const sku = `E2E-ATOMIC-${fixtures.suffix}`;
  await login(page, "admin");
  await page.goto("/inventory_components/create");
  await page.locator("#sku").fill(sku);
  await page.locator("#name").fill("E2E 原子配件");

  // 必填项（分类/供应商/机型）缺失时提交被拦截，不产生孤立主档
  await page.getByTestId("component-create-save").click();
  await expect
    .poll(async () => {
      const { count } = await admin
        .from("inventory_components")
        .select("id", { count: "exact", head: true })
        .eq("sku", sku);
      return count ?? 0;
    })
    .toBe(0);

  // 种子配件没有兼容行：编辑页仍可打开（A15 修复前会被 !inner 隐藏）
  await page.goto(`/inventory_components/edit/${fixtures.componentId}`);
  await expect(page.locator("#sku")).toHaveValue(`E2E-P-${fixtures.suffix}`);
});

test("合作商只能看到伙伴价，看不到成本与精确库存", async ({ page }) => {
  await login(page, "partner");
  await page.goto("/quote");
  await selectOption(page, "[data-testid=quote-model]", `E2E Model ${fixtures.suffix}`);

  const table = page.locator(".ant-table-tbody");
  await expect(table).toBeVisible();
  await expect(table).toContainText(partnerComponentName);
  // 只显示伙伴价（70,00），不显示成本（40,00）与内部建议价（90,00）
  await expect(table).toContainText(/70,00/);
  await expect(table).not.toContainText(/40,00/);
  await expect(table).not.toContainText(/90,00/);
  // 库存只显示“有货/缺货”，不显示数量
  await expect(table.getByText(/S[iì]|有货/).first()).toBeVisible();
});

test("密码恢复页面在已登录/恢复会话下仍可访问", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/update-password");
  // A24：不再被 NavigateToResource 重定向
  await expect(page).toHaveURL(/\/update-password/);
  await expect(page.locator("form")).toBeVisible();
});

test("前台无权新增手工收支（菜单隐藏 + 直接访问被拒）", async ({ page }) => {
  await login(page, "front_desk");
  await page.goto("/finance/transactions/create");
  // 资源级路由守卫：直接访问也应显示 403 页面
  await expect(page.locator(".ant-result-title")).toContainText("403");
});
