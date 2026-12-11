import type { IPurchaseOrder, IPurchaseOrderItem } from "../interface";
import type { PurchaseLineInput } from "../services/types";

/**
 * 采购单表单/载荷转换（第五阶段 5.3）。
 *
 * 抽取自 `pages/purchase-orders/{create,edit}.tsx` 里重复的实现：
 * 明细行归一、合计、回显映射、状态选项过滤（A06 的状态机口径）。
 * 全部为纯函数，由 `tests/unit/purchase-order.test.ts` 锁定。
 */

/** 明细行类型：配件（component）或零售商品（item）。 */
export type PurchaseLineType = "component" | "item";

/** 表单里 Select 的 labelInValue 值。 */
export interface LabeledValue {
  value?: string;
  label?: string;
}

/** Form.List 中的一行（回显时 `component_id` 是 labelInValue 对象）。 */
export interface PurchaseLineFormValue {
  type?: PurchaseLineType | string | null;
  component_id?: LabeledValue | string | null;
  quantity?: number | null;
  unit_cost?: number | null;
}

export interface PurchaseFormValues {
  supplier_id?: string | null;
  status?: string | null;
  /** DatePicker 值（dayjs）或字符串；格式化交给 `formatPurchaseDate`。 */
  expected_arrival_date?: unknown;
  items?: PurchaseLineFormValue[] | null;
}

const num = (value: number | null | undefined): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

/** labelInValue 对象或纯字符串 → id。 */
export const readLineId = (
  value: LabeledValue | string | null | undefined,
): string | null => {
  if (!value) return null;
  if (typeof value === "string") return value.length > 0 ? value : null;
  const id = value.value;
  return typeof id === "string" && id.length > 0 ? id : null;
};

const readLineLabel = (
  value: LabeledValue | string | null | undefined,
): string | null => {
  if (!value || typeof value === "string") return null;
  return value.label ?? null;
};

/**
 * 表单明细 → RPC/写入载荷。
 * `type` 决定写入 `component_id` 还是 `item_id`（两列互斥，P3 由数据库校验）。
 */
export const toPurchaseLines = (
  items: PurchaseLineFormValue[] | null | undefined,
): PurchaseLineInput[] => {
  if (!Array.isArray(items)) return [];

  return items
    .map((item) => {
      const id = readLineId(item?.component_id);
      const isComponent = item?.type !== "item";
      return {
        component_id: isComponent ? id : null,
        item_id: isComponent ? null : id,
        product_name: readLineLabel(item?.component_id),
        quantity: num(item?.quantity),
        unit_cost: num(item?.unit_cost),
      };
    })
    .filter((line) => line.component_id !== null || line.item_id !== null);
};

/** 明细合计（数量 × 单价），用于页面底部的“总额”。 */
export const purchaseLinesTotal = (
  lines:
    | Array<{
        quantity?: number | null;
        unit_cost?: number | null;
      }>
    | null
    | undefined,
): number =>
  (lines ?? []).reduce(
    (sum, line) => sum + num(line.quantity) * num(line.unit_cost),
    0,
  );

/** 数据库明细 → Form.List 回显值（`component_id` 用 labelInValue 形状）。 */
export const toPurchaseFormItems = (
  items: IPurchaseOrderItem[] | null | undefined,
): PurchaseLineFormValue[] =>
  (items ?? []).map((item) => {
    const isComponent = !!item.component_id;
    return {
      type: isComponent ? "component" : "item",
      component_id: {
        value: (isComponent ? item.component_id : item.item_id) ?? undefined,
        // 快照名称优先：即使配件后来改名，编辑页仍显示下单时的名称
        label: item.product_name ?? undefined,
      },
      quantity: item.quantity ?? 0,
      unit_cost: item.unit_cost ?? 0,
    };
  });

/** legacy 全量替换：把现有明细还原成可比较的“写入形状”。 */
export const toComparableLines = (
  items: IPurchaseOrderItem[] | null | undefined,
): Array<Record<string, unknown>> =>
  (items ?? []).map((item) => ({
    purchase_order_id: item.purchase_order_id,
    product_name: item.product_name,
    quantity: item.quantity,
    unit_cost: item.unit_cost,
    [item.component_id ? "component_id" : "item_id"]:
      item.component_id ?? item.item_id,
  }));

/** DatePicker 值 → `YYYY-MM-DD`（空值返回 null）。 */
export const formatPurchaseDate = (value: unknown): string | null => {
  if (!value) return null;
  if (typeof value === "string") return value.slice(0, 10) || null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? null
      : value.toISOString().slice(0, 10);
  }
  if (typeof value === "object" && "format" in value) {
    const formatter = (value as { format?: unknown }).format;
    if (typeof formatter === "function") {
      return String((formatter as (pattern: string) => string)("YYYY-MM-DD"));
    }
  }
  return null;
};

/** 订单编号展示用（可读单号缺失时回退到 uuid）。 */
export const purchaseOrderLabel = (
  record: Pick<IPurchaseOrder, "readable_id" | "id"> | null | undefined,
): string => record?.readable_id ?? record?.id ?? "";

export interface PurchaseStatusOption {
  label: string;
  value: string;
}

/**
 * 状态选项（A06 状态机口径）。
 *
 * - legacy 路径保留全部选项（旧行为：仍可手工改状态，由触发器处理）；
 * - RPC 路径：草稿只能存草稿或下单；已下单只能在详情页收货；其他终态不可改。
 */
export const allowedPurchaseStatuses = (
  all: PurchaseStatusOption[],
  current: string | null | undefined,
  rpcMode: boolean,
): PurchaseStatusOption[] => {
  if (!rpcMode) return all;

  const status = current ?? "draft";
  if (status === "draft") {
    return all.filter((option) => ["draft", "ordered"].includes(option.value));
  }
  return all.filter((option) => option.value === status);
};
