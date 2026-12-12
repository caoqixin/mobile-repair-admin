/**
 * RPC 错误映射。
 *
 * SQLSTATE（数据库返回）→ i18n 键。界面只显示本地化文案，不展示原始 SQLERRM。
 */
export const ERROR_KEYS: Record<string, string> = {
  BS001: "errors.version_conflict",
  BS002: "errors.invalid_state",
  BS003: "errors.insufficient_stock",
  BS004: "errors.invalid_input",
  BS005: "errors.forbidden",
  BS006: "errors.not_found",
  BS007: "errors.request_in_progress",
  BS008: "errors.immutable",
  BS009: "errors.request_conflict",
  PGRST202: "errors.upgrade_required",
  // 数据库约束（CRUD 表单最常见）
  "23503": "errors.referenced",
  "23505": "errors.duplicate",
  "23502": "errors.required",
  "23514": "errors.invalid_input",
  "42501": "errors.forbidden",
  PGRST116: "errors.not_found",
};

export class ServiceError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly field?: string;

  constructor(
    message: string,
    code: string,
    options?: { retryable?: boolean; field?: string },
  ) {
    super(message);
    this.name = "ServiceError";
    this.code = code;
    this.retryable = options?.retryable ?? false;
    this.field = options?.field;
  }

  get translationKey(): string {
    return ERROR_KEYS[this.code] ?? "errors.unknown";
  }
}

type RpcLikeError = {
  code?: unknown;
  message?: unknown;
  details?: unknown;
  hint?: unknown;
};

const isNetworkError = (message: string): boolean =>
  /fetch|network|timeout|timed out|failed to fetch/i.test(message);

export const toServiceError = (error: unknown): ServiceError => {
  if (error instanceof ServiceError) return error;

  const candidate = (error ?? {}) as RpcLikeError;
  const code =
    typeof candidate.code === "string" && candidate.code.length > 0
      ? candidate.code
      : "unknown";
  const message =
    typeof candidate.message === "string" ? candidate.message : "unknown error";

  if (code === "unknown" && isNetworkError(message)) {
    return new ServiceError(message, "network", { retryable: true });
  }

  return new ServiceError(message, code, {
    // 仅网络错误允许自动同键重试；业务错误必须由用户修正
    retryable: false,
  });
};
