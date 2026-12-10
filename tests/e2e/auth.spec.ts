import { expect, test } from "@playwright/test";
import {
  adminClient,
  login,
  logout,
  seedUsers,
} from "./helpers";

const destinations = {
  admin: "/",
  technician: "/repairs",
  front_desk: "/sales/create",
  partner: "/quote",
} as const;

test.beforeAll(async () => {
  await seedUsers(adminClient());
});

for (const [role, path] of Object.entries(destinations)) {
  test(`登录落点与退出：${role}`, async ({ page }) => {
    await login(page, role as keyof typeof destinations);
    await expect(page).toHaveURL(new RegExp(`${path === "/" ? "/$" : path}`));
    await expect(page.getByTestId("user-menu")).toBeVisible();
    await logout(page);
  });
}

test("深链接刷新与语言切换", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/repairs/create");
  await page.reload();
  await expect(page).toHaveURL(/\/repairs\/create$/);
  await expect(page.locator("body")).toContainText(/客户|Cliente/);

  await page.getByTestId("language-switch").click();
  await page.getByText("简体中文").last().click();
  await expect(page.locator("body")).toContainText(/客户|维修/);
});
