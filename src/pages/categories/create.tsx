import { useForm } from "@refinedev/antd";
import { useTranslate } from "@refinedev/core";
import { Form, Input, Radio, Row, Col } from "antd";
import { CATEGORY_OPTIONS } from "../../constants";
import { useTranslatedOptions } from "../../hooks/useTranslatedOptions";
import { EntityFormPage } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

export const CategoryCreate = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  const { formProps, saveButtonProps } = useForm({ ...notify.form("categories"), });
  const options = useTranslatedOptions(CATEGORY_OPTIONS, translate);

  return (
    <EntityFormPage
      title={translate("categories.titles.create")}
      description={translate("categories.create.description")}
      resource="categories"
      formProps={formProps}
      saveButtonProps={saveButtonProps}
    >
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Form.Item
            label={translate("categories.fields.name")}
            name={["name"]}
            rules={[{ required: true }]}
          >
            <Input size="large" />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item
            label={translate("categories.fields.type")}
            name={["type"]}
            rules={[{ required: true }]}
            initialValue="component"
          >
            <Radio.Group options={options} optionType="button" buttonStyle="solid" />
          </Form.Item>
        </Col>
      </Row>
    </EntityFormPage>
  );
};
