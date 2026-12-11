/**
 * 业务实体类型（第五阶段 5.1 / A19）。
 *
 * 分层原则：
 * - **数据库模型**：`src/types/database.generated.ts`（生成，唯一结构真相）；
 * - **业务实体**：本文件 = 数据库行 + 页面需要的关系字段（`customers`、`models`…）。
 *   可空列保持数据库语义（`null`），不再用"看起来更像业务模型"的手写声明覆盖它；
 * - **表单模型**：`src/types/forms.ts`（表单值可能不完整/字符串与数字混用）；
 * - **写入载荷**：`src/services/types.ts` + `src/lib/*` 的构造函数；
 * - **视图/报表模型**：本文件底部由生成类型派生。
 *
 * 历史问题（A19）：`IRepairOrder` 曾把可读单号声明为 `number`、并声明了数据库
 * 不存在的 `labor_cost` / `parts_cost`。改动后编译期即可发现字段漂移。
 */
import type {
  Enum,
  Insert,
  Row,
  Update,
  ViewRow,
} from "../types/db";

/* ========================================================================== *
 * 1. 枚举（全部来自数据库 enum，不再手写字符串联合）
 * ========================================================================== */

export type UserRole = Enum<"user_role">;
export type OrderStatus = Enum<"order_status">;
export type PartQuality = Enum<"part_quality">;
export type PaymentMethod = Enum<"payment_method">;
export type PoStatus = Enum<"po_status">;
export type StockEntryType = Enum<"stock_entry_type">;
export type TransactionType = Enum<"transaction_type">;
export type WarrantyStatus = Enum<"warranty_status">;

/** 分类类型在数据库中是 text（只有 component/item 两个业务值）。 */
export type CategoryType = "component" | "item";

/** 状态标签（颜色 + i18n 键）。 */
export interface StatusTag {
  label: string;
  color: string;
}

/* ========================================================================== *
 * 2. 表行 + 关联（页面通过 `select=*,relation(...)` 取回的字段）
 * ========================================================================== */

// 2.1 员工与权限 (profiles)
/** `role` 在数据库可为 null：没有角色的账号等于没有权限（fail closed）。 */
export type IProfile = Row<"profiles">;
export type IProfileInsert = Insert<"profiles">;
export type IProfileUpdate = Update<"profiles">;

// 2.2 客户档案 (customers)
export type ICustomer = Row<"customers">;
export type ICustomerInsert = Insert<"customers">;

// 2.3 供应商 (suppliers)
export type ISupplier = Row<"suppliers">;
export type ISupplierInsert = Insert<"suppliers">;

// 2.4 分类 (categories)
export type ICategory = Row<"categories"> & { type: CategoryType | null };
export type ICategoryInsert = Insert<"categories">;

// 2.5 故障类型 (faults)
export type IFault = Row<"faults">;
export type IFaultInsert = Insert<"faults">;

// 2.6 品牌 (brands)
export type IBrand = Row<"brands">;

// 2.7 机型 (models)
export type IDeviceModel = Row<"models"> & {
  /** 关联：`select=*,brands(*)` */
  brands?: IBrand | null;
};
export type IDeviceModelInsert = Insert<"models">;

// 2.8 维修配件 (inventory_components)
export type IInventoryComponent = Row<"inventory_components"> & {
  categories?: ICategory | null;
  suppliers?: ISupplier | null;
};
export type IInventoryComponentInsert = Insert<"inventory_components">;

// 2.9 配件兼容性 (component_compatibility)
export type IComponentCompatibility = Row<"component_compatibility"> & {
  models?: IDeviceModel | null;
  inventory_components?: IInventoryComponent | null;
};

// 2.10 零售商品 (inventory_items)
export type IInventoryItem = Row<"inventory_items"> & {
  categories?: ICategory | null;
};
export type IInventoryItemInsert = Insert<"inventory_items">;

// 2.11 进货单 (purchase_orders)
export type IPurchaseOrder = Row<"purchase_orders"> & {
  suppliers?: ISupplier | null;
  /** 显式外键别名：`creator:profiles!purchase_orders_created_by_fkey` */
  creator?: IProfile | null;
  receiver?: IProfile | null;
  /** 兼容旧查询（P0 之前未指定外键的写法） */
  profiles?: IProfile | null;
  purchase_order_items?: IPurchaseOrderItem[];
  /** 表单 Form.List 用（与数据库行无关） */
  items?: IPurchaseOrderItem[];
};

export type IPurchaseOrderItem = Row<"purchase_order_items"> & {
  inventory_components?: IInventoryComponent | null;
  inventory_items?: IInventoryItem | null;
};

// 2.12 入库记录 (stock_entries)
export type IStockEntry = Row<"stock_entries"> & {
  profiles?: IProfile | null;
  stock_entry_items?: IStockEntryItem[];
};

export type IStockEntryItem = Row<"stock_entry_items"> & {
  inventory_components?: IInventoryComponent | null;
  inventory_items?: IInventoryItem | null;
};

// 2.13 维修订单 (repair_orders)
export type IRepairOrder = Row<"repair_orders"> & {
  customers?: ICustomer | null;
  models?: IDeviceModel | null;
  profiles?: Pick<IProfile, "id" | "full_name" | "email"> | null;
  repair_order_parts?: IRepairOrderPart[];
  /** 原单保修：`warranties!repair_orders_warranty_id_fkey` */
  source_warranty?: IWarrantySummary | null;
  /** 本单产生的保修：`warranties!warranties_repair_order_id_fkey` */
  own_warranty?: IWarrantySummary | null;
};

export type IRepairOrderPart = Row<"repair_order_parts"> & {
  inventory_components?: IInventoryComponent | null;
};

// 2.14 零售订单 (sales_orders)
export type ISalesOrder = Row<"sales_orders"> & {
  customers?: ICustomer | null;
  profiles?: IProfile | null;
  sales_order_items?: ISalesOrderItem[];
};

export type ISalesOrderItem = Row<"sales_order_items"> & {
  inventory_items?: IInventoryItem | null;
};

// 2.15 财务流水 (transactions)
export type ITransaction = Row<"transactions"> & {
  profiles?: IProfile | null;
  /** 关联单据仅取单号，避免把整单嵌入列表（A20） */
  repair_orders?: Pick<IRepairOrder, "readable_id"> | null;
  sales_orders?: Pick<ISalesOrder, "readable_id"> | null;
};

// 2.16 保修单 (warranties)
export type IWarranty = Row<"warranties"> & {
  repair_orders?: IRepairOrder | null;
  customers?: ICustomer | null;
};

/** 保修的最小投影（详情/打印/返修按钮共用）。 */
export type IWarrantySummary = Pick<
  Row<"warranties">,
  "id" | "readable_id" | "status" | "end_date"
>;

/* ========================================================================== *
 * 3. 视图（报表与伙伴报价）
 * ========================================================================== */

/** 伙伴库存报价视图（只含安全字段，不含成本与精确库存）。 */
export type IPartnerInventoryView = ViewRow<"partner_inventory_view">;

export type IYearlyStats = ViewRow<"dashboard_yearly_stats">;
export type IMonthlyStats = ViewRow<"dashboard_monthly_stats">;
export type IStatusStats = ViewRow<"dashboard_status_stats">;
export type ITopModels = ViewRow<"dashboard_top_models">;
export type IInventorySummary = ViewRow<"dashboard_inventory_summary">;
export type ICategoryStats = ViewRow<"dashboard_category_stats">;
export type IFinancialSummary = ViewRow<"dashboard_financial_summary">;

/** 4.3 经营概览（v_business_overview）。 */
export type IBusinessOverview = ViewRow<"v_business_overview">;

/** 维修毛利（v_repair_order_margins）。 */
export type IRepairOrderMargin = ViewRow<"v_repair_order_margins">;
/** 零售毛利（v_retail_order_margins）。 */
export type IRetailOrderMargin = ViewRow<"v_retail_order_margins">;

/* ========================================================================== *
 * 4. 图表模型（页面派生，不是数据库行）
 * ========================================================================== */

export interface IRepairStatusStats {
  name: string;
  value: number;
  color: string;
}

export interface IFaultModelBreakdown {
  model_name: string;
  count: number;
}

/** 故障统计视图行 + 页面解析出的机型明细。 */
export type IFaultStats = ViewRow<"dashboard_fault_stats"> & {
  parsed_breakdown: IFaultModelBreakdown[];
};
