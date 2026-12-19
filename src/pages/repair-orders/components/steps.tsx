import {
  Alert,
  Button,
  Col,
  Descriptions,
  Divider,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Tag,
  Typography,
  theme,
} from "antd";
import {
  DeleteOutlined,
  PlusOutlined,
  UserAddOutlined,
} from "@ant-design/icons";
import { useTranslate } from "@refinedev/core";
import type { useSelect } from "@refinedev/antd";
import type { RepairOrderPartInput } from "../../../lib/repair-order";
import { MoneyText } from "../../../components/ui";

const { Text } = Typography;

/** Refine `useSelect` 返回的 selectProps（含 options/labelInValue 支持）。 */
type RefineSelectProps = ReturnType<typeof useSelect>["selectProps"];

export interface OptionCounts {
  canCreateModel?: boolean;
  canCreateFault?: boolean;
}

/**
 * 维修建单的四个步骤组件（第六阶段 6.3）。
 *
 * 只负责“长什么样 + 字段如何摆放”，不包含提交逻辑：
 * 表单值、选择器数据、快速建档弹窗都由建单页统一注入。
 * 字段 name / id 保持与第五阶段一致（自动化测试与历史书签依赖）。
 */

export const CustomerStep = ({
  customerSelectProps,
  newCustomerOption,
  onCreateCustomer,
}: {
  customerSelectProps: RefineSelectProps;
  newCustomerOption: { label: string; value: string } | null;
  onCreateCustomer: () => void;
}) => {
  const translate = useTranslate();
  const { token } = theme.useToken();

  return (
    <div>
      <Row gutter={12} align="top">
        <Col xs={24} md={17}>
          <Form.Item
            label={translate("repair_orders.form.customer.select")}
            name="customer_id"
            rules={[
              {
                required: true,
                message: translate("repair_orders.form.customer.errMessage"),
              },
            ]}
          >
            <Select
              {...customerSelectProps}
              options={[
                ...(newCustomerOption ? [newCustomerOption] : []),
                ...(customerSelectProps.options || []),
              ]}
              showSearch
              placeholder={translate("repair_orders.form.customer.placeholder")}
              size="large"
              optionFilterProp="label"
            />
          </Form.Item>
        </Col>
        <Col xs={24} md={7}>
          <div style={{ paddingTop: 26 }}>
            <Button
              icon={<UserAddOutlined />}
              onClick={onCreateCustomer}
              data-testid="repair-new-customer"
              size="large"
              block
            >
              {translate("repair_orders.form.customer.button")}
            </Button>
          </div>
        </Col>
      </Row>
      <Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
        {translate("repair_orders.form.customer.tips")}
      </Text>
    </div>
  );
};

export const DeviceStep = ({
  modelSelectProps,
  faultSelectProps,
  canCreateModel,
  canCreateFault,
  onCreateModel,
  onCreateFault,
  newModelOption,
  newFaultOptions,
}: {
  modelSelectProps: RefineSelectProps;
  faultSelectProps: RefineSelectProps;
  onCreateModel: () => void;
  onCreateFault: () => void;
  /** 弹窗里新建、尚未出现在下拉选项里的机型/故障，先合并显示 */
  newModelOption?: { label: string; value: string } | null;
  newFaultOptions?: Array<{ label: string; value: number }>;
} & OptionCounts) => {
  const translate = useTranslate();

  return (
    <div>
      <Row gutter={16}>
        <Col xs={24} md={14}>
          <Form.Item
            label={translate("repair_orders.form.device.modelName")}
            name="model_id"
            rules={[{ required: true }]}
          >
            <Select
              {...modelSelectProps}
              options={[
                ...(newModelOption ? [newModelOption] : []),
                ...(modelSelectProps.options || []),
              ]}
              showSearch
              placeholder={translate("repair_orders.form.device.modelPlaceholder")}
              size="large"
              optionFilterProp="label"
              popupRender={(menu) =>
                canCreateModel ? (
                  <>
                    {menu}
                    <Divider style={{ margin: "8px 0" }} />
                    <Button
                      type="text"
                      block
                      icon={<PlusOutlined />}
                      onClick={onCreateModel}
                    >
                      {translate("repair_orders.form.device.newModel")}
                    </Button>
                  </>
                ) : (
                  menu
                )
              }
            />
          </Form.Item>
        </Col>
        <Col xs={24} md={10}>
          <Form.Item
            label={translate("repair_orders.form.device.imei_sn")}
            name="imei_sn"
          >
            <Input
              placeholder={translate("repair_orders.form.device.imeiPlaceholder")}
              size="large"
            />
          </Form.Item>
        </Col>
      </Row>

      <Form.Item
        label={translate("repair_orders.form.device.problem")}
        name="problem_description"
        rules={[{ required: true }]}
        extra={translate("repair_orders.form.device.problemHelp")}
      >
        <Select
          {...faultSelectProps}
          options={[
            ...(newFaultOptions ?? []),
            ...(faultSelectProps.options || []),
          ]}
          labelInValue
          mode="multiple"
          placeholder={translate("repair_orders.form.device.problemPlaceholder")}
          size="large"
          onSearch={undefined}
          filterOption={true}
          optionFilterProp="label"
          popupRender={(menu) =>
            canCreateFault ? (
              <>
                {menu}
                <Divider style={{ margin: "8px 0" }} />
                <Button
                  type="text"
                  block
                  icon={<PlusOutlined />}
                  onClick={onCreateFault}
                >
                  {translate("repair_orders.form.device.newProblem")}
                </Button>
              </>
            ) : (
              menu
            )
          }
        />
      </Form.Item>

      <Form.Item
        label={translate("repair_orders.form.device.notes")}
        name="additional_notes"
      >
        <Input.TextArea
          rows={3}
          placeholder={translate("repair_orders.form.device.notesPlaceholder")}
        />
      </Form.Item>
    </div>
  );
};

export const PriceStep = ({
  statusOptions,
  componentSelectProps,
  partsSubtotal,
}: {
  statusOptions: Array<{ label: string; value: string; color?: string }>;
  componentSelectProps: RefineSelectProps;
  partsSubtotal: number;
}) => {
  const translate = useTranslate();
  const { token } = theme.useToken();

  return (
    <div>
      <Row gutter={16}>
        <Col xs={24} md={8}>
          <Form.Item
            label={translate("repair_orders.form.price.status")}
            name="status"
            initialValue="approved"
            rules={[{ required: true }]}
          >
            <Select
              options={statusOptions}
              placeholder={translate("repair_orders.form.price.statusPlaceholder")}
              optionRender={(option) => (
                <Tag color={option.data.color}>{option.label}</Tag>
              )}
            />
          </Form.Item>
        </Col>
        <Col xs={12} md={8}>
          <Form.Item
            label={translate("repair_orders.form.price.totalPrice")}
            name="total_price"
            initialValue={0}
            rules={[
              {
                required: true,
                message: translate("repair_orders.form.price.ruleMessage"),
              },
            ]}
            help={translate("repair_orders.form.price.help")}
          >
            <InputNumber
              prefix="€"
              style={{ width: "100%" }}
              min={0}
              size="large"
              placeholder={translate("repair_orders.form.price.pricePlaceholder")}
            />
          </Form.Item>
        </Col>
        <Col xs={12} md={8}>
          <Form.Item
            label={translate("repair_orders.form.price.deposit")}
            name="deposit"
            initialValue={0}
            dependencies={["total_price"]}
            rules={[
              ({ getFieldValue }) => ({
                validator: (_, value) => {
                  const total = Number(getFieldValue("total_price")) || 0;
                  if (value === undefined || value === null) {
                    return Promise.resolve();
                  }
                  if (Number(value) < 0) {
                    return Promise.reject(
                      new Error(translate("repair_orders.form.price.depositMin")),
                    );
                  }
                  if (Number(value) > total) {
                    return Promise.reject(
                      new Error(translate("repair_orders.form.price.depositMax")),
                    );
                  }
                  return Promise.resolve();
                },
              }),
            ]}
          >
            <InputNumber prefix="€" style={{ width: "100%" }} min={0} size="large" />
          </Form.Item>
        </Col>
      </Row>

      <Divider orientation="left" style={{ marginTop: 4 }}>
        {translate("repair_orders.form.price.components")}
      </Divider>

      <Form.List name="parts">
        {(fields, { add, remove }) => (
          <>
            {fields.length > 0 && (
              <Row gutter={16} style={{ marginBottom: 4 }}>
                <Col span={12}>
                  <Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
                    {translate("repair_orders.form.price.component")}
                  </Text>
                </Col>
                <Col span={6}>
                  <Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
                    {translate("repair_orders.form.price.price")}
                  </Text>
                </Col>
                <Col span={4}>
                  <Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
                    {translate("repair_orders.form.price.quantity")}
                  </Text>
                </Col>
                <Col span={2} />
              </Row>
            )}
            {fields.map(({ key, name, ...restField }) => (
              <Row key={key} gutter={16} align="middle" style={{ marginBottom: 8 }}>
                <Col span={12}>
                  <Form.Item {...restField} name={[name, "component_id"]} noStyle>
                    <Select
                      {...componentSelectProps}
                      placeholder={translate("repair_orders.form.price.component")}
                      style={{ width: "100%" }}
                      showSearch
                      filterOption={false}
                      optionFilterProp="label"
                      notFoundContent={null}
                    />
                  </Form.Item>
                </Col>
                <Col span={6}>
                  <Form.Item {...restField} name={[name, "unit_price"]} noStyle>
                    <InputNumber
                      prefix="€"
                      placeholder={translate("repair_orders.form.price.price")}
                      style={{ width: "100%" }}
                    />
                  </Form.Item>
                </Col>
                <Col span={4}>
                  <Form.Item
                    {...restField}
                    name={[name, "quantity"]}
                    initialValue={1}
                    noStyle
                  >
                    <InputNumber
                      min={1}
                      placeholder={translate("repair_orders.form.price.quantity")}
                      style={{ width: "100%" }}
                    />
                  </Form.Item>
                </Col>
                <Col span={2}>
                  <Button
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    aria-label={translate("buttons.delete")}
                    onClick={() => remove(name)}
                  />
                </Col>
              </Row>
            ))}
            <Button type="dashed" onClick={() => add()} block icon={<PlusOutlined />}>
              {translate("repair_orders.form.price.add")}
            </Button>
            <Space
              style={{ marginTop: 12, justifyContent: "space-between", width: "100%" }}
            >
              <Text type="secondary">
                {translate("repair_orders.form.price.partsSubtotal")}
              </Text>
              <MoneyText value={partsSubtotal} strong />
            </Space>
          </>
        )}
      </Form.List>
    </div>
  );
};

export const ReviewStep = ({
  values,
  customerSelectProps,
  modelSelectProps,
  faultSelectProps,
  componentSelectProps,
  statusOptions,
  onEditStep,
  newCustomerOption,
  newModelOption,
  newFaultOptions,
}: {
  values: Record<string, unknown>;
  customerSelectProps: RefineSelectProps;
  modelSelectProps: RefineSelectProps;
  faultSelectProps: RefineSelectProps;
  componentSelectProps: RefineSelectProps;
  statusOptions: Array<{ label: string; value: string }>;
  onEditStep: (step: number) => void;
  /** 本向导内新建的客户/机型/故障：下拉选项里还没有，核对页要能显示 */
  newCustomerOption?: { label: string; value: string } | null;
  newModelOption?: { label: string; value: string } | null;
  newFaultOptions?: Array<{ label: string; value: number }>;
}) => {
  const translate = useTranslate();
  const { token } = theme.useToken();

  const customerLabel =
    customerSelectProps.options
      ?.find((option) => option.value === values.customer_id)
      ?.label?.toString() ??
    (newCustomerOption && newCustomerOption.value === values.customer_id
      ? newCustomerOption.label
      : undefined);
  const customer = customerLabel?.split("/");
  const modelLabel =
    modelSelectProps.options?.find((option) => option.value === values.model_id)
      ?.label ||
    (newModelOption && newModelOption.value === String(values.model_id ?? "")
      ? newModelOption.label
      : undefined) ||
    translate("repair_orders.form.check.unknownModel");
  const faultLabel = (value?: number | string) =>
    faultSelectProps.options?.find((option) => option.value === value)?.label ??
    newFaultOptions?.find((option) => option.value === Number(value))?.label;
  const faultLabels = (
    (values.problem_description as Array<{ value?: number | string }> | undefined) ?? []
  )
    .map((problem) => faultLabel(problem.value))
    .filter(Boolean)
    .join(", ");
  const parts = (values.parts as RepairOrderPartInput[] | undefined) ?? [];
  const total = Number(values.total_price) || 0;
  const deposit = Number(values.deposit) || 0;

  return (
    <Space direction="vertical" size={8} style={{ width: "100%" }}>
      <Row justify="space-between" align="middle">
        <Text strong>{translate("repair_orders.form.check.customerTitle")}</Text>
        <Button type="link" size="small" onClick={() => onEditStep(0)}>
          {translate("buttons.edit")}
        </Button>
      </Row>
      <div>
        <Descriptions column={{ xs: 1, sm: 2 }} size="small">
          <Descriptions.Item label={translate("repair_orders.form.check.customerName")}>
            {customer?.[0] ?? "—"}
          </Descriptions.Item>
          <Descriptions.Item label={translate("repair_orders.form.check.phone")}>
            {customer?.[1] ?? "—"}
          </Descriptions.Item>
        </Descriptions>
      </div>
      <Divider style={{ margin: "4px 0" }} />
      <Row justify="space-between" align="middle">
        <Text strong>{translate("repair_orders.form.check.deviceTitle")}</Text>
        <Button type="link" size="small" onClick={() => onEditStep(1)}>
          {translate("buttons.edit")}
        </Button>
      </Row>
      <div>
        <Descriptions column={{ xs: 1, sm: 2 }} size="small">
          <Descriptions.Item label={translate("repair_orders.form.check.device")}>
            {modelLabel}
          </Descriptions.Item>
          <Descriptions.Item label={translate("repair_orders.form.check.imei")}>
            {String(values.imei_sn ?? "") || "—"}
          </Descriptions.Item>
          <Descriptions.Item
            label={translate("repair_orders.form.check.problem")}
            span={2}
          >
            <Text strong>{faultLabels || "—"}</Text>
            {values.additional_notes ? (
              <div style={{ fontSize: token.fontSizeSM, color: token.colorTextTertiary }}>
                {translate("repair_orders.form.check.note")}: {String(values.additional_notes)}
              </div>
            ) : null}
          </Descriptions.Item>
        </Descriptions>
      </div>
      <Divider style={{ margin: "4px 0" }} />
      <Row justify="space-between" align="middle">
        <Text strong>{translate("repair_orders.form.check.quoteTitle")}</Text>
        <Button type="link" size="small" onClick={() => onEditStep(2)}>
          {translate("buttons.edit")}
        </Button>
      </Row>
      <div>
        {parts.length === 0 ? (
          <Alert
            type="info"
            showIcon
            message={translate("repair_orders.form.check.no")}
          />
        ) : (
          <Space direction="vertical" size={4} style={{ width: "100%" }}>
            {parts.map((part, index) => {
              const componentId =
                typeof part.component_id === "string"
                  ? part.component_id
                  : part.component_id?.value;
              const componentName =
                part.component_id && typeof part.component_id === "object"
                  ? part.component_id.label
                  : componentSelectProps.options?.find(
                      (option) => option.value === componentId,
                    )?.label;
              return (
                <Row key={`${componentId}-${index}`} justify="space-between">
                  <Text>
                    {componentName ?? translate("repair_orders.form.check.unkownComponent")}{" "}
                    × {part.quantity}
                  </Text>
                  <MoneyText value={Number(part.unit_price) || 0} />
                </Row>
              );
            })}
          </Space>
        )}
        <Divider style={{ margin: "12px 0" }} />
        <Row justify="space-between">
          <Text type="secondary">
            {translate("repair_orders.form.check.total_price")}
          </Text>
          <MoneyText value={total} strong size="lg" />
        </Row>
        <Row justify="space-between">
          <Text type="secondary">{translate("repair_orders.form.check.deposit")}</Text>
          <MoneyText value={deposit} />
        </Row>
        <Row justify="space-between">
          <Text type="secondary">{translate("repair_orders.form.check.balance")}</Text>
          <Text strong>{translate("repair_orders.form.check.payAtPickup")}</Text>
        </Row>
        <Row justify="space-between" style={{ marginTop: 4 }}>
          <Text type="secondary">{translate("repair_orders.form.check.status")}</Text>
          <Text>
            {statusOptions.find((option) => option.value === values.status)?.label ?? "—"}
          </Text>
        </Row>
      </div>
    </Space>
  );
};
