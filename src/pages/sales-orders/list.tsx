import { useTable, ShowButton, DateField } from "@refinedev/antd";
import { Table, Tag, Typography } from "antd";
import { PAYMENT_MAP, PAYMENT_OPTIONS } from "../../constants";
import { PaymentMethod } from "../../interface";
import { useTranslate } from "@refinedev/core";
import { formatCurrency } from "../../lib/utils";
import type { ISalesOrder } from "../../interface";
import { ListPage, ResponsiveTable } from "../../components/ui";

const { Text } = Typography;

export const SalesOrderList = () => {
  const translate = useTranslate();
  const {
    tableProps,
    tableQuery: { isLoading },
  } = useTable({
    syncWithLocation: true,
    meta: {
      // 关联查询：客户信息、销售员信息
      select: "*, profiles(full_name,email)",
    },
    sorters: {
      initial: [
        {
          field: "created_at",
          order: "desc",
        },
      ],
    },
  });

  // 支付方式颜色映射
  const getPaymentTag = (method: PaymentMethod) => {
    const conf = PAYMENT_MAP[method] || { color: "default", icon: "" };
    return (
      <Tag color={conf.color}>
        {conf.icon} {""}
        {translate(
          PAYMENT_OPTIONS.find((o) => o.value === method)?.label as string,
        )}
      </Tag>
    );
  };

  return (
    <ListPage title={translate("sales_orders.titles.list")} resource="sales_orders" loading={isLoading}>
      <ResponsiveTable {...tableProps} rowKey="id">
        <Table.Column
          dataIndex="readable_id"
          title={translate("sales_orders.fields.readable_id")}
          render={(val) => <b>{val || "---"}</b>}
        />

        <Table.Column
          dataIndex="total_amount"
          title={translate("sales_orders.fields.total_amount")}
          render={(val) => (
            <Text strong style={{ color: "var(--ant-color-success)" }}>
              {formatCurrency(val)}
            </Text>
          )}
        />

        <Table.Column
          dataIndex="payment_method"
          title={translate("sales_orders.fields.payment_method")}
          render={(val) => getPaymentTag(val)}
        />

        <Table.Column
          title={translate("sales_orders.fields.profile")}
          render={(_, record: ISalesOrder) =>
            record.profiles?.full_name ?? record.profiles?.email
          }
        />

        <Table.Column
          dataIndex="created_at"
          title={translate("sales_orders.fields.created_at")}
          render={(val) => <DateField value={val} format="MM/DD/YYYY HH:mm" />}
        />

        <Table.Column
          title={translate("table.actions")}
          align="center"
          width={110}
          render={(_, record: ISalesOrder) => (
            <ShowButton hideText size="small" recordItemId={record.id} />
          )}
        />
      </ResponsiveTable>
    </ListPage>
  );
};
