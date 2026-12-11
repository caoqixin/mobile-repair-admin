import { useInvalidate } from "@refinedev/core";

/**
 * 业务动作 → 缓存失效（第五阶段 5.5）。
 *
 * 背景：RPC 成功后页面只导航或只刷新了当前资源，其它被同一事务改动的资源
 * （库存、流水、保修、入库单）会保留旧数据，用户来回切页时看到过期读取。
 *
 * 这里把"一个业务动作影响哪些资源"集中成一张表，页面不再各自拼
 * `invalidate({ resource, invalidates })`。规则：
 * - 只失效**同一事务实际写过的表**（不多刷，避免全量刷新）；
 * - 详情页用 `id` 精确失效，列表用 `list`；
 * - 视图（dashboard_*）不在这里失效：它们只在对应页面挂载时请求。
 */
export interface TxInvalidation {
  afterSalesCheckout: () => Promise<void>;
  afterRepairWrite: (id?: string | null) => Promise<void>;
  afterRepairVoid: (id?: string | null) => Promise<void>;
  afterWarrantyVoid: (id?: string | null) => Promise<void>;
  afterRepairReturn: () => Promise<void>;
  afterPurchaseReceive: (id?: string | null) => Promise<void>;
  afterStockAdjust: () => Promise<void>;
  afterManualTransaction: () => Promise<void>;
  afterCatalogChange: (id?: string | null) => Promise<void>;
}

export const useTxInvalidation = (): TxInvalidation => {
  const invalidate = useInvalidate();

  const touch = async (
    resource: string,
    invalidates: Array<"list" | "detail" | "many" | "all">,
    id?: string | null,
  ): Promise<void> => {
    await invalidate({
      resource,
      invalidates,
      ...(id ? { id } : {}),
    });
  };

  return {
    /** 零售结账：销售单 + 明细 + 商品库存 + 财务流水。 */
    afterSalesCheckout: async () => {
      await touch("sales_orders", ["list"]);
      await touch("inventory_items", ["list"]);
      await touch("transactions", ["list"]);
    },

    /** 维修建单/保存/状态迁移：维修单本身 + 配件库存（完成时扣件）。 */
    afterRepairWrite: async (id) => {
      await touch("repair_orders", ["list", "detail"], id);
      await touch("inventory_components", ["list"], null);
    },

    /** 冲销已完成维修单：反向库存流水 + 反向收入 + 单据状态。 */
    afterRepairVoid: async (id) => {
      await touch("repair_orders", ["list", "detail"], id);
      await touch("inventory_components", ["list"], null);
      await touch("transactions", ["list"], null);
      await touch("warranties", ["list"], null);
    },

    /** 作废保修：保修状态 + 关联维修单展示。 */
    afterWarrantyVoid: async (id) => {
      await touch("warranties", ["list", "detail"], id);
      await touch("repair_orders", ["detail"], null);
    },

    /** 新建返修单：维修单列表 + 保修占用计数。 */
    afterRepairReturn: async () => {
      await touch("repair_orders", ["list"], null);
      await touch("warranties", ["list"], null);
    },

    /** 采购收货：采购单 + 两类库存 + 入库单。 */
    afterPurchaseReceive: async (id) => {
      await touch("purchase_orders", ["list", "detail"], id);
      await touch("inventory_components", ["list"], null);
      await touch("inventory_items", ["list"], null);
      await touch("stock_entries", ["list"], null);
    },

    /** 手工库存变动：两类库存 + 入库单。 */
    afterStockAdjust: async () => {
      await touch("inventory_components", ["list"], null);
      await touch("inventory_items", ["list"], null);
      await touch("stock_entries", ["list"], null);
    },

    /** 手工收支：财务流水（Dashboard 概览下次挂载时重新请求）。 */
    afterManualTransaction: async () => {
      await touch("transactions", ["list"], null);
    },

    /** 配件档案（主档 + 兼容机型）：配件列表与报价视图。 */
    afterCatalogChange: async (id) => {
      await touch("inventory_components", ["list", "detail"], id);
      await touch("quote", ["list"], null);
    },
  };
};
