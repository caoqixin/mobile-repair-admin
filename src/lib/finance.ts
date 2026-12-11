/**
 * 财务分类与统计口径（A16）。
 *
 * - 分类在数据库中以稳定键保存（`transactions.category_key`），
 *   界面通过 i18n 显示中/意文案，切换语言不会把同类资金拆开；
 * - 历史数据可能仍是旧文本（英文/中文/意大利语或自由文本），
 *   这里保留“能翻译则翻译、否则显示原文”的回退规则；
 * - 收入口径 = 已确认财务流水（交付维修 + 零售 + 手工），按 Europe/Rome 业务日。
 */
export const FINANCE_CATEGORY_KEYS = [
  "repair_service",
  "retail_sales",
  "rent",
  "salary",
  "utilities",
  "purchase",
  "refund",
  "other",
] as const;

export type FinanceCategoryKey = (typeof FINANCE_CATEGORY_KEYS)[number];

/** 手工收支表单可选的稳定键（系统来源分类不可手工选择）。 */
export const MANUAL_CATEGORY_KEYS: FinanceCategoryKey[] = [
  "rent",
  "salary",
  "utilities",
  "purchase",
  "refund",
  "other",
];

export const FINANCE_SOURCE_KEYS = [
  "repair_income",
  "sales_income",
  "manual",
] as const;

export type FinanceSourceKey = (typeof FINANCE_SOURCE_KEYS)[number];

const CATEGORY_KEY_SET = new Set<string>(FINANCE_CATEGORY_KEYS);

/** 历史文本 → 稳定键（与 SQL app_finance_category_key 保持一致）。 */
const LEGACY_TEXT_TO_KEY: Record<string, FinanceCategoryKey> = {
  "Repair Service": "repair_service",
  "Retail Sales": "retail_sales",
  房租: "rent",
  租金: "rent",
  Affitto: "rent",
  工资: "salary",
  员工工资: "salary",
  薪水: "salary",
  Stipendio: "salary",
  Stipendi: "salary",
  水电: "utilities",
  水电费: "utilities",
  水电网费: "utilities",
  采购: "purchase",
  进货: "purchase",
  "Acquisto Merce": "purchase",
  Acquisti: "purchase",
  退款: "refund",
  Rimborso: "refund",
  其他: "other",
  其它: "other",
  Altro: "other",
};

export const financeCategoryKey = (
  categoryKey?: string | null,
  legacyCategory?: string | null,
): FinanceCategoryKey | "custom" => {
  if (categoryKey && CATEGORY_KEY_SET.has(categoryKey)) {
    return categoryKey as FinanceCategoryKey;
  }
  const legacy = legacyCategory?.trim();
  if (!legacy) return "other";
  if (CATEGORY_KEY_SET.has(legacy)) return legacy as FinanceCategoryKey;
  if (LEGACY_TEXT_TO_KEY[legacy]) return LEGACY_TEXT_TO_KEY[legacy];
  if (legacy.startsWith("Bollette")) return "utilities";
  // 未知自由文本：保留原文展示，不强行归类
  return "custom";
};

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * 分类显示文案：
 * - 稳定键 → `transactions.categories.<key>`；
 * - 未知自由文本 → 原样显示（避免把用户自定义分类误显示成“其他”）。
 */
export const financeCategoryLabel = (
  translate: Translate,
  record: { category_key?: string | null; category?: string | null },
): string => {
  const key = financeCategoryKey(record.category_key, record.category);
  if (key === "custom") return record.category ?? "-";
  // 历史自由文本被归入 other 时，仍展示原始文本而不是“其他”
  if (
    key === "other" &&
    record.category &&
    financeCategoryKey(null, record.category) === "custom"
  ) {
    return record.category;
  }
  return translate(`transactions.categories.${key}`);
};

export const financeSourceLabel = (
  translate: Translate,
  sourceKind?: string | null,
): string => {
  const key = sourceKind && sourceKind !== "null" ? sourceKind : "manual";
  return translate(`transactions.sources.${key}`, {
    defaultValue: translate("transactions.sources.manual"),
  });
};

export type RepairStatusGroupKey =
  | "pending"
  | "approved"
  | "in_progress"
  | "completed"
  | "delivered"
  | "cancelled";

/**
 * 维修状态分组：必须覆盖枚举全部 8 个状态（A16：approved 不能丢）。
 * 返回分组顺序固定，便于图表图例稳定。
 */
export const REPAIR_STATUS_GROUPS: Array<{
  key: RepairStatusGroupKey;
  statuses: string[];
  labelKey: string;
  color: string;
}> = [
  {
    key: "pending",
    statuses: ["pending_check", "pending_quote"],
    labelKey: "dashboard.status.pending",
    color: "#b45309",
  },
  {
    key: "approved",
    statuses: ["approved"],
    labelKey: "dashboard.status.approved",
    color: "#0369a1",
  },
  {
    key: "in_progress",
    statuses: ["repairing", "waiting_parts"],
    labelKey: "dashboard.status.in_progress",
    color: "#2563eb",
  },
  {
    key: "completed",
    statuses: ["completed"],
    labelKey: "dashboard.status.completed",
    color: "#15803d",
  },
  {
    key: "delivered",
    statuses: ["delivered"],
    labelKey: "dashboard.status.delivered",
    color: "#0f766e",
  },
  {
    key: "cancelled",
    statuses: ["cancelled"],
    labelKey: "dashboard.status.cancelled",
    color: "#6b7280",
  },
];

/** 把 status 计数聚合成固定分组（缺失为 0）。 */
export const groupRepairStatusCounts = (
  counts: Record<string, number>,
): Array<{ key: RepairStatusGroupKey; value: number }> =>
  REPAIR_STATUS_GROUPS.map((group) => ({
    key: group.key,
    value: group.statuses.reduce((sum, status) => sum + (counts[status] || 0), 0),
  }));

/** 毛利率（成本缺失返回 null，界面显示“无法计算”）。 */
export const grossMarginRate = (
  revenue?: number | null,
  margin?: number | null,
): number | null => {
  if (revenue === null || revenue === undefined || revenue === 0) return null;
  if (margin === null || margin === undefined) return null;
  return margin / revenue;
};
