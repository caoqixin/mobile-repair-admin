import { useEffect, useMemo } from "react";
import { SaveButton, useForm, useSelect } from "@refinedev/antd";
import {
  useCreateMany,
  useDeleteMany,
  useNavigation,
  useNotification,
  useTranslate,
} from "@refinedev/core";
import {
  Form,
  Input,
  Select,
  Row,
  Col,
  InputNumber,
  Divider,
  Button,
  Space,
  Tag,
  Typography,
  Radio,
} from "antd";
import { PlusOutlined, DeleteOutlined } from "@ant-design/icons";
import type {
  IInventoryComponent,
  IRepairOrder,
  PaymentMethod,
} from "../../interface";
// 假设您的常量定义在这里，如果不一样请调整引用
import { PAYMENT_OPTIONS, REPAIR_STATUS_OPTIONS } from "../../constants";
import { deepEqual } from "../../lib/utils";
import {
  buildRepairOrderPartsPayload,
  normalizePartsInput,
  partsSubtotal,
  toRepairPartsFormValues,
  type RepairOrderFormValues,
  type RepairOrderPartInput,
} from "../../lib/repair-order";
import { allowedRepairStatuses } from "../../lib/repair-status";
import { isRpcEnabled } from "../../services/flags";
import { repairSave, repairTransition } from "../../services/business";
import { toServiceError } from "../../services/errors";
import { useTranslatedOptions } from "../../hooks/useTranslatedOptions";
import { PageShell, SectionCard, StatusTag } from "../../components/ui";
import { repairStatusTone } from "../../components/ui/status-tone";

/** 编辑页表单值：故障描述是文本、可改付款方式（与建单页的 labelInValue 不同）。 */
interface RepairOrderEditFormValues extends RepairOrderFormValues {
  problem_description?: string;
  payment_method?: PaymentMethod | null;
}

export const RepairOrderEdit = () => {
  const translate = useTranslate();
  const { open } = useNotification();
  const { list } = useNavigation();
  // 1. 数据更新 Hooks
  const { mutateAsync: deleteParts } = useDeleteMany();
  const { mutateAsync: createParts } = useCreateMany();

  const { form, formProps, saveButtonProps, query, onFinish, formLoading } =
    useForm({
      meta: {
        select:
          "*, repair_order_parts(*, inventory_components(name, suggested_repair_price, sku))",
      },
    });

  const record = query?.data?.data as IRepairOrder | undefined;

  // 只展示“当前状态 + 合法迁移目标”，避免提交必然被服务端拒绝的迁移。
  // 单据尚未加载完成时保留全部选项，否则下拉为空，选择会被静默丢弃。
  const allStatusOptions = useTranslatedOptions(
    REPAIR_STATUS_OPTIONS,
    translate,
  );
  const status_options = useMemo(() => {
    if (!record?.status) return allStatusOptions;

    const allowed = allowedRepairStatuses(record.status);
    return allStatusOptions.filter((status) =>
      allowed.includes(status.value as string),
    );
  }, [allStatusOptions, record?.status]);

  // 手机型号
  const { selectProps: modelSelectProps } = useSelect({
    resource: "models",
    defaultValue: record?.model_id ? [record.model_id] : undefined,
    optionLabel: "name",
    optionValue: "id",
    onSearch: (value) => [{ field: "name", operator: "contains", value }],
    pagination: { mode: "off" },
  });

  // 获取 Form 实例用于监听
  // 🔥 监听配件变化，实现自动计算总价
  const parts = Form.useWatch("parts", form) as
    | RepairOrderPartInput[]
    | undefined;

  // 2. Select 数据 (配件)
  const { selectProps: componentSelectProps } = useSelect<IInventoryComponent>({
    resource: "inventory_components",
    optionLabel: (item) => `${item.sku} --- ${item.name}`,
    optionValue: "id",
    onSearch: (value) => [
      {
        operator: "or",
        value: [
          { field: "name", operator: "contains", value },
          { field: "sku", operator: "contains", value },
        ],
      },
    ],
    filters: [
      {
        field: "stock_quantity",
        operator: "gt",
        value: 0,
      },
    ],
  });

  // 3. 回显数据处理
  useEffect(() => {
    if (record) {
      // 将 ID 转换为 { value, label } 格式，解决显示 UUID 问题
      const formattedParts = toRepairPartsFormValues(record.repair_order_parts);

      form.setFieldsValue({
        ...record,
        parts: formattedParts,
        // 确保 total_price 回显
        total_price: record.total_price,
        deposit: record.deposit,
      });
    }
  }, [record, form]);

  // 4. 自动计算逻辑 (与 Create 页面保持一致)
  useEffect(() => {
    if (isRpcEnabled("repair")) return; // 走 RPC 时保留人工确认的总价
    if (parts?.length == 0) {
      return;
    }
    // 只有当 parts 真的发生变化（且不是初始化空值时），才去覆盖 total_price
    // 注意：编辑模式下，这里需要谨慎，避免页面刚加载就覆盖了数据库里原本可能包含人工费的总价
    // 这里我们做一个简单判断：如果 parts 列表被修改过，则触发计算
    if (!parts) return;

    // 计算配件总额（纯函数，见 lib/repair-order.ts）
    const partsSum = partsSubtotal(parts);

    form?.setFieldValue("total_price", partsSum);
  }, [parts, form]);

  // 5. 自定义提交
  const handleFinish = async (values: RepairOrderEditFormValues) => {
    if (isRpcEnabled("repair") && record?.id) {
      const parts = normalizePartsInput(values.parts);

      try {
        if (record.status === "completed" && values.status === "delivered") {
          await repairTransition({
            id: String(record.id),
            expectedVersion: Number(record.version ?? 0),
            toStatus: "delivered",
          });
          open?.({
            type: "success",
            message: translate("repair_orders.message.created"),
          });
          window.location.assign("/repairs");
          return;
        }
        await repairSave({
          id: String(record.id),
          expectedVersion: Number(record.version ?? 0),
          header: {
            model_id: values.model_id ?? undefined,
            imei_sn: values.imei_sn,
            problem_description: values.problem_description,
            total_price: Number(values.total_price) || 0,
            deposit: Number(values.deposit) || 0,
            payment_method: values.payment_method ?? undefined,
          },
          parts,
          toStatus:
            values.status && values.status !== record.status
              ? values.status
              : null,
        });
        open?.({
          type: "success",
          message: translate("repair_orders.message.created"),
        });
        window.location.assign("/repairs");
      } catch (error) {
        open?.({
          type: "error",
          message: translate(toServiceError(error).translationKey),
        });
      }
      return;
    }

    // A. 更新主表
    await onFinish({
      status: values.status,
      total_price: values.total_price,
      problem_description: values.problem_description,
      deposit: values.deposit,
      model_id: values.model_id,
      payment_method: values.payment_method,
    });

    // B. 处理配件 (全删全加策略)
    if (record?.id) {
      const newParts = buildRepairOrderPartsPayload(record.id, values.parts);

      const oldParts = (record.repair_order_parts ?? []).map((part) => ({
        repair_order_id: part.repair_order_id,
        component_id: part.component_id,
        quantity: part.quantity,
        unit_price: part.unit_price,
      }));

      // 如果新老配件一致不需要任何操作
      if (!deepEqual(oldParts, newParts)) {
        // 如果不一致
        //1. 删除老的所有配件
        const oldIds = (record.repair_order_parts ?? [])
          .map((part) => part.id)
          .filter((id): id is string => typeof id === "string");
        if (oldIds.length > 0) {
          await deleteParts({ resource: "repair_order_parts", ids: oldIds });
        }

        // 2. 添加新的所有配件
        if (newParts.length > 0) {
          await createParts({
            resource: "repair_order_parts",
            values: newParts,
          });
        }
      }
    }
  };

  // AntD 按钮类型不含 data-testid；用变量保留类型检查（无需 any/断言）
  const saveProps = {
    ...saveButtonProps,
    onClick: form.submit,
    "data-testid": "repair-save",
  };
  return (
    <PageShell
      title={
        <Space size={12} wrap>
          <span className="numeric">
            {record?.readable_id ?? translate("repair_orders.titles.edit", { id: "" })}
          </span>
          {record?.status && (
            <StatusTag
              label={
                status_options.find((option) => option.value === record.status)?.label ??
                record.status
              }
              tone={repairStatusTone[record.status] ?? "neutral"}
            />
          )}
        </Space>
      }
      description={translate("repair_orders.edit.description")}
      onBack={() => list("repair_orders")}
      backLabel={translate("buttons.backList")}
      extra={<SaveButton {...saveProps} />}
      loading={formLoading}
    >
      <Form {...formProps} layout="vertical" onFinish={handleFinish}>
        {/* 自动化/人工都以此为“单据已加载、可安全编辑”的信号 */}
        {record?.status ? (
          <span data-testid="repair-edit-ready" style={{ display: "none" }} />
        ) : null}
        <Row gutter={[16, 16]}>
          <Col xs={24} lg={16}>
            <SectionCard
              title={translate("repair_orders.form.edit.repair_info")}
              style={{ marginBottom: 16 }}
            >
              <Row gutter={16}>
                <Col span={24}>
                  <Form.Item
                    label={translate("repair_orders.form.device.modelName")}
                    name="model_id"
                    rules={[{ required: true }]}
                  >
                    <Select
                      {...modelSelectProps}
                      showSearch
                      placeholder={translate(
                        "repair_orders.form.device.modelPlaceholder",
                      )}
                      size="large"
                    />
                  </Form.Item>
                </Col>
              </Row>
              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item
                    label={translate("repair_orders.form.price.status")}
                    name="status"
                  >
                    <Select
                      data-testid="repair-status"
                      options={status_options}
                      disabled={!record?.status}
                      placeholder={translate(
                        "repair_orders.form.price.statusPlaceholder",
                      )}
                      // 自定义渲染选中的内容 (回显)
                      tagRender={(props) => {
                        const target = status_options.find(
                          (o) => o.value === props.value,
                        );
                        return (
                          <Tag color={target?.color} style={{ marginRight: 3 }}>
                            {props.label}
                          </Tag>
                        );
                      }}
                      // 自定义下拉菜单选项
                      optionRender={(option) => {
                        const target = status_options.find(
                          (o) => o.value === option.value,
                        );
                        return <Tag color={target?.color}>{option.label}</Tag>;
                      }}
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    label={translate("repair_orders.form.device.problem")}
                    name="problem_description"
                  >
                    <Input.TextArea rows={1} />
                  </Form.Item>
                </Col>
              </Row>
            </SectionCard>

            <SectionCard
              title={translate("repair_orders.form.edit.component_list")}
              description={translate("repair_orders.form.edit.component_list_desc")}
            >
              <Form.List name="parts">
                {(fields, { add, remove }) => (
                  <>
                    {fields.map(({ key, name, ...restField }) => (
                      <Row
                        key={key}
                        gutter={16}
                        align="middle"
                        style={{ marginBottom: 12 }}
                      >
                        <Col span={12}>
                          <Form.Item
                            {...restField}
                            name={[name, "component_id"]}
                            noStyle
                          >
                            <Select
                              {...componentSelectProps}
                              labelInValue // 🔥 开启此项以支持对象格式的值
                              placeholder={translate(
                                "repair_orders.form.price.component",
                              )}
                              showSearch
                              style={{ width: "100%" }}
                              filterOption={false} // 配合 onSearch 使用
                              onSearch={componentSelectProps.onSearch}
                            />
                          </Form.Item>
                        </Col>
                        <Col span={6}>
                          <Form.Item
                            {...restField}
                            name={[name, "unit_price"]}
                            noStyle
                          >
                            <InputNumber
                              prefix="€"
                              placeholder={translate(
                                "repair_orders.form.price.price",
                              )}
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
                              placeholder={translate(
                                "repair_orders.form.price.quantity",
                              )}
                              style={{ width: "100%" }}
                            />
                          </Form.Item>
                        </Col>
                        <Col span={2}>
                          <Button
                            type="text"
                            danger
                            icon={<DeleteOutlined />}
                            onClick={() => remove(name)}
                          />
                        </Col>
                      </Row>
                    ))}
                    <Button
                      type="dashed"
                      onClick={() => add()}
                      block
                      icon={<PlusOutlined />}
                    >
                      {translate("repair_orders.form.price.add")}
                    </Button>
                  </>
                )}
              </Form.List>
            </SectionCard>
          </Col>

          <Col xs={24} lg={8}>
            <SectionCard
              title={translate("repair_orders.form.edit.checkout")}
              style={{ position: "sticky", top: 76 }}
            >
              <Form.Item
                label={translate("repair_orders.form.edit.total_price")}
                name="total_price"
                help={translate("repair_orders.form.edit.help")}
              >
                <InputNumber
                  style={{ width: "100%" }}
                  min={0}
                  prefix="€"
                  size="large"
                />
              </Form.Item>

              <Form.Item
                label={translate("repair_orders.form.edit.deposit")}
                name="deposit"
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
                          new Error(
                            translate("repair_orders.form.price.depositMin"),
                          ),
                        );
                      }
                      if (Number(value) > total) {
                        return Promise.reject(
                          new Error(
                            translate("repair_orders.form.price.depositMax"),
                          ),
                        );
                      }
                      return Promise.resolve();
                    },
                  }),
                ]}
              >
                <InputNumber
                  style={{ width: "100%" }}
                  min={0}
                  prefix="€"
                  size="large"
                />
              </Form.Item>

              {record?.status === "completed" && (
                <Form.Item
                  label={translate("repair_orders.form.edit.payment_method")}
                  name="payment_method"
                  initialValue="cash"
                >
                  <Radio.Group buttonStyle="solid">
                    {PAYMENT_OPTIONS.map((o) => (
                      <Radio.Button key={o.value} value={o.value}>
                        {translate(o.label)}
                      </Radio.Button>
                    ))}
                  </Radio.Group>
                </Form.Item>
              )}

              <Divider style={{ margin: "12px 0" }} />
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {translate("repair_orders.form.edit.tips")}
              </Typography.Text>
            </SectionCard>
          </Col>
        </Row>
      </Form>
    </PageShell>
  );
};
