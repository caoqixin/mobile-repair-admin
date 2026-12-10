import fs from "node:fs";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  CREATE_REPAIR_STATUS_OPTIONS,
  REPAIR_STATUS_MAP,
  REPAIR_STATUS_OPTIONS,
  STOCK_ENTRIES_TYPE,
  STOCK_ENTRY_OPTIONS,
} from "../../src/constants";
import {
  deepEqual,
  formatCurrency,
  getQualityColor,
  getStatusColor,
  getTypeTag,
  calculateProgress,
} from "../../src/lib/utils";
import type { OrderStatus, PartQuality } from "../../src/interface";

const readLocale = (lang: "zh" | "it"): Record<string, unknown> =>
  JSON.parse(
    fs.readFileSync(
      new URL(`../../public/locales/${lang}/common.json`, import.meta.url),
      "utf8",
    ),
  );

const flattenKeys = (
  value: Record<string, unknown>,
  prefix = "",
): string[] =>
  Object.entries(value).flatMap(([key, child]) =>
    child !== null && typeof child === "object"
      ? flattenKeys(child as Record<string, unknown>, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );

const readKey = (source: Record<string, unknown>, path: string): unknown =>
  path
    .split(".")
    .reduce<unknown>(
      (current, segment) =>
        current && typeof current === "object"
          ? (current as Record<string, unknown>)[segment]
          : undefined,
      source,
    );

describe("状态与枚举常量", () => {
  const allStatuses: OrderStatus[] = [
    "pending_check",
    "pending_quote",
    "approved",
    "repairing",
    "waiting_parts",
    "completed",
    "delivered",
    "cancelled",
  ];

  it("每个枚举状态都有展示映射和说明", () => {
    for (const status of allStatuses) {
      expect(REPAIR_STATUS_MAP[status]).toBeDefined();
      expect(REPAIR_STATUS_MAP[status].label).toBe(`repair_status.${status}`);
    }
  });

  it("建单状态选项是完整状态选项的子集，且映射齐全", () => {
    const fullValues = new Set(REPAIR_STATUS_OPTIONS.map((item) => item.value));

    for (const option of CREATE_REPAIR_STATUS_OPTIONS) {
      expect(fullValues.has(option.value)).toBe(true);
      expect(REPAIR_STATUS_MAP[option.value as OrderStatus]).toBeDefined();
    }
  });

  it("手工库存变动选项都对应 SQL 枚举", () => {
    for (const option of STOCK_ENTRY_OPTIONS) {
      expect(STOCK_ENTRIES_TYPE[option.value as keyof typeof STOCK_ENTRIES_TYPE])
        .toBeDefined();
    }
  });

  it("状态/类型/品质展示函数对未知值有兜底", () => {
    expect(getStatusColor("draft")).toBe("default");
    expect(getStatusColor("unknown")).toBe("default");
    expect(getTypeTag("purchase").label).toBe("stock_entries.options.purchase");
    expect(getQualityColor("originale" as PartQuality)).toBe("blue");
  });
});

describe("中/意语言键一致性", () => {
  const zh = readLocale("zh");
  const itLocale = readLocale("it");
  const zhKeys = flattenKeys(zh);
  const itKeys = flattenKeys(itLocale);

  it("两套语言键集合一致", () => {
    expect(new Set(zhKeys).size).toBe(new Set(itKeys).size);
    expect(zhKeys.filter((key) => !itKeys.includes(key))).toEqual([]);
    expect(itKeys.filter((key) => !zhKeys.includes(key))).toEqual([]);
  });

  it("维修状态与备注展示键都有翻译", () => {
    const keys = [
      ...Object.keys(REPAIR_STATUS_MAP).map(
        (status) => `repair_status.${status}`,
      ),
      "repair_orders.info.device.notes",
      "repair_orders.form.device.notes",
    ];

    for (const key of keys) {
      expect(readKey(zh, key), `zh:${key}`).toEqual(expect.any(String));
      expect(readKey(itLocale, key), `it:${key}`).toEqual(expect.any(String));
    }
  });
});

describe("通用工具函数", () => {
  it("deepEqual 忽略对象键顺序并支持数组/日期", () => {
    expect(deepEqual({ a: 1, b: [2, 3] }, { b: [2, 3], a: 1 })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(deepEqual(new Date(0), new Date(0))).toBe(true);
    expect(deepEqual([1, 2], { 0: 1, 1: 2 })).toBe(false);
  });

  it("formatCurrency 使用欧元格式", () => {
    expect(formatCurrency(123456.78)).toContain("123.456,78");
    expect(formatCurrency("0")).toContain("0,00");
  });

  it("calculateProgress 限制在 0-100", () => {
    const percent = calculateProgress("2024-01-01", "2025-01-01");
    expect(percent).toBeGreaterThanOrEqual(0);
    expect(percent).toBeLessThanOrEqual(100);
    expect(
      calculateProgress("2020-01-01", "2020-01-02"),
    ).toBeLessThanOrEqual(100);
  });

  it("formatCurrency 输出字符串", () => {
    expectTypeOf(formatCurrency(1)).toEqualTypeOf<string>();
  });
});
