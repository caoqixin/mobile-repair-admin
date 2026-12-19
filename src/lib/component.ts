import type { CrudFilters } from "@refinedev/core";

/**
 * 配件与兼容机型载荷构造（A15）。
 *
 * 页面只负责取表单值，这里统一：
 * - 主档字段白名单（不把 brand_id / model_id / stock_quantity 传给数据库）；
 * - 机型 id 归一与去重；
 * - legacy 路径的兼容关系差集计算（RPC 路径由服务端差集完成）。
 */
export type ComponentFormValues = {
  sku?: unknown;
  name?: unknown;
  category_id?: unknown;
  supplier_id?: unknown;
  quality?: unknown;
  cost_price?: unknown;
  suggested_repair_price?: unknown;
  partner_repair_price?: unknown;
  /** 表单里还可能带 brand_id/model_id/stock_quantity 等非主档字段 */
  [key: string]: unknown;
};

export type ComponentHeader = {
  sku: string;
  name: string;
  category_id: number | null;
  supplier_id: string | null;
  quality: string;
  cost_price: number;
  suggested_repair_price: number;
  partner_repair_price: number | null;
};

const toNumber = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const toOptionalNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export const buildComponentHeader = (
  values: ComponentFormValues,
): ComponentHeader => ({
  sku: String(values.sku ?? "").trim(),
  name: String(values.name ?? "").trim(),
  category_id: toOptionalNumber(values.category_id),
  supplier_id: values.supplier_id ? String(values.supplier_id) : null,
  quality: String(values.quality ?? "compatibile"),
  cost_price: toNumber(values.cost_price),
  suggested_repair_price: toNumber(values.suggested_repair_price),
  partner_repair_price: toOptionalNumber(values.partner_repair_price),
});

/** 机型 id 归一：去空、去重、保持升序，避免重复关系与顺序抖动。 */
export const normalizeModelIds = (value: unknown): number[] => {
  const raw = Array.isArray(value) ? value : value == null ? [] : [value];
  const ids = raw
    .map((item) => {
      if (item && typeof item === "object" && "value" in item) {
        return Number((item as { value: unknown }).value);
      }
      return Number(item);
    })
    .filter((id) => Number.isInteger(id) && id > 0);
  return Array.from(new Set(ids)).sort((a, b) => a - b);
};

export type CompatibilityRow = { id?: number | string; model_id: number };

/** legacy 路径：计算需要删除的关系行 id 与需要新增的机型 id。 */
export const diffCompatibility = (
  current: CompatibilityRow[],
  nextModelIds: number[],
): { toDeleteIds: Array<number | string>; toInsertModelIds: number[] } => {
  const next = new Set(nextModelIds);
  const currentModelIds = new Set(current.map((row) => row.model_id));

  return {
    toDeleteIds: current
      .filter((row) => !next.has(row.model_id))
      .map((row) => row.id)
      .filter((id): id is number | string => id !== undefined && id !== null),
    toInsertModelIds: nextModelIds.filter((id) => !currentModelIds.has(id)),
  };
};

/** 库存筛选：全部 / 有货 / 没货（与列表页控件一一对应）。 */
export type StockFilter = "all" | "in_stock" | "out_of_stock";

/** 启用状态筛选：只显示启用 / 只看停用 / 全部。 */
export type ActiveFilter = "active" | "inactive" | "all";

export type SimpleFilter = CrudFilters[number];

/**
 * 把配件列表的库存/启用筛选转成 Refine 过滤器。
 *
 * - 有货：stock_quantity > 0
 * - 没货：stock_quantity <= 0（含历史负库存，避免漏掉异常数据）
 * - 启用状态：active → is_active = true；inactive → false；all → 不加条件
 */
export const buildComponentFilters = (
  stock: StockFilter,
  active: ActiveFilter,
): SimpleFilter[] => {
  const filters: SimpleFilter[] = [];

  if (stock === "in_stock") {
    filters.push({ field: "stock_quantity", operator: "gt", value: 0 });
  } else if (stock === "out_of_stock") {
    filters.push({ field: "stock_quantity", operator: "lte", value: 0 });
  }

  if (active === "active") {
    filters.push({ field: "is_active", operator: "eq", value: true });
  } else if (active === "inactive") {
    filters.push({ field: "is_active", operator: "eq", value: false });
  }

  return filters;
};


/**
 * 配件下拉选项文案（8.4）：`名称 · SKU`。
 *
 * 修复：维修建单的配件下拉之前没有 optionLabel，界面只显示 UUID，完全无法辨认。
 * 统一走这个纯函数（create / edit / 入库表单共用）。
 */
export const componentOptionLabel = (item: {
  name?: string | null;
  sku?: string | null;
}): string => {
  const name = (item.name ?? "").trim();
  const sku = (item.sku ?? "").trim();
  if (name && sku) return `${name} · ${sku}`;
  return name || sku;
};

/**
 * 配件搜索过滤器：按名称或 SKU 模糊匹配（空关键字返回空数组，
 * 避免 Refine 把空字符串当成 contains 条件发出去）。
 */
export const componentSearchFilters = (
  value: string | undefined,
): Array<{ field: string; operator: "contains"; value: string }> => {
  const keyword = (value ?? "").trim();
  if (!keyword) return [];
  return [
    { field: "name", operator: "contains", value: keyword },
    { field: "sku", operator: "contains", value: keyword },
  ];
};
