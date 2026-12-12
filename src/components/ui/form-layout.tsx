import { Button, Card, Space, theme } from "antd";
import { SaveButton } from "@refinedev/antd";
import type { ReactNode } from "react";
import { useNavigation, useTranslate } from "@refinedev/core";
import type { FormProps } from "antd";
import type { ButtonProps } from "antd";
import { Form } from "antd";

import { PageHeader } from "./page-header";

/**
 * 表单布局组件（第七阶段重写）。
 *
 * 统一创建/编辑页的形态：
 * - `FormCard`：占满内容宽度的卡片（表单分区放在里面）；
 * - `FormSection`：分区标题 + 说明 + 内容（2–3 列网格由调用方用 Row/Col 决定）；
 * - `FormActions`：**表单下方**的操作条（取消/返回 + 保存），不再放在页头。
 */
export const FormCard = ({
  children,
  loading,
  footer,
}: {
  children: ReactNode;
  loading?: boolean;
  footer?: ReactNode;
}) => {
  const { token } = theme.useToken();
  return (
    <Card
      variant="outlined"
      loading={loading}
      styles={{ body: { padding: 20 } }}
      style={{ borderColor: token.colorBorder }}
    >
      {children}
      {footer}
    </Card>
  );
};

export const FormSection = ({
  title,
  description,
  extra,
  children,
}: {
  title?: ReactNode;
  description?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
}) => {
  const { token } = theme.useToken();
  return (
    <section style={{ marginBottom: 20 }}>
      {(title || description || extra) && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 12,
            marginBottom: 12,
          }}
        >
          <div>
            {title && (
              <div style={{ fontWeight: 600, color: token.colorText }}>{title}</div>
            )}
            {description && (
              <div style={{ color: token.colorTextTertiary, fontSize: token.fontSizeSM }}>
                {description}
              </div>
            )}
          </div>
          {extra}
        </div>
      )}
      {children}
    </section>
  );
};

export const FormActions = ({
  children,
  note,
}: {
  children: ReactNode;
  note?: ReactNode;
}) => {
  const { token } = theme.useToken();
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        marginTop: 8,
        paddingTop: 16,
        borderTop: `1px solid ${token.colorSplit}`,
        // 长表单滚动时操作条保持可见。层级要**低于** AntD 下拉浮层(1050)：
        // 否则粘性背景会盖住展开的选项（分步建单时实测会挡住下拉内容）。
        position: "sticky",
        bottom: 0,
        zIndex: 10,
        background: token.colorBgContainer,
        paddingBottom: 8,
      }}
    >
      <div style={{ color: token.colorTextTertiary, fontSize: token.fontSizeSM }}>
        {note}
      </div>
      <Space size={8} wrap>
        {children}
      </Space>
    </div>
  );
};

/** 保存按钮组（取消/返回 + 主保存），供各表单直接使用。 */
export const FormFooter = ({
  onCancel,
  cancelLabel,
  children,
  note,
}: {
  onCancel?: () => void;
  cancelLabel?: ReactNode;
  children: ReactNode;
  note?: ReactNode;
}) => {
  const translate = useTranslate();
  return (
    <FormActions note={note}>
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          style={{
            background: "none",
            border: "none",
            padding: "4px 8px",
            cursor: "pointer",
            color: "var(--ant-color-text-secondary)",
          }}
        >
          {cancelLabel ?? translate("buttons.backList")}
        </button>
      )}
      {children}
    </FormActions>
  );
};


export interface EntityFormPageProps {
  title: ReactNode;
  description?: ReactNode;
  /** 资源名：取消/返回回到该资源列表。 */
  resource: string;
  formProps: FormProps;
  saveButtonProps: ButtonProps;
  loading?: boolean;
  children: ReactNode;
  /** 表单下方左侧说明。 */
  footerNote?: ReactNode;
  /** 保存按钮文案覆盖（默认 Refine "保存"）。 */
  saveText?: ReactNode;
}

/**
 * 标准 CRUD 表单页（第七阶段重写）。
 *
 * 用途：客户、供应商、分类、故障、品牌等“字段少、走 Refine 默认提交”的表单。
 * 结构固定为：页头（标题/描述）→ 卡片（表单分区）→ 表单下方操作条（取消 + 保存）。
 * 保存由 Refine 的 SaveButton 提交，成功后按其 redirect 行为跳转（不会出现 beforeunload 弹窗）。
 */
export const EntityFormPage = ({
  title,
  description,
  resource,
  formProps,
  saveButtonProps,
  loading,
  children,
  footerNote,
  saveText,
}: EntityFormPageProps) => {
  const translate = useTranslate();
  const { list } = useNavigation();
  return (
    <EntityFormShell title={title} description={description} onBack={() => list(resource)}>
      <FormCard
        loading={loading}
        footer={
          <FormActions note={footerNote}>
            <Button type="text" onClick={() => list(resource)}>
              {translate("buttons.cancel")}
            </Button>
            <SaveButton {...saveButtonProps}>
              {saveText ?? translate("buttons.save")}
            </SaveButton>
          </FormActions>
        }
      >
        <Form {...formProps} layout="vertical" style={{ maxWidth: 1100 }}>
          {children}
        </Form>
      </FormCard>
    </EntityFormShell>
  );
};

/** 只负责页头 + 内容容器（不包 Form，供有自定义提交逻辑的页面复用）。 */
export const EntityFormShell = ({
  title,
  description,
  onBack,
  backLabel,
  extra,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  onBack?: () => void;
  backLabel?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
}) => (
  <div className="page-container">
    <PageHeader
      title={title}
      description={description}
      onBack={onBack}
      backLabel={backLabel ?? "←"}
      extra={extra}
    />
    {children}
  </div>
);
