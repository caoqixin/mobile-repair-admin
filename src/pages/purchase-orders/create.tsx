import { SaveButton, useForm, useSelect } from "@refinedev/antd";
import {
  useCreateMany,
  useGetIdentity,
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
import { useRef, useState } from "react";
import type { IInventoryComponent } from "../../interface";
import {
  FormActions,
  FormCard,
  PageShell,
} from "../../components/ui";
import { useSaveNavigation } from "../../hooks/useSaveNavigation";
import { formatCurrency } from "../../lib/utils";
import {
  formatPurchaseDate,
  purchaseLinesTotal,
  toPurchaseLines,
  type PurchaseFormValues,
} from "../../lib/purchase-order";
import { isRpcEnabled } from "../../services/flags";
import { purchaseSave } from "../../services/business";
import { toServiceError } from "../../services/errors";
import type { PurchaseLineInput } from "../../services/types";
import {
  QuickComponentModal,
  type QuickCreateHandle,
} from "../../components/purchase-orders/quick-component-modal";
import { QuickItemModal } from "../../components/purchase-orders/quick-item-modal";
import { useMutationNotify } from "../../hooks/useMutationNotify";

/**
 * 采购新建（第五阶段 5.3/5.4 重构，行为保持不变）：
 * - 明细行构造/合计/状态过滤下沉到 `lib/purchase-order.ts`；
 * - “快速新建配件/商品”弹窗抽到 `components/purchase-orders/`；
 * - 表单 name、字段 id、testid 全部保持原样（E2E 依赖）。
 */
export const PurchaseOrderCreate = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  const { data } = useGetIdentity();
  const { list } = useNavigation();
  const navigateAfterSave = useSaveNavigation();
  const { open } = useNotification();

  const itemsRef = useRef<PurchaseLineInput[]>([]);
  const { mutate: itemsMutate } = useCreateMany({
    resource: "purchase_order_items",
  });

  const componentModalRef = useRef<QuickCreateHandle>(null);
  const itemModalRef = useRef<QuickCreateHandle>(null);

  const { formProps, saveButtonProps, onFinish } = useForm({
    ...notify.form("purchase_orders"),
    resource: "purchase_orders",
    onMutationSuccess: (data) => {
      if (itemsRef.current.length === 0) return;
      const orderId = data.data.id;
      if (orderId === undefined || orderId === null) return;
      itemsMutate({
        values: itemsRef.current.map((item) => ({
          ...item,
          purchase_order_id: String(orderId),
        })),
      });
    },
  });

  const { selectProps: supplierSelectProps } = useSelect({
    resource: "suppliers",
    optionLabel: "name",
    pagination: { mode: "off" },
  });

  const { selectProps: componentSelectProps } = useSelect<IInventoryComponent>({
    resource: "inventory_components",
    optionLabel: "name",
    optionValue: "id",
    pagination: { mode: "off" },
  });

  const { selectProps: itemSelectProps } = useSelect({
    resource: "inventory_items",
    optionLabel: "name",
    optionValue: "id",
    pagination: { mode: "off" },
  });

  /**
   * 合计：用 `onValuesChange` + state 维护。
   *
   * 曾尝试改成 `Form.useWatch("items")` 派生（更少状态），但实测会让随后的
   * 客户端路由跳转（`list()`/`go()`）静默失效（E2E 回归发现），因此保留原写法；
   * 计算逻辑仍集中在 `purchaseLinesTotal`（有单元测试）。
   */
  const [totalCost, setTotalCost] = useState(0);
  const handleValuesChange = (
    _changed: unknown,
    allValues: PurchaseFormValues,
  ) => {
    setTotalCost(purchaseLinesTotal(allValues.items));
  };

  const handleFinish = async (values: PurchaseFormValues) => {
    const lines = toPurchaseLines(values.items);

    if (isRpcEnabled("purchase")) {
      try {
        await purchaseSave({
          id: null,
          expectedVersion: 0,
          header: {
            supplier_id: values.supplier_id,
            status: values.status,
            expected_arrival_date: formatPurchaseDate(
              values.expected_arrival_date,
            ),
          },
          lines,
        });
         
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

    // legacy：先建单头，行由 onMutationSuccess 写入（保持原有时序）
    itemsRef.current = lines;
    onFinish({
      supplier_id: values.supplier_id ?? null,
      status: values.status ?? "draft",
      total_estimated_cost: totalCost,
      created_by: data?.id ?? null,
      // legacy 路径沿用 DatePicker 原值（由数据提供器序列化）
      expected_arrival_date: values.expected_arrival_date
        ? dayjs(formatPurchaseDate(values.expected_arrival_date))
        : null,
    });
  };

  // AntD 按钮类型不含 data-testid；用变量保留类型检查（无需 any/断言）
  const saveProps = {
    ...saveButtonProps,
    "data-testid": "purchase-create-save",
  };
  return (
    <>
      <PageShell
        title={translate("purchase_orders.titles.create")}
        description={translate("purchase_orders.create.description")}
        onBack={() => list("purchase_orders")}
        backLabel={translate("buttons.backList")}
      >
        <FormCard
          footer={
            <FormActions note={translate("purchase_orders.create.help")}>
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
                  onSearch={undefined}
                  filterOption={true}
                  optionFilterProp="label"
                  placeholder={translate("purchase_orders.placeholder.supplier")}
                />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                label={translate("purchase_orders.fields.expected_arrival_date")}
                name="expected_arrival_date"
                getValueProps={(value) => ({
                  value: value ? dayjs(value as string) : "",
                })}
              >
                <DatePicker style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                label={translate("purchase_orders.fields.status")}
                name="status"
                initialValue="draft"
              >
                <Select
                  options={[
                    {
                      label: translate("purchase_orders.status.draft"),
                      value: "draft",
                    },
                    {
                      label: translate("purchase_orders.status.ordered"),
                      value: "ordered",
                    },
                  ]}
                />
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
                        {/* 隐藏字段：用于存储当前行的类型 */}
                        <Form.Item name={[name, "type"]} hidden>
                          <Input />
                        </Form.Item>
                        <Row gutter={8}>
                          <Form.Item
                            noStyle
                            shouldUpdate={(prevValues, curValues) =>
                              prevValues.items?.[name]?.type !==
                              curValues.items?.[name]?.type
                            }
                          >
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
                                      label={translate(
                                        "purchase_orders.labels.name",
                                      )}
                                      name={[name, "component_id"]}
                                      rules={[
                                        {
                                          required: true,
                                          message: translate(
                                            "purchase_orders.rules.name",
                                          ),
                                        },
                                      ]}
                                    >
                                      <Select
                                        {...(isComponent
                                          ? componentSelectProps
                                          : itemSelectProps)}
                                        labelInValue
                                        onSearch={undefined}
                                        filterOption={true}
                                        optionFilterProp="label"
                                        placeholder={
                                          isComponent
                                            ? translate(
                                                "purchase_orders.placeholder.component",
                                              )
                                            : translate(
                                                "purchase_orders.placeholder.item",
                                              )
                                        }
                                      />
                                    </Form.Item>
                                  </Col>
                                  <Col flex="32px">
                                    <Button
                                      icon={<PlusOutlined />}
                                      type="primary"
                                      ghost
                                      style={{ marginTop: 30 }}
                                      onClick={() => {
                                        if (isComponent) {
                                          componentModalRef.current?.show();
                                        } else {
                                          itemModalRef.current?.show();
                                        }
                                      }}
                                      title={translate(
                                        "purchase_orders.text.addButton",
                                      )}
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
                          <InputNumber min={1} style={{ width: "100%" }} />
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
                            min={0}
                            prefix="€"
                            style={{ width: "100%" }}
                          />
                        </Form.Item>
                      </Col>
                    </Row>
                  </Card>
                ))}
                <Flex align="center" justify="center">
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
      </PageShell>

      <QuickComponentModal ref={componentModalRef} />
      <QuickItemModal ref={itemModalRef} />
    </>
  );
};
