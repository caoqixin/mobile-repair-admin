import { afterAll, beforeAll, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createFixtures,
  createServiceClient,
  describeIfLocal,
  readStock,
  type TestFixtures,
} from "./helpers/local-supabase";

/**
 * 维修单核心路径回归（本地 Supabase）。
 *
 * 覆盖 A13（备注持久化）与两条已确认的触发器行为：
 *   - 进入 completed 按当前配件明细生成维修出库单并扣库存；
 *   - 进入 delivered 生成保修并按总价记一笔维修收入。
 * 这些断言记录的是**当前已部署规则**。修改 A03/A05 的事务与状态机时，
 * 必须同步更新本文件，让改动在本地先暴露差异。
 */
describeIfLocal("维修流程", () => {
  let admin: SupabaseClient;
  let fixtures: TestFixtures;
  const createdOrderIds: string[] = [];

  const createOrder = async (values: Record<string, unknown>) => {
    const { data, error } = await admin
      .from("repair_orders")
      .insert({
        customer_id: fixtures.customerId,
        model_id: fixtures.modelId,
        status: "approved",
        ...values,
      })
      .select("*")
      .single();

    if (error) throw new Error(`创建维修单失败: ${error.message}`);
    createdOrderIds.push((data as { id: string }).id);
    return data as {
      id: string;
      readable_id: string;
      total_price: number | string;
    };
  };

  beforeAll(async () => {
    admin = createServiceClient();
    fixtures = await createFixtures(admin);
  });

  afterAll(async () => {
    if (!admin || createdOrderIds.length === 0) return;

    await admin.from("transactions").delete().in("repair_order_id", createdOrderIds);
    await admin.from("warranties").delete().in("repair_order_id", createdOrderIds);
    await admin
      .from("repair_orders")
      .delete()
      .in("id", createdOrderIds)
      .then(() => undefined);
  });

  it("A13: additional_notes 写入后可完整读回", async () => {
    const notes = "客户要求保留贴膜；后盖有划痕，取机时提醒";
    const order = await createOrder({
      imei_sn: `SN-${fixtures.suffix}`,
      problem_description: "屏幕",
      additional_notes: notes,
      total_price: 100,
    });

    const { data } = await admin
      .from("repair_orders")
      .select("additional_notes")
      .eq("id", order.id)
      .single();

    expect((data as { additional_notes: string }).additional_notes).toBe(notes);
  });

  it("空备注存 null，不产生空字符串噪声", async () => {
    const order = await createOrder({
      problem_description: "电池",
      additional_notes: null,
      total_price: 50,
    });

    const { data } = await admin
      .from("repair_orders")
      .select("additional_notes")
      .eq("id", order.id)
      .single();

    expect((data as { additional_notes: string | null }).additional_notes).toBeNull();
  });

  it("进入 completed 按配件数量扣减库存并生成维修出库单", async () => {
    const order = await createOrder({
      problem_description: "屏幕",
      total_price: 200,
    });

    const { error: partError } = await admin.from("repair_order_parts").insert({
      repair_order_id: order.id,
      component_id: fixtures.componentId,
      quantity: 2,
      unit_price: 40,
    });
    expect(partError).toBeNull();

    const stockBefore = await readStock(
      admin,
      "inventory_components",
      fixtures.componentId,
    );

    const { error: updateError } = await admin
      .from("repair_orders")
      .update({ status: "completed" })
      .eq("id", order.id);
    expect(updateError).toBeNull();

    expect(
      await readStock(admin, "inventory_components", fixtures.componentId),
    ).toBe(stockBefore - 2);

    const { data: entries } = await admin
      .from("stock_entries")
      .select("id, type, reference_number")
      .eq("reference_number", order.readable_id)
      .eq("type", "repair");

    expect(entries).toHaveLength(1);

    const { data: entryItems } = await admin
      .from("stock_entry_items")
      .select("component_id, quantity")
      .eq("entry_id", (entries as { id: string }[])[0].id);

    expect(entryItems).toEqual([
      { component_id: fixtures.componentId, quantity: -2 },
    ]);
  });

  it("进入 delivered 生成保修并按总价记一笔维修收入", async () => {
    const order = await createOrder({
      problem_description: "电池",
      total_price: 180,
      warranty_duration_days: 90,
    });

    // 严格状态机：必须先完成再交付
    const { error: completeError } = await admin
      .from("repair_orders")
      .update({ status: "completed" })
      .eq("id", order.id);
    expect(completeError).toBeNull();

    const { error } = await admin
      .from("repair_orders")
      .update({ status: "delivered" })
      .eq("id", order.id);
    expect(error).toBeNull();

    const { data: warranty } = await admin
      .from("warranties")
      .select("id, status, duration_days, repair_order_id")
      .eq("repair_order_id", order.id)
      .single();

    expect(warranty).toMatchObject({
      status: "active",
      duration_days: 90,
      repair_order_id: order.id,
    });

    const { data: incomes } = await admin
      .from("transactions")
      .select("amount, type, category, repair_order_id")
      .eq("repair_order_id", order.id);

    expect(incomes).toHaveLength(1);
    expect(incomes?.[0]).toMatchObject({
      type: "income",
      category: "Repair Service",
    });
    expect(Number((incomes as { amount: number }[])[0].amount)).toBe(180);
  });
});
