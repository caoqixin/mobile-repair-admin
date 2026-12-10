import { describe, expect, it } from "vitest";
import { readSupabaseConfig } from "../../src/lib/env";

describe("客户端环境配置校验", () => {
  it("缺少变量时抛出错误，并且错误信息不包含配置值", () => {
    expect(() => readSupabaseConfig({})).toThrowError(
      /VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY/,
    );

    // 不能把会话、密钥等值回显到错误或日志
    let message = "";
    try {
      readSupabaseConfig({ VITE_SUPABASE_URL: "https://example.test" });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toContain("https://example.test");
  });

  it("读取并 trim 合法配置", () => {
    expect(
      readSupabaseConfig({
        VITE_SUPABASE_URL: "  http://127.0.0.1:54321  ",
        VITE_SUPABASE_PUBLISHABLE_KEY: "  sb_publishable_local  ",
      }),
    ).toEqual({
      url: "http://127.0.0.1:54321",
      publishableKey: "sb_publishable_local",
    });
  });

  it("拒绝非 http(s) 地址和非字符串值", () => {
    expect(() =>
      readSupabaseConfig({
        VITE_SUPABASE_URL: "not-a-url",
        VITE_SUPABASE_PUBLISHABLE_KEY: "key",
      }),
    ).toThrowError(/http\(s\)/);

    expect(() =>
      readSupabaseConfig({
        VITE_SUPABASE_URL: 123,
        VITE_SUPABASE_PUBLISHABLE_KEY: "key",
      }),
    ).toThrowError(/VITE_SUPABASE_URL/);
  });
});
