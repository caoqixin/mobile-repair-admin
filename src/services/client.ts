import { supabaseClient } from "../providers/supabase-client";
import type { RpcArgs, RpcName } from "../types/db";
import { completeRequestKey, getOrCreateRequestKey } from "./requestKey";
import { ServiceError, toServiceError } from "./errors";
import type { RpcEnvelope } from "./types";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 受控写入口：`public.api_*`（`app_*` 为内部函数，客户端无权调用）。 */
export type ApiRpcName = Extract<RpcName, `api_${string}`>;

/** 调用参数：由生成的数据库类型推导，`p_request_key` 由本模块填充。 */
export type ApiRpcArgs<F extends ApiRpcName> = Omit<RpcArgs<F>, "p_request_key">;

/**
 * uuid 参数在“新建”语义下必须传 NULL（数据库用 `p_id is null` 判断新建）。
 * 生成的类型把这些参数标成 `string`，因此这里集中一处放宽，
 * 避免在页面/服务里散落 `as` 断言，也避免误传空字符串（uuid 解析会失败）。
 */
export const nullableUuid = (value: string | null | undefined): string =>
  (value ?? null) as unknown as string;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * RPC 返回校验（第五阶段 5.1 / 5.2）。
 *
 * 数据库返回 `jsonb`，TypeScript 只能看到 `Json`。这里做最小运行时校验：
 * 只接受带 `schema_version` 与 `request_key` 的对象，其余按协议错误处理，
 * 避免页面拿着形状未知的对象继续跑（也避免 `as` 断言掩盖后端变化）。
 */
export const parseRpcEnvelope = (data: unknown): RpcEnvelope => {
  if (!isRecord(data)) {
    throw new ServiceError("unexpected rpc response", "BS004");
  }
  const schemaVersion = data.schema_version;
  const requestKey = data.request_key;
  if (typeof schemaVersion !== "number" || typeof requestKey !== "string") {
    throw new ServiceError("unexpected rpc response envelope", "BS004");
  }

  const document = isRecord(data.document)
    ? {
        id: String(data.document.id ?? ""),
        readable_id:
          typeof data.document.readable_id === "string"
            ? data.document.readable_id
            : undefined,
        status:
          typeof data.document.status === "string"
            ? data.document.status
            : undefined,
        version:
          typeof data.document.version === "number"
            ? data.document.version
            : undefined,
        total_amount:
          typeof data.document.total_amount === "number"
            ? data.document.total_amount
            : undefined,
        warranty_id:
          typeof data.document.warranty_id === "string"
            ? data.document.warranty_id
            : undefined,
        deleted:
          typeof data.document.deleted === "boolean"
            ? data.document.deleted
            : undefined,
        deactivated:
          typeof data.document.deactivated === "boolean"
            ? data.document.deactivated
            : undefined,
        is_active:
          typeof data.document.is_active === "boolean"
            ? data.document.is_active
            : undefined,
      }
    : undefined;

  const effects = isRecord(data.effects) ? data.effects : undefined;

  return {
    schema_version: schemaVersion,
    request_key: requestKey,
    document,
    effects,
  };
};

/**
 * 调用受控 RPC。
 *
 * - 自动附加/复用 p_request_key（按操作 + 内容签名）；
 * - 网络错误允许同键重试一次；业务错误不自动重试；
 * - 成功后清除请求键，失败/结果未知时保留，供用户重试同一请求；
 * - 返回值经 `parseRpcEnvelope` 校验（不再是裸 `as` 断言）。
 */
export const callRpc = async <F extends ApiRpcName>(
  fn: F,
  args: ApiRpcArgs<F>,
  options?: { requestKey?: string },
): Promise<RpcEnvelope> => {
  const requestKey = options?.requestKey ?? getOrCreateRequestKey(fn, args);

  let lastError: ServiceError | undefined;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const { data, error } = await supabaseClient.rpc(fn, {
        p_request_key: requestKey,
        ...args,
      } as RpcArgs<F>);
      if (error) throw error;
      const envelope = parseRpcEnvelope(data);
      completeRequestKey(fn, args);
      return envelope;
    } catch (error) {
      lastError = toServiceError(error);
      if (!lastError.retryable || attempt === 1) throw lastError;
      await sleep(400);
    }
  }

  throw lastError ?? new ServiceError("unknown error", "unknown");
};
