import { afterAll, beforeAll, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createAnonClient,
  createFixtures,
  createServiceClient,
  describeIfLocal,
  type TestFixtures,
} from "./helpers/local-supabase";

/**
 * 角色与 RLS 回归（本地 Supabase）。
 *
 * 只断言仓库 SQL 能证明的最小范围:
 *   - 匿名会话不能读客户、不能建维修单;
 *   - 员工（technician）能读写业务表，但不能写基础字典;
 *   - 伙伴只能读报价所需的配件数据，读不到维修单和客户。
 * A09（伙伴机型检索、员工读取范围过宽）与 A10（MFA 未在服务端强制）
 * 需要先确认角色矩阵后再补断言。
 */
describeIfLocal("角色与 RLS", () => {
  let admin: SupabaseClient;
  let fixtures: TestFixtures;
  const createdUserIds: string[] = [];

  const createUserWithRole = async (role: string, suffix: string) => {
    const email = `it-${role}-${suffix}@example.test`;
    const password = `Test-${suffix}-${role}`;

    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `IT ${role}` },
    });

    if (error || !data.user) {
      throw new Error(`创建测试用户失败: ${error?.message ?? "unknown"}`);
    }

    createdUserIds.push(data.user.id);

    // 角色由服务端显式写入，兼容 A01 提案应用前后（提案后自助注册角色为空）。
    const { error: roleError } = await admin
      .from("profiles")
      .update({ role })
      .eq("id", data.user.id);

    if (roleError) {
      throw new Error(`设置测试角色失败: ${roleError.message}`);
    }

    return { id: data.user.id, email, password };
  };

  const signIn = async (email: string, password: string) => {
    const client = createAnonClient();
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(`测试账号登录失败: ${error.message}`);
    return client;
  };

  beforeAll(async () => {
    admin = createServiceClient();
    fixtures = await createFixtures(admin);
  });

  afterAll(async () => {
    if (!admin) return;
    for (const id of createdUserIds) {
      await admin.auth.admin.deleteUser(id).catch(() => undefined);
    }
  });

  it("匿名会话读不到客户，也不能创建维修单", async () => {
    const anon = createAnonClient();

    const { data: customers, error: readError } = await anon
      .from("customers")
      .select("id");

    expect(readError).toBeNull();
    expect(customers).toEqual([]);

    const { error: writeError } = await anon.from("repair_orders").insert({
      customer_id: fixtures.customerId,
      model_id: fixtures.modelId,
    });

    expect(writeError).not.toBeNull();
  });

  it("员工能读写业务表，但不能写基础字典", async () => {
    const staff = await createUserWithRole("technician", fixtures.suffix);
    const client = await signIn(staff.email, staff.password);

    const { error: readError } = await client
      .from("repair_orders")
      .select("id")
      .limit(1);
    expect(readError).toBeNull();

    const { error: brandError } = await client
      .from("brands")
      .insert({ name: `员工越权品牌 ${fixtures.suffix}` });
    expect(brandError).not.toBeNull();
  });

  it("伙伴只能通过伙伴视图读取报价，不能直接读配件表", async () => {
    const partner = await createUserWithRole("partner", fixtures.suffix);
    const client = await signIn(partner.email, partner.password);

    // 4.4：配件表对 partner 关闭（成本/精确库存不下发）
    const { data: components, error: componentError } = await client
      .from("inventory_components")
      .select("id, sku, cost_price, stock_quantity")
      .eq("sku", `IT-P-${fixtures.suffix}`);

    expect(componentError).toBeNull();
    expect(components).toEqual([]);

    // 伙伴视图：只有安全字段，且不含成本/精确库存列
    const { data: view, error: viewError } = await client
      .from("partner_inventory_view")
      .select("*")
      .eq("component_id", fixtures.componentId);

    expect(viewError).toBeNull();
    expect(view).toHaveLength(1);
    expect(Object.keys(view?.[0] ?? {})).not.toContain("cost_price");
    expect(Object.keys(view?.[0] ?? {})).not.toContain("stock_quantity");
    expect(view?.[0]?.in_stock).toBe(true);
    // 种子数据的伙伴价为 18
    expect(Number(view?.[0]?.price)).toBe(18);

    // 机型与品牌可读（报价需要）
    const { data: models, error: modelError } = await client
      .from("models")
      .select("id")
      .eq("id", fixtures.modelId);
    expect(modelError).toBeNull();
    expect(models).toHaveLength(1);

    // 财务/客户/其他员工档案不可见
    const { data: transactions, error: txError } = await client
      .from("transactions")
      .select("id")
      .limit(1);
    expect(txError).toBeNull();
    expect(transactions).toEqual([]);

    const { data: repairs, error: repairError } = await client
      .from("repair_orders")
      .select("id")
      .limit(1);
    expect(repairError).toBeNull();
    expect(repairs).toEqual([]);

    const { data: customers, error: customerError } = await client
      .from("customers")
      .select("id")
      .limit(1);
    expect(customerError).toBeNull();
    expect(customers).toEqual([]);

    const { data: profiles, error: profileError } = await client
      .from("profiles")
      .select("id");
    expect(profileError).toBeNull();
    expect(profiles?.length).toBe(1);

    // 价格列不可直接改（无 UPDATE 权限 → 返回空，不报错）
    const { data: updated, error: writeError } = await client
      .from("inventory_components")
      .update({ partner_repair_price: 1 })
      .eq("id", fixtures.componentId)
      .select("id");

    expect(writeError).toBeNull();
    expect(updated).toEqual([]);
  });
});
