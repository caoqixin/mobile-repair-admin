import { describe, expect, it } from "vitest";
import {
  filterQuoteRows,
  isQuoteRowInStock,
  quoteCategoryOptions,
  quoteRowCategory,
} from "../../src/lib/quote";

const partnerRows = [
  { component_id: "a", in_stock: true, category_id: 1, category_name: "Display" },
  { component_id: "b", in_stock: false, category_id: 1, category_name: "Display" },
  { component_id: "c", in_stock: true, category_id: 2, category_name: "Batteria" },
  { component_id: "d", in_stock: true, category_id: null, category_name: null },
];

const staffRows = [
  { id: 1, inventory_components: { stock_quantity: 3, categories: { id: 1, name: "Display" } } },
  { id: 2, inventory_components: { stock_quantity: 0, categories: { id: 1, name: "Display" } } },
  { id: 3, inventory_components: { stock_quantity: 5, categories: { id: 2, name: "Batteria" } } },
];

describe("isQuoteRowInStock", () => {
  it("伙伴看 in_stock 布尔", () => {
    expect(isQuoteRowInStock(partnerRows[0], true)).toBe(true);
    expect(isQuoteRowInStock(partnerRows[1], true)).toBe(false);
  });
  it("员工看精确库存 > 0", () => {
    expect(isQuoteRowInStock(staffRows[0], false)).toBe(true);
    expect(isQuoteRowInStock(staffRows[1], false)).toBe(false);
  });
});

describe("quoteRowCategory", () => {
  it("伙伴取视图列，员工取联表分类", () => {
    expect(quoteRowCategory(partnerRows[0], true)).toEqual({ id: 1, name: "Display" });
    expect(quoteRowCategory(staffRows[0], false)).toEqual({ id: 1, name: "Display" });
  });
  it("没有分类时返回 null", () => {
    expect(quoteRowCategory(partnerRows[3], true)).toBeNull();
    expect(
      quoteRowCategory({ inventory_components: { stock_quantity: 1 } }, false),
    ).toBeNull();
  });
});

describe("filterQuoteRows", () => {
  it("有货筛选（伙伴）", () => {
    expect(
      filterQuoteRows(partnerRows, { stock: "in_stock" }, true).map((r) => r.component_id),
    ).toEqual(["a", "c", "d"]);
  });

  it("没货筛选（伙伴）", () => {
    expect(
      filterQuoteRows(partnerRows, { stock: "out_of_stock" }, true).map((r) => r.component_id),
    ).toEqual(["b"]);
  });

  it("按分类筛选（员工）", () => {
    expect(
      filterQuoteRows(staffRows, { stock: "all", categoryId: 2 }, false).map((r) => r.id),
    ).toEqual([3]);
  });

  it("库存 + 分类组合", () => {
    expect(
      filterQuoteRows(staffRows, { stock: "in_stock", categoryId: 1 }, false).map((r) => r.id),
    ).toEqual([1]);
  });
});

describe("quoteCategoryOptions", () => {
  it("从结果里去重排序", () => {
    expect(quoteCategoryOptions(partnerRows, true)).toEqual([
      { value: 2, label: "Batteria" },
      { value: 1, label: "Display" },
    ]);
  });
});
