import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createAnonClient,
  createFixtures,
  createServiceClient,
  describeIfLocal,
  readStock,
  type TestFixtures,
} from "./helpers/local-supabase";

/**
 * 通过 supabase-js 调用受控 RPC（PostgREST + GoTrue + RLS + 函数权限）。
 * 验证 Service 层依赖的契约：幂等、核价、状态机、库存与权限。
 */
describeIfLocal("RPC 事务流程", () => {
  let admin: SupabaseClient;
  let staff: SupabaseClient;
  let fixtures: TestFixtures;
  let staffId: string;

  beforeAll(async () => {
    admin = createServiceClient();
    fixtures = await createFixtures(admin);

    const email = `rpc-staff-${fixtures.suffix}@example.test`;
    const password = `Test-${fixtures.suffix}-rpc`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: "RPC Staff" },
    });
    if (error || !data.user) throw new Error(error?.message ?? "create user");
    staffId = data.user.id;

    const { error: roleError } = await admin
      .from("profiles")
      .update({ role: "technician" })
      .eq("id", staffId);
    if (roleError) throw new Error(roleError.message);

    staff = createAnonClient();
    const { error: signInError } = await staff.auth.signInWithPassword({
      email,
      password,
    });
    if (signInError) throw new Error(signInError.message);
  });

  afterAll(async () => {
    if (admin && staffId) await admin.auth.admin.deleteUser(staffId);
  });

  it("零售结账：服务端核价、幂等、库存只扣一次", async () => {
    const key = randomUUID();
    const stockBefore = await readStock(admin, "inventory_items", fixtures.itemId);

    const first = await staff.rpc("api_sales_checkout", {
      p_request_key: key,
      p_payment_method: "cash",
      p_lines: [{ item_id: fixtures.itemId, quantity: 2 }],
    });
    expect(first.error).toBeNull();
    expect(first.data.document.total_amount).toBe(12);

    const replay = await staff.rpc("api_sales_checkout", {
      p_request_key: key,
      p_payment_method: "cash",
      p_lines: [{ item_id: fixtures.itemId, quantity: 2 }],
    });
    expect(replay.error).toBeNull();
    expect(replay.data.document.id).toBe(first.data.document.id);

    expect(await readStock(admin, "inventory_items", fixtures.itemId)).toBe(
      stockBefore - 2,
    );

    const { data: storedOrders } = await admin
      .from("sales_orders")
      .select("id")
      .eq("id", first.data.document.id);
    expect(storedOrders).toHaveLength(1);
  });

  it("同键不同内容被拒绝", async () => {
    const key = randomUUID();
    await staff.rpc("api_sales_checkout", {
      p_request_key: key,
      p_payment_method: "cash",
      p_lines: [{ item_id: fixtures.itemId, quantity: 1 }],
    });
    const { error } = await staff.rpc("api_sales_checkout", {
      p_request_key: key,
      p_payment_method: "card",
      p_lines: [{ item_id: fixtures.itemId, quantity: 1 }],
    });
    expect(error?.code).toBe("BS009");
  });

  it("维修：创建、改件并完成、交付只执行一次", async () => {
    const created = await staff.rpc("api_repair_create", {
      p_request_key: randomUUID(),
      p_header: {
        customer_id: fixtures.customerId,
        model_id: fixtures.modelId,
        problem_description: "屏幕",
        total_price: 300,
        deposit: 50,
      },
      p_parts: [
        {
          component_id: fixtures.componentId,
          quantity: 1,
          unit_price: 20,
        },
      ],
    });
    expect(created.error).toBeNull();
    const orderId = created.data.document.id as string;

    const stockBefore = await readStock(
      admin,
      "inventory_components",
      fixtures.componentId,
    );

    const completed = await staff.rpc("api_repair_save", {
      p_request_key: randomUUID(),
      p_id: orderId,
      p_expected_version: 0,
      p_header: { total_price: 300, deposit: 50 },
      p_parts: [
        { component_id: fixtures.componentId, quantity: 3, unit_price: 20 },
      ],
      p_to_status: "completed",
    });
    expect(completed.error).toBeNull();
    expect(completed.data.document.status).toBe("completed");

    expect(
      await readStock(admin, "inventory_components", fixtures.componentId),
    ).toBe(stockBefore - 3);

    const deliverKey = randomUUID();
    const delivered = await staff.rpc("api_repair_transition", {
      p_request_key: deliverKey,
      p_id: orderId,
      p_expected_version: 1,
      p_to_status: "delivered",
    });
    expect(delivered.error).toBeNull();

    const replay = await staff.rpc("api_repair_transition", {
      p_request_key: deliverKey,
      p_id: orderId,
      p_expected_version: 1,
      p_to_status: "delivered",
    });
    expect(replay.error).toBeNull();

    const { data: incomes } = await admin
      .from("transactions")
      .select("amount")
      .eq("repair_order_id", orderId);
    expect(incomes).toHaveLength(1);
    expect(Number(incomes?.[0]?.amount)).toBe(300);

    const { data: warranty } = await admin
      .from("warranties")
      .select("id")
      .eq("repair_order_id", orderId)
      .single();
    expect(warranty?.id).toBeTruthy();
  });

  it("采购：草稿保存、下单、收货幂等", async () => {
    const draft = await staff.rpc("api_purchase_save", {
      p_request_key: randomUUID(),
      p_id: null,
      p_expected_version: 0,
      p_header: { status: "draft", supplier_id: null },
      p_lines: [
        {
          component_id: fixtures.componentId,
          quantity: 2,
          unit_cost: 5,
          product_name: "RPC Part",
        },
      ],
    });
    expect(draft.error).toBeNull();
    const poId = draft.data.document.id as string;

    const ordered = await staff.rpc("api_purchase_order", {
      p_request_key: randomUUID(),
      p_id: poId,
      p_expected_version: 1,
    });
    expect(ordered.error).toBeNull();

    const stockBefore = await readStock(
      admin,
      "inventory_components",
      fixtures.componentId,
    );
    const receiveKey = randomUUID();
    const received = await staff.rpc("api_purchase_receive", {
      p_request_key: receiveKey,
      p_id: poId,
      p_expected_version: 2,
    });
    expect(received.error).toBeNull();

    await staff.rpc("api_purchase_receive", {
      p_request_key: receiveKey,
      p_id: poId,
      p_expected_version: 2,
    });
    expect(
      await readStock(admin, "inventory_components", fixtures.componentId),
    ).toBe(stockBefore + 2);
  });

  it("库存调整：员工可盘盈、不能盘亏；未登录不能调用", async () => {
    const key = randomUUID();
    const result = await staff.rpc("api_stock_adjust", {
      p_request_key: key,
      p_entries: [
        {
          component_id: fixtures.componentId,
          direction: "in",
          quantity: 1,
          unit_cost: 5,
          reason: "RPC 盘盈",
        },
      ],
    });
    expect(result.error).toBeNull();

    const denied = await staff.rpc("api_stock_adjust", {
      p_request_key: randomUUID(),
      p_entries: [
        {
          component_id: fixtures.componentId,
          direction: "out",
          quantity: 1,
          reason: "RPC 盘亏",
        },
      ],
    });
    expect(denied.error?.code).toBe("BS005");

    const anon = createAnonClient();
    const anonymous = await anon.rpc("api_sales_checkout", {
      p_request_key: randomUUID(),
      p_payment_method: "cash",
      p_lines: [],
    });
    expect(anonymous.error).not.toBeNull();
  });
});
