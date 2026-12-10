import type { PaymentMethod } from "../interface";
import { callRpc } from "./client";
import type {
  CheckoutLineInput,
  ComponentHeaderInput,
  PurchaseLineInput,
  RepairHeaderInput,
  RepairPartInput,
  RpcEnvelope,
  SalesCheckoutInput,
  StockAdjustLineInput,
} from "./types";

// --- 零售 -------------------------------------------------------------------
export const salesCheckout = async (
  input: SalesCheckoutInput,
): Promise<RpcEnvelope> => {
  const lines: CheckoutLineInput[] = input.lines.map((line) => ({
    item_id: line.item_id,
    quantity: line.quantity,
  }));

  return callRpc<RpcEnvelope>("api_sales_checkout", {
    p_payment_method: input.paymentMethod,
    p_lines: lines,
  });
};

// --- 维修 -------------------------------------------------------------------
export const repairCreate = async (input: {
  header: RepairHeaderInput;
  parts: RepairPartInput[];
}): Promise<RpcEnvelope> =>
  callRpc<RpcEnvelope>("api_repair_create", {
    p_header: input.header,
    p_parts: input.parts,
  });

export const repairSave = async (input: {
  id: string;
  expectedVersion: number;
  header: RepairHeaderInput;
  parts: RepairPartInput[] | null;
  toStatus?: string | null;
}): Promise<RpcEnvelope> =>
  callRpc<RpcEnvelope>("api_repair_save", {
    p_id: input.id,
    p_expected_version: input.expectedVersion,
    p_header: input.header,
    p_parts: input.parts,
    p_to_status: input.toStatus ?? null,
  });

export const repairTransition = async (input: {
  id: string;
  expectedVersion: number;
  toStatus: string;
  reason?: string;
}): Promise<RpcEnvelope> =>
  callRpc<RpcEnvelope>("api_repair_transition", {
    p_id: input.id,
    p_expected_version: input.expectedVersion,
    p_to_status: input.toStatus,
    p_reason: input.reason ?? null,
  });

export const repairCreateReturn = async (input: {
  warrantyId: string;
  problemDescription?: string;
}): Promise<RpcEnvelope> =>
  callRpc<RpcEnvelope>("api_repair_create_return", {
    p_warranty_id: input.warrantyId,
    p_problem_description: input.problemDescription ?? null,
  });

export const documentVoid = async (input: {
  entity: "repair_order";
  id: string;
  reason: string;
}): Promise<RpcEnvelope> =>
  callRpc<RpcEnvelope>("api_document_void", {
    p_entity: input.entity,
    p_id: input.id,
    p_reason: input.reason,
  });

// --- 保修 -------------------------------------------------------------------
export const warrantyVoid = async (input: {
  id: string;
  reason: string;
}): Promise<RpcEnvelope> =>
  callRpc<RpcEnvelope>("api_warranty_void", {
    p_id: input.id,
    p_reason: input.reason,
  });

// --- 采购与库存 -------------------------------------------------------------
export const purchaseSave = async (input: {
  id: string | null;
  expectedVersion: number | null;
  header: Record<string, unknown>;
  lines: PurchaseLineInput[];
}): Promise<RpcEnvelope> =>
  callRpc<RpcEnvelope>("api_purchase_save", {
    p_id: input.id,
    p_expected_version: input.expectedVersion,
    p_header: input.header,
    p_lines: input.lines,
  });

export const purchaseOrder = async (input: {
  id: string;
  expectedVersion: number;
}): Promise<RpcEnvelope> =>
  callRpc<RpcEnvelope>("api_purchase_order", {
    p_id: input.id,
    p_expected_version: input.expectedVersion,
  });

export const purchaseReceive = async (input: {
  id: string;
  expectedVersion: number;
}): Promise<RpcEnvelope> =>
  callRpc<RpcEnvelope>("api_purchase_receive", {
    p_id: input.id,
    p_expected_version: input.expectedVersion,
  });

export const stockAdjust = async (input: {
  entries: StockAdjustLineInput[];
  reason: string;
}): Promise<RpcEnvelope> => {
  const entries = input.entries.map((entry) => ({
    component_id: entry.component_id ?? null,
    item_id: entry.item_id ?? null,
    direction: entry.direction,
    quantity: entry.quantity,
    unit_cost: entry.unit_cost ?? 0,
    reason: entry.reason || input.reason,
  }));

  return callRpc<RpcEnvelope>("api_stock_adjust", { p_entries: entries });
};

export const transactionCreate = async (input: {
  type: "income" | "expense";
  category: string;
  amount: number;
  paymentMethod: PaymentMethod;
  description?: string | null;
}): Promise<RpcEnvelope> =>
  callRpc<RpcEnvelope>("api_transaction_create", {
    p_type: input.type,
    p_category: input.category,
    p_amount: input.amount,
    p_payment_method: input.paymentMethod,
    p_description: input.description ?? null,
  });

export const openingBalanceRegister = async (
  entries: Array<{ kind: "component" | "item"; id: string }>,
): Promise<RpcEnvelope> =>
  callRpc<RpcEnvelope>("api_opening_balance_register", {
    p_entries: entries,
  });

// --- 配件档案（主档 + 兼容机型原子保存） -------------------------------------
export const componentSave = async (input: {
  id: string | null;
  header: ComponentHeaderInput;
  modelIds: number[];
}): Promise<RpcEnvelope> =>
  callRpc<RpcEnvelope>("api_component_save", {
    p_id: input.id,
    p_header: input.header,
    p_model_ids: input.modelIds,
  });

export const componentDelete = async (input: {
  id: string;
}): Promise<RpcEnvelope> =>
  callRpc<RpcEnvelope>("api_component_delete", {
    p_id: input.id,
  });
