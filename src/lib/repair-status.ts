/**
 * 维修状态机（与数据库 app_repair_transition_allowed 保持一致）。
 *
 * 已确认规则（第三阶段）：严格状态机；delivered 为终态；完成后取消需管理员冲销；
 * 返工走新返修单。前端只做入口与提示，最终由 RPC/触发器校验。
 */
export const REPAIR_TRANSITIONS: Record<string, string[]> = {
  pending_check: ["pending_quote", "approved", "cancelled"],
  pending_quote: ["approved", "cancelled"],
  approved: ["repairing", "waiting_parts", "completed", "cancelled"],
  repairing: ["waiting_parts", "completed", "cancelled"],
  waiting_parts: ["repairing", "completed", "cancelled"],
  completed: ["delivered"],
  delivered: [],
  cancelled: [],
};

/** 可编辑状态下拉应展示的值：当前状态 + 合法迁移目标。 */
export const allowedRepairStatuses = (status?: string | null): string[] => {
  if (!status) return [];
  return [status, ...(REPAIR_TRANSITIONS[status] ?? [])];
};

export const isRepairTransitionAllowed = (
  from?: string | null,
  to?: string | null,
): boolean => {
  if (!from || !to) return false;
  if (from === to) return true;
  return (REPAIR_TRANSITIONS[from] ?? []).includes(to);
};

/**
 * 取消按钮的可用性：
 * - 未完成的单据可直接取消（不产生库存/收入副作用）；
 * - completed 已产生库存，必须走管理员冲销（api_document_void）；
 * - delivered / cancelled 不可取消。
 */
export const canCancelRepair = (status?: string | null): boolean =>
  !!status && (REPAIR_TRANSITIONS[status] ?? []).includes("cancelled");

export const canVoidRepair = (status?: string | null): boolean =>
  status === "completed";

/**
 * 客户取机（交付）：completed 是唯一允许的起点；交付会生成保修与维修收入。
 * delivered / cancelled 为终态，completed 的取消必须走管理员冲销。
 */
export const canDeliverRepair = (status?: string | null): boolean =>
  status === "completed";

export const isRepairEditable = (status?: string | null): boolean =>
  !!status && !["completed", "delivered", "cancelled"].includes(status);
