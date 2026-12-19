import { describe, expect, it } from "vitest";
import {
  buildComponentFilters,
  buildComponentHeader,
  componentOptionLabel,
  componentSearchFilters,
  diffCompatibility,
  normalizeModelIds,
} from "../../src/lib/component";

/**
 * A15：配件主档 + 兼容机型载荷。
 *
 * 锁定的行为：
 * - 只有白名单字段进入主档载荷（brand_id/model_id/stock_quantity 不写库）；
 * - 机型 id 去重、升序、过滤非法值；
 * - legacy 差集只删除多余关系，避免“全删全建”导致的中断丢行。
 */
describe("buildComponentHeader", () => {
  it("只输出主档白名单字段", () => {
    const header = buildComponentHeader({
      sku: " SKU-1 ",
      name: " 屏幕 ",
      category_id: "12",
      supplier_id: "sup-1",
      quality: "originale",
      cost_price: "25.5",
      suggested_repair_price: 60,
      partner_repair_price: "",
      stock_quantity: 99,
      brand_id: [1, 2],
      model_id: [3],
    });

    expect(header).toEqual({
      sku: "SKU-1",
      name: "屏幕",
      category_id: 12,
      supplier_id: "sup-1",
      quality: "originale",
      cost_price: 25.5,
      suggested_repair_price: 60,
      partner_repair_price: null,
    });
    expect(header).not.toHaveProperty("stock_quantity");
    expect(header).not.toHaveProperty("model_id");
    expect(header).not.toHaveProperty("brand_id");
  });

  it("缺失金额默认为 0，非法数字不写入 NaN", () => {
    const header = buildComponentHeader({
      sku: "S",
      name: "N",
      cost_price: "abc",
      suggested_repair_price: undefined,
    });
    expect(header.cost_price).toBe(0);
    expect(header.suggested_repair_price).toBe(0);
    expect(header.quality).toBe("compatibile");
    expect(header.category_id).toBeNull();
    expect(header.supplier_id).toBeNull();
  });
});

describe("normalizeModelIds", () => {
  it("去重、升序、过滤非法值", () => {
    expect(normalizeModelIds([3, 1, 3, 0, -2, null, undefined, "5"])).toEqual([
      1, 3, 5,
    ]);
  });

  it("支持 labelInValue 形态", () => {
    expect(
      normalizeModelIds([{ value: 7, label: "A" }, { value: 7 }, 2]),
    ).toEqual([2, 7]);
  });

  it("空值返回空数组", () => {
    expect(normalizeModelIds(undefined)).toEqual([]);
    expect(normalizeModelIds([])).toEqual([]);
  });
});

describe("diffCompatibility", () => {
  const current = [
    { id: 11, model_id: 1 },
    { id: 12, model_id: 2 },
  ];

  it("只删除多余关系、只新增缺失关系", () => {
    expect(diffCompatibility(current, [2, 3])).toEqual({
      toDeleteIds: [11],
      toInsertModelIds: [3],
    });
  });

  it("集合未变化时不产生写入", () => {
    expect(diffCompatibility(current, [1, 2])).toEqual({
      toDeleteIds: [],
      toInsertModelIds: [],
    });
  });

  it("清空机型时删除全部关系", () => {
    expect(diffCompatibility(current, [])).toEqual({
      toDeleteIds: [11, 12],
      toInsertModelIds: [],
    });
  });

  it("兼容行缺少 id 时不会产生无效删除参数", () => {
    expect(
      diffCompatibility([{ model_id: 1 }, { model_id: 2 }], [2]),
    ).toEqual({ toDeleteIds: [], toInsertModelIds: [] });
  });
});

describe("buildComponentFilters", () => {
  it("默认只看启用、不限库存", () => {
    expect(buildComponentFilters("all", "active")).toEqual([
      { field: "is_active", operator: "eq", value: true },
    ]);
  });

  it("有货 = stock_quantity > 0", () => {
    expect(buildComponentFilters("in_stock", "all")).toEqual([
      { field: "stock_quantity", operator: "gt", value: 0 },
    ]);
  });

  it("没货 = stock_quantity <= 0（含负库存）", () => {
    expect(buildComponentFilters("out_of_stock", "all")).toEqual([
      { field: "stock_quantity", operator: "lte", value: 0 },
    ]);
  });

  it("库存 + 停用组合", () => {
    expect(buildComponentFilters("in_stock", "inactive")).toEqual([
      { field: "stock_quantity", operator: "gt", value: 0 },
      { field: "is_active", operator: "eq", value: false },
    ]);
  });
});

describe("componentOptionLabel", () => {
  it("显示 名称 · SKU（缺一项时只显示存在的那一项）", () => {
    expect(componentOptionLabel({ name: "Display iPhone 13", sku: "DSP-IP13" })).toBe(
      "Display iPhone 13 · DSP-IP13",
    );
    expect(componentOptionLabel({ name: "  ", sku: "SKU-1" })).toBe("SKU-1");
    expect(componentOptionLabel({ name: "电池", sku: null })).toBe("电池");
    expect(componentOptionLabel({})).toBe("");
  });
});

describe("componentSearchFilters", () => {
  it("空关键字不生成过滤条件", () => {
    expect(componentSearchFilters(undefined)).toEqual([]);
    expect(componentSearchFilters("   ")).toEqual([]);
  });

  it("按名称与 SKU 同时 contains 匹配", () => {
    expect(componentSearchFilters(" IP13 ")).toEqual([
      { field: "name", operator: "contains", value: "IP13" },
      { field: "sku", operator: "contains", value: "IP13" },
    ]);
  });
});
