import { useForm } from "@refinedev/antd";
import { useTranslate } from "@refinedev/core";
import { Form, Input, Radio, Row, Col } from "antd";
import { CATEGORY_OPTIONS } from "../../constants";
import type { ICategory } from "../../interface";
import { useTranslatedOptions } from "../../hooks/useTranslatedOptions";
import { EntityFormPage } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

export const CategoryEdit = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  const { formProps, saveButtonProps, formLoading, query } =
    useForm<ICategory>({ ...notify.form("categories"), });
  const options = useTranslatedOptions(CATEGORY_OPTIONS, translate);

  return (
    <EntityFormPage
      title={translate("categories.titles.edit", {
        name: query?.data?.data.name,
      })}
      description={translate("categories.edit.description")}
      resource="categories"
      formProps={formProps}
      saveButtonProps={saveButtonProps}
      loading={formLoading}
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
          >
            <Radio.Group options={options} optionType="button" buttonStyle="solid" />
          </Form.Item>
        </Col>
      </Row>
    </EntityFormPage>
  );
};
