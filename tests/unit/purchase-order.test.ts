import { describe, expect, it } from "vitest";
import {
  allowedPurchaseStatuses,
  formatPurchaseDate,
  purchaseLinesTotal,
  toComparableLines,
  toPurchaseFormItems,
  toPurchaseLines,
  type PurchaseStatusOption,
} from "../../src/lib/purchase-order";
import type { IPurchaseOrderItem } from "../../src/interface";

/**
 * 采购单表单/载荷转换（5.3 重构）：从 create/edit 两个页面里提出来的逻辑，
 * 重点是「行类型 → 互斥外键」「合计」「状态机选项」三条既有行为。
 */
const line = (
  overrides: Partial<IPurchaseOrderItem> = {},
): IPurchaseOrderItem => ({
  id: "poi-1",
  purchase_order_id: "po-1",
  component_id: "comp-1",
  item_id: null,
  product_name: "E2E Part",
  quantity: 3,
  unit_cost: 7,
  ...overrides,
});

describe("采购明细载荷", () => {
  it("配件行写 component_id，商品行写 item_id（两列互斥）", () => {
    const lines = toPurchaseLines([
      {
        type: "component",
        component_id: { value: "comp-1", label: "Scheda" },
        quantity: 2,
        unit_cost: 5,
      },
      {
        type: "item",
        component_id: { value: "item-1", label: "Telefono" },
        quantity: 1,
        unit_cost: 100,
      },
    ]);

    expect(lines).toEqual([
      {
        component_id: "comp-1",
        item_id: null,
        product_name: "Scheda",
        quantity: 2,
        unit_cost: 5,
      },
      {
        component_id: null,
        item_id: "item-1",
        product_name: "Telefono",
        quantity: 1,
        unit_cost: 100,
      },
    ]);
  });

  it("丢掉未选择商品的空行，并把缺失数量/单价落 0", () => {
    const lines = toPurchaseLines([
      { type: "component", component_id: null, quantity: 2 },
      { type: "component", component_id: { value: "" }, quantity: 2 },
      { type: "component", component_id: "comp-2" },
    ]);

    expect(lines).toHaveLength(1);
    expect(lines[0]).toEqual({
      component_id: "comp-2",
      item_id: null,
      product_name: null,
      quantity: 0,
      unit_cost: 0,
    });
  });

  it("接受纯字符串形式的 id（labelInValue 之前的写法）", () => {
    expect(
      toPurchaseLines([{ type: "component", component_id: "comp-9" }])[0]
        .component_id,
    ).toBe("comp-9");
  });

  it("合计 = 数量 × 单价，忽略空行与空值", () => {
    expect(
      purchaseLinesTotal([
        { quantity: 3, unit_cost: 7 },
        { quantity: null, unit_cost: 10 },
        { quantity: 1, unit_cost: null },
      ]),
    ).toBe(21);
    expect(purchaseLinesTotal(undefined)).toBe(0);
  });
});

describe("采购回显", () => {
  it("数据库行 → Form.List 值（labelInValue + 名称快照）", () => {
    expect(toPurchaseFormItems([line()])).toEqual([
      {
        type: "component",
        component_id: { value: "comp-1", label: "E2E Part" },
        quantity: 3,
        unit_cost: 7,
      },
    ]);
  });

  it("商品行按 item_id 回显", () => {
    const [row] = toPurchaseFormItems([
      line({ component_id: null, item_id: "item-1", product_name: "Telefono" }),
    ]);
    expect(row.type).toBe("item");
    expect(row.component_id).toEqual({
      value: "item-1",
      label: "Telefono",
    });
  });

  it("可比较行用于判断“新老明细是否一致”", () => {
    expect(toComparableLines([line()])).toEqual([
      {
        purchase_order_id: "po-1",
        product_name: "E2E Part",
        quantity: 3,
        unit_cost: 7,
        component_id: "comp-1",
      },
    ]);
    expect(toComparableLines(undefined)).toEqual([]);
  });
});

describe("日期与状态", () => {
  it("DatePicker 值 → YYYY-MM-DD", () => {
    const dayjsLike = {
      format: (pattern: string) =>
        pattern === "YYYY-MM-DD" ? "2026-03-01" : "x",
    };
    expect(formatPurchaseDate(dayjsLike)).toBe("2026-03-01");
    expect(formatPurchaseDate("2026-03-01T10:00:00Z")).toBe("2026-03-01");
    expect(formatPurchaseDate(null)).toBeNull();
    expect(formatPurchaseDate(undefined)).toBeNull();
    expect(formatPurchaseDate({})).toBeNull();
  });

  const options: PurchaseStatusOption[] = [
    { value: "draft", label: "draft" },
    { value: "ordered", label: "ordered" },
    { value: "received", label: "received" },
    { value: "cancelled", label: "cancelled" },
  ];

  it("legacy 路径保留全部状态选项（旧行为）", () => {
    expect(allowedPurchaseStatuses(options, "draft", false)).toHaveLength(4);
  });

  it("RPC 路径：草稿只能保持草稿或下单", () => {
    expect(
      allowedPurchaseStatuses(options, "draft", true).map((o) => o.value),
    ).toEqual(["draft", "ordered"]);
    expect(
      allowedPurchaseStatuses(options, undefined, true).map((o) => o.value),
    ).toEqual(["draft", "ordered"]);
  });

  it("RPC 路径：已下单/已收货/已取消只能保持当前状态", () => {
    expect(
      allowedPurchaseStatuses(options, "ordered", true).map((o) => o.value),
    ).toEqual(["ordered"]);
    expect(
      allowedPurchaseStatuses(options, "received", true).map((o) => o.value),
    ).toEqual(["received"]);
  });
});
