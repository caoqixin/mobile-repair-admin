import { useForm } from "@refinedev/antd";
import { useTranslate } from "@refinedev/core";
import { Col, Form, Input, Row, Segmented, Typography } from "antd";
import { CATEGORY_OPTIONS } from "../../constants";
import type { ICategory } from "../../interface";
import { useTranslatedOptions } from "../../hooks/useTranslatedOptions";
import { EntityFormPage } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";
import { useSaveNavigation } from "../../hooks/useSaveNavigation";

export const CategoryEdit = () => {
  const translate = useTranslate();
  const notify = useMutationNotify();
  const navigateAfterSave = useSaveNavigation();
  const { formProps, saveButtonProps, formLoading, query } = useForm<ICategory>({
    ...notify.form("categories"),
    redirect: false,
    onMutationSuccess: (data) => {
      const type = data?.data.type;
      navigateAfterSave(`/settings/categories?type=${type ?? "component"}`);
    },
  });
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
            extra={
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {translate("categories.edit.typeHint")}
              </Typography.Text>
            }
          >
            <Segmented
              options={options.map((option) => ({
                value: String(option.value),
                label: option.label,
              }))}
            />
          </Form.Item>
        </Col>
      </Row>
    </EntityFormPage>
  );
};
