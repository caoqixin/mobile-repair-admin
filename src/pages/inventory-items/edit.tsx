import { Edit, useForm, useSelect } from "@refinedev/antd";
import { Form, Input, Select, Row, Col, Space, InputNumber } from "antd";
import { useAuthStore } from "../../stores/authStore";
import { useTranslate } from "@refinedev/core";

export const InventoryItemsEdit = () => {
  // 改价仅管理员（服务端 app_guard_price_change 同样校验）
  const isAdmin = useAuthStore((state) => state.user?.role === "admin");
  const translate = useTranslate();
  const { formProps, saveButtonProps, query, formLoading } = useForm();

  const Data = query?.data?.data;

  const { selectProps: categorySelectProps } = useSelect({
    resource: "categories",
    defaultValue: Data?.category_id,
    optionLabel: "name",
  });

  return (
    <Edit
      title={translate("inventory_items.titles.edit", { name: Data?.name })}
      isLoading={formLoading}
      saveButtonProps={saveButtonProps}
    >
      <Form {...formProps} layout="vertical">
        <Row gutter={24}>
          <Col span={12}>
            <Form.Item
              label={translate("inventory_items.fields.sku")}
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
              label={translate("inventory_items.fields.name")}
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
              label={translate("inventory_items.fields.category")}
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
                onSearch={undefined}
                filterOption={true}
                optionFilterProp="label"
                placeholder={translate(
                  "inventory_items.search.placeholder.category",
                )}
              />
            </Form.Item>
          </Col>
        </Row>
        <Space>
          <Form.Item
            label={translate("inventory_items.fields.cost")}
            name={["cost_price"]}
          >
            <InputNumber min={0} placeholder="0.00" prefix="€" disabled={!isAdmin} />
          </Form.Item>
          <Form.Item
            label={translate("inventory_items.fields.retail_price")}
            name={["retail_price"]}
          >
            <InputNumber min={0} placeholder="0.00" prefix="€" disabled={!isAdmin} />
          </Form.Item>
        </Space>
      </Form>
    </Edit>
  );
};
