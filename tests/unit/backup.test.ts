import { describe, expect, it } from "vitest";
import {
  backupFileName,
  isRestoreReport,
  parseBackupPayload,
  restoreReportTotals,
  summarizeBackup,
  totalRows,
} from "../../src/lib/backup";

const valid = {
  schema_version: 1,
  app: "mobile-repair-admin",
  created_at: "2026-01-31T10:00:00.000Z",
  tables: {
    customers: [{ id: "c1" }, { id: "c2" }],
    repair_orders: [{ id: "r1" }],
  },
  counts: { customers: 2, repair_orders: 1 },
};

describe("parseBackupPayload", () => {
  it("接受本应用的 v1 载荷并重建 counts", () => {
    const result = parseBackupPayload(valid);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.counts).toEqual({ customers: 2, repair_orders: 1 });
    expect(result.payload.app).toBe("mobile-repair-admin");
  });

  it("拒绝非对象、非本应用、版本不符", () => {
    expect(parseBackupPayload("nope")).toEqual({
      ok: false,
      error: "backup.errors.notObject",
    });
    expect(parseBackupPayload({ ...valid, app: "other" })).toEqual({
      ok: false,
      error: "backup.errors.notOurBackup",
    });
    expect(parseBackupPayload({ ...valid, schema_version: 2 })).toEqual({
      ok: false,
      error: "backup.errors.unsupportedVersion",
    });
  });

  it("拒绝缺失/为空/行不是数组", () => {
    expect(parseBackupPayload({ ...valid, tables: undefined })).toEqual({
      ok: false,
      error: "backup.errors.noTables",
    });
    expect(parseBackupPayload({ ...valid, tables: {} })).toEqual({
      ok: false,
      error: "backup.errors.noTables",
    });
    expect(
      parseBackupPayload({ ...valid, tables: { customers: "x" } }),
    ).toEqual({ ok: false, error: "backup.errors.badRows" });
  });
});

describe("summarizeBackup / totalRows", () => {
  it("按行数降序汇总", () => {
    const parsed = parseBackupPayload(valid);
    if (!parsed.ok) throw new Error("payload should parse");
    expect(summarizeBackup(parsed.payload)).toEqual([
      { table: "customers", rows: 2 },
      { table: "repair_orders", rows: 1 },
    ]);
    expect(totalRows(parsed.payload)).toBe(3);
  });
});

describe("backupFileName", () => {
  it("生成带时间戳的 .json 文件名", () => {
    expect(backupFileName(new Date(2026, 0, 31, 14, 30))).toBe(
      "lunatech-backup-20260131-1430.json",
    );
  });
});

describe("restoreReportTotals / isRestoreReport", () => {
  it("累加各类计数并统计错误数", () => {
    const report = {
      inserted: { customers: 2, repair_orders: 1 },
      skipped: { customers: 1 },
      patched: { "repair_orders.warranty_id": 1 },
      errors: [{ table: "customers", code: "23502", message: "null" }],
    };
    expect(restoreReportTotals(report)).toEqual({
      inserted: 3,
      skipped: 1,
      patched: 1,
      errors: 1,
    });
  });

  it("识别恢复报告结构", () => {
    expect(isRestoreReport({ inserted: {} })).toBe(true);
    expect(isRestoreReport({ tables: {} })).toBe(false);
    expect(isRestoreReport(null)).toBe(false);
  });
});
