import {
  DateField,
  EditButton,
  ShowButton,
  TagField,
  useTable,
} from "@refinedev/antd";
import { Table } from "antd";
import { formatCurrency, getStatusColor } from "../../lib/utils";
import { useTranslate } from "@refinedev/core";
import { PURCHASE_STATUS_OPTIONS } from "../../constants";
import type { IPurchaseOrder } from "../../interface";
import { useTranslatedOptions } from "../../hooks/useTranslatedOptions";
import { ListPage, ResponsiveTable, RowActions } from "../../components/ui";

export const PurchaseOrderList = () => {
  const translate = useTranslate();
  const {
    tableProps,
    tableQuery: { isLoading },
  } = useTable({
    syncWithLocation: true,
    meta: {
      // P0 增加了 received_by → profiles，嵌入必须指定外键（否则 300 空列表）
      select:
        "*, suppliers(id, name), creator:profiles!purchase_orders_created_by_fkey(full_name)",
    },
    sorters: {
      permanent: [
        {
          field: "readable_id",
          order: "desc",
        },
      ],
    },
  });

  const statusOptions = useTranslatedOptions(
    PURCHASE_STATUS_OPTIONS,
    translate,
  );


  return (
    <ListPage title={translate("purchase_orders.titles.list")} resource="purchase_orders" loading={isLoading}>
      <ResponsiveTable {...tableProps} rowKey="id">
        <Table.Column
          dataIndex="readable_id"
          title={translate("purchase_orders.fields.readable_id")}
          render={(value) => <b>#{value}</b>}
        />
        <Table.Column
          dataIndex={["suppliers", "name"]}
          title={translate("purchase_orders.fields.supplier")}
        />
        <Table.Column
          dataIndex="status"
          title={translate("purchase_orders.fields.status")}
          render={(value) => (
            <TagField
              color={getStatusColor(value)}
              value={statusOptions.find((o) => o.value === value)?.label}
            />
          )}
        />
        <Table.Column
          dataIndex="total_estimated_cost"
          title={translate("purchase_orders.fields.total_estimated_cost")}
          render={(value) => formatCurrency(value)}
        />
        <Table.Column
          dataIndex="expected_arrival_date"
          title={translate("purchase_orders.fields.expected_arrival_date")}
          render={(value) => <DateField value={value} format="YYYY-MM-DD" />}
        />
        <Table.Column
          title={translate("table.actions")}
          align="center"
          width={130}
          render={(_, record: IPurchaseOrder) => (
            <RowActions>
              {record.status !== "received" &&
                record.status !== "cancelled" && (
                  <EditButton hideText size="small" recordItemId={record.id} />
                )}

              <ShowButton hideText size="small" recordItemId={record.id} />
            </RowActions>
          )}
        />
      </ResponsiveTable>
    </ListPage>
  );
};
