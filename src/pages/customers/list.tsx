import { BaseRecord, useCan, useTranslate } from "@refinedev/core";
import {
  useTable,
  EditButton,
  ShowButton,
  DateField,
  DeleteButton,
} from "@refinedev/antd";
import { Table, Form, Input, Button } from "antd";
import { SearchOutlined } from "@ant-design/icons";
import { ListPage, ResponsiveTable, RowActions } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";
export const CustomerList = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  const { data: canDelete } = useCan({
    resource: "customers",
    action: "delete",
  });
  const {
    tableProps,
    setCurrentPage,
    pageCount,
    searchFormProps,
    tableQuery: { isLoading },
  } = useTable({
    syncWithLocation: true,
    onSearch: (params: { q?: string }) => {
      const { q } = params;

      return [
        {
          operator: "or",
          value: [
            { field: "full_name", operator: "contains", value: q },
            { field: "phone", operator: "contains", value: q },
          ],
        },
      ];
    },
  });


  return (
    <ListPage title={translate("customers.titles.list")} resource="customers" loading={isLoading}>
      {/* 搜索栏 */}
      <Form {...searchFormProps} layout="inline" style={{ marginBottom: 20 }}>
        <Form.Item name="q">
          <Input
            placeholder={translate("filters.customers.placeholder")}
            prefix={<SearchOutlined />}
            style={{ width: 300 }}
            allowClear
            onClear={searchFormProps.form?.submit}
          />
        </Form.Item>
        <Form.Item>
          <Button type="primary" onClick={searchFormProps.form?.submit}>
            {translate("filters.customers.submitButton")}
          </Button>
        </Form.Item>
      </Form>

      <ResponsiveTable {...tableProps} rowKey="id">
        <Table.Column
          dataIndex="full_name"
          title={translate("customers.fields.full_name")}
        />
        <Table.Column
          dataIndex="phone"
          title={translate("customers.fields.phone")}
        />
        <Table.Column
          dataIndex="notes"
          title={translate("customers.fields.notes")}
        />
        <Table.Column
          dataIndex={["created_at"]}
          title={translate("customers.fields.created_at")}
          render={(value: string) => <DateField value={value} />}
        />
        <Table.Column
          title={translate("table.actions")}
          align="center"
          width={130}
          dataIndex="actions"
          render={(_, record: BaseRecord) => (
            <RowActions>
              <ShowButton hideText size="small" recordItemId={record.id} />
              <EditButton hideText size="small" recordItemId={record.id} />
              {canDelete?.can && (
                <DeleteButton
{...notify.delete("customers")} 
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
            </RowActions>
          )}
        />
      </ResponsiveTable>
    </ListPage>
  );
};
