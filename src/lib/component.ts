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
