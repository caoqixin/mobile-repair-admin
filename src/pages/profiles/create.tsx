import { SaveButton, useForm } from "@refinedev/antd";
import { Button, Col, Form, Input, Row, Select, Space } from "antd";
import { useNavigation, useNotification, useTranslate } from "@refinedev/core";
import type { HttpError } from "@refinedev/core";
import type { IProfile, UserRole } from "../../interface";
import { PROFILE_OPTIONS } from "../../constants";
import { usePasswordGenerator } from "../../hooks/usePasswordGenerator";
import { supabaseClient } from "../../providers/supabase-client";
import { useTranslatedOptions } from "../../hooks/useTranslatedOptions";
import {
  FormActions,
  FormCard,
  FormSection,
  PageShell,
} from "../../components/ui";
import { useSaveNavigation } from "../../hooks/useSaveNavigation";
import {
  staffErrorKey,
  validateStaffDraft,
  type StaffCreateResult,
} from "../../lib/staff";
import { useMutationNotify } from "../../hooks/useMutationNotify";

/** 建号表单值：密码只用于调用外部 create-user，不入 profiles 表。 */
interface ProfileCreateValues {
  email: string;
  password: string;
  role: UserRole;
  full_name?: string;
}

/**
 * 员工建号（第七阶段表单重写）。
 *
 * 账号由**外部 Edge Function `create-user`** 创建（角色在服务端分配，A01），
 * 本仓库看不到其实现。本地环境未部署该函数时，界面会给出明确提示而不是
 * 只显示一个原始错误。
 */
/** 从 FunctionsHttpError 里读出 Edge Function 的 `code`。 */
const readFunctionErrorKey = async (error: unknown): Promise<string> => {
  if (typeof error === "object" && error !== null && "context" in error) {
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      const body: unknown = await context.json().catch(() => null);
      if (typeof body === "object" && body !== null && "code" in body) {
        return staffErrorKey((body as { code?: unknown }).code);
      }
    }
  }
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message?: unknown }).message ?? "")
      : "";
  // 函数未部署/不可达时给出可操作提示，而不是“创建失败”
  return /not found|failed to send|non-2xx|404/i.test(message)
    ? "staff.errors.notDeployed"
    : staffErrorKey(undefined);
};

/** 判断 create-user 返回体是否是成功结构。 */
const isStaffCreateResult = (value: unknown): value is StaffCreateResult =>
  typeof value === "object" &&
  value !== null &&
  "success" in value &&
  (value as { success?: unknown }).success === true;

export const ProfileCreate = () => {
  const notify = useMutationNotify();
  const { list } = useNavigation();
  const navigateAfterSave = useSaveNavigation();
  const translate = useTranslate();
  const { open } = useNotification();
  const { generatePassword } = usePasswordGenerator(12);
  const { formProps, saveButtonProps, form, mutation } = useForm<
    IProfile,
    HttpError,
    ProfileCreateValues
  >({
    ...notify.form("profiles"),
    warnWhenUnsavedChanges: false,
  });

  const handleGenerate = () => {
    const newPwd = generatePassword();
    if (newPwd) {
      form.setFieldValue(["password"], newPwd);
      form.validateFields([["password"]]);
    }
  };

  const options = useTranslatedOptions(PROFILE_OPTIONS ?? [], translate);

  const handleOnFinish = async (values: ProfileCreateValues) => {
    const draft = {
      email: values.email ?? "",
      password: values.password ?? "",
      full_name: values.full_name ?? "",
      role: values.role ?? "",
    };

    // 本地即时校验（服务端仍会再校验一次）
    const errors = validateStaffDraft(draft);
    const fieldKeys = Object.keys(errors) as Array<keyof typeof errors>;
    if (fieldKeys.length > 0) {
      form.setFields(
        fieldKeys.map((field) => ({
          name: field,
          errors: [translate(errors[field] ?? "")],
        })),
      );
      return;
    }

    const { data, error } = await supabaseClient.functions.invoke(
      "create-user",
      {
        body: {
          email: draft.email.trim(),
          password: draft.password,
          role: draft.role,
          full_name: draft.full_name.trim(),
        },
      },
    );

    if (error) {
      open?.({
        message: translate("staff.errors.title"),
        description: translate(await readFunctionErrorKey(error)),
        type: "error",
      });
      return;
    }

    if (isStaffCreateResult(data)) {
      // 邮件没发出去（未配置 Resend 或发送失败）时，提醒把密码安全交给员工
      open?.({
        message: translate("profiles.form.create.success"),
        description: translate(
          data.email_sent
            ? "staff.create.emailSent"
            : "staff.create.emailNotSent",
        ),
        type: "success",
      });
      navigateAfterSave("/settings/staff");
      return;
    }

    open?.({
      message: translate("staff.errors.title"),
      description: translate(staffErrorKey(undefined)),
      type: "error",
    });
  };

  return (
    <PageShell
      title={translate("profiles.form.create.title")}
      description={translate("profiles.form.create.description")}
      onBack={() => list("profiles")}
      backLabel={translate("buttons.backList")}
    >
      <FormCard
        footer={
          <FormActions>
            <Button type="text" onClick={() => list("profiles")}>
              {translate("buttons.cancel")}
            </Button>
            <SaveButton {...saveButtonProps} />
          </FormActions>
        }
      >
        <Form {...formProps} onFinish={handleOnFinish} layout="vertical">
          <FormSection title={translate("profiles.sections.account")}>
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  label={translate("profiles.fields.email")}
                  name={["email"]}
                  rules={[{ required: true }]}
                >
                  <Input size="large" inputMode="email" autoComplete="off" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  label={translate("profiles.fields.full_name")}
                  name={["full_name"]}
                  rules={[{ required: true }]}
                >
                  <Input size="large" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item<UserRole>
                  label={translate("profiles.fields.role")}
                  name={["role"]}
                  rules={[{ required: true }]}
                  initialValue="front_desk"
                >
                  <Select<UserRole> options={options} size="large" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                {/* 密码与“生成”按钮同组；标签放在外层 Form.Item，保证与其它字段对齐 */}
                <Form.Item
                  label={translate("profiles.fields.password")}
                  required
                  style={{ marginBottom: 0 }}
                >
                  <Space.Compact style={{ width: "100%" }}>
                    <Form.Item
                      noStyle
                      name={["password"]}
                      rules={[
                        { required: true },
                        { min: 8, message: translate("staff.errors.passwordLength") },
                      ]}
                    >
                      <Input
                        size="large"
                        autoComplete="new-password"
                        placeholder={translate(
                          "profiles.form.create.passwordPlaceholder",
                        )}
                      />
                    </Form.Item>
                    <Button
                      size="large"
                      onClick={handleGenerate}
                      disabled={mutation.isPending}
                    >
                      {translate("buttons.generate")}
                    </Button>
                  </Space.Compact>
                </Form.Item>
              </Col>
            </Row>
          </FormSection>
        </Form>
      </FormCard>
    </PageShell>
  );
};
