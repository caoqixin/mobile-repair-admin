import { describe, expect, it } from "vitest";
import {
  ADMIN_ONLY_ACTIONS,
  defineAbilitiesFor,
} from "../../src/providers/accessControlProvider";

const STAFF_ROLES = ["technician", "front_desk"] as const;

describe("角色权限矩阵（CASL）", () => {
  it("admin 拥有全部资源与动作", () => {
    const ability = defineAbilitiesFor("admin");

    expect(ability.can("manage", "all")).toBe(true);
    expect(ability.can("delete", "repair_orders")).toBe(true);
    expect(ability.can("edit", "profiles")).toBe(true);
    expect(ability.can("void", "warranties")).toBe(true);
  });

  it("technician 与 front_desk 使用同一套员工权限", () => {
    for (const role of STAFF_ROLES) {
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

  it("员工不能删除业务单据（与 P4 数据库权限一致）", () => {
    for (const role of STAFF_ROLES) {
      const ability = defineAbilitiesFor(role);

      expect(ability.can("delete", "repair_orders")).toBe(false);
      expect(ability.can("delete", "customers")).toBe(false);
      expect(ability.can("delete", "inventory_components")).toBe(false);
      expect(ability.can("delete", "inventory_items")).toBe(false);
    }
  });

  it("财务对员工只读，手工收支仅管理员", () => {
    const ability = defineAbilitiesFor("front_desk");

    expect(ability.can("list", "transactions")).toBe(true);
    expect(ability.can("show", "transactions")).toBe(true);
    expect(ability.can("create", "transactions")).toBe(false);
    expect(ability.can("edit", "transactions")).toBe(false);
    expect(ability.can("delete", "transactions")).toBe(false);

    expect(defineAbilitiesFor("admin").can("create", "transactions")).toBe(true);
  });

  it("作废保修与冲销维修仅管理员", () => {
    for (const role of STAFF_ROLES) {
      const ability = defineAbilitiesFor(role);
      expect(ability.can("list", "warranties")).toBe(true);
      expect(ability.can("void", "warranties")).toBe(false);
      expect(ability.can("edit", "warranties")).toBe(false);
      expect(ability.can("void", "repair_orders")).toBe(false);
    }

    const admin = defineAbilitiesFor("admin");
    expect(admin.can("void", "warranties")).toBe(true);
    expect(admin.can("void", "repair_orders")).toBe(true);
  });

  it("ADMIN_ONLY_ACTIONS 与矩阵一致", () => {
    for (const { resource, action } of ADMIN_ONLY_ACTIONS) {
      expect(
        defineAbilitiesFor("admin").can(action, resource),
        `admin ${action} ${resource}`,
      ).toBe(true);
      for (const role of [...STAFF_ROLES, "partner"]) {
        expect(
          defineAbilitiesFor(role).can(action, resource),
          `${role} ${action} ${resource}`,
        ).toBe(false);
      }
    }
  });

  it("partner 只能看报价", () => {
    const ability = defineAbilitiesFor("partner");

    expect(ability.can("list", "quote")).toBe(true);
    expect(ability.can("list", "repair_orders")).toBe(false);
    expect(ability.can("list", "inventory_components")).toBe(false);
    expect(ability.can("list", "transactions")).toBe(false);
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
