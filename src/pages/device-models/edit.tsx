import { useForm } from "@refinedev/antd";
import { useNavigation, useParsed, useTranslate } from "@refinedev/core";
import { Form, Input } from "antd";
import type { IBrand } from "../../interface";
import { EntityFormPage } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

export const DeviceModelEdit = () => {
  const notify = useMutationNotify();
  const { list } = useNavigation();
  const translate = useTranslate();
  const { id } = useParsed();

  const { formProps, saveButtonProps, formLoading, query } = useForm<IBrand>({
    ...notify.form("device_models"),
    resource: "brands",
    action: "edit",
    id,
    redirect: false,
    onMutationSuccess: () => {
      list("device_models");
    },
  });

  return (
    <EntityFormPage
      title={translate("brands.titles.brandEdit", {
        name: query?.data?.data.name,
      })}
      description={translate("brands.edit.description")}
      resource="device_models"
      formProps={formProps}
      saveButtonProps={saveButtonProps}
      loading={formLoading}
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
