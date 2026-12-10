import { describe, expect, it } from "vitest";
import {
  buildRepairOrderCreatePayload,
  buildRepairOrderPartsPayload,
  joinFaultLabels,
  normalizeOptionalText,
  normalizePartsInput,
  type RepairOrderFormValues,
} from "../../src/lib/repair-order";

describe("维修建单载荷（A13 回归）", () => {
  const baseValues: RepairOrderFormValues = {
    customer_id: "customer-1",
    model_id: 42,
    imei_sn: "SN-0001",
    problem_description: [
      { label: "屏幕", value: 1 },
      { label: "电池", value: 2 },
    ],
    additional_notes: "  客户保留贴膜，后盖有划痕  ",
    status: "approved",
    total_price: 120,
    deposit: 20,
  };

  it("把 additional_notes 原样写入载荷（不再静默丢失）", () => {
    const payload = buildRepairOrderCreatePayload(baseValues, "tech-1");

    expect(payload.additional_notes).toBe("客户保留贴膜，后盖有划痕");
    expect(payload).toMatchObject({
      customer_id: "customer-1",
      model_id: 42,
      imei_sn: "SN-0001",
      problem_description: "屏幕,电池",
      status: "approved",
      total_price: 120,
      deposit: 20,
      technician_id: "tech-1",
    });
  });

  it("空备注存 null，保持空值向后兼容", () => {
    expect(normalizeOptionalText("   ")).toBeNull();
    expect(normalizeOptionalText(null)).toBeNull();
    expect(normalizeOptionalText(undefined)).toBeNull();
    expect(
      buildRepairOrderCreatePayload({ ...baseValues, additional_notes: "" })
        .additional_notes,
    ).toBeNull();
  });

  it("故障描述兼容 labelInValue 数组和历史纯文本", () => {
    expect(joinFaultLabels([{ label: " 屏幕 " }, { label: "" }])).toBe("屏幕");
    expect(joinFaultLabels("屏幕,电池")).toBe("屏幕,电池");
    expect(joinFaultLabels(undefined)).toBe("");
    expect(joinFaultLabels(["屏幕", "电池"])).toBe("屏幕,电池");
  });

  it("金额缺失时落 0，不写入 NaN", () => {
    const payload = buildRepairOrderCreatePayload({
      ...baseValues,
      total_price: undefined,
      deposit: Number.NaN,
    });

    expect(payload.total_price).toBe(0);
    expect(payload.deposit).toBe(0);
  });

  it("没有 identity 时 technician_id 为 null 而不是 undefined", () => {
    expect(
      buildRepairOrderCreatePayload(baseValues, undefined).technician_id,
    ).toBeNull();
  });
});

describe("维修配件载荷", () => {
  it("过滤未选配件的空行并给出默认数量/价格", () => {
    const parts = normalizePartsInput([
      { component_id: "part-a", quantity: 2, unit_price: 30 },
      { component_id: "", quantity: 1, unit_price: 10 },
      { component_id: null, quantity: 3 },
      { component_id: "part-b", quantity: 0, unit_price: Number.NaN },
    ]);

    expect(parts).toEqual([
      { component_id: "part-a", quantity: 2, unit_price: 30 },
      { component_id: "part-b", quantity: 1, unit_price: 0 },
    ]);
  });

  it("映射成 repair_order_parts 插入载荷", () => {
    expect(
      buildRepairOrderPartsPayload("order-1", [
        { component_id: "part-a", quantity: 2, unit_price: 30 },
        { component_id: "", quantity: 1, unit_price: 10 },
      ]),
    ).toEqual([
      {
        repair_order_id: "order-1",
        component_id: "part-a",
        quantity: 2,
        unit_price: 30,
      },
    ]);

    expect(buildRepairOrderPartsPayload("order-1", undefined)).toEqual([]);
    expect(buildRepairOrderPartsPayload("order-1", null)).toEqual([]);
  });
});
