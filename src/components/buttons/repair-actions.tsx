import { useState } from "react";
import {
  Alert,
  Button,
  Descriptions,
  Form,
  Input,
  Modal,
  Popconfirm,
  Radio,
  Tooltip,
} from "antd";
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  RollbackOutlined,
} from "@ant-design/icons";
import {
  useCan,
  useNotification,
  useTranslate,
  useUpdate,
} from "@refinedev/core";
import { isRpcEnabled } from "../../services/flags";
import { PAYMENT_OPTIONS } from "../../constants";
import { formatCurrency } from "../../lib/utils";
import { documentVoid, repairTransition } from "../../services/business";
import { toServiceError } from "../../services/errors";
import {
  canCancelRepair,
  canDeliverRepair,
  canVoidRepair,
} from "../../lib/repair-status";
import { useTxInvalidation } from "../../hooks/useTxInvalidation";

import type { PaymentMethod } from "../../interface";

type RepairRecord = {
  id?: string | number;
  status?: string | null;
  version?: number | null;
  readable_id?: string | null;
  total_price?: number | null;
  deposit?: number | null;
  payment_method?: string | null;
};

/** 取消维修单（未完成）：单事务状态迁移，不产生库存/收入副作用。 */
export const CancelRepairButton = ({
  record,
  iconOnly = false,
}: {
  record: RepairRecord;
  /** 列表里只显示图标（文字会撑破操作列），详情页保留文字。 */
  iconOnly?: boolean;
}) => {
  const translate = useTranslate();
  const { open } = useNotification();
  const { afterRepairWrite } = useTxInvalidation();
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
        await afterRepairWrite(record.id ? String(record.id) : null);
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
      <Tooltip title={iconOnly ? translate("repair_orders.cancel.button") : undefined}>
        <Button
          danger
          type={iconOnly ? "text" : "default"}
          size="small"
          icon={<CloseCircleOutlined />}
          loading={loading || mutation.isPending}
          data-testid="repair-cancel"
          aria-label={translate("repair_orders.cancel.button")}
        >
          {iconOnly ? null : translate("repair_orders.cancel.button")}
        </Button>
      </Tooltip>
    </Popconfirm>
  );
};

/**
 * 客户取机（交付）：completed → delivered。
 *
 * 交付在服务端生成保修、写入维修收入（按单据总额一次），并结束状态机；
 * 因此必须二次确认并展示金额，避免误点。
 */
export const DeliverRepairButton = ({
  record,
  iconOnly = false,
}: {
  record: RepairRecord;
  iconOnly?: boolean;
}) => {
  const translate = useTranslate();
  const { open } = useNotification();
  const { afterRepairWrite } = useTxInvalidation();
  const { mutate } = useUpdate();
  const [isOpen, setIsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<string>(
    record.payment_method ?? "cash",
  );

  if (!canDeliverRepair(record.status)) return null;

  const total = Number(record.total_price ?? 0);
  const deposit = Number(record.deposit ?? 0);
  const balance = Math.max(total - deposit, 0);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      if (isRpcEnabled("repair")) {
        await repairTransition({
          id: String(record.id),
          expectedVersion: Number(record.version ?? 0),
          toStatus: "delivered",
          paymentMethod: paymentMethod as PaymentMethod,
        });
        await afterRepairWrite(record.id ? String(record.id) : null);
      } else {
        mutate({
          resource: "repair_orders",
          id: record.id as string,
          values: { status: "delivered", payment_method: paymentMethod },
        });
      }
      open?.({
        type: "success",
        message: translate("repair_orders.deliver.success"),
      });
      setIsOpen(false);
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
      <Tooltip title={iconOnly ? translate("repair_orders.deliver.button") : undefined}>
        <Button
          type={iconOnly ? "text" : "primary"}
          size="small"
          icon={<CheckCircleOutlined />}
          onClick={() => setIsOpen(true)}
          data-testid="repair-deliver"
          aria-label={translate("repair_orders.deliver.button")}
        >
          {iconOnly ? null : translate("repair_orders.deliver.button")}
        </Button>
      </Tooltip>
      <Modal
        open={isOpen}
        title={translate("repair_orders.deliver.title", {
          id: record.readable_id ?? "",
        })}
        okText={translate("repair_orders.deliver.button")}
        cancelText={translate("buttons.cancel")}
        confirmLoading={submitting}
        onOk={handleSubmit}
        onCancel={() => setIsOpen(false)}
        okButtonProps={{ "data-testid": "repair-deliver-confirm" } as never}
        destroyOnHidden
      >
        <Descriptions column={1} size="small" bordered>
          <Descriptions.Item label={translate("repair_orders.info.checkout.total_price")}>
            {formatCurrency(total)}
          </Descriptions.Item>
          <Descriptions.Item label={translate("repair_orders.info.checkout.deposit")}>
            {formatCurrency(deposit)}
          </Descriptions.Item>
          <Descriptions.Item label={translate("repair_orders.info.checkout.rest")}>
            <strong>{formatCurrency(balance)}</strong>
          </Descriptions.Item>
        </Descriptions>
        <div style={{ marginTop: 16 }}>
          <div style={{ marginBottom: 6, fontWeight: 500 }}>
            {translate("repair_orders.deliver.payment")}
          </div>
          <Radio.Group
            value={paymentMethod}
            onChange={(event) => setPaymentMethod(event.target.value)}
            optionType="button"
            buttonStyle="solid"
            style={{ display: "flex", flexWrap: "wrap", gap: 6 }}
            data-testid="repair-deliver-payment"
          >
            {PAYMENT_OPTIONS.map((option) => (
              <Radio.Button key={option.value} value={option.value}>
                {translate(option.label)}
              </Radio.Button>
            ))}
          </Radio.Group>
        </div>
        <Alert
          style={{ marginTop: 12 }}
          type="info"
          showIcon
          message={translate("repair_orders.deliver.hint")}
        />
      </Modal>
    </>
  );
};

/** 冲销已完成的维修单（管理员）：生成反向库存流水并置为 cancelled。 */
export const VoidRepairButton = ({
  record,
  iconOnly = false,
}: {
  record: RepairRecord;
  iconOnly?: boolean;
}) => {
  const translate = useTranslate();
  const { open } = useNotification();
  const { afterRepairVoid } = useTxInvalidation();
  const { data: canVoid } = useCan({
    resource: "repair_orders",
    action: "void",
  });
  const [isOpen, setIsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm<{ reason: string }>();
  // AntD button 类型不含 data-testid；用变量绕过多余属性检查（无需 any/断言）
  const voidConfirmProps = {
    danger: true,
    "data-testid": "repair-void-confirm",
  };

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
      await afterRepairVoid(record.id ? String(record.id) : null);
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
      <Tooltip title={iconOnly ? translate("repair_orders.void.button") : undefined}>
        <Button
          danger
          type={iconOnly ? "text" : "default"}
          size="small"
          icon={<RollbackOutlined />}
          onClick={() => setIsOpen(true)}
          data-testid="repair-void"
          aria-label={translate("repair_orders.void.button")}
        >
          {iconOnly ? null : translate("repair_orders.void.button")}
        </Button>
      </Tooltip>
      <Modal
        open={isOpen}
        title={translate("repair_orders.void.title")}
        okText={translate("repair_orders.void.button")}
        cancelText={translate("buttons.cancel")}
        okButtonProps={voidConfirmProps}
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
