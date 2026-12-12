import { SaveButton, useForm } from "@refinedev/antd";
import {
  Button,
  Col,
  Divider,
  Form,
  Input,
  InputNumber,
  Radio,
  Row,
  Select,
} from "antd";
import { useNavigation, useNotification, useTranslate } from "@refinedev/core";
import { EuroCircleOutlined } from "@ant-design/icons";
import type {
  ITransaction,
  PaymentMethod,
  TransactionType,
} from "../../interface";
import { PAYMENT_OPTIONS } from "../../constants";
import { isRpcEnabled } from "../../services/flags";
import { transactionCreate } from "../../services/business";
import { toServiceError } from "../../services/errors";
import { MANUAL_CATEGORY_KEYS } from "../../lib/finance";
import { useTxInvalidation } from "../../hooks/useTxInvalidation";
import { FormActions, FormCard, PageShell } from "../../components/ui";
import { useSaveNavigation } from "../../hooks/useSaveNavigation";
import { useMutationNotify } from "../../hooks/useMutationNotify";

/** 手工收支表单值（category 是 tags 选择器，可能以数组形式回传）。 */
interface TransactionFormValues {
  type?: TransactionType;
  category?: string | string[];
  amount?: number;
  payment_method?: PaymentMethod;
  description?: string;
}

export const TransactionsCreate = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  const { open } = useNotification();
  const { list } = useNavigation();
  const { afterManualTransaction } = useTxInvalidation();
  const navigateAfterSave = useSaveNavigation();
  const { formProps, saveButtonProps } = useForm<ITransaction>({
    ...notify.form("transactions"),
    redirect: "list",
  });

  const handleFinish = async (values: TransactionFormValues) => {
    if (isRpcEnabled("transaction")) {
      try {
        const category = Array.isArray(values.category)
          ? values.category[0]
          : values.category;
        await transactionCreate({
          type: values.type ?? "expense",
          category: String(category ?? ""),
          amount: Number(values.amount),
          paymentMethod: values.payment_method ?? "cash",
          description: values.description ?? null,
        });
        await afterManualTransaction();
        open?.({
          type: "success",
          message: translate("transactions.message.success"),
        });
        navigateAfterSave("/finance/transactions");
      } catch (error) {
        open?.({ type: "error", message: translate(toServiceError(error).translationKey) });
      }
      return;
    }
    await formProps.onFinish?.(values as Record<string, unknown>);
  };

  // AntD 按钮类型不含 data-testid；用变量保留类型检查（无需 any/断言）
  const saveProps = { ...saveButtonProps, "data-testid": "transaction-save" };
  return (
    <PageShell
      title={translate("transactions.titles.create")}
      description={translate("transactions.create.description")}
      onBack={() => list("transactions")}
      backLabel={translate("buttons.backList")}
    >
      <FormCard
        footer={
          <FormActions note={translate("transactions.create.help")}>
            <Button type="text" onClick={() => list("transactions")}>
              {translate("buttons.cancel")}
            </Button>
            <SaveButton {...saveProps} />
          </FormActions>
        }
      >
      <Form
        {...formProps}
        layout="vertical"
        onFinish={handleFinish}
        initialValues={{
          type: "expense", // 默认是支出
          payment_method: "cash",
          amount: 0,
        }}
      >
        <Row gutter={24}>
          <Col span={12}>
            {/* 1. 类型选择 */}
            <Form.Item
              label={translate("transactions.fields.type")}
              name="type"
              rules={[{ required: true }]}
            >
              <Radio.Group buttonStyle="solid">
                <Radio.Button value="expense">
                  {translate("transactions.options.expense")}
                </Radio.Button>
                <Radio.Button value="income">
                  {translate("transactions.options.income")}
                </Radio.Button>
              </Radio.Group>
            </Form.Item>
          </Col>
          <Col span={12}>
            {/* 2. 支付方式 */}
            <Form.Item
              label={translate("transactions.fields.payment_method")}
              name="payment_method"
              rules={[{ required: true }]}
            >
              <Select
                options={PAYMENT_OPTIONS.map((o) => ({
                  ...o,
                  label: translate(o.label),
                }))}
              />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={24}>
          <Col span={12}>
            {/* 3. 金额 */}
            <Form.Item
              label={translate("transactions.fields.amount")}
              name="amount"
              rules={[
                {
                  required: true,
                  message: translate("transactions.rules.amount"),
                },
              ]}
            >
              <InputNumber
                style={{ width: "100%" }}
                prefix={<EuroCircleOutlined />}
                precision={2}
                min={0}
                size="large"
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            {/* 4. 类别 (提供常用选项 + 可手动输入) */}
            <Form.Item
              label={translate("transactions.fields.category")}
              name="category"
              // 将组件输出的数组 ["Salary"] 转换回字符串 "Salary"
              getValueFromEvent={(value) => {
                return Array.isArray(value) ? value[0] : value;
              }}
              rules={[
                {
                  required: true,
                  message: translate("transactions.rules.category"),
                },
              ]}
              help={translate("transactions.help.category")}
            >
              <Select
                mode="tags" // 允许用户手动输入列表里没有的选项
                // 选中后收起下拉：否则弹出层会盖住下方/上方的操作按钮（实测会挡住保存）
                onChange={() => {
                  const active = document.activeElement;
                  if (active instanceof HTMLElement) active.blur();
                }}
                placeholder={translate("transactions.placeholder.category")}
                options={MANUAL_CATEGORY_KEYS.map((key) => ({
                  label: translate(`transactions.categories.${key}`),
                  value: key,
                }))}
                maxCount={1} // 限制只能选一个tag，变相实现“可输入的单选”
              />
            </Form.Item>
          </Col>
        </Row>

        <Divider />

        {/* 5. 备注 */}
        <Form.Item
          label={translate("transactions.fields.description")}
          name="description"
        >
          <Input.TextArea
            rows={3}
            placeholder={translate("transactions.placeholder.description")}
          />
        </Form.Item>
      </Form>
      </FormCard>
    </PageShell>
  );
};
