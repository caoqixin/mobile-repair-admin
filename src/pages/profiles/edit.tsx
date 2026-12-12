import { SaveButton, useForm } from "@refinedev/antd";
import { Button, Col, Form, Input, Row, Select } from "antd";
import { useNavigation, useTranslate } from "@refinedev/core";
import type { IProfile, UserRole } from "../../interface";
import { PROFILE_OPTIONS } from "../../constants";
import { useTranslatedOptions } from "../../hooks/useTranslatedOptions";
import {
  FormActions,
  FormCard,
  FormSection,
  PageShell,
} from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

export const ProfileEdit = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  const { list } = useNavigation();
  const { formProps, saveButtonProps, query, formLoading } =
    useForm<IProfile>({ ...notify.form("profiles"), });
  const options = useTranslatedOptions(PROFILE_OPTIONS ?? [], translate);

  return (
    <PageShell
      title={translate("profiles.form.edit.title")}
      description={translate("profiles.form.edit.description")}
      onBack={() => list("profiles")}
      backLabel={translate("buttons.backList")}
      loading={formLoading}
    >
      <FormCard
        footer={
          <FormActions note={translate("profiles.form.edit.help")}>
            <Button type="text" onClick={() => list("profiles")}>
              {translate("buttons.cancel")}
            </Button>
            <SaveButton {...saveButtonProps} />
          </FormActions>
        }
      >
        <Form {...formProps} layout="vertical">
          <FormSection title={translate("profiles.sections.profile")}>
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item label={translate("profiles.fields.email")} name={["email"]}>
                  <Input size="large" disabled />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  label={translate("profiles.fields.full_name")}
                  name={["full_name"]}
                  rules={[{ required: true }]}
                >
                  <Input size="large" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  label={translate("profiles.fields.role")}
                  name={["role"]}
                  rules={[{ required: true }]}
                >
                  <Select<UserRole>
                    options={options}
                    size="large"
                    disabled={query?.data?.data.id === undefined}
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
