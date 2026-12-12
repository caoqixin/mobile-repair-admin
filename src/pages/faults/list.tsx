import { BaseRecord, useCan, useExport, useTranslate } from "@refinedev/core";
import {
  useTable,
  EditButton,
  DateField,
  DeleteButton,
  ExportButton,
} from "@refinedev/antd";
import { Table, Space } from "antd";
import { IFault } from "../../interface";
import { ListPage, ResponsiveTable } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

export const FaultList = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();

  const { data: canEdit } = useCan({
    resource: "faults",
    action: "edit",
  });
  const { data: canDelete } = useCan({
    resource: "faults",
    action: "delete",
  });

  const { triggerExport, isLoading: exportLoading } = useExport<IFault>();

  const {
    tableProps,
    setCurrentPage,
    pageCount,
    tableQuery: { isLoading },
  } = useTable<IFault>({
    syncWithLocation: true,
  });


  return (
    <ListPage
      title={translate("faults.titles.list")}
      resource="faults"
      loading={isLoading}
      extra={
        <ExportButton
          onClick={triggerExport}
          loading={exportLoading}
          children={translate("buttons.export")}
        />
      }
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
        <Table.Column dataIndex="id" title={translate("faults.fields.id")} />
        <Table.Column
          dataIndex="name"
          title={translate("faults.fields.name")}
        />
        <Table.Column
          dataIndex="description"
          title={translate("faults.fields.description")}
        />
        <Table.Column
          dataIndex={["created_at"]}
          title={translate("faults.fields.created_at")}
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
{...notify.delete("faults")} 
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
