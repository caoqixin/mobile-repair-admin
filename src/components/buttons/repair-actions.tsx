import { useState } from "react";
import { Button, Form, Input, Modal, Popconfirm } from "antd";
import { CloseCircleOutlined, RollbackOutlined } from "@ant-design/icons";
import {
  useCan,
  useInvalidate,
  useNotification,
  useTranslate,
  useUpdate,
} from "@refinedev/core";
import { isRpcEnabled } from "../../services/flags";
import { documentVoid, repairTransition } from "../../services/business";
import { toServiceError } from "../../services/errors";
import { canCancelRepair, canVoidRepair } from "../../lib/repair-status";

type RepairRecord = {
  id?: string | number;
  status?: string | null;
  version?: number | null;
};

/** 取消维修单（未完成）：单事务状态迁移，不产生库存/收入副作用。 */
export const CancelRepairButton = ({ record }: { record: RepairRecord }) => {
  const translate = useTranslate();
  const { open } = useNotification();
  const invalidate = useInvalidate();
  const { mutate, mutation } = useUpdate();
  const [loading, setLoading] = useState(false);

  if (!canCancelRepair(record.status)) return null;

  const handleCancel = async () => {
    if (isRpcEnabled("repair")) {
      setLoading(true);
      try {
        await repairTransition({
          id: String(record.id),
          expectedVersion: Number(record.version ?? 0),
          toStatus: "cancelled",
          reason: translate("repair_orders.cancel.reason"),
        });
        open?.({
          type: "success",
          message: translate("repair_orders.cancel.success"),
        });
        await invalidate({
          resource: "repair_orders",
          invalidates: ["list", "detail"],
          id: record.id as string,
        });
      } catch (error) {
        open?.({
          type: "error",
          message: translate(toServiceError(error).translationKey),
        });
      } finally {
        setLoading(false);
      }
      return;
    }

    mutate({
      resource: "repair_orders",
      id: record.id as string,
      values: { status: "cancelled" },
      successNotification: () => ({
        type: "success",
        message: translate("repair_orders.cancel.success"),
      }),
    });
  };

  return (
    <Popconfirm
      title={translate("repair_orders.cancel.title")}
      description={translate("repair_orders.cancel.description")}
      okText={translate("buttons.confirm")}
      cancelText={translate("buttons.cancel")}
      okButtonProps={{ danger: true }}
      onConfirm={handleCancel}
    >
      <Button
        danger
        size="small"
        icon={<CloseCircleOutlined />}
        loading={loading || mutation.isPending}
        data-testid="repair-cancel"
      >
        {translate("repair_orders.cancel.button")}
      </Button>
    </Popconfirm>
  );
};

/** 冲销已完成的维修单（管理员）：生成反向库存流水并置为 cancelled。 */
export const VoidRepairButton = ({ record }: { record: RepairRecord }) => {
  const translate = useTranslate();
  const { open } = useNotification();
  const invalidate = useInvalidate();
  const { data: canVoid } = useCan({
    resource: "repair_orders",
    action: "void",
  });
  const [isOpen, setIsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm<{ reason: string }>();

  if (!canVoid?.can || !canVoidRepair(record.status) || !isRpcEnabled("repair")) {
    return null;
  }

  const handleSubmit = async () => {
    const values = await form.validateFields();
    setSubmitting(true);
    try {
      await documentVoid({
        entity: "repair_order",
        id: String(record.id),
        reason: values.reason.trim(),
      });
      open?.({
        type: "success",
        message: translate("repair_orders.void.success"),
      });
      setIsOpen(false);
      form.resetFields();
      await invalidate({
        resource: "repair_orders",
        invalidates: ["list", "detail"],
        id: record.id as string,
      });
    } catch (error) {
      open?.({
        type: "error",
        message: translate(toServiceError(error).translationKey),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Button
        danger
        size="small"
        icon={<RollbackOutlined />}
        onClick={() => setIsOpen(true)}
        data-testid="repair-void"
      >
        {translate("repair_orders.void.button")}
      </Button>
      <Modal
        open={isOpen}
        title={translate("repair_orders.void.title")}
        okText={translate("repair_orders.void.button")}
        cancelText={translate("buttons.cancel")}
        okButtonProps={{ danger: true, "data-testid": "repair-void-confirm" } as never}
        confirmLoading={submitting}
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
            label={translate("repair_orders.void.reason")}
            extra={translate("repair_orders.void.description")}
            rules={[
              {
                required: true,
                whitespace: true,
                message: translate("repair_orders.void.reasonRequired"),
              },
            ]}
          >
            <Input.TextArea
              rows={3}
              maxLength={500}
              placeholder={translate("repair_orders.void.reasonPlaceholder")}
              data-testid="repair-void-reason"
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};
