import dayjs from "dayjs";

/**
 * 保修状态与日期口径（A12）。
 *
 * 规则（已确认）：
 * - 门店业务日 = Europe/Rome；
 * - 到期日（end_date）当天仍在保，业务日超过 end_date 才过期；
 * - voided / expired 为显式状态，优先于日期推导。
 *
 * 本文件是前端唯一实现，必须与 SQL `public.app_warranty_effective_status`
 * 保持一致（见 tests/unit/warranty.test.ts 的一致性用例）。
 */
export const WARRANTY_STATUSES = [
  "active",
  "claimed",
  "expired",
  "voided",
] as const;

export type WarrantyStatus = (typeof WARRANTY_STATUSES)[number];

export type WarrantyLike = {
  status?: string | null;
  end_date?: string | null;
};

/** Refine/Supabase 返回的记录类型（BaseRecord）也可直接传入。 */
type WarrantyInput = WarrantyLike | Record<string, unknown> | null | undefined;

const asWarranty = (record: WarrantyInput): WarrantyLike =>
  (record ?? {}) as WarrantyLike;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** 门店业务日（Europe/Rome），格式 YYYY-MM-DD。 */
export const businessToday = (now: Date = new Date()): string => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return parts;
};

/** 归一化为 YYYY-MM-DD；无法解析时返回 null。 */
const normalizeDate = (value?: string | null): string | null => {
  if (!value) return null;
  const trimmed = String(value).slice(0, 10);
  if (!DATE_ONLY.test(trimmed)) return null;
  return dayjs(trimmed).isValid() ? trimmed : null;
};

/**
 * 有效状态：与服务端同名函数同口径。
 * 未知状态原样返回，便于界面暴露数据问题而不是静默归类。
 */
export const effectiveWarrantyStatus = (
  record: WarrantyInput,
  today: string = businessToday(),
): string => {
  const { status, end_date } = asWarranty(record);
  if (!status) return "";
  if (status === "voided" || status === "expired") return status;

  const end = normalizeDate(end_date);
  if (end && end < today) return "expired";
  return status;
};

/** 是否允许发起返修（有效状态为 active）。 */
export const isWarrantyClaimable = (
  record: WarrantyInput,
  today: string = businessToday(),
): boolean => effectiveWarrantyStatus(record, today) === "active";

/** 剩余天数（含今天）；已过期为负数。 */
export const warrantyDaysRemaining = (
  record: WarrantyInput,
  today: string = businessToday(),
): number | null => {
  const end = normalizeDate(asWarranty(record).end_date);
  if (!end) return null;
  return dayjs(end).diff(dayjs(today), "day");
};

/**
 * 保修进度百分比（0–100）。
 * 起止相同或数据异常时返回 100，避免 NaN 传入 Progress。
 */
export const warrantyProgress = (
  start?: string | null,
  end?: string | null,
  today: string = businessToday(),
): number => {
  const startDate = normalizeDate(start);
  const endDate = normalizeDate(end);
  if (!startDate || !endDate) return 0;

  const total = dayjs(endDate).diff(dayjs(startDate), "day");
  if (total <= 0) return 100;

  const passed = dayjs(today).diff(dayjs(startDate), "day");
  return Math.max(0, Math.min(100, Math.round((passed / total) * 100)));
};

/** 状态 → 语言键与颜色（列表、详情共用）。 */
export const WARRANTY_STATUS_META: Record<
  string,
  { color: string; labelKey: string }
> = {
  active: { color: "success", labelKey: "warranty.status.active" },
  claimed: { color: "processing", labelKey: "warranty.status.claimed" },
  expired: { color: "default", labelKey: "warranty.status.expired" },
  voided: { color: "error", labelKey: "warranty.status.void" },
};
