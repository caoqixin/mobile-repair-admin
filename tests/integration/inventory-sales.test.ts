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
 * 零售与采购入库回归（本地 Supabase）。
 *
 * 覆盖已确认的当前规则:
 *   - 销售单头 INSERT 记一笔收入，销售行 INSERT 扣减零售库存（A04 的原子性缺口不在本文件断言）;
 *   - 采购单状态变为 received 时生成入库单并增加配件库存，之后不可再改状态。
 */
describeIfLocal("零售与采购入库", () => {
  let admin: SupabaseClient;
  let fixtures: TestFixtures;
  const createdSalesOrderIds: string[] = [];

  beforeAll(async () => {
    admin = createServiceClient();
    fixtures = await createFixtures(admin);
  });

  afterAll(async () => {
    if (!admin || createdSalesOrderIds.length === 0) return;
    await admin
      .from("transactions")
      .delete()
      .in("sales_order_id", createdSalesOrderIds)
      .then(() => undefined);
    await admin
      .from("sales_orders")
      .delete()
      .in("id", createdSalesOrderIds)
      .then(() => undefined);
  });

  it("销售单头记录收入，销售行扣减零售库存", async () => {
    const { data: order, error } = await admin
      .from("sales_orders")
      .insert({ total_amount: 12, payment_method: "cash" })
      .select("*")
      .single();

    expect(error).toBeNull();
    const salesOrder = order as { id: string; readable_id: string };
    createdSalesOrderIds.push(salesOrder.id);

    const { data: incomes } = await admin
      .from("transactions")
      .select("amount, type, category")
      .eq("sales_order_id", salesOrder.id);

    expect(incomes).toHaveLength(1);
    expect(incomes?.[0]).toMatchObject({
      type: "income",
      category: "Retail Sales",
    });
    expect(Number((incomes as { amount: number }[])[0].amount)).toBe(12);

    const stockBefore = await readStock(admin, "inventory_items", fixtures.itemId);

    const { error: lineError } = await admin.from("sales_order_items").insert({
      sales_order_id: salesOrder.id,
      item_id: fixtures.itemId,
      quantity: 2,
      unit_price: 6,
    });
    expect(lineError).toBeNull();

    expect(await readStock(admin, "inventory_items", fixtures.itemId)).toBe(
      stockBefore - 2,
    );
  });

  it("采购收货生成入库单、增加库存，并锁定已收货单", async () => {
    const { data: po, error: poError } = await admin
      .from("purchase_orders")
      .insert({ status: "ordered", total_estimated_cost: 15 })
      .select("*")
      .single();

    expect(poError).toBeNull();
    const purchaseOrder = po as { id: string; readable_id: string };

    const { error: itemError } = await admin
      .from("purchase_order_items")
      .insert({
        purchase_order_id: purchaseOrder.id,
        component_id: fixtures.componentId,
        product_name: `集成测试配件 ${fixtures.suffix}`,
        quantity: 3,
        unit_cost: 5,
      });
    expect(itemError).toBeNull();

    const stockBefore = await readStock(
      admin,
      "inventory_components",
      fixtures.componentId,
    );

    const { error: receiveError } = await admin
      .from("purchase_orders")
      .update({ status: "received" })
      .eq("id", purchaseOrder.id);
    expect(receiveError).toBeNull();

    expect(
      await readStock(admin, "inventory_components", fixtures.componentId),
    ).toBe(stockBefore + 3);

    const { data: entries } = await admin
      .from("stock_entries")
      .select("id, type")
      .eq("reference_number", purchaseOrder.readable_id);

    expect(entries).toHaveLength(1);
    expect(entries?.[0]).toMatchObject({ type: "purchase" });

    const { error: reopenError } = await admin
      .from("purchase_orders")
      .update({ status: "ordered" })
      .eq("id", purchaseOrder.id);

    expect(reopenError).not.toBeNull();
  });
});
