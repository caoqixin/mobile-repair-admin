import { beforeEach, describe, expect, it } from "vitest";
import { txMode } from "../../src/services/flags";
import {
  completeRequestKey,
  getOrCreateRequestKey,
  resetRequestKeys,
  stableStringify,
} from "../../src/services/requestKey";
import { ServiceError, toServiceError } from "../../src/services/errors";

describe("功能开关", () => {
  it("默认 legacy，显式 rpc 才切换", () => {
    expect(txMode("sales", {})).toBe("legacy");
    expect(txMode("sales", { VITE_TX_SALES: "rpc" })).toBe("rpc");
    expect(txMode("sales", { VITE_TX_SALES: "anything" })).toBe("legacy");
    expect(txMode("repair", { VITE_TX_REPAIR: "rpc" })).toBe("rpc");
  });
});

describe("请求键", () => {
  beforeEach(() => resetRequestKeys());

  it("相同操作与内容复用同一键", () => {
    const payload = { lines: [{ item_id: "a", quantity: 1 }], payment: "cash" };
    const first = getOrCreateRequestKey("checkout", payload);
    const second = getOrCreateRequestKey("checkout", {
      payment: "cash",
      lines: [{ quantity: 1, item_id: "a" }],
    });
    expect(second).toBe(first);
  });

  it("内容不同生成不同键", () => {
    const first = getOrCreateRequestKey("checkout", { quantity: 1 });
    const second = getOrCreateRequestKey("checkout", { quantity: 2 });
    expect(second).not.toBe(first);
  });

  it("成功后清除，下一次生成新键", () => {
    const payload = { quantity: 1 };
    const first = getOrCreateRequestKey("checkout", payload);
    completeRequestKey("checkout", payload);
    const second = getOrCreateRequestKey("checkout", payload);
    expect(second).not.toBe(first);
  });

  it("稳定序列化忽略对象键顺序", () => {
    expect(stableStringify({ b: 2, a: [1, { d: 4, c: 3 }] })).toBe(
      stableStringify({ a: [1, { c: 3, d: 4 }], b: 2 }),
    );
  });
});

describe("错误映射", () => {
  it("把 SQLSTATE 映射到 i18n 键", () => {
    const error = toServiceError({ code: "BS003", message: "insufficient" });
    expect(error).toBeInstanceOf(ServiceError);
    expect(error.translationKey).toBe("errors.insufficient_stock");
    expect(error.retryable).toBe(false);
  });

  it("网络错误允许同键重试，业务错误不允许", () => {
    expect(toServiceError({ message: "Failed to fetch" }).retryable).toBe(true);
    expect(
      toServiceError({ code: "BS001", message: "version conflict" }).retryable,
    ).toBe(false);
  });

  it("未知错误回退到通用文案键", () => {
    expect(toServiceError({ code: "XX999", message: "?" }).translationKey).toBe(
      "errors.unknown",
    );
  });
});
