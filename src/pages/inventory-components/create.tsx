import { SaveButton, useForm, useSelect } from "@refinedev/antd";
import { useCreateMany, useNavigation, useNotification, useTranslate } from "@refinedev/core";
import { Button, Col, Form, Input, InputNumber, Row, Select } from "antd";
import { useState } from "react";
import type { IInventoryComponent } from "../../interface";
import { useInventoryOptions } from "../../hooks/useInventoryOptions";
import { useAuthStore } from "../../stores/authStore";
import {
  FormActions,
  FormCard,
  FormSection,
  PageShell,
} from "../../components/ui";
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
import { useSaveNavigation } from "../../hooks/useSaveNavigation";
import { useMutationNotify } from "../../hooks/useMutationNotify";

/**
 * 录入配件（第七阶段表单重写）：
 * 分区网格占满内容宽度（基础信息 / 兼容机型 / 质量与价格），
 * 操作按钮位于表单下方；RPC 保存后 SPA 跳转（不触发 beforeunload）。
 */
export const InventoryComponentsCreate = () => {
  const notify = useMutationNotify();
  const isAdmin = useAuthStore((state) => state.user?.role === "admin");
  const translate = useTranslate();
  const { open } = useNotification();
  const { list } = useNavigation();
  const navigateAfterSave = useSaveNavigation();
  const [selectedModels, setSelectedModels] = useState<number[]>([]);
  const { mutate } = useCreateMany({ resource: "component_compatibility" });

  const { formProps, saveButtonProps, onFinish, form } =
    useForm<IInventoryComponent>({
    ...notify.form("inventory_components"),
      resource: "inventory_components",
      onMutationSuccess: (data) => {
        const rows = selectedModels.map((model) => ({
          component_id: data.data.id,
          model_id: model,
        }));
        mutate({ values: rows });
      },
    });

  const { selectProps: supplierSelectProps } = useSelect({
    resource: "suppliers",
    optionLabel: "name",
    optionValue: "id",
    pagination: { mode: "off" },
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

  const saveProps = {
    ...saveButtonProps,
    "data-testid": "component-create-save",
  };

  return (
    <PageShell
      title={translate("inventory_components.titles.create")}
      description={translate("inventory_components.create.description")}
      onBack={() => list("inventory_components")}
      backLabel={translate("buttons.backList")}
    >
      <FormCard
        footer={
          <FormActions note={translate("inventory_components.create.help")}>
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
                    onSearch={undefined}
                    filterOption={true}
                    optionFilterProp="label"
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
                    onSearch={undefined}
                    filterOption={true}
                    optionFilterProp="label"
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item
                  label={translate("inventory_components.fields.quality")}
                  name={["quality"]}
                  rules={[{ required: true }]}
                  initialValue="compatibile"
                >
                  <Select options={options} size="large" />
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
                    onSearch={undefined}
                    filterOption={true}
                    optionFilterProp="label"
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
                    onSearch={undefined}
                    filterOption={true}
                    optionFilterProp="label"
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
                  initialValue={0}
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
                  initialValue={0}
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
                  initialValue={0}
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
