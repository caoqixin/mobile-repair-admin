import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
  useTable,
  EditButton,
  DateField,
  DeleteButton,
} from "@refinedev/antd";
import { Button, Form, Input, Table, Tabs, Typography } from "antd";
import {
  HttpError,
  useCan,
  useList,
  useTranslate,
} from "@refinedev/core";
import { PlusOutlined, SearchOutlined } from "@ant-design/icons";
import type { CategoryType, ICategory } from "../../interface";
import { CATEGORY_TYPE_MAP } from "../../constants";
import { ListPage, ResponsiveTable, RowActions, StatusTag } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

/**
 * 产品分类。
 *
 * 8.x 重构：分类天然分为两套互不混用的字典——
 *   - 维修配件（`component`）：维修零件库/配件档案用它归类；
 *   - 前台配件（`item`）：零售商品库用它归类。
 * 之前两套混在同一张表里，看不出区别。现在用 Tab 分开，并各自显示数量；
 * 新建时自动带上当前 Tab 的类型。
 */
export const CategoryList = () => {
  const translate = useTranslate();
  const notify = useMutationNotify();
  const navigate = useNavigate();

  const [activeType, setActiveType] = useState<CategoryType>("component");

  const { data: canEdit } = useCan({ resource: "categories", action: "edit" });
  const { data: canDelete } = useCan({ resource: "categories", action: "delete" });

  // 数量统计：分类表很小，一次取回 id/type 计数即可
  const { query: countsQuery } = useList<ICategory>({
    resource: "categories",
    pagination: { mode: "off" },
    meta: { select: "id, type" },
  });

  const counts = useMemo(() => {
    const rows = countsQuery?.data?.data ?? [];
    return {
      component: rows.filter((row) => row.type === "component").length,
      item: rows.filter((row) => row.type === "item").length,
    };
  }, [countsQuery?.data]);

  const {
    tableProps,
    searchFormProps,
    setCurrentPage,
    pageCount,
    tableQuery: { isLoading, refetch },
  } = useTable<ICategory, HttpError, { name: string }>({
    syncWithLocation: false,
    filters: {
      permanent: [{ field: "type", operator: "eq", value: activeType }],
    },
    sorters: { initial: [{ field: "name", order: "asc" }] },
    onSearch: (values) => [
      { field: "name", operator: "contains", value: values.name },
    ],
  });

  const switchType = (next: string) => {
    setActiveType(next as CategoryType);
    setCurrentPage(1);
    searchFormProps.form?.setFieldValue("name", undefined);
  };

  const createHref = `/settings/categories/create?type=${activeType}`;

  return (
    <ListPage
      title={translate("categories.titles.list")}
      description={translate("categories.list.description")}
      resource={undefined}
      loading={isLoading}
      extra={
        canEdit?.can ? (
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => navigate(createHref)}
            data-testid="category-create"
          >
            {translate("categories.titles.create")}
          </Button>
        ) : null
      }
    >
      <div style={{ padding: "0 16px" }}>
        <Tabs
          activeKey={activeType}
          onChange={switchType}
          items={[
            {
              key: "component",
              label: translate("categories.tabs.component", { count: counts.component }),
            },
            {
              key: "item",
              label: translate("categories.tabs.item", { count: counts.item }),
            },
          ]}
        />
      </div>

      <div style={{ padding: "0 16px 8px" }}>
        <Form {...searchFormProps} layout="inline">
          <Form.Item name="name" style={{ marginBottom: 8 }}>
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder={translate("categories.search.placeholder")}
              style={{ width: 260 }}
              onPressEnter={searchFormProps.form?.submit}
              onClear={searchFormProps.form?.submit}
            />
          </Form.Item>
          <Form.Item style={{ marginBottom: 8 }}>
            <Button type="primary" onClick={searchFormProps.form?.submit}>
              {translate("buttons.filter")}
            </Button>
          </Form.Item>
        </Form>
      </div>

      <ResponsiveTable
        {...tableProps}
        rowKey="id"
        pagination={{
          ...tableProps.pagination,
          position: ["bottomRight"],
          size: "small",
        }}
      >
        <Table.Column
          dataIndex="name"
          title={translate("categories.fields.name")}
          render={(value: string) => <Typography.Text strong>{value}</Typography.Text>}
        />
        <Table.Column
          dataIndex="type"
          title={translate("categories.fields.type")}
          width={160}
          render={(value: CategoryType) => (
            <StatusTag
              label={translate(CATEGORY_TYPE_MAP[value])}
              tone={value === "component" ? "info" : "warning"}
              compact
            />
          )}
        />
        <Table.Column
          dataIndex="created_at"
          title={translate("categories.fields.created_at")}
          width={180}
          responsive={["md"]}
          render={(value: string) => <DateField value={value} />}
        />
        <Table.Column
          title={translate("table.actions")}
          align="center"
          dataIndex="actions"
          width={130}
          render={(_, record: ICategory) => (
            <RowActions>
              {canEdit?.can && (
                <EditButton
                  hideText
                  size="small"
                  resource="categories"
                  recordItemId={record.id}
                />
              )}
              {canDelete?.can && (
                <DeleteButton
                  {...notify.delete("categories")}
                  hideText
                  size="small"
                  resource="categories"
                  recordItemId={record.id}
                  onSuccess={() => {
                    if ((tableProps.dataSource?.length ?? 0) <= 1) {
                      setCurrentPage(Math.max(1, pageCount - 1));
                    }
                    void refetch?.();
                    void countsQuery?.refetch?.();
                  }}
                />
              )}
            </RowActions>
          )}
        />
      </ResponsiveTable>
    </ListPage>
  );
};
