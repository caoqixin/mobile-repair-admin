import { describe, expect, it } from "vitest";
import { defineAbilitiesFor } from "../../src/providers/accessControlProvider";

describe("角色权限矩阵（CASL）", () => {
  it("admin 拥有全部资源与动作", () => {
    const ability = defineAbilitiesFor("admin");

    expect(ability.can("manage", "all")).toBe(true);
    expect(ability.can("delete", "repair_orders")).toBe(true);
    expect(ability.can("edit", "profiles")).toBe(true);
  });

  it("technician 与 front_desk 使用同一套员工权限", () => {
    for (const role of ["technician", "front_desk"]) {
      const ability = defineAbilitiesFor(role);

      expect(ability.can("create", "repair_orders")).toBe(true);
      expect(ability.can("edit", "customers")).toBe(true);
      expect(ability.can("create", "sales_orders")).toBe(true);
      // 基础字典只读
      expect(ability.can("list", "device_models")).toBe(true);
      expect(ability.can("create", "device_models")).toBe(false);
      expect(ability.can("edit", "faults")).toBe(false);
      // 员工不能进入管理员设置页
      expect(ability.can("list", "profiles")).toBe(false);
      expect(ability.can("manage", "all")).toBe(false);
    }
  });

  it("partner 只能看报价", () => {
    const ability = defineAbilitiesFor("partner");

    expect(ability.can("list", "quote")).toBe(true);
    expect(ability.can("list", "repair_orders")).toBe(false);
    expect(ability.can("list", "inventory_components")).toBe(false);
    expect(ability.can("create", "quote")).toBe(false);
  });

  it("未知或缺失角色没有任何权限", () => {
    for (const role of ["", "unknown", "guest"]) {
      const ability = defineAbilitiesFor(role);
      expect(ability.can("list", "quote")).toBe(false);
      expect(ability.can("manage", "all")).toBe(false);
    }
  });
});
