import { describe, expect, it } from "vitest";
import { entityKey, errorKey, successKey } from "../../src/lib/notify";

describe("notify 文案键", () => {
  it("已知资源映射到实体键", () => {
    expect(entityKey("customers")).toBe("notify.entities.customer");
    expect(entityKey("repair_orders")).toBe("notify.entities.repair_order");
    expect(entityKey("transactions")).toBe("notify.entities.transaction");
  });

  it("未知/空资源回落到通用记录", () => {
    expect(entityKey("unknown_resource")).toBe("notify.entities.generic");
    expect(entityKey(undefined)).toBe("notify.entities.generic");
    expect(entityKey(null)).toBe("notify.entities.generic");
  });

  it("动作 → 成功/失败键", () => {
    expect(successKey("save")).toBe("notify.save.success");
    expect(errorKey("delete")).toBe("notify.delete.error");
  });
});
