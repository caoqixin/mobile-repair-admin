import { describe, expect, it } from "vitest";
import {
  stockEntryTotalCost,
  toStockAdjustEntries,
  toStockEntryItemRows,
  type StockEntryFormValues,
} from "../../src/lib/stock-entry";

/**
 * 手工库存变动载荷（5.3 重构）：原实现用 `values: any` 现场拼装，
 * 这里锁定「方向、目标互斥、原因回退、合计」四条规则。
 */
const baseValues = (
  overrides: Partial<StockEntryFormValues> = {},
): StockEntryFormValues => ({
  reference_number: "ADJ-1",
  type: "adjust",
  direction: "in",
  reason: "盘点盘盈",
  items: [
    { type: "component", product_id: { value: "comp-1" }, quantity: 2, cost_price: 5 },
  ],
  ...overrides,
});

describe("手工库存变动载荷", () => {
  it("默认入库方向并写入成本与原因", () => {
    expect(toStockAdjustEntries(baseValues())).toEqual([
      {
        component_id: "comp-1",
        item_id: null,
        direction: "in",
        quantity: 2,
        unit_cost: 5,
        reason: "盘点盘盈",
        reason_code: "other",
      },
    ]);
  });

  it("透传原因分类（报废/领用/维修/退货/外借/其他）", () => {
    const [entry] = toStockAdjustEntries(
      baseValues({ direction: "out", reason_code: "scrap" }),
    );
    expect(entry.reason_code).toBe("scrap");
  });

  it("非法或缺失的原因分类回落到 other", () => {
    expect(
      toStockAdjustEntries(baseValues({ reason_code: "not_a_code" }))[0]
        .reason_code,
    ).toBe("other");
    expect(toStockAdjustEntries(baseValues())[0].reason_code).toBe("other");
  });

  it("direction=out 表示盘亏/出库", () => {
    const [entry] = toStockAdjustEntries(baseValues({ direction: "out" }));
    expect(entry.direction).toBe("out");
  });

  it("商品行写 item_id（与 component_id 互斥）", () => {
    const [entry] = toStockAdjustEntries(
      baseValues({
        items: [
          { type: "item", product_id: { value: "item-1" }, quantity: 1 },
        ],
      }),
    );
    expect(entry.component_id).toBeNull();
    expect(entry.item_id).toBe("item-1");
    expect(entry.unit_cost).toBe(0);
  });

  it("丢掉没有选择商品的行，数量缺失落 0", () => {
    const entries = toStockAdjustEntries(
      baseValues({
        items: [
          { type: "component", product_id: null, quantity: 3 },
          { type: "component", product_id: "comp-2" },
        ],
      }),
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      component_id: "comp-2",
      quantity: 0,
    });
  });

  it("legacy 行载荷使用互斥外键写法", () => {
    expect(toStockEntryItemRows(baseValues())).toEqual([
      { component_id: "comp-1", quantity: 2, cost_price: 5 },
    ]);
    expect(
      toStockEntryItemRows(
        baseValues({
          items: [{ type: "item", product_id: "item-1", quantity: 1 }],
        }),
      ),
    ).toEqual([{ item_id: "item-1", quantity: 1, cost_price: 0 }]);
  });

  it("合计成本 = 数量 × 成本价", () => {
    expect(
      stockEntryTotalCost([
        { quantity: 2, cost_price: 5 },
        { quantity: null, cost_price: 10 },
        { quantity: 1, cost_price: null },
      ]),
    ).toBe(10);
    expect(stockEntryTotalCost(undefined)).toBe(0);
  });
});
