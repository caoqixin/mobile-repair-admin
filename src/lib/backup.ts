/**
 * 系统设置 · 备份/恢复的纯逻辑。
 *
 * 备份文件是 JSON 快照，格式由 `api_backup_export` 生成：
 * `{ schema_version, app, created_at, tables: { <表名>: 行[] }, counts }`。
 * 这里只做**客户端**校验与展示汇总；真正的校验、合并语义与权限在数据库
 * （`api_backup_restore`）里，客户端校验不能替代服务端。
 */
export const BACKUP_APP = "mobile-repair-admin";
export const BACKUP_SCHEMA_VERSION = 1;

export interface BackupPayload {
  schema_version: number;
  app: string;
  created_at: string;
  tables: Record<string, unknown[]>;
  counts: Record<string, number>;
}

export type BackupParseResult =
  | { ok: true; payload: BackupPayload }
  | { ok: false; error: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** 解析并校验备份文件；返回可直接提交给 RPC 的载荷。 */
export const parseBackupPayload = (raw: unknown): BackupParseResult => {
  if (!isRecord(raw)) {
    return { ok: false, error: "backup.errors.notObject" };
  }
  if (raw.app !== BACKUP_APP) {
    return { ok: false, error: "backup.errors.notOurBackup" };
  }
  if (Number(raw.schema_version) !== BACKUP_SCHEMA_VERSION) {
    return { ok: false, error: "backup.errors.unsupportedVersion" };
  }
  if (!isRecord(raw.tables)) {
    return { ok: false, error: "backup.errors.noTables" };
  }

  const tables: Record<string, unknown[]> = {};
  for (const [name, rows] of Object.entries(raw.tables)) {
    if (!Array.isArray(rows)) {
      return { ok: false, error: "backup.errors.badRows" };
    }
    tables[name] = rows;
  }
  if (Object.keys(tables).length === 0) {
    return { ok: false, error: "backup.errors.noTables" };
  }

  const counts: Record<string, number> = {};
  for (const [name, rows] of Object.entries(tables)) {
    counts[name] = rows.length;
  }

  return {
    ok: true,
    payload: {
      schema_version: BACKUP_SCHEMA_VERSION,
      app: BACKUP_APP,
      created_at:
        typeof raw.created_at === "string" ? raw.created_at : "",
      tables,
      counts,
    },
  };
};

/** 汇总：表名 → 行数（按行数降序，便于阅读）。 */
export const summarizeBackup = (
  payload: BackupPayload,
): Array<{ table: string; rows: number }> =>
  Object.entries(payload.tables)
    .map(([table, rows]) => ({ table, rows: rows.length }))
    .sort((a, b) => b.rows - a.rows || a.table.localeCompare(b.table));

export const totalRows = (payload: BackupPayload): number =>
  Object.values(payload.tables).reduce((sum, rows) => sum + rows.length, 0);

/** 文件名：lunatech-backup-20260131-1430.json */
export const backupFileName = (now: Date = new Date()): string => {
  const pad = (value: number) => String(value).padStart(2, "0");
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    "-",
    pad(now.getHours()),
    pad(now.getMinutes()),
  ].join("");
  return `lunatech-backup-${stamp}.json`;
};

/** 恢复报告的汇总（服务端返回 inserted/skipped/patched/errors）。 */
export interface RestoreReport {
  mode?: string;
  backup_created_at?: string;
  inserted?: Record<string, number>;
  skipped?: Record<string, number>;
  patched?: Record<string, number>;
  errors?: Array<{ table?: string; code?: string; message?: string }>;
}

const sumValues = (map?: Record<string, number>): number =>
  Object.values(map ?? {}).reduce((sum, value) => sum + Number(value ?? 0), 0);

export const restoreReportTotals = (report: RestoreReport) => ({
  inserted: sumValues(report.inserted),
  skipped: sumValues(report.skipped),
  patched: sumValues(report.patched),
  errors: report.errors?.length ?? 0,
});

export const isRestoreReport = (value: unknown): value is RestoreReport =>
  isRecord(value) &&
  ("inserted" in value || "skipped" in value || "errors" in value);
