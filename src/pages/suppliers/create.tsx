import { useForm } from "@refinedev/antd";
import { useTranslate } from "@refinedev/core";
import { Form, Input, Row, Col } from "antd";
import { EntityFormPage } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

export const SupplierCreate = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  const { formProps, saveButtonProps } = useForm({ ...notify.form("suppliers"), });

  return (
    <EntityFormPage
      title={translate("suppliers.titles.create")}
      description={translate("suppliers.create.description")}
      resource="suppliers"
      formProps={formProps}
      saveButtonProps={saveButtonProps}
    >
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Form.Item
            label={translate("suppliers.fields.name")}
            name={["name"]}
            rules={[{ required: true }]}
          >
            <Input size="large" />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item label={translate("suppliers.fields.website")} name={["website"]}>
            <Input size="large" inputMode="url" />
          </Form.Item>
        </Col>
        <Col xs={24}>
          <Form.Item
            label={translate("suppliers.fields.description")}
            name={["description"]}
          >
            <Input.TextArea rows={3} />
          </Form.Item>
        </Col>
      </Row>
    </EntityFormPage>
  );
};
