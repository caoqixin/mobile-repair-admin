import { forwardRef, useImperativeHandle } from "react";
import { useModalForm, useSelect } from "@refinedev/antd";
import { useTranslate } from "@refinedev/core";
import { Col, Form, Input, InputNumber, Modal, Row, Select, Space } from "antd";

/**
 * 采购页“快速新建零售商品”弹窗（第五阶段 5.4）。
 * 与 `QuickComponentModal` 同因：同一份表单在采购新建/编辑页各写一遍。
 */
export interface QuickCreateHandle {
  show: () => void;
}

export interface CreatedItem {
  id: string;
  name: string;
  sku: string | null;
}

interface QuickItemModalProps {
  onCreated?: (item: CreatedItem) => void;
}

export const QuickItemModal = forwardRef<
  QuickCreateHandle,
  QuickItemModalProps
>(({ onCreated }, ref) => {
  const translate = useTranslate();

  const { selectProps: categoryItemSelectProps } = useSelect({
    resource: "categories",
    filters: [{ field: "type", operator: "eq", value: "item" }],
    optionLabel: "name",
    optionValue: "id",
    pagination: { mode: "off" },
  });

  const { modalProps, formProps, show, close } = useModalForm({
    resource: "inventory_items",
    action: "create",
    redirect: false,
    defaultVisible: false,
    warnWhenUnsavedChanges: false,
    onMutationSuccess: (data) => {
      const created = data.data as { id?: string; name?: string; sku?: string };
      if (!created?.id) return;
      onCreated?.({
        id: created.id,
        name: created.name ?? "",
        sku: created.sku ?? null,
      });
    },
  });

  useImperativeHandle(
    ref,
    () => ({
      show: () => {
        formProps.form?.resetFields();
        show();
      },
    }),
    [show, formProps.form],
  );

  // 始终挂载 + 表单 name 前缀：既消除 useForm 连接警告，也避免 id 冲突
  return (
    <Modal
      {...modalProps}
      forceRender
      title={translate("inventory_items.titles.create")}
      onCancel={() => close()}
    >
      <Form {...formProps} name="quick-item" layout="vertical">
        <Row gutter={24}>
          <Col span={12}>
            <Form.Item
              label={translate("inventory_items.fields.sku")}
              name="sku"
              rules={[{ required: true }]}
            >
              <Input />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              label={translate("inventory_items.fields.name")}
              name="name"
              rules={[{ required: true }]}
            >
              <Input />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={24}>
          <Col span={12}>
            <Form.Item
              label={translate("inventory_items.fields.category")}
              name="category_id"
              rules={[{ required: true }]}
            >
              <Select
                {...categoryItemSelectProps}
                allowClear
                placeholder={translate("purchase_orders.placeholder.category")}
              />
            </Form.Item>
          </Col>
        </Row>

        <Space size="large">
          <Form.Item
            label={translate("inventory_items.fields.cost")}
            name="cost_price"
          >
            <InputNumber min={0} placeholder="0.00" prefix="€" />
          </Form.Item>
          <Form.Item
            label={translate("inventory_items.fields.retail_price")}
            name="retail_price"
          >
            <InputNumber min={0} placeholder="0.00" prefix="€" />
          </Form.Item>
        </Space>
      </Form>
    </Modal>
  );
});

QuickItemModal.displayName = "QuickItemModal";
