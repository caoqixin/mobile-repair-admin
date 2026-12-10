import { describe, expect, it } from "vitest";
import {
  FINANCE_CATEGORY_KEYS,
  MANUAL_CATEGORY_KEYS,
  REPAIR_STATUS_GROUPS,
  financeCategoryKey,
  financeCategoryLabel,
  financeSourceLabel,
  grossMarginRate,
  groupRepairStatusCounts,
} from "../../src/lib/finance";

const fakeTranslate = (key: string) => `t:${key}`;

/**
 * A16：稳定财务分类键与统计口径。
 *
 * 锁定的行为：
 * - 预设分类使用稳定键，中/意切换不会把同类资金拆成两类；
 * - 历史英文/中文/意大利语文本映射到同一键（与 SQL 映射一致）；
 * - 未知自由文本原样显示，不强行归入“其他”；
 * - 维修状态分组必须覆盖全部 8 个枚举状态（approved 不能丢）。
 */
describe("financeCategoryKey", () => {
  it("稳定键原样返回", () => {
    FINANCE_CATEGORY_KEYS.forEach((key) => {
      expect(financeCategoryKey(key, null)).toBe(key);
    });
  });

  it("历史文本映射到稳定键", () => {
    expect(financeCategoryKey(null, "Repair Service")).toBe("repair_service");
    expect(financeCategoryKey(null, "Retail Sales")).toBe("retail_sales");
    expect(financeCategoryKey(null, "房租")).toBe("rent");
    expect(financeCategoryKey(null, "Affitto")).toBe("rent");
    expect(financeCategoryKey(null, "员工工资")).toBe("salary");
    expect(financeCategoryKey(null, "Bollette (Luce/Acqua/Web)")).toBe(
      "utilities",
    );
    expect(financeCategoryKey(null, "Acquisto Merce")).toBe("purchase");
  });

  it("未知自由文本返回 custom，保留原文", () => {
    expect(financeCategoryKey(null, "老板私账")).toBe("custom");
    expect(financeCategoryKey(null, "")).toBe("other");
    expect(financeCategoryKey(null, null)).toBe("other");
  });

  it("category_key 优先于历史文本", () => {
    expect(financeCategoryKey("salary", "Affitto")).toBe("salary");
  });
});

describe("financeCategoryLabel", () => {
  it("稳定键走 i18n", () => {
    expect(
      financeCategoryLabel(fakeTranslate, {
        category_key: "rent",
        category: "房租",
      }),
    ).toBe("t:transactions.categories.rent");
  });

  it("未知自由文本原样显示", () => {
    expect(
      financeCategoryLabel(fakeTranslate, {
        category_key: "other",
        category: "老板私账",
      }),
    ).toBe("老板私账");
  });
});

describe("financeSourceLabel", () => {
  it("来源键走 i18n，缺失时回退手工", () => {
    expect(financeSourceLabel(fakeTranslate, "repair_income")).toBe(
      "t:transactions.sources.repair_income",
    );
    expect(financeSourceLabel(fakeTranslate, undefined)).toBe(
      "t:transactions.sources.manual",
    );
  });
});

describe("repair status grouping", () => {
  it("覆盖全部 8 个维修状态", () => {
    const all = REPAIR_STATUS_GROUPS.flatMap((group) => group.statuses);
    expect(new Set(all).size).toBe(8);
    expect(all).toEqual(
      expect.arrayContaining([
        "pending_check",
        "pending_quote",
        "approved",
        "repairing",
        "waiting_parts",
        "completed",
        "delivered",
        "cancelled",
      ]),
    );
  });

  it("聚合时包含 approved，且缺失状态计 0", () => {
    const grouped = groupRepairStatusCounts({
      pending_check: 2,
      approved: 3,
      repairing: 1,
      delivered: 4,
    });

    const byKey = Object.fromEntries(grouped.map((g) => [g.key, g.value]));
    expect(byKey).toEqual({
      pending: 2,
      approved: 3,
      in_progress: 1,
      completed: 0,
      delivered: 4,
      cancelled: 0,
    });
  });
});

describe("grossMarginRate", () => {
  it("成本缺失或营业额为 0 时返回 null", () => {
    expect(grossMarginRate(100, null)).toBeNull();
    expect(grossMarginRate(0, 10)).toBeNull();
    expect(grossMarginRate(undefined, 10)).toBeNull();
  });

  it("正常计算毛利率", () => {
    expect(grossMarginRate(100, 30)).toBeCloseTo(0.3);
  });
});

describe("MANUAL_CATEGORY_KEYS", () => {
  it("手工收支不提供系统来源分类", () => {
    expect(MANUAL_CATEGORY_KEYS).not.toContain("repair_service");
    expect(MANUAL_CATEGORY_KEYS).not.toContain("retail_sales");
    expect(MANUAL_CATEGORY_KEYS).toContain("other");
  });
});
