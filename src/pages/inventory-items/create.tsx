import { useForm, useSelect } from "@refinedev/antd";
import { useTranslate } from "@refinedev/core";
import type { IInventoryItem } from "../../interface";
import { Col, Form, Input, InputNumber, Row, Select } from "antd";
import {
  FormActions,
  FormCard,
  FormSection,
  PageShell,
} from "../../components/ui";
import { SaveButton } from "@refinedev/antd";
import { Button } from "antd";
import { useNavigation } from "@refinedev/core";
import { useMutationNotify } from "../../hooks/useMutationNotify";

/**
 * 零售商品新建（第七阶段表单重写）：
 * 分区网格（占满宽度）+ 表单下方操作条。
 */
export const InventoryItemsCreate = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  const { list } = useNavigation();
  const { formProps, saveButtonProps } = useForm<IInventoryItem>({
    ...notify.form("inventory_items"),
    resource: "inventory_items",
  });

  const { selectProps: categorySelectProps } = useSelect({
    resource: "categories",
    filters: [{ field: "type", operator: "eq", value: "item" }],
    optionLabel: "name",
    optionValue: "id",
    pagination: { mode: "off" },
  });

  return (
    <PageShell
      title={translate("inventory_items.titles.create")}
      description={translate("inventory_items.create.description")}
      onBack={() => list("inventory_items")}
      backLabel={translate("buttons.backList")}
    >
      <FormCard
        footer={
          <FormActions note={translate("inventory_items.create.help")}>
            <Button type="text" onClick={() => list("inventory_items")}>
              {translate("buttons.cancel")}
            </Button>
            <SaveButton {...saveButtonProps} />
          </FormActions>
        }
      >
        <Form {...formProps} layout="vertical">
          <FormSection title={translate("inventory_items.sections.info")}>
            <Row gutter={16}>
              <Col xs={24} md={8}>
                <Form.Item
                  label={translate("inventory_items.fields.sku")}
                  name={["sku"]}
                  rules={[{ required: true }]}
                >
                  <Input size="large" />
                </Form.Item>
              </Col>
              <Col xs={24} md={16}>
                <Form.Item
                  label={translate("inventory_items.fields.name")}
                  name={["name"]}
                  rules={[{ required: true }]}
                >
                  <Input size="large" />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item
                  label={translate("inventory_items.fields.category")}
                  name={["category_id"]}
                  rules={[{ required: true }]}
                >
                  <Select
                    {...categorySelectProps}
                    size="large"
                    allowClear
                    onSearch={undefined}
                    filterOption={true}
                    optionFilterProp="label"
                    placeholder={translate("inventory_items.search.placeholder.category")}
                  />
                </Form.Item>
              </Col>
            </Row>
          </FormSection>

          <FormSection
            title={translate("inventory_items.sections.pricing")}
            description={translate("inventory_items.sections.pricing_desc")}
          >
            <Row gutter={16}>
              <Col xs={24} md={8}>
                <Form.Item
                  label={translate("inventory_items.fields.cost")}
                  name={["cost_price"]}
                  initialValue={0}
                >
                  <InputNumber min={0} prefix="€" size="large" style={{ width: "100%" }} />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item
                  label={translate("inventory_items.fields.retail_price")}
                  name={["retail_price"]}
                  initialValue={0}
                >
                  <InputNumber min={0} prefix="€" size="large" style={{ width: "100%" }} />
                </Form.Item>
              </Col>
            </Row>
          </FormSection>
        </Form>
      </FormCard>
    </PageShell>
  );
};
