import { useForm } from "@refinedev/antd";
import { useTranslate } from "@refinedev/core";
import { Form, Input, Row, Col } from "antd";
import { EntityFormPage } from "../../components/ui";

export const FaultCreate = () => {
  const translate = useTranslate();
  const { formProps, saveButtonProps } = useForm();

  return (
    <EntityFormPage
      title={translate("faults.titles.create")}
      description={translate("faults.create.description")}
      resource="faults"
      formProps={formProps}
      saveButtonProps={saveButtonProps}
    >
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Form.Item
            label={translate("faults.fields.name")}
            name={["name"]}
            rules={[{ required: true }]}
          >
            <Input size="large" />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item
            label={translate("faults.fields.description")}
            name={["description"]}
            rules={[{ required: true }]}
          >
            <Input size="large" />
          </Form.Item>
        </Col>
      </Row>
    </EntityFormPage>
  );
};
