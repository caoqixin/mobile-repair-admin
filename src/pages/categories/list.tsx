import { BaseRecord, useCan, useTranslate } from "@refinedev/core";
import {
  useTable,
  EditButton,
  DateField,
  DeleteButton,
  TagField,
} from "@refinedev/antd";
import { Table, Space } from "antd";
import { CategoryType, ICategory } from "../../interface";
import { CATEGORY_TYPE_MAP } from "../../constants";
import { ListPage, ResponsiveTable } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

export const CategoryList = () => {
  const notify = useMutationNotify();
  const { data: canEdit } = useCan({
    resource: "categories",
    action: "edit",
  });
  const { data: canDelete } = useCan({
    resource: "categories",
    action: "delete",
  });
  const translate = useTranslate();
  const {
    tableProps,
    setCurrentPage,
    pageCount,
    tableQuery: { isLoading },
  } = useTable<ICategory>({
    syncWithLocation: true,
  });


  return (
    <ListPage
      title={translate("categories.titles.list")}
      resource="categories"
      loading={isLoading}
    >
      <ResponsiveTable
        {...tableProps}
        pagination={{
          ...tableProps.pagination,
          position: ["bottomRight"],
          size: "small",
        }}
        rowKey="id"
      >
        <Table.Column
          dataIndex="name"
          title={translate("categories.fields.name")}
        />
        <Table.Column
          dataIndex="type"
          title={translate("categories.fields.type")}
          render={(value: CategoryType) => (
            <TagField
              value={translate(CATEGORY_TYPE_MAP[value])}
              color={value === "component" ? "blue" : "yellow"}
            />
          )}
        />
        <Table.Column
          dataIndex={["created_at"]}
          title={translate("categories.fields.created_at")}
          render={(value: string) => <DateField value={value} />}
        />
        <Table.Column
          title={translate("table.actions")}
          dataIndex="actions"
          render={(_, record: BaseRecord) => (
            <Space>
              {canEdit?.can && (
                <EditButton hideText size="small" recordItemId={record.id} />
              )}
              {canDelete?.can && (
                <DeleteButton
{...notify.delete("categories")} 
                    hideText
                  size="small"
                  recordItemId={record.id}
                  onSuccess={() => {
                    if (tableProps.dataSource?.length! <= 1) {
                      setCurrentPage(pageCount - 1);
                    }
                  }}
                />
              )}
            </Space>
          )}
        />
      </ResponsiveTable>
    </ListPage>
  );
};
