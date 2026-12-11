import { Create, useForm, useSelect } from "@refinedev/antd";
import {
  useCreateMany,
  useNotification,
  useTranslate,
} from "@refinedev/core";
import { Col, Form, Input, InputNumber, Row, Select } from "antd";
import { useState } from "react";
import { IInventoryComponent } from "../../interface";
import { useInventoryOptions } from "../../hooks/useInventoryOptions";
import { useAuthStore } from "../../stores/authStore";
import { QUALITY_OPTIONS } from "../../constants";
import { isRpcEnabled } from "../../services/flags";
import { componentSave } from "../../services/business";
import { toServiceError } from "../../services/errors";
import {
  buildComponentHeader,
  normalizeModelIds,
  type ComponentFormValues,
} from "../../lib/component";
import { useTranslatedGroupedOptions } from "../../hooks/useTranslatedOptions";

export const InventoryComponentsCreate = () => {
  // 改价仅管理员（服务端 app_guard_price_change 同样校验）
  const isAdmin = useAuthStore((state) => state.user?.role === "admin");
  const translate = useTranslate();
  const { open } = useNotification();
  const [selectedModels, setSelectedModels] = useState<number[]>([]);
  const { mutate } = useCreateMany({
    resource: "component_compatibility",
  });
  const { formProps, saveButtonProps, onFinish, form } =
    useForm<IInventoryComponent>({
      resource: "inventory_components",
      onMutationSuccess: (data) => {
        const componentCompatibilityForm = selectedModels.map((model) => ({
          component_id: data.data.id,
          model_id: model,
        }));

        mutate({ values: componentCompatibilityForm });
      },
    });

  // 获取供应商列表
  const { selectProps: supplierSelectProps } = useSelect({
    resource: "suppliers",
    optionLabel: "name",
    optionValue: "id",
    pagination: {
      mode: "off",
    },
  });

  const options = useTranslatedGroupedOptions(QUALITY_OPTIONS, translate);

  const {
    categorySelectProps,
    brandSelectProps,
    modelSelectProps,
    handleBrandChange,
    selectedBrand,
    isModelLoading,
  } = useInventoryOptions();

  const handleFinish = async (values: ComponentFormValues) => {
    const header = buildComponentHeader(values);
    const modelIds = normalizeModelIds(values.model_id ?? selectedModels);

    // A15：主档 + 兼容机型一次事务提交，避免“建档成功、关系失败”的孤立配件
    if (isRpcEnabled("catalog")) {
      try {
        await componentSave({ id: null, header, modelIds });
        open?.({
          type: "success",
          message: translate("inventory_components.message.saved"),
        });
        // Refine 的 list() 在异步保存后不一定触发跳转，显式导航更可靠
        window.location.assign("/inventory_components");
      } catch (error) {
        open?.({
          type: "error",
          message: translate(toServiceError(error).translationKey),
        });
      }
      return;
    }

    onFinish({ ...header });
  };

  // AntD 按钮类型不含 data-testid；用变量保留类型检查（无需 any/断言）
  const saveProps = {
    ...saveButtonProps,
    "data-testid": "component-create-save",
  };

  return (
    <Create
      saveButtonProps={saveProps}
      title={translate("inventory_components.titles.create")}
    >
      <Form {...formProps} onFinish={handleFinish} layout="vertical">
        <Row gutter={24}>
          <Col span={12}>
            <Form.Item
              label={translate("inventory_components.fields.sku")}
              name={["sku"]}
              rules={[
                {
                  required: true,
                },
              ]}
            >
              <Input />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              label={translate("inventory_components.fields.name")}
              name={["name"]}
              rules={[
                {
                  required: true,
                },
              ]}
            >
              <Input />
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={24}>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.category")}
              name={["category_id"]}
              rules={[
                {
                  required: true,
                },
              ]}
            >
              <Select
                {...categorySelectProps}
                allowClear
                placeholder={translate(
                  "inventory_components.search.placeholder.category",
                )}
                onSearch={undefined}
                filterOption={true}
                optionFilterProp="label"
              />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.supplier")}
              name={["supplier_id"]}
              rules={[
                {
                  required: true,
                },
              ]}
            >
              <Select
                {...supplierSelectProps}
                allowClear
                placeholder={translate(
                  "inventory_components.search.placeholder.supplier",
                )}
                onSearch={undefined}
                filterOption={true}
                optionFilterProp="label"
              />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.brand")}
              name={["brand_id"]}
              rules={[
                {
                  required: true,
                },
              ]}
            >
              <Select
                {...brandSelectProps}
                allowClear
                placeholder={translate(
                  "inventory_components.search.placeholder.brand",
                )}
                mode="multiple"
                onSearch={undefined}
                filterOption={true}
                optionFilterProp="label"
                onChange={(val) => {
                  // 1. onChange 的值归一为 number[]（兼容 labelInValue 形态）
                  const newBrandIds = normalizeModelIds(val);

                  // 2. 更新品牌状态
                  handleBrandChange(newBrandIds);

                  // 3. 使用最新传入的 newBrandIds 来判断，完美避开 state 异步导致的数据不同步
                  if (newBrandIds.length === 0) {
                    form?.setFieldValue("model_id", []); // Antd 多选推荐重置为空数组
                    setSelectedModels([]); // 别忘了把你自己维护的 selectedModels 状态也同步清空
                  }
                }}
              />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.model")}
              name={["model_id"]}
              rules={[
                {
                  required: true,
                },
              ]}
            >
              <Select
                {...modelSelectProps}
                mode="multiple"
                allowClear
                placeholder={
                  selectedBrand?.length !== 0
                    ? translate("inventory_components.search.placeholder.model")
                    : translate(
                        "inventory_components.search.placeholder.noModel",
                      )
                }
                disabled={selectedBrand?.length === 0 || isModelLoading}
                onSearch={undefined}
                filterOption={true}
                optionFilterProp="label"
                onChange={(val) => {
                  setSelectedModels(normalizeModelIds(val));
                }}
              />
            </Form.Item>
          </Col>
        </Row>

        <Form.Item
          label={translate("inventory_components.fields.quality")}
          name={["quality"]}
          rules={[
            {
              required: true,
            },
          ]}
          initialValue="compatibile"
        >
          <Select options={options} />
        </Form.Item>
        <Row gutter={24}>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.cost")}
              name={["cost_price"]}
              initialValue={0}
            >
              <InputNumber min={0} prefix="€" disabled={!isAdmin} />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.repair_price")}
              name={["suggested_repair_price"]}
              initialValue={0}
            >
              <InputNumber min={0} prefix="€" disabled={!isAdmin} />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.partner_price")}
              name={["partner_repair_price"]}
              initialValue={0}
            >
              <InputNumber min={0} prefix="€" disabled={!isAdmin} />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Create>
  );
};
