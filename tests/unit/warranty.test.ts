import { describe, expect, it } from "vitest";
import {
  WARRANTY_STATUSES,
  WARRANTY_STATUS_META,
  businessToday,
  effectiveWarrantyStatus,
  isWarrantyClaimable,
  warrantyDaysRemaining,
  warrantyProgress,
} from "../../src/lib/warranty";

/**
 * A12：保修状态与日期口径。
 *
 * 这些用例锁定与 SQL `app_warranty_effective_status(text, date)` 相同的规则：
 * - 门店业务日 Europe/Rome；
 * - end_date 当天仍有效（含结束日）；
 * - voided / expired 为显式状态，优先于日期推导。
 */
describe("businessToday", () => {
  it("使用 Europe/Rome 而不是浏览器本地时区", () => {
    // UTC 10:00 → 罗马 11:00（CET）/12:00（CEST），均为同一天
    expect(businessToday(new Date("2026-03-01T10:00:00Z"))).toBe("2026-03-01");
    // UTC 23:30 → 罗马次日 00:30（CET）
    expect(businessToday(new Date("2026-03-01T23:30:00Z"))).toBe("2026-03-02");
  });

  it("夏令时切换日不丢一天", () => {
    // 2026-03-29 为欧盟夏令时开始：01:30 UTC = 03:30 CEST
    expect(businessToday(new Date("2026-03-29T01:30:00Z"))).toBe("2026-03-29");
    // 前一天 23:30 UTC = 次日 00:30 CET
    expect(businessToday(new Date("2026-03-28T23:30:00Z"))).toBe("2026-03-29");
  });
});

describe("effectiveWarrantyStatus", () => {
  const today = "2026-06-15";

  it("到期日当天仍在保", () => {
    expect(
      effectiveWarrantyStatus(
        { status: "active", end_date: "2026-06-15" },
        today,
      ),
    ).toBe("active");
  });

  it("业务日超过到期日即为过期", () => {
    expect(
      effectiveWarrantyStatus(
        { status: "active", end_date: "2026-06-14" },
        today,
      ),
    ).toBe("expired");
  });

  it("在修且未到期保持 claimed", () => {
    expect(
      effectiveWarrantyStatus(
        { status: "claimed", end_date: "2026-07-01" },
        today,
      ),
    ).toBe("claimed");
  });

  it("在修但已超过到期日显示为过期（与服务端同口径）", () => {
    expect(
      effectiveWarrantyStatus(
        { status: "claimed", end_date: "2026-06-14" },
        today,
      ),
    ).toBe("expired");
  });

  it("作废优先于到期与在修", () => {
    expect(
      effectiveWarrantyStatus(
        { status: "voided", end_date: "2026-01-01" },
        today,
      ),
    ).toBe("voided");
  });

  it("显式 expired 不会被日期改回", () => {
    expect(
      effectiveWarrantyStatus(
        { status: "expired", end_date: "2030-01-01" },
        today,
      ),
    ).toBe("expired");
  });

  it("带时间戳的 end_date 按日期比较", () => {
    expect(
      effectiveWarrantyStatus(
        { status: "active", end_date: "2026-06-15T22:00:00+00:00" },
        today,
      ),
    ).toBe("active");
  });

  it("缺少日期时保持原状态（不臆造过期）", () => {
    expect(effectiveWarrantyStatus({ status: "active" }, today)).toBe("active");
    expect(effectiveWarrantyStatus({ status: null }, today)).toBe("");
  });
});

describe("isWarrantyClaimable", () => {
  const today = "2026-06-15";

  it("只有 active 且未过期可返修", () => {
    expect(
      isWarrantyClaimable({ status: "active", end_date: "2026-06-15" }, today),
    ).toBe(true);
    expect(
      isWarrantyClaimable({ status: "active", end_date: "2026-06-10" }, today),
    ).toBe(false);
    expect(
      isWarrantyClaimable({ status: "claimed", end_date: "2026-07-01" }, today),
    ).toBe(false);
    expect(
      isWarrantyClaimable({ status: "voided", end_date: "2026-07-01" }, today),
    ).toBe(false);
  });
});

describe("warrantyDaysRemaining", () => {
  it("含今天计算剩余天数，过期返回负数", () => {
    const today = "2026-06-15";
    expect(
      warrantyDaysRemaining({ end_date: "2026-06-15" }, today),
    ).toBe(0);
    expect(
      warrantyDaysRemaining({ end_date: "2026-06-20" }, today),
    ).toBe(5);
    expect(
      warrantyDaysRemaining({ end_date: "2026-06-10" }, today),
    ).toBe(-5);
    expect(warrantyDaysRemaining({ end_date: null }, today)).toBeNull();
  });
});

describe("warrantyProgress", () => {
  it("起止相同或数据异常时返回 100，不产生 NaN", () => {
    const today = "2026-06-15";
    expect(warrantyProgress("2026-06-15", "2026-06-15", today)).toBe(100);
    expect(warrantyProgress("2026-06-20", "2026-06-10", today)).toBe(100);
    expect(warrantyProgress(null, "2026-06-10", today)).toBe(0);
  });

  it("按业务日计算并夹在 0–100", () => {
    expect(
      warrantyProgress("2026-06-01", "2026-06-11", "2026-06-06"),
    ).toBe(50);
    expect(
      warrantyProgress("2026-06-01", "2026-06-11", "2026-05-01"),
    ).toBe(0);
    expect(
      warrantyProgress("2026-06-01", "2026-06-11", "2026-07-01"),
    ).toBe(100);
  });
});

describe("WARRANTY_STATUS_META", () => {
  it("覆盖全部状态并映射到现存语言键", () => {
    WARRANTY_STATUSES.forEach((status) => {
      const meta = WARRANTY_STATUS_META[status];
      expect(meta, status).toBeDefined();
      expect(meta.labelKey.startsWith("warranty.status.")).toBe(true);
    });
  });
});
