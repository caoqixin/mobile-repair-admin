/**
 * CRUD 通知文案（第七阶段 7.12）。
 *
 * 背景：refine 默认通知直接用资源标识拼字符串，例如
 * "Error when creating sales_order (status code: 42501)" + 原始错误 message，
 * 中意混排且暴露技术细节，门店体验很差。
 *
 * 这里把「动作 + 资源 → 文案键」抽成纯函数，页面用 `useMutationNotify()`
 * 注入了本地化通知，错误描述再经 `toServiceError()` 映射为业务语言。
 */
export type MutationKind = "create" | "update" | "delete" | "save";

/** 资源标识 → 实体名称的 i18n 键。未列出的资源回落到「记录」。 */
export const ENTITY_KEYS: Record<string, string> = {
  customers: "notify.entities.customer",
  suppliers: "notify.entities.supplier",
  categories: "notify.entities.category",
  faults: "notify.entities.fault",
  brands: "notify.entities.brand",
  models: "notify.entities.model",
  device_models: "notify.entities.brand",
  profiles: "notify.entities.profile",
  inventory_components: "notify.entities.component",
  inventory_items: "notify.entities.item",
  component_compatibility: "notify.entities.compatibility",
  repair_orders: "notify.entities.repair_order",
  repair_order_parts: "notify.entities.repair_part",
  warranties: "notify.entities.warranty",
  sales_orders: "notify.entities.sales_order",
  sales_order_items: "notify.entities.sales_item",
  purchase_orders: "notify.entities.purchase_order",
  purchase_order_items: "notify.entities.purchase_item",
  stock_entries: "notify.entities.stock_entry",
  stock_entry_items: "notify.entities.stock_entry_item",
  transactions: "notify.entities.transaction",
  document_events: "notify.entities.event",
};

export const entityKey = (resource?: string | null): string =>
  (resource && ENTITY_KEYS[resource]) || "notify.entities.generic";

export const successKey = (kind: MutationKind): string => `notify.${kind}.success`;

export const errorKey = (kind: MutationKind): string => `notify.${kind}.error`;

/** 文案参数：实体名 + （可选）资源名，供 i18n 插值。 */
export const notifyParams = (
  resource: string | undefined,
  translate: (key: string) => string,
): { entity: string } => ({
  entity: translate(entityKey(resource)),
});
