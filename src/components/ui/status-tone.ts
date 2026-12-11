import { palettes, type ThemeMode } from "../../theme";

/**
 * 状态标签的语义色调（第六阶段 6.1）。
 *
 * 与组件分开文件，避免 React Fast Refresh 因为“组件文件里还有常量导出”
 * 而降级为整页刷新；同时让页面可以只引用映射表做颜色/图例判断。
 */
export type StatusTone =
  | "neutral"
  | "info"
  | "primary"
  | "success"
  | "warning"
  | "danger";

export const statusToneColors = (
  tone: StatusTone,
  mode: ThemeMode,
): { color: string; background: string; border: string } => {
  const palette = palettes[mode];
  switch (tone) {
    case "success":
      return {
        color: palette.success,
        background: palette.successSubtle,
        border: palette.success,
      };
    case "warning":
      return {
        color: palette.warning,
        background: palette.warningSubtle,
        border: palette.warning,
      };
    case "danger":
      return {
        color: palette.error,
        background: palette.errorSubtle,
        border: palette.error,
      };
    case "info":
      return {
        color: palette.info,
        background: palette.infoSubtle,
        border: palette.info,
      };
    case "primary":
      return {
        color: palette.primary,
        background: palette.primarySubtle,
        border: palette.primary,
      };
    default:
      return {
        color: palette.textSecondary,
        background: palette.bgSubtle,
        border: palette.borderStrong,
      };
  }
};

/** 维修状态 → 语义色调（与数据库 order_status 一一对应）。 */
export const repairStatusTone: Record<string, StatusTone> = {
  pending_check: "neutral",
  pending_quote: "warning",
  approved: "info",
  repairing: "primary",
  waiting_parts: "warning",
  completed: "success",
  delivered: "success",
  cancelled: "danger",
};

export const purchaseStatusTone: Record<string, StatusTone> = {
  draft: "neutral",
  ordered: "info",
  received: "success",
  cancelled: "danger",
};

export const warrantyStatusTone: Record<string, StatusTone> = {
  active: "success",
  claimed: "info",
  expired: "neutral",
  voided: "danger",
};

export const stockEntryTone: Record<string, StatusTone> = {
  purchase: "info",
  return: "warning",
  adjust: "success",
  repair: "primary",
  sale: "info",
};
