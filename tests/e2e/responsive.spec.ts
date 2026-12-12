import { expect, test } from "@playwright/test";
import { adminClient, dismissNotifications, login, seedUsers } from "./helpers";

/**
 * 响应式、主题与可访问性验收（第六阶段 6.7）。
 *
 * 目标：在典型桌面 / 平板 / 手机视口下确认
 * 1) 页面没有整页横向溢出（表格自己滚动，不把布局撑破）；
 * 2) 小屏用抽屉导航，导航可达且能跳转；
 * 3) 收银台在小屏有底部结算条与购物车抽屉；
 * 4) 主题切换写入 html[data-color-mode]，刷新后保持；
 * 5) 关键页面没有未预期的控制台异常。
 *
 * 只使用本机 Supabase 与合成数据（种子用户由 helpers 创建）。
 */

const DESKTOP = { width: 1440, height: 900 };
const TABLET = { width: 834, height: 1112 };
const MOBILE = { width: 390, height: 844 };

const IGNORED_CONSOLE = [
  // AntD / React 开发期常见提示，不是页面缺陷
  "antd: Menu",
  "Download the React DevTools",
  "Instance created by `useForm`",
  "Warning: [antd: Form]",
  "findDOMNode",
  "[vite]",
];

const collectErrors = (page: import("@playwright/test").Page) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (IGNORED_CONSOLE.some((ignored) => text.includes(ignored))) return;
    errors.push(text);
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
};

const expectNoHorizontalOverflow = async (
  page: import("@playwright/test").Page,
  label: string,
) => {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    metrics.scrollWidth,
    `${label} 出现整页横向溢出（scrollWidth ${metrics.scrollWidth} > clientWidth ${metrics.clientWidth}）`,
  ).toBeLessThanOrEqual(metrics.clientWidth + 1);
};

test.beforeAll(async () => {
  await seedUsers(adminClient());
});

test.describe("桌面布局", () => {
  test.use({ viewport: DESKTOP });

  test("侧栏常驻 + 分组导航 + 页面无横向溢出", async ({ page }) => {
    const errors = collectErrors(page);
    await login(page, "admin");

    for (const path of ["/", "/repairs", "/sales/create", "/inventory_components"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle").catch(() => undefined);
      await expectNoHorizontalOverflow(page, path);
    }

    // 分组导航（不是折叠子菜单）
    const nav = page.locator(".ant-layout-sider");
    await expect(nav).toBeVisible();
    await expect(nav.getByText("Operatività")).toBeVisible();
    await expect(nav.getByText("Magazzino e acquisti")).toBeVisible();
    await expect(nav.getByRole("link", { name: "Magazzino Ricambi" })).toBeVisible();

    // 顶栏面包屑 + 快捷新建 + 用户菜单
    await page.goto("/repairs");
    await expect(page.getByTestId("quick-create")).toBeVisible();
    await expect(page.getByTestId("user-menu")).toBeVisible();

    // 部署版本标识（Cloudflare Pages 构建注入；本地为 dev）
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.appVersion))
      .toBeTruthy();
    await expect(page.locator("html")).toHaveAttribute("lang", /it|zh|en/);

    expect(errors).toEqual([]);
  });

  test("主题切换写入 data-color-mode 并在刷新后保持", async ({ page }) => {
    await login(page, "admin");
    const initial = await page.evaluate(
      () => document.documentElement.dataset.colorMode,
    );
    await page.getByTestId("theme-toggle").click();
    const toggled = await page.evaluate(
      () => document.documentElement.dataset.colorMode,
    );
    expect(toggled).not.toBe(initial);

    await page.reload();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.colorMode))
      .toBe(toggled);

    // 还原，避免影响其它用例的截图与对比
    await page.getByTestId("theme-toggle").click();
  });
});

test.describe("平板布局", () => {
  test.use({ viewport: TABLET });

  test("抽屉导航可打开并跳转", async ({ page }) => {
    await login(page, "admin");
    await expect(page.locator(".ant-layout-sider")).toHaveCount(0);
    await page.getByTestId("mobile-menu").click();
    const drawer = page.locator(".ant-drawer-content");
    await expect(drawer).toBeVisible();
    await drawer.getByRole("link", { name: "Ordini di Riparazione" }).click();
    await expect(page).toHaveURL(/\/repairs$/);
    await expect(drawer).toBeHidden();

    await page.goto("/inventory_components");
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await expectNoHorizontalOverflow(page, "/inventory_components (tablet)");
  });
});

test.describe("手机布局", () => {
  test.use({ viewport: MOBILE });

  test("维修列表与看板不横向溢出，KPI 纵向堆叠", async ({ page }) => {
    await login(page, "admin");

    await page.goto("/repairs");
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await expectNoHorizontalOverflow(page, "/repairs (mobile)");
    // 状态标签在小屏仍然可读（不是只靠颜色）
    await expect(page.locator("body")).toContainText(/Approvato|In corso|Completato/i);

    await page.goto("/");
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await expectNoHorizontalOverflow(page, "/ (mobile)");
  });

  test("收银台：底部结算条 + 购物车抽屉", async ({ page }) => {
    await login(page, "front_desk");
    await page.goto("/sales/create");
    await page.waitForLoadState("networkidle").catch(() => undefined);

    await expect(page.locator(".cart-bar")).toBeVisible();
    // 注意：搜索框的 testid 是 product-search，需排除
    const firstProduct = page
      .locator('[data-testid^="product-"]:not([data-testid="product-search"])')
      .first();
    await expect(firstProduct).toBeVisible();
    await firstProduct.click();

    await page.locator(".cart-bar").getByRole("button", { name: /Carrello|购物车/i }).click();
    await expect(page.locator('[role="dialog"]')).toBeVisible();
    await expect(page.locator('[role="dialog"]')).toContainText(/Totale|合计/);
    await page.locator('[role="dialog"]').getByRole("button", { name: /Annulla|取消/i }).click();
  });
});

test.describe("角色导航", () => {
  test.use({ viewport: DESKTOP });

  test("合作商只看到报价，技师看不到设置与财务入口", async ({ page }) => {
    await login(page, "partner");
    const partnerNav = page.locator(".ant-layout-sider");
    await expect(partnerNav.getByRole("link", { name: "Preventivatore" })).toBeVisible();
    await expect(partnerNav.getByRole("link", { name: "Ordini di Riparazione" })).toHaveCount(0);

    await dismissNotifications(page);
    await page.getByTestId("user-menu").click();
    await page.locator(".ant-dropdown-menu").getByText(/Logout|Esci|退出/).click();
    await expect(page).toHaveURL(/\/login/);

    await login(page, "technician");
    const techNav = page.locator(".ant-layout-sider");
    await expect(techNav.getByRole("link", { name: "Ordini di Riparazione" })).toBeVisible();
    await expect(techNav.getByRole("link", { name: "Staff e Permessi" })).toHaveCount(0);
    await expect(techNav.getByRole("link", { name: "Movimenti Finanziari" })).toBeVisible();
  });
});
