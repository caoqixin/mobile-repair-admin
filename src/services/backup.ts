/**
 * 系统设置 · 备份/恢复 RPC 客户端。
 *
 * 三个函数不回传 Refine 事务信封（`{schema_version, request_key, document}`），
 * 因此不走 `callRpc`：
 * - `api_backup_catalog` / `api_backup_export` 是只读操作，没有请求键；
 * - `api_backup_restore` 自带请求键语义（同键重放返回同一份报告），这里在单次
 *   调用内复用同一个键重试一次，避免“网络抖动导致重复导入”。
 */
import { supabaseClient } from "../providers/supabase-client";
import { toServiceError } from "./errors";
import type { Database } from "../types/database.generated";
import type { BackupPayload } from "../lib/backup";

type RestorePayload =
  Database["public"]["Functions"]["api_backup_restore"]["Args"]["p_payload"];

export interface BackupTableInfo {
  table: string;
  depends_on: string[];
  is_reference: boolean;
  rows: number;
}

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** 可备份表目录（含当前行数与依赖）。 */
export const backupCatalog = async (): Promise<BackupTableInfo[]> => {
  const { data, error } = await supabaseClient.rpc("api_backup_catalog");
  if (error) throw toServiceError(error);

  const rawTables: unknown[] =
    isRecord(data) && Array.isArray(data.tables) ? data.tables : [];
  const result: BackupTableInfo[] = [];
  for (const row of rawTables) {
    if (!isRecord(row)) continue;
    const table = String(row.table ?? "");
    if (!table) continue;
    result.push({
      table,
      depends_on: Array.isArray(row.depends_on)
        ? row.depends_on.map((name) => String(name))
        : [],
      is_reference: row.is_reference === true,
      rows: Number(row.rows ?? 0),
    });
  }
  return result;
};

/** 导出 JSON 快照（主数据依赖由服务端自动补齐）。 */
export const backupExport = async (
  tables: string[],
): Promise<BackupPayload> => {
  const { data, error } = await supabaseClient.rpc("api_backup_export", {
    p_tables: tables,
  });
  if (error) throw toServiceError(error);
  if (!isRecord(data) || !isRecord(data.tables)) {
    throw toServiceError({ code: "unknown", message: "invalid backup payload" });
  }
  return data as unknown as BackupPayload;
};

/** 合并式恢复（只新增，已存在主键跳过）。 */
export const backupRestore = async (
  payload: BackupPayload,
): Promise<Record<string, unknown>> => {
  const requestKey = crypto.randomUUID();
  const args = {
    p_request_key: requestKey,
    // 类型边界：payload 已经过 parseBackupPayload 校验，且仅用于 JSON 传输
    p_payload: payload as unknown as RestorePayload,
  };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { data, error } = await supabaseClient.rpc(
      "api_backup_restore",
      args,
    );
    if (!error) {
      return isRecord(data) ? data : {};
    }
    const serviceError = toServiceError(error);
    if (!serviceError.retryable || attempt === 1) throw serviceError;
    await sleep(400);
  }

  throw toServiceError({ code: "unknown", message: "restore failed" });
};
