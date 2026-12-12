import { useForm } from "@refinedev/antd";
import { useTranslate } from "@refinedev/core";
import { Form, Input, Row, Col } from "antd";
import type { ISupplier } from "../../interface";
import { EntityFormPage } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

export const SupplierEdit = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  const { formProps, saveButtonProps, query, formLoading } =
    useForm<ISupplier>({ ...notify.form("suppliers"), });

  return (
    <EntityFormPage
      title={translate("suppliers.titles.edit", {
        name: query?.data?.data.name,
      })}
      description={translate("suppliers.edit.description")}
      resource="suppliers"
      formProps={formProps}
      saveButtonProps={saveButtonProps}
      loading={formLoading}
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
