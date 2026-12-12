/**
 * 员工建号（create-user Edge Function）的纯逻辑。
 *
 * 与服务端 `supabase/functions/create-user` 保持同一套规则：
 * 邮箱格式、密码强度（8–72 位，含字母和数字）、姓名长度、角色白名单。
 * 前端先校验只是为了即时反馈，**服务端仍是唯一可信校验点**。
 */
export const STAFF_ROLES = [
  "admin",
  "technician",
  "front_desk",
  "partner",
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export interface StaffDraft {
  email: string;
  password: string;
  full_name: string;
  role: string;
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** 字段 → i18n 键；空对象表示通过。 */
export type StaffDraftErrors = Partial<
  Record<keyof StaffDraft, string>
>;

export const validateStaffDraft = (draft: StaffDraft): StaffDraftErrors => {
  const errors: StaffDraftErrors = {};
  const email = draft.email.trim();
  const password = draft.password;
  const fullName = draft.full_name.trim();

  if (!email) {
    errors.email = "staff.errors.emailRequired";
  } else if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    errors.email = "staff.errors.emailInvalid";
  }

  if (password.length < 8 || password.length > 72) {
    errors.password = "staff.errors.passwordLength";
  } else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = "staff.errors.passwordStrength";
  }

  if (!fullName) {
    errors.full_name = "staff.errors.nameRequired";
  } else if (fullName.length > 120) {
    errors.full_name = "staff.errors.nameTooLong";
  }

  if (!STAFF_ROLES.includes(draft.role as StaffRole)) {
    errors.role = "staff.errors.roleInvalid";
  }

  return errors;
};

/** Edge Function 的 `code` → i18n 键。 */
export const STAFF_ERROR_KEYS: Record<string, string> = {
  UNAUTHORIZED: "staff.errors.unauthorized",
  FORBIDDEN: "staff.errors.forbidden",
  EMAIL_EXISTS: "staff.errors.emailExists",
  INVALID_EMAIL: "staff.errors.emailInvalid",
  WEAK_PASSWORD: "staff.errors.passwordStrength",
  INVALID_NAME: "staff.errors.nameRequired",
  INVALID_ROLE: "staff.errors.roleInvalid",
  INVALID_INPUT: "staff.errors.invalidInput",
  PROFILE_FAILED: "staff.errors.profileFailed",
  SERVER_MISCONFIGURED: "staff.errors.notDeployed",
  CREATE_FAILED: "staff.errors.createFailed",
};

export const staffErrorKey = (code: unknown): string =>
  typeof code === "string" && STAFF_ERROR_KEYS[code]
    ? STAFF_ERROR_KEYS[code]
    : "staff.errors.createFailed";

/** create-user 的返回体（成功时）。 */
export interface StaffCreateResult {
  success: true;
  user_id: string;
  email_sent: boolean;
  email_reason: string | null;
}
