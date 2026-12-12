import { useForm } from "@refinedev/antd";
import { useTranslate } from "@refinedev/core";
import { Form, Input, Row, Col } from "antd";
import type { ICustomer } from "../../interface";
import { EntityFormPage } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

export const CustomerEdit = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  const { formProps, saveButtonProps, query, formLoading } =
    useForm<ICustomer>({ ...notify.form("customers"), });

  return (
    <EntityFormPage
      title={translate("customers.titles.edit", {
        name: query?.data?.data.full_name,
      })}
      description={translate("customers.edit.description")}
      resource="customers"
      formProps={formProps}
      saveButtonProps={saveButtonProps}
      loading={formLoading}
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
