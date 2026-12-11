import { beforeEach, describe, expect, it } from "vitest";
import { txMode } from "../../src/services/flags";
import {
  completeRequestKey,
  getOrCreateRequestKey,
  resetRequestKeys,
  stableStringify,
} from "../../src/services/requestKey";
import { ServiceError, toServiceError } from "../../src/services/errors";
import { parseRpcEnvelope } from "../../src/services/client";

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

describe("RPC 返回校验（5.2）", () => {
  it("接受带 schema_version/request_key 的响应包", () => {
    const envelope = parseRpcEnvelope({
      schema_version: 1,
      request_key: "8a1b",
      document: {
        id: "doc-1",
        readable_id: "RO-2026-0001",
        status: "approved",
        version: 2,
        total_amount: 120,
        warranty_id: "w-1",
      },
      effects: { parts_subtotal: 40 },
    });

    expect(envelope.schema_version).toBe(1);
    expect(envelope.request_key).toBe("8a1b");
    expect(envelope.document).toMatchObject({
      id: "doc-1",
      readable_id: "RO-2026-0001",
      status: "approved",
      version: 2,
    });
    expect(envelope.effects).toEqual({ parts_subtotal: 40 });
  });

  it("缺少必需字段时按协议错误拒绝（不把未知形状交给页面）", () => {
    expect(() => parseRpcEnvelope(null)).toThrow(ServiceError);
    expect(() => parseRpcEnvelope({ request_key: "k" })).toThrow(ServiceError);
    expect(() => parseRpcEnvelope({ schema_version: "1" })).toThrow(ServiceError);
    expect(() => parseRpcEnvelope([1, 2, 3])).toThrow(ServiceError);
  });

  it("可选字段缺失时不抛错，只置空", () => {
    const envelope = parseRpcEnvelope({
      schema_version: 1,
      request_key: "k",
      document: { id: "doc-1" },
    });
    expect(envelope.document?.readable_id).toBeUndefined();
    expect(envelope.effects).toBeUndefined();
  });

  it("非对象 document 被忽略", () => {
    const envelope = parseRpcEnvelope({
      schema_version: 1,
      request_key: "k",
      document: "oops",
    });
    expect(envelope.document).toBeUndefined();
  });
});
