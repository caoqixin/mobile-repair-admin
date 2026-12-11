/**
 * 图表与加载页用色（第六阶段 6.1）。
 *
 * 与 `src/theme/tokens.ts` 的品牌/语义色保持一致；这里保留纯字符串，
 * 因为 recharts 需要具体色值，不能直接吃 CSS 变量。
 * 业务状态色请优先使用 `components/ui/status-tone.ts` 的语义映射。
 */
export const BRAND_COLOR = "#2563eb";

/** 收入类渐变（由深到浅）。 */
export const COLORS_INCOME = [
  "#15803d",
  "#16a34a",
  "#22c55e",
  "#4ade80",
  "#bbf7d0",
];

/** 支出类渐变（由深到浅）。 */
export const COLORS_EXPENSE = [
  "#b91c1c",
  "#dc2626",
  "#ef4444",
  "#f87171",
  "#fecaca",
];

export const COLORS_BASE = {
  primary: "#2563eb",
  success: "#15803d",
  warning: "#b45309",
  error: "#b91c1c",
  info: "#0369a1",
  purple: "#6d28d9",
  cyan: "#0f766e",
  pink: "#be185d",
};

/** 故障分布用色（与语义无关，仅保证相邻可区分）。 */
export const FAULT_COLORS = [
  "#2563eb",
  "#15803d",
  "#b45309",
  "#b91c1c",
  "#6d28d9",
  "#0f766e",
];
