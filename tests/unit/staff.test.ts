import { describe, expect, it } from "vitest";
import {
  staffErrorKey,
  validateStaffDraft,
  type StaffDraft,
} from "../../src/lib/staff";

const base: StaffDraft = {
  email: "nuovo@demo.test",
  password: "Password123",
  full_name: "Mario Rossi",
  role: "front_desk",
};

describe("validateStaffDraft", () => {
  it("合法草稿没有错误", () => {
    expect(validateStaffDraft(base)).toEqual({});
  });

  it("邮箱缺失或格式错误", () => {
    expect(validateStaffDraft({ ...base, email: "  " }).email).toBe(
      "staff.errors.emailRequired",
    );
    expect(validateStaffDraft({ ...base, email: "no-at" }).email).toBe(
      "staff.errors.emailInvalid",
    );
  });

  it("密码长度与强度", () => {
    expect(validateStaffDraft({ ...base, password: "Ab1" }).password).toBe(
      "staff.errors.passwordLength",
    );
    expect(
      validateStaffDraft({ ...base, password: "abcdefgh" }).password,
    ).toBe("staff.errors.passwordStrength");
  });

  it("姓名必填且不超长", () => {
    expect(validateStaffDraft({ ...base, full_name: " " }).full_name).toBe(
      "staff.errors.nameRequired",
    );
    expect(
      validateStaffDraft({ ...base, full_name: "x".repeat(121) }).full_name,
    ).toBe("staff.errors.nameTooLong");
  });

  it("角色必须在白名单内", () => {
    expect(validateStaffDraft({ ...base, role: "owner" }).role).toBe(
      "staff.errors.roleInvalid",
    );
    expect(validateStaffDraft({ ...base, role: "partner" }).role).toBeUndefined();
  });
});

describe("staffErrorKey", () => {
  it("已知错误码映射到本地化键", () => {
    expect(staffErrorKey("EMAIL_EXISTS")).toBe("staff.errors.emailExists");
    expect(staffErrorKey("FORBIDDEN")).toBe("staff.errors.forbidden");
    expect(staffErrorKey("SERVER_MISCONFIGURED")).toBe("staff.errors.notDeployed");
  });

  it("未知错误码回落到通用失败文案", () => {
    expect(staffErrorKey("SOMETHING_ELSE")).toBe("staff.errors.createFailed");
    expect(staffErrorKey(undefined)).toBe("staff.errors.createFailed");
  });
});
