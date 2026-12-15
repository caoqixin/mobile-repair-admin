import { BaseRecord, useTranslate } from "@refinedev/core";
import {
  useTable,
  EditButton,
  EmailField,
  DateField,
  TextField,
} from "@refinedev/antd";
import { Table } from "antd";
import { IProfile, UserRole } from "../../interface";
import { USER_ROLE_MAP } from "../../constants";
import { ListPage, ResponsiveTable, RowActions } from "../../components/ui";

export const ProfileList = () => {
  const translate = useTranslate();
  const {
    tableProps,
    tableQuery: { isLoading },
  } = useTable<IProfile>({
    syncWithLocation: true,
  });

  return (
    <ListPage
      title={translate("profiles.list.title")}
      resource="profiles"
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
          dataIndex={["email"]}
          title={translate("profiles.fields.email")}
          render={(value) => <EmailField value={value} />}
        />
        <Table.Column
          dataIndex="full_name"
          title={translate("profiles.fields.full_name")}
        />
        <Table.Column
          dataIndex="role"
          title={translate("profiles.fields.role")}
          render={(value: UserRole) => (
            <TextField value={translate(USER_ROLE_MAP[value])} />
          )}
        />
        <Table.Column
          dataIndex={["created_at"]}
          title={translate("profiles.fields.created_at")}
          render={(value: string) => <DateField value={value} />}
        />

        <Table.Column
          title={translate("table.actions")}
          align="center"
          width={100}
          dataIndex="actions"
          render={(_, record: BaseRecord) => (
            <RowActions>
              <EditButton hideText size="small" recordItemId={record.id} />
            </RowActions>
          )}
        />
      </ResponsiveTable>
    </ListPage>
  );
};
