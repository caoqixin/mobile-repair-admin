import type { IRepairOrderPart, OrderStatus } from "../interface";
import type { RepairPartInput } from "../services/types";

/**
 * 维修建单表单值 -> 数据库载荷
 *
 * 这里集中处理容易漏字段的映射（A13: additional_notes 曾在核对后被丢弃）。
 * 纯函数，便于用单元测试锁定“表单有值就必须写入”的回归。
 */
export interface RepairOrderPartInput {
  /** 兼容纯字符串与 AntD labelInValue。 */
  component_id?: string | { value?: string; label?: string } | null;
  quantity?: number | null;
  unit_price?: number | null;
}

export interface RepairOrderFormValues {
  customer_id?: string | null;
  model_id?: number | null;
  imei_sn?: string | null;
  problem_description?: unknown;
  additional_notes?: string | null;
  status?: OrderStatus;
  total_price?: number | null;
  deposit?: number | null;
  parts?: RepairOrderPartInput[] | null;
}

export interface RepairOrderCreatePayload {
  customer_id: string | null;
  model_id: number | null;
  imei_sn: string | null;
  problem_description: string;
  additional_notes: string | null;
  status: OrderStatus | undefined;
  total_price: number;
  deposit: number;
  technician_id: string | null;
}

export interface RepairOrderPartPayload {
  repair_order_id: string;
  component_id: string;
  quantity: number;
  unit_price: number;
}

/** 故障选择器是 labelInValue 多选；兼容历史纯文本值。 */
export const joinFaultLabels = (value: unknown): string => {
  if (typeof value === "string") return value.trim();
  if (!Array.isArray(value)) return "";

  return value
    .map((option) => {
      if (option && typeof option === "object" && "label" in option) {
        return String((option as { label?: unknown }).label ?? "").trim();
      }
      return String(option ?? "").trim();
    })
    .filter((label) => label.length > 0)
    .join(",");
};

/** 空字符串统一存 null，避免详情页出现空行。 */
export const normalizeOptionalText = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

/**
 * 过滤掉未选配件的空行，并给出安全的默认数量/单价。
 * 输出只保留 `component_id/quantity/unit_price`（不带表单里的其他字段）。
 */
export const normalizePartsInput = (
  parts: RepairOrderPartInput[] | null | undefined,
): RepairPartInput[] => {
  if (!Array.isArray(parts)) return [];

  return parts
    .map((part): RepairPartInput | null => {
      const raw = part?.component_id;
      const componentId =
        typeof raw === "string" ? raw : (raw?.value ?? undefined);
      if (!componentId) return null;

      const quantity = Number(part.quantity);
      const unitPrice = Number(part.unit_price);
      return {
        component_id: componentId,
        quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
        unit_price: Number.isFinite(unitPrice) ? unitPrice : 0,
      };
    })
    .filter((part): part is RepairPartInput => part !== null);
};

/** 配件小计（数量 × 单价）；数量缺省按 1，与表单默认值一致。 */
export const partsSubtotal = (
  parts: RepairOrderPartInput[] | null | undefined,
): number =>
  (parts ?? []).reduce((sum, part) => {
    const price = Number(part?.unit_price) || 0;
    const quantity = Number(part?.quantity) || 1;
    return sum + price * quantity;
  }, 0);

/** 数据库配件行 → 表单回显值（labelInValue + 名称快照）。 */
export const toRepairPartsFormValues = (
  parts: IRepairOrderPart[] | null | undefined,
): RepairOrderPartInput[] =>
  (parts ?? []).map((part) => {
    const component = part.inventory_components;
    return {
      component_id: {
        value: part.component_id ?? undefined,
        // 用快照名称回显：库存为 0 的配件不会出现在下拉选项里，避免显示 UUID
        label: component ? `${component.sku} --- ${component.name}` : undefined,
      },
      quantity: part.quantity ?? 0,
      unit_price: part.unit_price ?? 0,
    };
  });

/** 表单配件 → `repair_order_parts` 写入行（legacy 全删全加）。 */
export const buildRepairOrderPartsPayload = (
  repairOrderId: string,
  parts: RepairOrderPartInput[] | null | undefined,
): RepairOrderPartPayload[] =>
  normalizePartsInput(parts).map((part) => ({
    repair_order_id: repairOrderId,
    component_id: part.component_id,
    quantity: part.quantity,
    unit_price: part.unit_price,
  }));

export const buildRepairOrderCreatePayload = (
  values: RepairOrderFormValues,
  technicianId?: string | null,
): RepairOrderCreatePayload => {
  const totalPrice = Number(values.total_price);
  const deposit = Number(values.deposit);

  return {
    customer_id: values.customer_id ?? null,
    model_id: values.model_id ?? null,
    imei_sn: values.imei_sn ?? null,
    problem_description: joinFaultLabels(values.problem_description),
    additional_notes: normalizeOptionalText(values.additional_notes),
    status: values.status,
    total_price: Number.isFinite(totalPrice) ? totalPrice : 0,
    deposit: Number.isFinite(deposit) ? deposit : 0,
    technician_id: technicianId ?? null,
  };
};
