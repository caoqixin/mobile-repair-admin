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

/** 看板/统计卡片依赖的视图资源（列表页 KPI 卡片 = dashboard_status_stats 等）。 */
export const DASHBOARD_RESOURCES = [
  "dashboard_status_stats",
  "dashboard_financial_summary",
  "dashboard_monthly_stats",
  "dashboard_yearly_stats",
  "dashboard_top_models",
  "dashboard_inventory_summary",
  "dashboard_category_stats",
  "dashboard_fault_stats",
] as const;

export const useTxInvalidation = (): TxInvalidation => {
  const invalidate = useInvalidate();

  /**
   * 失效一个资源的**全部**查询（列表 + 详情 + 统计）。
   *
   * 早期实现按 list/detail 精确失效，出现过两类问题：
   * 1. 没有 id 时 `detail` 会拼出 `.../one/""`，匹配不到任何查询；
   * 2. 列表页顶部的 KPI 卡片是另一个资源（`dashboard_status_stats`），
   *    改完单据后不刷新，用户必须手动点刷新。
   * 统一用 `resourceAll`（资源前缀）失效，代价是一次重新拉取，换来读一致性。
   */
  const touch = async (resource: string): Promise<void> => {
    await invalidate({ resource, invalidates: ["resourceAll"] });
  };

  /** 单据/库存/账目变化后，仪表盘与列表 KPI 一起刷新。 */
  const touchDashboard = async (): Promise<void> => {
    for (const resource of DASHBOARD_RESOURCES) {
      await touch(resource);
    }
  };

  return {
    /** 零售结账：销售单 + 明细 + 商品库存 + 财务流水 + 看板。 */
    afterSalesCheckout: async () => {
      await touch("sales_orders");
      await touch("inventory_items");
      await touch("transactions");
      await touchDashboard();
    },

    /**
     * 维修建单/保存/状态迁移：维修单 + 配件库存（完成扣件）+ 保修（交付生成）
     * + 财务流水（交付记收入）+ 看板/列表 KPI。
     */
    afterRepairWrite: async () => {
      await touch("repair_orders");
      await touch("inventory_components");
      await touch("warranties");
      await touch("transactions");
      await touchDashboard();
    },

    /** 冲销维修单：反向库存流水 + 反向收入 + 单据状态 + 看板。 */
    afterRepairVoid: async () => {
      await touch("repair_orders");
      await touch("inventory_components");
      await touch("transactions");
      await touch("warranties");
      await touchDashboard();
    },

    /** 作废保修：保修 + 关联维修单 + 财务（如回退）+ 看板。 */
    afterWarrantyVoid: async () => {
      await touch("warranties");
      await touch("repair_orders");
      await touch("transactions");
      await touchDashboard();
    },

    /** 新建返修单：维修单 + 保修占用计数 + 看板。 */
    afterRepairReturn: async () => {
      await touch("repair_orders");
      await touch("warranties");
      await touchDashboard();
    },

    /** 采购收货：采购单 + 两类库存 + 入库单 + 看板。 */
    afterPurchaseReceive: async () => {
      await touch("purchase_orders");
      await touch("inventory_components");
      await touch("inventory_items");
      await touch("stock_entries");
      await touchDashboard();
    },

    /** 手工库存变动：两类库存 + 入库单 + 看板。 */
    afterStockAdjust: async () => {
      await touch("inventory_components");
      await touch("inventory_items");
      await touch("stock_entries");
      await touchDashboard();
    },

    /** 手工收支：财务流水 + 看板。 */
    afterManualTransaction: async () => {
      await touch("transactions");
      await touchDashboard();
    },

    /** 配件档案（主档 + 兼容机型）：配件 + 报价 + 看板库存估值。 */
    afterCatalogChange: async () => {
      await touch("inventory_components");
      await touch("inventory_items");
      await touch("quote");
      await touchDashboard();
    },
  };
};
