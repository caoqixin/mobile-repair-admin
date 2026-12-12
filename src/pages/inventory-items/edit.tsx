import { useForm, useSelect } from "@refinedev/antd";
import { useNavigation, useTranslate } from "@refinedev/core";
import { Button, Col, Form, Input, InputNumber, Row, Select } from "antd";
import { SaveButton } from "@refinedev/antd";
import { useAuthStore } from "../../stores/authStore";
import {
  FormActions,
  FormCard,
  FormSection,
  PageShell,
} from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

export const InventoryItemsEdit = () => {
  const notify = useMutationNotify();
  // 改价仅管理员（服务端 app_guard_price_change 同样校验）
  const isAdmin = useAuthStore((state) => state.user?.role === "admin");
  const translate = useTranslate();
  const { list } = useNavigation();
  const { formProps, saveButtonProps, query, formLoading } = useForm({ ...notify.form("inventory_items"), });

  const Data = query?.data?.data;

  const { selectProps: categorySelectProps } = useSelect({
    resource: "categories",
    defaultValue: Data?.category_id,
    optionLabel: "name",
  });

  return (
    <PageShell
      title={translate("inventory_items.titles.edit", { name: Data?.name })}
      description={translate("inventory_items.edit.description")}
      onBack={() => list("inventory_items")}
      backLabel={translate("buttons.backList")}
      loading={formLoading}
    >
      <FormCard
        footer={
          <FormActions note={translate("inventory_items.edit.help")}>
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
                <Form.Item label={translate("inventory_items.fields.cost")} name={["cost_price"]}>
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
                  label={translate("inventory_items.fields.retail_price")}
                  name={["retail_price"]}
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
