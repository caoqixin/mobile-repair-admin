import type { IFaultModelBreakdown } from "../interface";
import type { ViewRow } from "../types/db";

/**
 * 报表视图行解析（A19 / A22）。
 *
 * `dashboard_fault_stats.models_breakdown` 是 json 列：PostgREST 可能返回
 * 数组，也可能返回字符串（取决于视图/驱动）。这里用 unknown + 类型守卫，
 * 不信任服务端格式：
 * - 解析失败**不静默吞掉**：返回 `breakdownInvalid` 标记，界面显示“明细不可用”，
 *   避免把“数据有问题”显示成“该故障没有机型明细”。
 */
const isBreakdownRow = (value: unknown): value is IFaultModelBreakdown =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { model_name?: unknown }).model_name === "string" &&
  typeof (value as { count?: unknown }).count === "number";

export interface BreakdownParseResult {
  items: IFaultModelBreakdown[];
  /** `true` 表示原始值为非空但无法解析（数据异常，需要人看）。 */
  invalid: boolean;
}

export const parseModelBreakdown = (value: unknown): BreakdownParseResult => {
  if (value === null || value === undefined) {
    return { items: [], invalid: false };
  }

  let raw: unknown = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      return { items: [], invalid: true };
    }
  }

  if (!Array.isArray(raw)) return { items: [], invalid: true };

  const items = raw.filter(isBreakdownRow).map((row) => ({
    model_name: row.model_name,
    count: row.count,
  }));
  // 数组里混入无法识别的元素，同样标记为异常，但不丢弃可识别部分。
  return { items, invalid: items.length !== raw.length };
};

/** 页面使用的故障统计行（可空列已归一，明细已解析并降序排序）。 */
export interface FaultStatsRow {
  fault_name: string;
  repair_count: number;
  parsed_breakdown: IFaultModelBreakdown[];
  /** 原始明细存在但无法解析：界面需要提示，而不是显示成 0 个机型。 */
  breakdownInvalid: boolean;
}

export type FaultStatsViewRow = ViewRow<"dashboard_fault_stats">;

export const toFaultStatsRow = (row: FaultStatsViewRow): FaultStatsRow => {
  const { items, invalid } = parseModelBreakdown(row.models_breakdown);
  return {
    fault_name: row.fault_name ?? "",
    repair_count: Number(row.repair_count ?? 0),
    parsed_breakdown: [...items].sort((a, b) => b.count - a.count),
    breakdownInvalid: invalid,
  };
};

/** 视图行 → 页面行（保持服务端顺序：视图已按 repair_count 降序）。 */
export const toFaultStatsRows = (
  rows: FaultStatsViewRow[] | undefined,
): FaultStatsRow[] => (rows ?? []).map(toFaultStatsRow);
