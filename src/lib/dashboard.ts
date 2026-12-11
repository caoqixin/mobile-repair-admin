import type {
  IBusinessOverview,
  IInventorySummary,
  IMonthlyStats,
  IStatusStats,
  ITopModels,
  IYearlyStats,
} from "../interface";

/**
 * Dashboard 数据派生（第五阶段 5.3）。
 *
 * 视图列在数据库里大多可空（`repair_count int`、`total_revenue numeric`），
 * 页面直接参与运算会得到 `number | null`。这里把"取哪一行 + 归一到数字"
 * 收敛成纯函数，并有单元测试；页面只负责渲染。
 *
 * 注意：**缺失/为 null 与查询失败是两件事**——
 * 本文件只处理"查询成功但没有数据"（返回 0）；查询失败由页面展示错误状态。
 */

const num = (value: number | null | undefined): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

export interface DashboardPeriodStats {
  revenue: number;
  repairCount: number;
}

/** 取指定年份的统计行（没有该年份的数据时返回 0）。 */
export const pickYearStats = (
  rows: IYearlyStats[] | undefined,
  year: number,
): DashboardPeriodStats => {
  const row = rows?.find((item) => Number(item.year) === year);
  return {
    revenue: num(row?.total_revenue),
    repairCount: num(row?.repair_count),
  };
};

/** 取指定月份的统计行（按 `month` 列匹配，年份由查询条件限定）。 */
export const pickMonthStats = (
  rows: IMonthlyStats[] | undefined,
  month: number,
): DashboardPeriodStats => {
  const row = rows?.find((item) => Number(item.month) === month);
  return {
    revenue: num(row?.total_revenue),
    repairCount: num(row?.repair_count),
  };
};

/**
 * 补齐 12 个月的序列（视图只返回有数据的月份）。
 * 图表需要完整横轴，否则单月数据会画成“一个点”；缺失月份按 0 绘制，
 * 这是**展示补齐**，不改变任何统计口径。
 */
export interface MonthlySeriesPoint {
  month: number;
  month_str: string;
  revenue: number;
  repairCount: number;
}

export const toMonthlySeries = (
  rows: IMonthlyStats[] | undefined,
  year: number,
): MonthlySeriesPoint[] =>
  Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const row = rows?.find((item) => Number(item.month) === month);
    return {
      month,
      month_str: `${year}-${String(month).padStart(2, "0")}`,
      revenue: num(row?.total_revenue),
      repairCount: num(row?.repair_count),
    };
  });

export interface InventoryValue {
  value: number;
  quantity: number;
}

/** 取库存汇总中的一类（`components` / `items`）。 */
export const pickInventoryStats = (
  rows: IInventorySummary[] | undefined,
  category: "components" | "items",
): InventoryValue => {
  const row = rows?.find((item) => item.category === category);
  return {
    value: num(row?.total_value),
    quantity: num(row?.total_quantity),
  };
};

/** 状态分布 → `{ status: count }`。空状态码（视为脏数据）不参与统计。 */
export const toStatusCounts = (
  rows: IStatusStats[] | undefined,
): Record<string, number> => {
  const counts: Record<string, number> = {};
  (rows ?? []).forEach((row) => {
    if (!row.status) return;
    counts[row.status] = num(row.count);
  });
  return counts;
};

/** 热门机型：视图已按次数降序，这里只做可空归一与截断。 */
export const toTopModels = (
  rows: ITopModels[] | undefined,
): Array<{ model_name: string; repair_count: number }> =>
  (rows ?? []).map((row) => ({
    model_name: row.model_name,
    repair_count: num(row.repair_count),
  }));

/** 经营概览：把可空列归一（视图只有一行）。 */
export const toOverview = (
  row: IBusinessOverview | undefined,
): IBusinessOverview | undefined =>
  row
    ? {
        business_date: row.business_date,
        year_income: num(row.year_income),
        year_expense: num(row.year_expense),
        year_repair_income: num(row.year_repair_income),
        year_retail_income: num(row.year_retail_income),
        year_manual_income: num(row.year_manual_income),
        month_income: num(row.month_income),
        year_repair_count: num(row.year_repair_count),
        year_delivered_count: num(row.year_delivered_count),
        pending_pickup_amount: num(row.pending_pickup_amount),
        pending_pickup_count: num(row.pending_pickup_count),
        inventory_value: num(row.inventory_value),
        unknown_cost_parts: num(row.unknown_cost_parts),
        unknown_cost_sales: num(row.unknown_cost_sales),
      }
    : undefined;

/** 概览里“成本缺失”的提示条件（两列都 >0 时才提示）。 */
export const hasUnknownCost = (row: IBusinessOverview | undefined): boolean =>
  num(row?.unknown_cost_parts) > 0 || num(row?.unknown_cost_sales) > 0;
