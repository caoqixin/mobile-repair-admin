import { describe, expect, it } from "vitest";
import {
  hasUnknownCost,
  pickInventoryStats,
  pickMonthStats,
  pickYearStats,
  toOverview,
  toMonthlySeries,
  toStatusCounts,
  toTopModels,
} from "../../src/lib/dashboard";
import {
  parseModelBreakdown,
  toFaultStatsRow,
  toFaultStatsRows,
} from "../../src/lib/stats";
import type {
  IBusinessOverview,
  IInventorySummary,
  IMonthlyStats,
  IStatusStats,
  ITopModels,
  IYearlyStats,
} from "../../src/interface";

/**
 * Dashboard 派生 + 报表行解析（5.3/5.5）：
 * 「查询成功但没有数据」返回 0，「查询失败」由页面显示错误——
 * 这里锁定前者，避免把缺失误当成错误，也避免把 null 算成 NaN。
 */
const yearly = (overrides: Partial<IYearlyStats> = {}): IYearlyStats => ({
  year: 2026,
  repair_count: 12,
  total_revenue: 1500,
  total_expense: null,
  net_amount: null,
  repair_revenue: null,
  retail_revenue: null,
  manual_revenue: null,
  delivered_count: null,
  cancelled_count: null,
  ...overrides,
});

const monthly = (overrides: Partial<IMonthlyStats> = {}): IMonthlyStats => ({
  month: 3,
  month_str: "2026-03",
  year: 2026,
  repair_count: 4,
  total_revenue: 400,
  total_expense: null,
  net_amount: null,
  repair_revenue: null,
  retail_revenue: null,
  manual_revenue: null,
  delivered_count: null,
  cancelled_count: null,
  ...overrides,
});

describe("Dashboard 派生", () => {
  it("取当年数据；没有该年份时为 0", () => {
    expect(pickYearStats([yearly()], 2026)).toEqual({
      revenue: 1500,
      repairCount: 12,
    });
    expect(pickYearStats([yearly()], 2025)).toEqual({
      revenue: 0,
      repairCount: 0,
    });
    expect(pickYearStats(undefined, 2026)).toEqual({
      revenue: 0,
      repairCount: 0,
    });
  });

  it("可空数值按 0 处理（不会出现 NaN）", () => {
    const stats = pickYearStats(
      [yearly({ total_revenue: null, repair_count: null })],
      2026,
    );
    expect(stats).toEqual({ revenue: 0, repairCount: 0 });
  });

  it("月份按 number 匹配字符串列", () => {
    expect(pickMonthStats([monthly({ month: 3 })], 3).revenue).toBe(400);
    expect(pickMonthStats([monthly()], 4).revenue).toBe(0);
  });

  it("库存汇总按类别取，缺失为 0", () => {
    const rows: IInventorySummary[] = [
      { category: "components", sku_count: 2, total_quantity: 10, total_value: 99 },
      { category: "items", sku_count: 1, total_quantity: 3, total_value: 30 },
    ];
    expect(pickInventoryStats(rows, "components")).toEqual({
      value: 99,
      quantity: 10,
    });
    expect(pickInventoryStats(rows, "items")).toEqual({
      value: 30,
      quantity: 3,
    });
    expect(pickInventoryStats(undefined, "items")).toEqual({
      value: 0,
      quantity: 0,
    });
  });

  it("状态分布忽略空状态码", () => {
    const rows: IStatusStats[] = [
      { status: "completed", count: 2 },
      { status: null, count: 5 },
      { status: "delivered", count: null },
    ];
    expect(toStatusCounts(rows)).toEqual({ completed: 2, delivered: 0 });
    expect(toStatusCounts(undefined)).toEqual({});
  });

  it("热门机型归一可空计数", () => {
    const rows: ITopModels[] = [
      { model_name: "iPhone 13", repair_count: 3 },
      { model_name: "iPhone 12", repair_count: null },
    ];
    expect(toTopModels(rows)).toEqual([
      { model_name: "iPhone 13", repair_count: 3 },
      { model_name: "iPhone 12", repair_count: 0 },
    ]);
  });

  it("经营概览归一所有可空列，并判断成本缺失", () => {
    const row: IBusinessOverview = {
      business_date: "2026-03-01",
      year_income: 100,
      year_expense: null,
      year_repair_income: 60,
      year_retail_income: 30,
      year_manual_income: 10,
      month_income: 50,
      year_repair_count: 2,
      year_delivered_count: 1,
      pending_pickup_amount: 20,
      pending_pickup_count: 1,
      inventory_value: 500,
      unknown_cost_parts: 0,
      unknown_cost_sales: null,
    };
    const overview = toOverview(row);
    expect(overview?.year_expense).toBe(0);
    expect(overview?.unknown_cost_sales).toBe(0);
    expect(hasUnknownCost(overview)).toBe(false);
    expect(hasUnknownCost({ ...row, unknown_cost_parts: 1 })).toBe(true);
    expect(toOverview(undefined)).toBeUndefined();
  });
});

describe("报表行解析", () => {
  it("数组明细直接解析并降序排序", () => {
    const { items, invalid } = parseModelBreakdown([
      { model_name: "A", count: 1 },
      { model_name: "B", count: 3 },
    ]);
    expect(invalid).toBe(false);
    expect(items).toEqual([
      { model_name: "A", count: 1 },
      { model_name: "B", count: 3 },
    ]);
  });

  it("字符串形式的 JSON 也能解析（PostgREST 兼容）", () => {
    const { items, invalid } = parseModelBreakdown(
      JSON.stringify([{ model_name: "A", count: 2 }]),
    );
    expect(invalid).toBe(false);
    expect(items).toEqual([{ model_name: "A", count: 2 }]);
  });

  it("解析失败标记 invalid，而不是当成“没有明细”", () => {
    expect(parseModelBreakdown("{not json")).toEqual({
      items: [],
      invalid: true,
    });
    expect(parseModelBreakdown(42)).toEqual({ items: [], invalid: true });
  });

  it("混入无法识别的元素时保留可识别部分并标记异常", () => {
    const { items, invalid } = parseModelBreakdown([
      { model_name: "A", count: 1 },
      { model_name: "B" },
    ]);
    expect(items).toHaveLength(1);
    expect(invalid).toBe(true);
  });

  it("空值不算异常", () => {
    expect(parseModelBreakdown(null)).toEqual({ items: [], invalid: false });
  });

  it("视图行 → 页面行：可空列归一 + 明细降序 + 异常标记", () => {
    const row = toFaultStatsRow({
      fault_name: null,
      repair_count: null,
      models_breakdown: [
        { model_name: "A", count: 1 },
        { model_name: "B", count: 4 },
      ],
    });
    expect(row.fault_name).toBe("");
    expect(row.repair_count).toBe(0);
    expect(row.breakdownInvalid).toBe(false);
    expect(row.parsed_breakdown[0]).toEqual({ model_name: "B", count: 4 });

    expect(toFaultStatsRows(undefined)).toEqual([]);
  });
});

describe("月度序列补齐", () => {
  it("始终返回 12 个月，缺失月份补 0", () => {
    const series = toMonthlySeries([monthly({ month: 3, total_revenue: 400 })], 2026);
    expect(series).toHaveLength(12);
    expect(series[2]).toMatchObject({
      month: 3,
      month_str: "2026-03",
      revenue: 400,
    });
    expect(series[0]).toMatchObject({ month: 1, revenue: 0, repairCount: 0 });
    expect(series[11].month_str).toBe("2026-12");
  });

  it("没有数据时返回全 0 序列（不抛错）", () => {
    const series = toMonthlySeries(undefined, 2026);
    expect(series).toHaveLength(12);
    expect(series.every((point) => point.revenue === 0)).toBe(true);
  });
});
