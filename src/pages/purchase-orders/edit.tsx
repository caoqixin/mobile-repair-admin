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
  InputNumber,
  Select,
  DatePicker,
  Row,
  Col,
  Button,
  Card,
  Divider,
  Flex,
} from "antd";
import { PlusOutlined, DeleteOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useEffect, useMemo, useRef, useState } from "react";
import { PURCHASE_STATUS_OPTIONS } from "../../constants";
import type { IInventoryComponent, IPurchaseOrder } from "../../interface";
import {
  FormActions,
  FormCard,
  FormPage,
} from "../../components/ui";
import { useSaveNavigation } from "../../hooks/useSaveNavigation";
import { deepEqual, formatCurrency } from "../../lib/utils";
import {
  allowedPurchaseStatuses,
  formatPurchaseDate,
  purchaseLinesTotal,
  toComparableLines,
  toPurchaseFormItems,
  toPurchaseLines,
  type PurchaseFormValues,
} from "../../lib/purchase-order";
import { isRpcEnabled } from "../../services/flags";
import { purchaseSave, purchaseOrder } from "../../services/business";
import { toServiceError } from "../../services/errors";
import type { PurchaseLineInput } from "../../services/types";
import {
  QuickComponentModal,
  type QuickCreateHandle,
} from "../../components/purchase-orders/quick-component-modal";
import { QuickItemModal } from "../../components/purchase-orders/quick-item-modal";
import { useMutationNotify } from "../../hooks/useMutationNotify";

/**
 * 采购编辑（第五阶段 5.3/5.4 重构，行为保持不变）：
 * - 明细回显、合计、状态选项过滤下沉到 `lib/purchase-order.ts`；
 * - “快速新建配件/商品”弹窗共用组件；
 * - 表单 name/字段 id/testid 保持不变（E2E 依赖）。
 */
export const PurchaseOrderEdit = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  const { list } = useNavigation();
  const { open } = useNotification();
  const navigateAfterSave = useSaveNavigation();

  const componentModalRef = useRef<QuickCreateHandle>(null);
  const itemModalRef = useRef<QuickCreateHandle>(null);

  const { mutateAsync: deleteItems } = useDeleteMany();
  const { mutateAsync: createItems } = useCreateMany();

  const { form, formProps, saveButtonProps, query, onFinish } = useForm({
    ...notify.form("purchase_orders"),
    meta: {
      // 关键：必须加载关联的 items 以及它们的详细信息用于回显名称
      select:
        "*, purchase_order_items(*, inventory_components(name), inventory_items(name))",
    },
  });

  const record = query?.data?.data as IPurchaseOrder | undefined;
  const isDraft = record?.status === "draft";

  // 状态选项：RPC 模式只允许合法的状态动作（草稿→草稿/下单）
  const statusOptions = useMemo(() => {
    const all = PURCHASE_STATUS_OPTIONS.map((option) => ({
      ...option,
      label: translate(option.label),
    }));
    return allowedPurchaseStatuses(all, record?.status, isRpcEnabled("purchase"));
  }, [translate, record?.status]);

  // 数据回显
  useEffect(() => {
    if (!record) return;

    form.setFieldsValue({
      ...record,
      expected_arrival_date: record.expected_arrival_date
        ? dayjs(record.expected_arrival_date)
        : null,
      items: toPurchaseFormItems(record.purchase_order_items),
    });
  }, [record, form]);

  /**
   * 合计：`onValuesChange` + state（与新建页一致）。
   * 不用 `Form.useWatch` 派生：实测会让随后的客户端路由跳转静默失效。
   */
  const [totalCost, setTotalCost] = useState(0);
  const handleValuesChange = (
    _changed: unknown,
    allValues: PurchaseFormValues,
  ) => {
    setTotalCost(purchaseLinesTotal(allValues.items));
  };

  const { selectProps: supplierSelectProps } = useSelect({
    resource: "suppliers",
    optionLabel: "name",
    defaultValue: record?.supplier_id ?? undefined,
    pagination: { mode: "off" },
  });

  const { selectProps: componentSelectProps } = useSelect<IInventoryComponent>({
    resource: "inventory_components",
    optionLabel: "name",
    optionValue: "id",
    onSearch: (value) => [{ field: "name", operator: "contains", value }],
    queryOptions: { enabled: isDraft },
  });

  const { selectProps: itemSelectProps } = useSelect({
    resource: "inventory_items",
    optionLabel: "name",
    optionValue: "id",
    queryOptions: { enabled: isDraft },
  });

  const handleFinish = async (values: PurchaseFormValues) => {
    const lines = toPurchaseLines(values.items);

    if (isRpcEnabled("purchase") && record?.id) {
      try {
        const saved = await purchaseSave({
          id: String(record.id),
          expectedVersion: Number(record.version ?? 0),
          header: {
            supplier_id: values.supplier_id,
            status: "draft",
            expected_arrival_date: formatPurchaseDate(
              values.expected_arrival_date,
            ),
          },
          lines,
        });
        if (values.status === "ordered") {
          await purchaseOrder({
            id: String(record.id),
            expectedVersion: Number(saved.document?.version ?? 0),
          });
        } else if (values.status !== "draft" && values.status !== record.status) {
          // 非法的状态变更：数据库会拒绝，这里先给出统一错误码
          throw new Error("BS008");
        }
        open?.({
          type: "success",
          message: translate("purchase_orders.message.success"),
        });
        navigateAfterSave("/supply-chain/orders");
      } catch (error) {
        open?.({
          type: "error",
          message: translate(toServiceError(error).translationKey),
        });
      }
      return;
    }

    // legacy：先更新单头（状态变化会触发数据库副作用），仍是草稿才替换明细
    const result = await onFinish({
      supplier_id: values.supplier_id ?? null,
      status: values.status ?? record?.status ?? "draft",
      total_estimated_cost: totalCost,
      expected_arrival_date: values.expected_arrival_date
        ? dayjs(formatPurchaseDate(values.expected_arrival_date))
        : null,
    });

    if (result?.data?.status !== "draft" || !record?.id) return;

    const newItems = lines.map<Record<string, unknown>>((line) => ({
      purchase_order_id: record.id,
      ...(line.component_id
        ? { component_id: line.component_id }
        : { item_id: line.item_id }),
      product_name: line.product_name,
      quantity: line.quantity,
      unit_cost: line.unit_cost,
    }));
    const oldItems = toComparableLines(record.purchase_order_items);
    if (deepEqual(newItems, oldItems)) return;

    const oldIds = (record.purchase_order_items ?? [])
      .map((item) => item.id)
      .filter((id): id is string => typeof id === "string");
    if (oldIds.length > 0) {
      await deleteItems({ resource: "purchase_order_items", ids: oldIds });
    }
    if (newItems.length > 0) {
      await createItems({
        resource: "purchase_order_items",
        values: newItems,
      });
    }
  };


  // AntD 按钮类型不含 data-testid；用变量保留类型检查（无需 any/断言）
  const saveProps = {
    ...saveButtonProps,
    onClick: () => form.submit(),
    "data-testid": "purchase-edit-save",
  };

  return (
    <>
      <FormPage
        title={translate("purchase_orders.titles.edit", {
          id: record?.readable_id,
        })}
        description={translate("purchase_orders.edit.description")}
        resource="purchase_orders"
        backLabel={translate("buttons.backList")}
        loading={query?.isLoading}
      >
        <FormCard
          footer={
            <FormActions note={translate("purchase_orders.edit.help")}>
              <Button type="text" onClick={() => list("purchase_orders")}>
                {translate("buttons.cancel")}
              </Button>
              <SaveButton {...saveProps} />
            </FormActions>
          }
        >
        <Form
          {...formProps}
          layout="vertical"
          onValuesChange={handleValuesChange}
          onFinish={handleFinish}
        >
          {/* 顶部基础信息 */}
          <Row gutter={24}>
            <Col span={8}>
              <Form.Item
                label={translate("purchase_orders.fields.supplier")}
                name="supplier_id"
                rules={[{ required: true }]}
              >
                <Select
                  {...supplierSelectProps}
                  disabled={!isDraft}
                  onSearch={undefined}
                  filterOption={true}
                  optionFilterProp="label"
                />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                label={translate("purchase_orders.fields.expected_arrival_date")}
                name="expected_arrival_date"
                getValueProps={(value) => ({
                  value: value ? dayjs(value as string) : undefined,
                })}
              >
                <DatePicker style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                label={translate("purchase_orders.fields.status")}
                name="status"
              >
                <Select options={statusOptions} />
              </Form.Item>
            </Col>
          </Row>

          <Divider orientation="left">
            {translate("purchase_orders.text.list")}
          </Divider>

          <Form.List name="items">
            {(fields, { add, remove }) => (
              <>
                {fields.map(({ key, name, ...restField }) => (
                  <Card
                    key={key}
                    size="small"
                    style={{ marginBottom: 16, background: "var(--ant-color-fill-alter)" }}
                    extra={
                      <Button
                        type="text"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={() => remove(name)}
                      />
                    }
                  >
                    <Row gutter={24} align="middle">
                      <Col span={10}>
                        <Form.Item name={[name, "type"]} hidden>
                          <Input />
                        </Form.Item>
                        <Row gutter={8}>
                          <Form.Item noStyle shouldUpdate>
                            {({ getFieldValue }) => {
                              const rowType = getFieldValue([
                                "items",
                                name,
                                "type",
                              ]) as string | undefined;
                              const isComponent = rowType === "component";
                              return (
                                <>
                                  <Col flex="auto">
                                    <Form.Item
                                      {...restField}
                                      label={
                                        isComponent
                                          ? translate(
                                              "purchase_orders.labels.name",
                                            )
                                          : translate(
                                              "purchase_orders.labels.itemName",
                                            )
                                      }
                                      name={[name, "component_id"]}
                                      rules={[{ required: true }]}
                                    >
                                      <Select
                                        {...(isComponent
                                          ? componentSelectProps
                                          : itemSelectProps)}
                                        disabled={!isDraft}
                                        labelInValue
                                        showSearch
                                        filterOption={false}
                                      />
                                    </Form.Item>
                                  </Col>
                                  <Col flex="32px">
                                    <Button
                                      icon={<PlusOutlined />}
                                      type="primary"
                                      ghost
                                      disabled={!isDraft}
                                      style={{ marginTop: 30 }}
                                      onClick={() =>
                                        isComponent
                                          ? componentModalRef.current?.show()
                                          : itemModalRef.current?.show()
                                      }
                                    />
                                  </Col>
                                </>
                              );
                            }}
                          </Form.Item>
                        </Row>
                      </Col>
                      <Col span={8}>
                        <Form.Item
                          {...restField}
                          label={translate("purchase_orders.labels.quantity")}
                          name={[name, "quantity"]}
                          rules={[{ required: true }]}
                        >
                          <InputNumber
                            disabled={!isDraft}
                            min={1}
                            style={{ width: "100%" }}
                          />
                        </Form.Item>
                      </Col>
                      <Col span={6}>
                        <Form.Item
                          {...restField}
                          label={translate("purchase_orders.labels.unit_cost")}
                          name={[name, "unit_cost"]}
                          rules={[{ required: true }]}
                        >
                          <InputNumber
                            disabled={!isDraft}
                            min={0}
                            prefix="€"
                            style={{ width: "100%" }}
                          />
                        </Form.Item>
                      </Col>
                    </Row>
                  </Card>
                ))}
                {isDraft && (
                  <Flex align="center" justify="center" gap="small">
                    <Button
                      type="dashed"
                      onClick={() => add({ type: "component", quantity: 1 })}
                      block
                      icon={<PlusOutlined />}
                    >
                      {translate("purchase_orders.text.addComponent")}
                    </Button>
                    <Button
                      type="dashed"
                      onClick={() => add({ type: "item", quantity: 1 })}
                      block
                      icon={<PlusOutlined />}
                    >
                      {translate("purchase_orders.text.addItem")}
                    </Button>
                  </Flex>
                )}
              </>
            )}
          </Form.List>

          <Divider />
          <Row justify="end">
            <div style={{ fontSize: 20, fontWeight: "bold" }}>
              {translate("purchase_orders.text.total")}:{" "}
              {formatCurrency(totalCost)}
            </div>
          </Row>
        </Form>
        </FormCard>
      </FormPage>

      {isDraft && <QuickComponentModal ref={componentModalRef} />}
      {isDraft && <QuickItemModal ref={itemModalRef} />}
    </>
  );
};

// 说明：`PurchaseLineInput` 仅用于类型收敛（明细行形状来自 services/types）。
export type PurchaseOrderEditLine = PurchaseLineInput;
