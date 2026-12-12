import { useForm } from "@refinedev/antd";
import { useNavigation, useTranslate } from "@refinedev/core";
import { Form, Input } from "antd";
import { EntityFormPage } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

export const DeviceModelCreate = () => {
  const notify = useMutationNotify();
  const { list } = useNavigation();
  const translate = useTranslate();

  const { formProps, saveButtonProps } = useForm({
    ...notify.form("device_models"),
    resource: "brands",
    action: "create",
    redirect: false,
    onMutationSuccess: () => {
      list("device_models");
    },
  });

  return (
    <EntityFormPage
      title={translate("brands.titles.brandCreate")}
      description={translate("brands.create.description")}
      resource="device_models"
      formProps={formProps}
      saveButtonProps={saveButtonProps}
    >
      <Form.Item
        label={translate("brands.fields.name")}
        name={["name"]}
        rules={[{ required: true }]}
      >
        <Input size="large" style={{ maxWidth: 420 }} />
      </Form.Item>
    </EntityFormPage>
  );
};
