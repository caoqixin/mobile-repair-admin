import type { StockAdjustLineInput } from "../services/types";

/**
 * 手工库存变动表单 → 载荷（第五阶段 5.3）。
 *
 * 抽取自 `pages/stock-entries/create.tsx`（原实现用 `values: any` 现场拼装）。
 * 规则与改动前一致：
 * - 一行的 `type` 决定写 `component_id` 还是 `item_id`（两列互斥，数据库校验）；
 * - 方向由表头 `direction` 决定（`out` 为盘亏/出库，其余按入库）；
 * - 单价缺失落 0；原因优先取行上的值，其次表头。
 */
export type StockLineType = "component" | "item";

export interface LabeledValue {
  value?: string;
  label?: string;
}

export interface StockLineFormValue {
  type?: StockLineType | string | null;
  product_id?: LabeledValue | string | null;
  quantity?: number | null;
  cost_price?: number | null;
}

export interface StockEntryFormValues {
  reference_number?: string | null;
  type?: string | null;
  direction?: string | null;
  reason?: string | null;
  /** 原因分类：scrap / internal_use / repair_use / supplier_return / loan / other */
  reason_code?: string | null;
  items?: StockLineFormValue[] | null;
}

/** 出库/入库原因分类选项（顺序与业务约定一致）。 */
export const STOCK_REASON_OPTIONS = [
  { value: "scrap", label: "stock_entries.reason.scrap" },
  { value: "internal_use", label: "stock_entries.reason.internal_use" },
  { value: "repair_use", label: "stock_entries.reason.repair_use" },
  { value: "supplier_return", label: "stock_entries.reason.supplier_return" },
  { value: "loan", label: "stock_entries.reason.loan" },
  { value: "other", label: "stock_entries.reason.other" },
] as const;

const isReasonCode = (
  value: string | null | undefined,
): value is (typeof STOCK_REASON_OPTIONS)[number]["value"] =>
  STOCK_REASON_OPTIONS.some((option) => option.value === value);

const num = (value: number | null | undefined): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

const readId = (
  value: LabeledValue | string | null | undefined,
): string | null => {
  if (!value) return null;
  if (typeof value === "string") return value || null;
  return value.value || null;
};

/** 表单明细 → `api_stock_adjust` / `stock_entry_items` 载荷。 */
export const toStockAdjustEntries = (
  values: StockEntryFormValues,
): StockAdjustLineInput[] => {
  const direction = values.direction === "out" ? "out" : "in";
  const reason = values.reason?.trim() ?? "";
  const reasonCode = isReasonCode(values.reason_code)
    ? values.reason_code
    : "other";

  return (values.items ?? [])
    .map((item) => {
      const id = readId(item?.product_id);
      const isComponent = item?.type !== "item";
      return {
        component_id: isComponent ? id : null,
        item_id: isComponent ? null : id,
        direction,
        quantity: num(item?.quantity),
        unit_cost: num(item?.cost_price),
        reason,
        reason_code: reasonCode,
      } satisfies StockAdjustLineInput;
    })
    .filter((line) => line.component_id !== null || line.item_id !== null);
};

/** 表单明细 → `stock_entry_items` 行（legacy 路径，含外键列的互斥写法）。 */
export const toStockEntryItemRows = (
  values: StockEntryFormValues,
): Array<Record<string, unknown>> =>
  (values.items ?? []).reduce<Array<Record<string, unknown>>>((rows, item) => {
    const id = readId(item?.product_id);
    if (!id) return rows;
    const isComponent = item?.type !== "item";
    rows.push({
      [isComponent ? "component_id" : "item_id"]: id,
      quantity: num(item?.quantity),
      cost_price: num(item?.cost_price),
    });
    return rows;
  }, []);

/** 明细合计成本（数量 × 成本价）。 */
export const stockEntryTotalCost = (
  items:
    | Array<{ quantity?: number | null; cost_price?: number | null }>
    | null
    | undefined,
): number =>
  (items ?? []).reduce(
    (sum, item) => sum + num(item.quantity) * num(item.cost_price),
    0,
  );
