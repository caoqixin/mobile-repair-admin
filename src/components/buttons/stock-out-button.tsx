import { useState } from "react";
import { Button, Form, Input, InputNumber, Modal, Select, Space, Typography } from "antd";
import { ExportOutlined } from "@ant-design/icons";
import { useNotification, useTranslate } from "@refinedev/core";
import { stockAdjust } from "../../services/business";
import { toServiceError } from "../../services/errors";
import { STOCK_REASON_OPTIONS } from "../../lib/stock-entry";
import type { StockReasonCode } from "../../services/types";
import { PAYMENT_OPTIONS } from "../../constants";
import type { PaymentMethod } from "../../interface";
import { useTxInvalidation } from "../../hooks/useTxInvalidation";
import { isRpcEnabled } from "../../services/flags";
import { useAuthStore } from "../../stores/authStore";

type Props = {
  /** 维修配件或零售商品 */
  kind: "component" | "item";
  record: {
    id?: string | number;
    name?: string | null;
    sku?: string | null;
    stock_quantity?: number | null;
  };
  /** 出库成功后刷新列表 */
  onDone?: () => void;
};

interface FormValues {
  quantity: number;
  reason_code: StockReasonCode;
  note: string;
  income_amount?: number | null;
  payment_method?: PaymentMethod;
}

/**
 * 库存出库（不绑定维修单，7.12）。
 *
 * 适用：维修配件/零售商品的报废、门店领用、外借、退供应商等。
 * 走受控 RPC `api_stock_adjust`（direction=out，仅管理员），生成一条
 * `stock_entries(type=adjust, source_kind=manual_adjust_out)` 并扣减库存；
 * 原因文本与分类写入该单据，可在「入库记录」里追溯。
 */
export const StockOutButton = ({ kind, record, onDone }: Props) => {
  const translate = useTranslate();
  const { open } = useNotification();
  const { afterStockAdjust } = useTxInvalidation();
  const role = useAuthStore((state) => state.user?.role);
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reasonCode, setReasonCode] = useState<StockReasonCode>("scrap");
  const [form] = Form.useForm<FormValues>();
  const isRepairUse = reasonCode === "repair_use";

  if (role !== "admin" || !isRpcEnabled("stock")) return null;

  const stock = Number(record.stock_quantity ?? 0);
  const disabled = stock <= 0;

  const submit = async () => {
    const values = await form.validateFields();
    setSubmitting(true);
    try {
      await stockAdjust({
        entries: [
          {
            [kind === "component" ? "component_id" : "item_id"]: String(record.id),
            direction: "out",
            quantity: values.quantity,
            unit_cost: 0,
            reason: values.note.trim(),
            reason_code: values.reason_code,
            // 维修使用（不录维修单）时可选记一笔维修收入
            income_amount:
              values.reason_code === "repair_use"
                ? Number(values.income_amount ?? 0)
                : 0,
            payment_method:
              values.reason_code === "repair_use"
                ? (values.payment_method ?? "cash")
                : undefined,
          },
        ],
        reason: values.note.trim(),
      });
      await afterStockAdjust();
      const income = Number(values.income_amount ?? 0);
      open?.({
        type: "success",
        message: translate("stock_entries.message.out_success", {
          name: record.name ?? record.sku ?? "",
          quantity: values.quantity,
        }),
        description:
          values.reason_code === "repair_use" && income > 0
            ? translate("stock_entries.message.out_income", {
                amount: income.toFixed(2),
              })
            : undefined,
      });
      setVisible(false);
      form.resetFields();
      onDone?.();
    } catch (error) {
      open?.({
        type: "error",
        message: translate("stock_entries.message.out_failed"),
        description: translate(toServiceError(error).translationKey),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Button
        size="small"
        icon={<ExportOutlined />}
        disabled={disabled}
        onClick={() => {
          form.setFieldsValue({
            quantity: 1,
            reason_code: "scrap",
            note: "",
            income_amount: null,
            payment_method: "cash",
          });
          setReasonCode("scrap");
          setVisible(true);
        }}
        data-testid="stock-out"
        title={
          disabled
            ? translate("stock_entries.message.out_no_stock")
            : translate("stock_entries.actions.out")
        }
      >
        {translate("stock_entries.actions.out")}
      </Button>
      <Modal
        open={visible}
        title={translate("stock_entries.out.title")}
        okText={translate("stock_entries.actions.out")}
        cancelText={translate("buttons.cancel")}
        confirmLoading={submitting}
        onOk={() => void submit()}
        onCancel={() => setVisible(false)}
        destroyOnHidden
      >
        <Space direction="vertical" size={4} style={{ width: "100%" }}>
          <Typography.Text strong>
            {record.name} {record.sku ? `· ${record.sku}` : ""}
          </Typography.Text>
          <Typography.Text type="secondary">
            {translate("stock_entries.out.currentStock", { count: stock })}
          </Typography.Text>
        </Space>
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item
            label={translate("stock_entries.fields.quantity")}
            name="quantity"
            rules={[{ required: true }]}
          >
            <InputNumber
              min={1}
              max={Math.max(stock, 1)}
              precision={0}
              style={{ width: "100%" }}
              data-testid="stock-out-quantity"
            />
          </Form.Item>
          <Form.Item
            label={translate("stock_entries.fields.reason_code")}
            name="reason_code"
            rules={[{ required: true }]}
          >
            <Select
              data-testid="stock-out-reason-code"
              onChange={(value) => setReasonCode(value as StockReasonCode)}
              options={STOCK_REASON_OPTIONS.map((option) => ({
                value: option.value,
                label: translate(option.label),
              }))}
            />
          </Form.Item>
          <Form.Item
            label={translate("stock_entries.fields.reason")}
            name="note"
            rules={[{ required: true }]}
          >
            <Input.TextArea
              rows={2}
              placeholder={translate("stock_entries.placeholder.reason")}
              data-testid="stock-out-note"
            />
          </Form.Item>

          {isRepairUse && (
            <>
              <Typography.Text type="secondary" style={{ display: "block", marginBottom: 8 }}>
                {translate("stock_entries.out.incomeHint")}
              </Typography.Text>
              <Form.Item
                label={translate("stock_entries.out.incomeAmount")}
                name="income_amount"
                extra={translate("stock_entries.out.incomeAmountHelp")}
              >
                <InputNumber
                  min={0}
                  step={1}
                  precision={2}
                  prefix="€"
                  style={{ width: "100%" }}
                  data-testid="stock-out-income"
                />
              </Form.Item>
              <Form.Item
                label={translate("stock_entries.out.paymentMethod")}
                name="payment_method"
                initialValue="cash"
              >
                <Select
                  data-testid="stock-out-payment"
                  options={PAYMENT_OPTIONS.map((option) => ({
                    value: option.value,
                    label: translate(option.label),
                  }))}
                />
              </Form.Item>
            </>
          )}
        </Form>
      </Modal>
    </>
  );
};
