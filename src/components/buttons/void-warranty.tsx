import { useState } from "react";
import { Button, Form, Input, Modal } from "antd";
import { StopOutlined } from "@ant-design/icons";
import {
  useCan,
  useNotification,
  useTranslate,
} from "@refinedev/core";
import { warrantyVoid } from "../../services/business";
import { toServiceError } from "../../services/errors";
import { effectiveWarrantyStatus } from "../../lib/warranty";
import { useTxInvalidation } from "../../hooks/useTxInvalidation";

type Props = {
  record: {
    id?: string | number;
    readable_id?: string | null;
    status?: string | null;
    end_date?: string | null;
  };
};

/**
 * 作废保修（A12）：仅管理员、必须填写原因，走受控 RPC `api_warranty_void`。
 * 已作废或已过期（有效状态非 active/claimed）时不显示。
 */
export const VoidWarrantyButton = ({ record }: Props) => {
  const translate = useTranslate();
  const { open } = useNotification();
  const { afterWarrantyVoid } = useTxInvalidation();
  const { data: canVoid } = useCan({
    resource: "warranties",
    action: "void",
  });

  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [form] = Form.useForm<{ reason: string }>();
  // AntD button 类型不含 data-testid；用变量绕过多余属性检查（无需 any/断言）
  const voidConfirmProps = {
    danger: true,
    "data-testid": "warranty-void-confirm",
  };

  if (!canVoid?.can) return null;

  const state = effectiveWarrantyStatus(record);
  if (state !== "active" && state !== "claimed") return null;

  const handleSubmit = async () => {
    const values = await form.validateFields();
    setIsSubmitting(true);
    try {
      await warrantyVoid({
        id: String(record.id),
        reason: values.reason.trim(),
      });
      open?.({
        type: "success",
        message: translate("warranty.void.success"),
      });
      setIsOpen(false);
      form.resetFields();
      await afterWarrantyVoid(String(record.id));
    } catch (error) {
      open?.({
        type: "error",
        message: translate(toServiceError(error).translationKey),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Button
        danger
        size="small"
        icon={<StopOutlined />}
        onClick={() => setIsOpen(true)}
        data-testid="warranty-void"
      >
        {translate("warranty.void.button")}
      </Button>
      <Modal
        open={isOpen}
        title={translate("warranty.void.title", {
          id: record.readable_id ?? "",
        })}
        okText={translate("warranty.void.button")}
        cancelText={translate("buttons.cancel")}
        confirmLoading={isSubmitting}
        okButtonProps={voidConfirmProps}
        onOk={handleSubmit}
        onCancel={() => {
          setIsOpen(false);
          form.resetFields();
        }}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" preserve={false}>
          <Form.Item
            name="reason"
            label={translate("warranty.void.reason")}
            extra={translate("warranty.void.confirm")}
            rules={[
              {
                required: true,
                whitespace: true,
                message: translate("warranty.void.required"),
              },
            ]}
          >
            <Input.TextArea
              rows={3}
              maxLength={500}
              placeholder={translate("warranty.void.reasonPlaceholder")}
              data-testid="warranty-void-reason"
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};
