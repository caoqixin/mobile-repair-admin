import { useForm } from "@refinedev/antd";
import { useTranslate } from "@refinedev/core";
import { Col, Form, Input, Row, Segmented, Typography } from "antd";
import { useSearchParams } from "react-router";
import { CATEGORY_OPTIONS } from "../../constants";
import { useTranslatedOptions } from "../../hooks/useTranslatedOptions";
import { EntityFormPage } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";
import { useSaveNavigation } from "../../hooks/useSaveNavigation";
import type { CategoryType } from "../../interface";

/**
 * 新增产品分类。
 *
 * 类型只有两种用途（维修配件 / 前台商品），用分段控件而不是下拉：
 * 从分类列表的某个 Tab 进来时自动带上该类型。
 */
export const CategoryCreate = () => {
  const translate = useTranslate();
  const notify = useMutationNotify();
  const navigateAfterSave = useSaveNavigation();
  const [params] = useSearchParams();
  const initialType: CategoryType =
    params.get("type") === "item" ? "item" : "component";

  const { formProps, saveButtonProps } = useForm({
    ...notify.form("categories"),
    redirect: false,
    onMutationSuccess: (data) => {
      const type = (data?.data as { type?: string } | undefined)?.type;
      navigateAfterSave(`/settings/categories?type=${type ?? initialType}`);
    },
  });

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
            <Input size="large" autoFocus />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item
            label={translate("categories.fields.type")}
            name={["type"]}
            rules={[{ required: true }]}
            initialValue={initialType}
            extra={
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {translate("categories.create.typeHint")}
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
