import { describe, expect, it } from "vitest";
import {
  REPAIR_TRANSITIONS,
  allowedRepairStatuses,
  canCancelRepair,
  canVoidRepair,
  isRepairEditable,
  isRepairTransitionAllowed,
} from "../../src/lib/repair-status";

/**
 * 维修状态机（与数据库 app_repair_transition_allowed 保持一致）。
 */
describe("isRepairTransitionAllowed", () => {
  it("允许矩阵内的迁移", () => {
    expect(isRepairTransitionAllowed("pending_check", "approved")).toBe(true);
    expect(isRepairTransitionAllowed("pending_check", "pending_quote")).toBe(
      true,
    );
    expect(isRepairTransitionAllowed("approved", "repairing")).toBe(true);
    expect(isRepairTransitionAllowed("repairing", "completed")).toBe(true);
    expect(isRepairTransitionAllowed("waiting_parts", "repairing")).toBe(true);
    expect(isRepairTransitionAllowed("completed", "delivered")).toBe(true);
  });

  it("拒绝矩阵外的迁移", () => {
    expect(isRepairTransitionAllowed("approved", "delivered")).toBe(false);
    expect(isRepairTransitionAllowed("completed", "repairing")).toBe(false);
    expect(isRepairTransitionAllowed("delivered", "repairing")).toBe(false);
    expect(isRepairTransitionAllowed("cancelled", "approved")).toBe(false);
    expect(isRepairTransitionAllowed(null, "approved")).toBe(false);
  });

  it("同状态视为合法（保存但不迁移）", () => {
    expect(isRepairTransitionAllowed("approved", "approved")).toBe(true);
  });

  it("终态没有后续迁移", () => {
    expect(REPAIR_TRANSITIONS.delivered).toEqual([]);
    expect(REPAIR_TRANSITIONS.cancelled).toEqual([]);
  });
});

describe("allowedRepairStatuses", () => {
  it("下拉包含当前状态与合法目标", () => {
    expect(allowedRepairStatuses("approved").sort()).toEqual(
      ["approved", "cancelled", "completed", "repairing", "waiting_parts"].sort(),
    );
  });

  it("已完成只能交付", () => {
    expect(allowedRepairStatuses("completed")).toEqual([
      "completed",
      "delivered",
    ]);
  });

  it("终态只有自身", () => {
    expect(allowedRepairStatuses("delivered")).toEqual(["delivered"]);
    expect(allowedRepairStatuses("cancelled")).toEqual(["cancelled"]);
  });

  it("缺少状态返回空数组", () => {
    expect(allowedRepairStatuses(undefined)).toEqual([]);
  });
});

describe("按钮可用性", () => {
  it("未完成可取消，已完成需冲销", () => {
    expect(canCancelRepair("pending_check")).toBe(true);
    expect(canCancelRepair("repairing")).toBe(true);
    expect(canCancelRepair("completed")).toBe(false);
    expect(canVoidRepair("completed")).toBe(true);
    expect(canVoidRepair("delivered")).toBe(false);
    expect(canVoidRepair("repairing")).toBe(false);
  });

  it("已交付/已取消不可编辑", () => {
    expect(isRepairEditable("approved")).toBe(true);
    expect(isRepairEditable("completed")).toBe(false);
    expect(isRepairEditable("delivered")).toBe(false);
    expect(isRepairEditable("cancelled")).toBe(false);
    expect(isRepairEditable(undefined)).toBe(false);
  });
});
