import type { OrderStatus } from "../interface";

/**
 * 维修建单表单值 -> 数据库载荷
 *
 * 这里集中处理容易漏字段的映射（A13: additional_notes 曾在核对后被丢弃）。
 * 纯函数，便于用单元测试锁定“表单有值就必须写入”的回归。
 */
export interface RepairOrderPartInput {
  component_id?: string | { value?: string } | null;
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

/** 过滤掉未选配件的空行，并给出安全的默认数量/单价。 */
export const normalizePartsInput = (
  parts: RepairOrderPartInput[] | null | undefined,
): RepairOrderPartInput[] => {
  if (!Array.isArray(parts)) return [];

  return parts
    .map((part) => {
      const componentId =
        typeof part?.component_id === "string"
          ? part.component_id
          : part?.component_id?.value;
      return { ...part, component_id: componentId };
    })
    .filter(
      (part) =>
        part && typeof part.component_id === "string" && part.component_id !== "",
    )
    .map((part) => {
      const quantity = Number(part.quantity);
      const unitPrice = Number(part.unit_price);
      return {
        component_id: part.component_id as string,
        quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
        unit_price: Number.isFinite(unitPrice) ? unitPrice : 0,
      };
    });
};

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

export const buildRepairOrderPartsPayload = (
  repairOrderId: string,
  parts: RepairOrderPartInput[] | null | undefined,
): RepairOrderPartPayload[] =>
  normalizePartsInput(parts).map((part) => ({
    repair_order_id: repairOrderId,
    component_id: part.component_id as string,
    quantity: part.quantity as number,
    unit_price: part.unit_price as number,
  }));
