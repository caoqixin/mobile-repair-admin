import type { PaymentMethod } from "../interface";

/** 所有 RPC 的统一返回包装（新增字段只做加法） */
export type RpcEnvelope = {
  schema_version: number;
  request_key: string;
  document?: {
    id: string;
    readable_id?: string;
    status?: string;
    version?: number;
    total_amount?: number;
    warranty_id?: string;
    /** 配件删除：是否物理删除 / 是否改为停用 */
    deleted?: boolean;
    deactivated?: boolean;
    /** 配件启用状态 */
    is_active?: boolean;
  };
  effects?: Record<string, unknown>;
};

export type CheckoutLineInput = {
  item_id: string;
  quantity: number;
};

export type SalesCheckoutInput = {
  paymentMethod: PaymentMethod;
  lines: CheckoutLineInput[];
};

export type RepairPartInput = {
  component_id: string;
  quantity: number;
  unit_price: number;
};

export type RepairHeaderInput = {
  customer_id?: string | null;
  model_id?: number | null;
  technician_id?: string | null;
  imei_sn?: string | null;
  problem_description?: string;
  additional_notes?: string | null;
  total_price?: number;
  deposit?: number;
  payment_method?: PaymentMethod;
  warranty_duration_days?: number;
  status?: string;
};

/** 采购单头（草稿保存 / 下单）：只允许这些列，避免前端传库存等无关字段。 */
export type PurchaseHeaderInput = {
  supplier_id?: string | null;
  status?: string | null;
  expected_arrival_date?: string | null;
};

export type PurchaseLineInput = {
  component_id?: string | null;
  item_id?: string | null;
  product_name?: string | null;
  quantity: number;
  unit_cost: number;
};

/** 库存调整原因分类（与数据库 stock_entries.reason_code CHECK 一致）。 */
export type StockReasonCode =
  | "scrap"
  | "internal_use"
  | "repair_use"
  | "supplier_return"
  | "loan"
  | "other";

export type StockAdjustLineInput = {
  component_id?: string | null;
  item_id?: string | null;
  direction: "in" | "out";
  quantity: number;
  unit_cost?: number;
  reason: string;
  /** 原因分类：报废/领用/维修/退货/外借/其他 */
  reason_code?: StockReasonCode;
  /** 维修使用（不录维修单）时可同时记一笔维修收入 */
  income_amount?: number;
  payment_method?: PaymentMethod;
};

export type ComponentHeaderInput = {
  sku: string;
  name: string;
  category_id: number | null;
  supplier_id: string | null;
  quality: string;
  cost_price: number;
  suggested_repair_price: number;
  partner_repair_price: number | null;
};
