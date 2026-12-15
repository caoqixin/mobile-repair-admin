import {
  useTable,
  EditButton,
  DeleteButton,
  ShowButton,
} from "@refinedev/antd";
import { Button, Form, Input, Space, Table, Typography } from "antd";
import { HttpError, useCan, useTranslate } from "@refinedev/core";
import { PhoneOutlined, SearchOutlined, RightOutlined } from "@ant-design/icons";
import type { IBrand } from "../../interface";
import { ListPage, ResponsiveTable, RowActions } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

/** 品牌行（含机型数量）。 */
type BrandRow = IBrand & { models?: Array<{ count: number }> };

/**
 * 手机品牌列表。
 *
 * 结构：品牌是机型的基础数据（`models.brand_id`）。
 * 列表展示「品牌 → 机型数」，点「机型管理」进入该品牌的机型增删改。
 * 新建品牌由 ListPage 依据 `device_models` 的 create 路由自动渲染。
 */
export const DeviceModelList = () => {
  const translate = useTranslate();
  const notify = useMutationNotify();

  const { data: canEdit } = useCan({ resource: "device_models", action: "edit" });
  const { data: canDelete } = useCan({
    resource: "device_models",
    action: "delete",
  });

  const {
    tableProps,
    searchFormProps,
    tableQuery: { isLoading },
  } = useTable<BrandRow, HttpError, { name: string }>({
    syncWithLocation: true,
    resource: "brands",
    meta: { select: "id, name, models(count)" },
    sorters: { initial: [{ field: "name", order: "asc" }] },
    onSearch: (values) => [
      { field: "name", operator: "contains", value: values.name },
    ],
  });

  const modelCount = (record: BrandRow): number =>
    Number(record.models?.[0]?.count ?? 0);

  return (
    <ListPage
      resource="device_models"
      title={translate("brands.titles.brandList")}
      description={translate("brands.list.description")}
      loading={isLoading}
    >
      <div style={{ padding: "12px 16px 0" }}>
        <Form {...searchFormProps} layout="inline">
          <Form.Item name="name" style={{ marginBottom: 12 }}>
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder={translate("filters.brands.placeholder")}
              style={{ width: 280 }}
              onPressEnter={searchFormProps.form?.submit}
              onClear={searchFormProps.form?.submit}
            />
          </Form.Item>
          <Form.Item style={{ marginBottom: 12 }}>
            <Button type="primary" onClick={searchFormProps.form?.submit}>
              {translate("buttons.search")}
            </Button>
          </Form.Item>
        </Form>
      </div>

      <ResponsiveTable
        {...tableProps}
        rowKey="id"
        pagination={{ ...tableProps.pagination, position: ["bottomRight"], size: "small" }}
      >
        <Table.Column
          dataIndex="name"
          title={translate("brands.fields.name")}
          render={(value: string, record: BrandRow) => (
            <Space size={8}>
              <PhoneOutlined />
              <Typography.Text strong>{value}</Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {translate("brands.list.modelCount", { count: modelCount(record) })}
              </Typography.Text>
            </Space>
          )}
        />
        <Table.Column
          dataIndex="models"
          title={translate("brands.list.modelsColumn")}
          width={140}
          render={(value: Array<{ count: number }> | undefined) => (
            <Typography.Text className="numeric">
              {value?.[0]?.count ?? 0}
            </Typography.Text>
          )}
          responsive={["md"]}
        />
        <Table.Column
          title={translate("table.actions")}
          align="center"
          dataIndex="actions"
          width={240}
          render={(_, record: BrandRow) => (
            <RowActions>
              {canEdit?.can && (
                <ShowButton
                  hideText={false}
                  size="small"
                  resource="device_models"
                  recordItemId={record.id}
                >
                  {translate("brands.list.manageModels")}
                  <RightOutlined />
                </ShowButton>
              )}
              {canEdit?.can && (
                <EditButton
                  hideText
                  size="small"
                  resource="device_models"
                  recordItemId={record.id}
                />
              )}
              {canDelete?.can && (
                <DeleteButton
                  {...notify.delete("brands")}
                  hideText
                  size="small"
                  resource="brands"
                  recordItemId={record.id}
                />
              )}
            </RowActions>
          )}
        />
      </ResponsiveTable>
    </ListPage>
  );
};
