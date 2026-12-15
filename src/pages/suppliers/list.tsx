import { BaseRecord, useTranslate } from "@refinedev/core";
import {
  useTable,
  EditButton,
  UrlField,
  DateField,
  DeleteButton,
  TagField,
} from "@refinedev/antd";
import { Table } from "antd";
import { ListPage, ResponsiveTable, RowActions } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

export const SupplierList = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  const {
    tableProps,
    setCurrentPage,
    pageCount,
    tableQuery: { isLoading },
  } = useTable({
    syncWithLocation: true,
  });


  return (
    <ListPage title={translate("suppliers.titles.list")} resource="suppliers" loading={isLoading}>
      <ResponsiveTable {...tableProps} rowKey="id">
        <Table.Column
          dataIndex="name"
          title={translate("suppliers.fields.name")}
        />
        <Table.Column
          dataIndex={["website"]}
          title={translate("suppliers.fields.website")}
          render={(value: string) => <UrlField value={value} />}
        />
        <Table.Column
          dataIndex="description"
          title={translate("suppliers.fields.description")}
          render={(value: string) =>
            value && value.split(",").map((tag) => <TagField value={tag} />)
          }
        />
        <Table.Column
          dataIndex={["created_at"]}
          title={translate("suppliers.fields.created_at")}
          render={(value: string) => <DateField value={value} />}
        />
        <Table.Column
          title={translate("table.actions")}
          align="center"
          width={110}
          dataIndex="actions"
          render={(_, record: BaseRecord) => (
            <RowActions>
              <EditButton hideText size="small" recordItemId={record.id} />
              <DeleteButton
{...notify.delete("suppliers")} 
                  hideText
                size="small"
                recordItemId={record.id}
                onSuccess={() => {
                  if (tableProps.dataSource?.length! <= 1) {
                    setCurrentPage(pageCount - 1);
                  }
                }}
              />
            </RowActions>
          )}
        />
      </ResponsiveTable>
    </ListPage>
  );
};
