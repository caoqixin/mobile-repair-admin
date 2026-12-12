import { forwardRef, useImperativeHandle, useMemo, useState } from "react";
import { useModalForm, useSelect } from "@refinedev/antd";
import { useCreateMany, useTranslate } from "@refinedev/core";
import { Col, Form, Input, InputNumber, Modal, Row, Select } from "antd";
import { QUALITY_OPTIONS } from "../../constants";
import { useInventoryOptions } from "../../hooks/useInventoryOptions";
import { normalizeModelIds } from "../../lib/component";
import type { IInventoryComponent } from "../../interface";

/**
 * 采购页“快速新建配件”弹窗（第五阶段 5.4）。
 *
 * 原实现把同一份表单复制在 `pages/purchase-orders/create.tsx` 与 `edit.tsx`，
 * 字段、必填项与兼容机型写入各写一遍。这里收敛成一个组件：
 * - 主档走 `inventory_components` 的 Refine create（legacy 路径，与改动前一致）；
 * - 兼容机型按选择结果批量写入 `component_compatibility`；
 * - 创建成功后通知父页面（父页面负责选中/刷新）。
 *
 * 说明：配件档案页的原子保存（`api_component_save`）用于**档案维护**；
 * 采购页的快速建档保持原有写入路径，不改动业务语义。
 */
export interface QuickCreateHandle {
  show: () => void;
}

export interface CreatedComponent {
  id: string;
  name: string;
  sku: string | null;
}

interface QuickComponentModalProps {
  onCreated?: (component: CreatedComponent) => void;
}

export const QuickComponentModal = forwardRef<
  QuickCreateHandle,
  QuickComponentModalProps
>(({ onCreated }, ref) => {
  const translate = useTranslate();
  const [modelIds, setModelIds] = useState<number[]>([]);

  const { mutate: createCompatibility } = useCreateMany({
    resource: "component_compatibility",
  });

  const {
    categorySelectProps,
    brandSelectProps,
    modelSelectProps,
    handleBrandChange,
    selectedBrand,
    isModelLoading,
  } = useInventoryOptions();

  const { selectProps: supplierSelectProps } = useSelect({
    resource: "suppliers",
    optionLabel: "name",
    optionValue: "id",
    pagination: { mode: "off" },
  });

  const { modalProps, formProps, show, close } = useModalForm({
    resource: "inventory_components",
    action: "create",
    redirect: false,
    defaultVisible: false,
    warnWhenUnsavedChanges: false,
    onMutationSuccess: (data) => {
      const created = data.data as IInventoryComponent | undefined;
      if (!created?.id) return;

      if (modelIds.length > 0) {
        createCompatibility({
          values: modelIds.map((modelId) => ({
            component_id: created.id,
            model_id: modelId,
          })),
        });
      }

      onCreated?.({
        id: created.id,
        name: created.name,
        sku: created.sku ?? null,
      });
    },
  });

  useImperativeHandle(
    ref,
    () => ({
      show: () => {
        // 每次打开都重置上一次的选择，避免带出历史状态
        setModelIds([]);
        handleBrandChange([]);
        formProps.form?.resetFields();
        show();
      },
    }),
    [show, handleBrandChange, formProps.form],
  );

  const qualityOptions = useMemo(
    () =>
      QUALITY_OPTIONS.map((group) => ({
        label: translate(group.label),
        options: group.options.map((option) => ({
          ...option,
          label: translate(option.label),
        })),
      })),
    [translate],
  );

  // 始终挂载（forceRender）：useModalForm 的表单实例才能连接到 DOM，
  // 避免 React/antd 的 “Instance created by useForm is not connected” 警告。
  // 为避免与页面主表单同名字段 id 冲突，给表单加 name 前缀（id 变为 quick-component_*）。
  return (
    <Modal
      {...modalProps}
      forceRender
      title={translate("inventory_components.titles.create")}
      onCancel={() => close()}
    >
      <Form {...formProps} name="quick-component" layout="vertical">
        <Row gutter={24}>
          <Col span={12}>
            <Form.Item
              label={translate("inventory_components.fields.sku")}
              name="sku"
              rules={[{ required: true }]}
            >
              <Input />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              label={translate("inventory_components.fields.name")}
              name="name"
              rules={[{ required: true }]}
            >
              <Input />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={24}>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.category")}
              name="category_id"
              rules={[{ required: true }]}
            >
              <Select
                {...categorySelectProps}
                allowClear
                placeholder={translate("purchase_orders.placeholder.category")}
              />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.supplier")}
              name="supplier_id"
              rules={[{ required: true }]}
            >
              <Select
                {...supplierSelectProps}
                allowClear
                onSearch={undefined}
                filterOption={true}
                optionFilterProp="label"
                placeholder={translate("purchase_orders.placeholder.supplier")}
              />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.brand")}
              name="brand_id"
              rules={[{ required: true }]}
            >
              <Select
                {...brandSelectProps}
                allowClear
                mode="multiple"
                onSearch={undefined}
                filterOption={true}
                optionFilterProp="label"
                placeholder={translate(
                  "inventory_components.search.placeholder.brand",
                )}
                onChange={(value) => {
                  handleBrandChange(normalizeModelIds(value));
                  setModelIds([]);
                  formProps.form?.setFieldValue("model_id", []);
                }}
              />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.model")}
              name="model_id"
              rules={[{ required: true }]}
            >
              <Select
                {...modelSelectProps}
                mode="multiple"
                allowClear
                onSearch={undefined}
                filterOption={true}
                optionFilterProp="label"
                placeholder={
                  selectedBrand?.length
                    ? translate("inventory_components.search.placeholder.model")
                    : translate(
                        "inventory_components.search.placeholder.noModel",
                      )
                }
                disabled={!selectedBrand?.length || isModelLoading}
                onChange={(value) => {
                  setModelIds(normalizeModelIds(value));
                }}
              />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={24}>
          <Col span={12}>
            <Form.Item
              label={translate("inventory_components.fields.quality")}
              name="quality"
              initialValue="compatibile"
              rules={[{ required: true }]}
            >
              <Select options={qualityOptions} />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={24}>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.cost")}
              name="cost_price"
            >
              <InputNumber min={0} prefix="€" style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.repair_price")}
              name="suggested_repair_price"
            >
              <InputNumber min={0} prefix="€" style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.partner_price")}
              name="partner_repair_price"
            >
              <InputNumber min={0} prefix="€" style={{ width: "100%" }} />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  );
});

QuickComponentModal.displayName = "QuickComponentModal";
