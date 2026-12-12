/**
 * 报价助手：筛选与派生值的纯逻辑（7.9）。
 *
 * 报价列表按机型一次性取回（不分页），因此库存/分类筛选在客户端完成：
 * 无需额外请求，员工与合作伙伴（视图）用同一套逻辑。
 */
export type QuoteStockFilter = "all" | "in_stock" | "out_of_stock";

export interface QuoteFilterableRow {
  /** 伙伴视图行 */
  in_stock?: boolean | null;
  category_id?: number | null;
  category_name?: string | null;
  /** 员工侧联表行 */
  inventory_components?: {
    stock_quantity?: number | null;
    categories?: { id?: number | null; name?: string | null } | null;
  } | null;
}

export interface QuoteFilters {
  stock: QuoteStockFilter;
  /** 分类 id；null/undefined 表示不过滤 */
  categoryId?: number | null;
}

export const isQuoteRowInStock = (
  row: QuoteFilterableRow,
  isPartner: boolean,
): boolean =>
  isPartner
    ? row.in_stock === true
    : (row.inventory_components?.stock_quantity ?? 0) > 0;

export const quoteRowCategory = (
  row: QuoteFilterableRow,
  isPartner: boolean,
): { id?: number | null; name?: string | null } | null => {
  if (isPartner) {
    return row.category_id == null && !row.category_name
      ? null
      : { id: row.category_id ?? null, name: row.category_name ?? null };
  }
  const category = row.inventory_components?.categories ?? null;
  return category
    ? { id: category.id ?? null, name: category.name ?? null }
    : null;
};

export const filterQuoteRows = <T extends QuoteFilterableRow>(
  rows: T[],
  filters: QuoteFilters,
  isPartner: boolean,
): T[] =>
  rows.filter((row) => {
    if (filters.stock === "in_stock" && !isQuoteRowInStock(row, isPartner)) {
      return false;
    }
    if (filters.stock === "out_of_stock" && isQuoteRowInStock(row, isPartner)) {
      return false;
    }
    if (filters.categoryId != null) {
      const category = quoteRowCategory(row, isPartner);
      if (category?.id !== filters.categoryId) return false;
    }
    return true;
  });

/** 分类下拉：从当前结果去重得到（合作伙伴没有 categories 表的读权限）。 */
export const quoteCategoryOptions = <T extends QuoteFilterableRow>(
  rows: T[],
  isPartner: boolean,
): Array<{ value: number; label: string }> => {
  const seen = new Map<number, string>();
  for (const row of rows) {
    const category = quoteRowCategory(row, isPartner);
    if (category?.id != null && category.name) {
      seen.set(category.id, category.name);
    }
  }
  return Array.from(seen.entries())
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
};
