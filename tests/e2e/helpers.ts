import { expect, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const env = {
  url: process.env.TEST_SUPABASE_URL ?? "",
  anonKey: process.env.TEST_SUPABASE_ANON_KEY ?? "",
  serviceRoleKey: process.env.TEST_SUPABASE_SERVICE_ROLE_KEY ?? "",
};
if (!env.url || !env.anonKey || !env.serviceRoleKey) {
  throw new Error("E2E 需要 TEST_SUPABASE_URL / ANON_KEY / SERVICE_ROLE_KEY");
}
if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?/.test(env.url)) {
  throw new Error("E2E 只允许连接本机 Supabase");
}

const createServiceClient = (): SupabaseClient =>
  createClient(env.url, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

const createAnonClient = (): SupabaseClient =>
  createClient(env.url, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

export type E2ERole = "admin" | "technician" | "front_desk" | "partner";

export interface E2EFixtures {
  suffix: string;
  customerId: string;
  modelId: number;
  componentId: string;
  itemId: string;
}

export const E2E_PASSWORD = "E2e-Password-2026";

const emailFor = (role: E2ERole) => `e2e-${role}@example.test`;

export const adminClient = (): SupabaseClient => createServiceClient();

export const seedUsers = async (admin: SupabaseClient): Promise<void> => {
  const { data: list } = await admin.auth.admin.listUsers({ perPage: 200 } as never);
  for (const role of [
    "admin",
    "technician",
    "front_desk",
    "partner",
  ] as E2ERole[]) {
    const email = emailFor(role);
    const existing = list?.users.find((user) => user.email === email);
    if (existing) {
      await admin.auth.admin.updateUserById(existing.id, {
        password: E2E_PASSWORD,
        email_confirm: true,
      });
      await admin.from("profiles").update({ role }).eq("id", existing.id);
      continue;
    }
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: E2E_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: `E2E ${role}` },
    });
    if (error || !data.user) {
      const { data: retryList } = await admin.auth.admin.listUsers({
        perPage: 200,
      } as never);
      const retryUser = retryList?.users.find((user) => user.email === email);
      if (!retryUser) {
        throw new Error(`${role}: ${error?.message ?? "create user failed"}`);
      }
      await admin.auth.admin.updateUserById(retryUser.id, {
        password: E2E_PASSWORD,
        email_confirm: true,
      });
      await admin.from("profiles").update({ role }).eq("id", retryUser.id);
      continue;
    }
    await admin.from("profiles").update({ role }).eq("id", data.user.id);
  }
};

export const seedFixtures = async (
  admin: SupabaseClient,
): Promise<E2EFixtures> => {
  const suffix = `e2e-${Date.now()}`;
  const { data: customer } = await admin
    .from("customers")
    .insert({ full_name: `E2E Customer ${suffix}`, phone: `+39${Date.now()}` })
    .select("id")
    .single();
  const { data: brand } = await admin
    .from("brands")
    .insert({ name: `E2E Brand ${suffix}` })
    .select("id")
    .single();
  const { data: model } = await admin
    .from("models")
    .insert({ brand_id: brand?.id, name: `E2E Model ${suffix}` })
    .select("id")
    .single();
  const { data: component } = await admin
    .from("inventory_components")
    .insert({
      name: `E2E Part ${suffix}`,
      sku: `E2E-P-${suffix}`,
      stock_quantity: 10,
      cost_price: 5,
      suggested_repair_price: 20,
    })
    .select("id")
    .single();
  await admin
    .from("faults")
    .insert({ name: `E2E Fault ${suffix}` })
    .then(() => undefined);

  const { data: item } = await admin
    .from("inventory_items")
    .insert({
      name: `E2E Item ${suffix}`,
      sku: `E2E-I-${suffix}`,
      stock_quantity: 5,
      cost_price: 2,
      retail_price: 10,
    })
    .select("id")
    .single();

  if (!customer || !model || !component || !item) {
    throw new Error("seed fixtures failed");
  }

  return {
    suffix,
    customerId: customer.id as string,
    modelId: model.id as number,
    componentId: component.id as string,
    itemId: item.id as string,
  };
};

export const login = async (page: Page, role: E2ERole): Promise<void> => {
  await page.goto("/login");
  await page.locator("#email").fill(emailFor(role));
  await page.locator("#password").fill(E2E_PASSWORD);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.endsWith("/login"), {
      timeout: 30_000,
    }),
    page.locator("button[type=submit]").click(),
  ]);
  await expect(page.getByTestId("user-menu")).toBeVisible();
};

/**
 * 关掉右上角通知。
 *
 * AntD 通知默认 4 秒消失，但 CI 慢机器上可能还在，正好盖住顶栏的用户菜单，
 * 导致点击被拦截（历史上造成过 E2E 偶发超时）。
 */
export const dismissNotifications = async (page: Page): Promise<void> => {
  await page
    .locator(".ant-notification-notice-close")
    .evaluateAll((els) => {
      for (const el of els) (el as HTMLElement).click();
    })
    .catch(() => undefined);
  await page.waitForTimeout(150);
};

export const logout = async (page: Page): Promise<void> => {
  await dismissNotifications(page);
  await page.getByTestId("user-menu").click();
  await page
    .locator(".ant-dropdown-menu")
    .getByText(/Logout|Esci|退出/)
    .click();
  await expect(page).toHaveURL(/\/login/);
};

/** 选择 AntD Select：点击后输入文本，选择匹配的选项。 */
export const selectOption = async (
  page: Page,
  selector: string,
  text: string,
): Promise<void> => {
  const select = page.locator(selector);
  // AntD 已选中的内容会覆盖输入框，用 force 打开下拉
  await select.click({ force: true });
  await page.keyboard.type(text, { delay: 20 });
  await page.waitForTimeout(600);

  // 服务端搜索（如配件按名称/SKU）是异步的：轮询等待匹配项出现，最多 6 秒。
  // CI 慢机器上固定 1.5 秒可能还没返回，会导致误点第一条无关选项。
  const matched = page.locator(".ant-select-item-option").filter({ hasText: text });
  const deadline = Date.now() + 6000;
  while ((await matched.count()) === 0 && Date.now() < deadline) {
    await page.waitForTimeout(250);
  }
  if ((await matched.count()) > 0) {
    await matched.first().click();
    await page.keyboard.press("Escape");
    return;
  }
  // 单选 Select 的键盘输入可能已自动选中并关闭下拉，此时无需再点
  const fallback = page.locator(".ant-select-item-option").first();
  if ((await fallback.count()) > 0) {
    await fallback.click({ timeout: 5_000 }).catch(() => undefined);
  }
  // 下拉若仍展开会盖住下方操作条（“下一步/保存”），统一收起
  await page.keyboard.press("Escape");
};

export const dbStock = async (
  admin: SupabaseClient,
  table: "inventory_components" | "inventory_items",
  id: string,
): Promise<number> => {
  const { data } = await admin
    .from(table)
    .select("stock_quantity")
    .eq("id", id)
    .single();
  return (data as { stock_quantity: number }).stock_quantity;
};

export const closeClients = (): void => {
  // supabase-js clients are stateless for our usage; kept for symmetry.
};

export { createAnonClient };
export const localEnv = env;
