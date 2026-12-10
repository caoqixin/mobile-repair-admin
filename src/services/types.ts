import type { PaymentMethod } from "../interface";

/** 所有 RPC 的统一返回包装（新增字段只做加法） */
export interface RpcEnvelope {
  schema_version: number;
  request_key: string;
  document?: {
    id: string;
    readable_id?: string;
    status?: string;
    version?: number;
    total_amount?: number;
    warranty_id?: string;
  };
  effects?: Record<string, unknown>;
}

export interface CheckoutLineInput {
  item_id: string;
  quantity: number;
}

export interface SalesCheckoutInput {
  paymentMethod: PaymentMethod;
  lines: CheckoutLineInput[];
}

export interface RepairPartInput {
  component_id: string;
  quantity: number;
  unit_price: number;
}

export interface RepairHeaderInput {
  customer_id?: string;
  model_id?: number;
  technician_id?: string;
  imei_sn?: string | null;
  problem_description?: string;
  additional_notes?: string | null;
  total_price?: number;
  deposit?: number;
  payment_method?: PaymentMethod;
  warranty_duration_days?: number;
  status?: string;
}

export interface PurchaseLineInput {
  component_id?: string | null;
  item_id?: string | null;
  product_name?: string | null;
  quantity: number;
  unit_cost: number;
}

export interface StockAdjustLineInput {
  component_id?: string | null;
  item_id?: string | null;
  direction: "in" | "out";
  quantity: number;
  unit_cost?: number;
  reason: string;
}

export interface ComponentHeaderInput {
  sku: string;
  name: string;
  category_id: number | null;
  supplier_id: string | null;
  quality: string;
  cost_price: number;
  suggested_repair_price: number;
  partner_repair_price: number | null;
}
