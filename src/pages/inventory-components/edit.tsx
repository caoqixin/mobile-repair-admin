import { Edit, useForm, useSelect } from "@refinedev/antd";
import {
  useCreateMany,
  useDeleteMany,
  useNotification,
  useTranslate,
} from "@refinedev/core";
import { Col, Form, Input, InputNumber, Row, Select } from "antd";
import { useEffect, useState } from "react";
import { QUALITY } from "../../constants";
import { IComponentCompatibility } from "../../interface";
import { useInventoryOptions } from "../../hooks/useInventoryOptions";
import { useAuthStore } from "../../stores/authStore";
import { isRpcEnabled } from "../../services/flags";
import { componentSave } from "../../services/business";
import { toServiceError } from "../../services/errors";
import {
  buildComponentHeader,
  diffCompatibility,
  normalizeModelIds,
  type ComponentFormValues,
} from "../../lib/component";

export const InventoryComponentsEdit = () => {
  // 改价仅管理员（服务端 app_guard_price_change 同样校验）
  const isAdmin = useAuthStore((state) => state.user?.role === "admin");
  const [isInitialized, setIsInitialized] = useState(false);
  const translate = useTranslate();
  const { open } = useNotification();

  // 用于联动：选了品牌后，机型下拉框只显示该品牌的机型
  const [selectedModels, setSelectedModels] = useState<number[]>([]);
  const { mutate: deleteMany } = useDeleteMany<IComponentCompatibility>();
  const { mutate } = useCreateMany({
    resource: "component_compatibility",
  });

  const { formProps, saveButtonProps, query, onFinish, form } = useForm({
    meta: {
      // 不用 !inner：没有兼容行的配件也必须能打开编辑页并修复（F15-4）
      select:
        "*, categories(id, name), component_compatibility(id, model_id, models(brand_id))",
    },
    redirect: "list",
    onMutationSuccess: (data) => {
      // legacy 路径：用已加载的完整关系集合做差集，避免分页漏行（F15-3）
      const current = (Data?.component_compatibility ?? []) as Array<{
        id?: number;
        model_id: number;
      }>;
      const { toDeleteIds, toInsertModelIds } = diffCompatibility(
        current,
        selectedModels,
      );

      if (toDeleteIds.length > 0) {
        deleteMany(
          { resource: "component_compatibility", ids: toDeleteIds },
          {
            onSuccess: () => {
              if (toInsertModelIds.length > 0) {
                mutate({
                  values: toInsertModelIds.map((modelId) => ({
                    component_id: data.data.id,
                    model_id: modelId,
                  })),
                });
              }
            },
          },
        );
        return;
      }

      if (toInsertModelIds.length > 0) {
        mutate({
          values: toInsertModelIds.map((modelId) => ({
            component_id: data.data.id,
            model_id: modelId,
          })),
        });
      }
    },
  });

  const Data = query?.data?.data;

  const {
    categorySelectProps,
    brandSelectProps,
    modelSelectProps,
    handleBrandChange,
    selectedBrand,
  } = useInventoryOptions({ initialBrandId: Data?.brand_id });

  const { selectProps: supplierSelectProps } = useSelect({
    resource: "suppliers",
    defaultValue: Data?.supplier_id,
    optionLabel: "name",
  });

  useEffect(() => {
    if (Data && !isInitialized) {
      const compat = (Data?.component_compatibility ?? []) as Array<{
        model_id: number;
        models?: { brand_id?: number };
      }>;
      const modelId = compat.map((com) => com.model_id);

      const brandId: number[] = Array.from(
        new Set(
          compat
            .map((com) => com.models?.brand_id)
            .filter((value): value is number => typeof value === "number"),
        ),
      );

      handleBrandChange(brandId);
      setSelectedModels(modelId);

      form?.setFieldsValue({
        brand_id: brandId,
        model_id: modelId,
      });

      setIsInitialized(true);
    }
  }, [Data, form, handleBrandChange, isInitialized]);

  const handleFinish = async (values: ComponentFormValues) => {
    const header = buildComponentHeader(values);
    const modelIds = normalizeModelIds(values.model_id ?? selectedModels);

    if (isRpcEnabled("catalog") && Data?.id) {
      try {
        await componentSave({ id: String(Data.id), header, modelIds });
        open?.({
          type: "success",
          message: translate("inventory_components.message.saved"),
        });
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
  const saveProps = { ...saveButtonProps, "data-testid": "component-edit-save" };
  return (
    <Edit
      saveButtonProps={saveProps}
      title={translate("inventory_components.titles.edit", {
        name: Data?.name,
        interpolation: { escapeValue: false },
      })}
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
                mode="multiple"
                placeholder={translate(
                  "inventory_components.search.placeholder.brand",
                )}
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
                disabled={selectedBrand?.length === 0}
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
        >
          <Select
            options={QUALITY.map((val) => ({
              label: val,
              value: val,
            }))}
          />
        </Form.Item>
        <Row gutter={24}>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.cost")}
              name={["cost_price"]}
            >
              <InputNumber min={0} prefix="€" disabled={!isAdmin} />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.repair_price")}
              name={["suggested_repair_price"]}
            >
              <InputNumber min={0} prefix="€" disabled={!isAdmin} />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item
              label={translate("inventory_components.fields.partner_price")}
              name={["partner_repair_price"]}
            >
              <InputNumber min={0} prefix="€" disabled={!isAdmin} />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Edit>
  );
};
