import { supabaseClient } from "../providers/supabase-client";
import { completeRequestKey, getOrCreateRequestKey } from "./requestKey";
import { ServiceError, toServiceError } from "./errors";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 调用受控 RPC。
 *
 * - 自动附加/复用 p_request_key（按操作 + 内容签名）；
 * - 网络错误允许同键重试一次；业务错误不自动重试；
 * - 成功后清除请求键，失败/结果未知时保留，供用户重试同一请求。
 */
export const callRpc = async <T>(
  fn: string,
  payload: Record<string, unknown>,
  options?: { requestKey?: string },
): Promise<T> => {
  const requestKey = options?.requestKey ?? getOrCreateRequestKey(fn, payload);

  let lastError: ServiceError | undefined;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const { data, error } = await supabaseClient.rpc(fn, {
        p_request_key: requestKey,
        ...payload,
      });
      if (error) throw error;
      completeRequestKey(fn, payload);
      return data as T;
    } catch (error) {
      lastError = toServiceError(error);
      if (!lastError.retryable || attempt === 1) throw lastError;
      await sleep(400);
    }
  }

  throw lastError ?? new ServiceError("unknown error", "unknown");
};
