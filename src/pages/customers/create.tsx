import { useForm } from "@refinedev/antd";
import { useTranslate } from "@refinedev/core";
import { Form, Input, Row, Col } from "antd";
import { EntityFormPage } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

/**
 * 客户新建（第七阶段表单重写）：
 * 两列网格 + 表单下方操作条；保存后回到列表。
 */
export const CustomerCreate = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  const { formProps, saveButtonProps } = useForm({ ...notify.form("customers"), });

  return (
    <EntityFormPage
      title={translate("customers.titles.create")}
      description={translate("customers.create.description")}
      resource="customers"
      formProps={formProps}
      saveButtonProps={saveButtonProps}
    >
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Form.Item
            label={translate("customers.fields.full_name")}
            name={["full_name"]}
            rules={[{ required: true }]}
          >
            <Input size="large" />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item
            label={translate("customers.fields.phone")}
            name={["phone"]}
            rules={[{ required: true }]}
          >
            <Input size="large" inputMode="tel" />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item label={translate("customers.fields.email")} name={["email"]}>
            <Input size="large" inputMode="email" />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item label={translate("customers.fields.notes")} name={["notes"]}>
            <Input size="large" />
          </Form.Item>
        </Col>
      </Row>
    </EntityFormPage>
  );
};
