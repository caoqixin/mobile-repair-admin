import { SaveButton, useForm, useSelect } from "@refinedev/antd";
import {
  useCreateMany,
  useDeleteMany,
  useNavigation,
  useNotification,
  useTranslate,
} from "@refinedev/core";
import { Button, Col, Form, Input, InputNumber, Row, Select } from "antd";
import { useEffect, useState } from "react";
import { QUALITY_OPTIONS } from "../../constants";
import type { IComponentCompatibility } from "../../interface";
import { useInventoryOptions } from "../../hooks/useInventoryOptions";
import { useAuthStore } from "../../stores/authStore";
import {
  FormActions,
  FormCard,
  FormSection,
  PageShell,
} from "../../components/ui";
import { isRpcEnabled } from "../../services/flags";
import { componentSave } from "../../services/business";
import { toServiceError } from "../../services/errors";
import {
  buildComponentHeader,
  diffCompatibility,
  normalizeModelIds,
  type ComponentFormValues,
} from "../../lib/component";
import { useTranslatedGroupedOptions } from "../../hooks/useTranslatedOptions";
import { useSaveNavigation } from "../../hooks/useSaveNavigation";
import { useMutationNotify } from "../../hooks/useMutationNotify";

/**
 * 修改配件（第七阶段表单重写）：与新建页同一分区布局，操作按钮在表单下方。
 */
export const InventoryComponentsEdit = () => {
  const notify = useMutationNotify();
  const isAdmin = useAuthStore((state) => state.user?.role === "admin");
  const [isInitialized, setIsInitialized] = useState(false);
  const translate = useTranslate();
  const { open } = useNotification();
  const { list } = useNavigation();
  const navigateAfterSave = useSaveNavigation();

  const [selectedModels, setSelectedModels] = useState<number[]>([]);
  const { mutate: deleteMany } = useDeleteMany<IComponentCompatibility>();
  const { mutate } = useCreateMany({ resource: "component_compatibility" });

  const { formProps, saveButtonProps, query, onFinish, form } = useForm({
    ...notify.form("inventory_components"),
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
    isModelLoading,
  } = useInventoryOptions({ initialBrandId: Data?.brand_id });

  const { selectProps: supplierSelectProps } = useSelect({
    resource: "suppliers",
    defaultValue: Data?.supplier_id,
    optionLabel: "name",
  });

  const qualityOptions = useTranslatedGroupedOptions(QUALITY_OPTIONS, translate);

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
        navigateAfterSave("/inventory_components");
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

  const saveProps = { ...saveButtonProps, "data-testid": "component-edit-save" };

  return (
    <PageShell
      title={translate("inventory_components.titles.edit", {
        name: Data?.name,
        interpolation: { escapeValue: false },
      })}
      description={translate("inventory_components.edit.description")}
      onBack={() => list("inventory_components")}
      backLabel={translate("buttons.backList")}
      loading={query?.isLoading}
    >
      <FormCard
        footer={
          <FormActions note={translate("inventory_components.edit.help")}>
            <Button type="text" onClick={() => list("inventory_components")}>
              {translate("buttons.cancel")}
            </Button>
            <SaveButton {...saveProps} />
          </FormActions>
        }
      >
        <Form {...formProps} onFinish={handleFinish} layout="vertical">
          <FormSection title={translate("inventory_components.sections.info")}>
            <Row gutter={16}>
              <Col xs={24} md={8}>
                <Form.Item
                  label={translate("inventory_components.fields.sku")}
                  name={["sku"]}
                  rules={[{ required: true }]}
                >
                  <Input size="large" />
                </Form.Item>
              </Col>
              <Col xs={24} md={16}>
                <Form.Item
                  label={translate("inventory_components.fields.name")}
                  name={["name"]}
                  rules={[{ required: true }]}
                >
                  <Input size="large" />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item
                  label={translate("inventory_components.fields.category")}
                  name={["category_id"]}
                  rules={[{ required: true }]}
                >
                  <Select
                    {...categorySelectProps}
                    size="large"
                    allowClear
                    placeholder={translate("inventory_components.search.placeholder.category")}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item
                  label={translate("inventory_components.fields.supplier")}
                  name={["supplier_id"]}
                  rules={[{ required: true }]}
                >
                  <Select
                    {...supplierSelectProps}
                    size="large"
                    allowClear
                    placeholder={translate("inventory_components.search.placeholder.supplier")}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item
                  label={translate("inventory_components.fields.quality")}
                  name={["quality"]}
                  rules={[{ required: true }]}
                >
                  <Select options={qualityOptions} size="large" />
                </Form.Item>
              </Col>
            </Row>
          </FormSection>

          <FormSection
            title={translate("inventory_components.sections.compatibility")}
            description={translate("inventory_components.sections.compatibility_desc")}
          >
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  label={translate("inventory_components.fields.brand")}
                  name={["brand_id"]}
                  rules={[{ required: true }]}
                >
                  <Select
                    {...brandSelectProps}
                    size="large"
                    allowClear
                    mode="multiple"
                    placeholder={translate("inventory_components.search.placeholder.brand")}
                    onChange={(val) => {
                      const newBrandIds = normalizeModelIds(val);
                      handleBrandChange(newBrandIds);
                      if (newBrandIds.length === 0) {
                        form?.setFieldValue("model_id", []);
                        setSelectedModels([]);
                      }
                    }}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  label={translate("inventory_components.fields.model")}
                  name={["model_id"]}
                  rules={[{ required: true }]}
                >
                  <Select
                    {...modelSelectProps}
                    size="large"
                    mode="multiple"
                    allowClear
                    placeholder={
                      selectedBrand?.length !== 0
                        ? translate("inventory_components.search.placeholder.model")
                        : translate("inventory_components.search.placeholder.noModel")
                    }
                    disabled={selectedBrand?.length === 0 || isModelLoading}
                    onChange={(val) => setSelectedModels(normalizeModelIds(val))}
                  />
                </Form.Item>
              </Col>
            </Row>
          </FormSection>

          <FormSection
            title={translate("inventory_components.sections.pricing")}
            description={translate("inventory_components.sections.pricing_desc")}
          >
            <Row gutter={16}>
              <Col xs={24} md={8}>
                <Form.Item
                  label={translate("inventory_components.fields.cost")}
                  name={["cost_price"]}
                >
                  <InputNumber
                    min={0}
                    prefix="€"
                    size="large"
                    style={{ width: "100%" }}
                    disabled={!isAdmin}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item
                  label={translate("inventory_components.fields.repair_price")}
                  name={["suggested_repair_price"]}
                >
                  <InputNumber
                    min={0}
                    prefix="€"
                    size="large"
                    style={{ width: "100%" }}
                    disabled={!isAdmin}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item
                  label={translate("inventory_components.fields.partner_price")}
                  name={["partner_repair_price"]}
                >
                  <InputNumber
                    min={0}
                    prefix="€"
                    size="large"
                    style={{ width: "100%" }}
                    disabled={!isAdmin}
                  />
                </Form.Item>
              </Col>
            </Row>
          </FormSection>
        </Form>
      </FormCard>
    </PageShell>
  );
};
