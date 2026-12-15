import { useTable, ShowButton, DateField } from "@refinedev/antd";
import { Table, Tag, Space, Input, Form, Button } from "antd";
import { SearchOutlined, UserOutlined } from "@ant-design/icons";
import { IStockEntry } from "../../interface";

type StockEntryRow = IStockEntry;
import { HttpError, useTranslate } from "@refinedev/core";
import { getTypeTag } from "../../lib/utils";
import { ListPage, ResponsiveTable } from "../../components/ui";

export const StockEntriesList = () => {
  const translate = useTranslate();
  const {
    tableProps,
    searchFormProps,
    tableQuery: { isLoading },
  } = useTable<IStockEntry, HttpError, { q: string }>({
    syncWithLocation: true,
    meta: {
      // 关联查询操作人姓名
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
    onSearch: (params) => {
      const { q } = params;

      return [
        {
          field: "reference_number",
          operator: "contains",
          value: q,
        },
      ];
    },
  });


  return (
    <ListPage title={translate("stock_entries.titles.list")} resource="stock_entries" loading={isLoading}>
      {/* 简单的搜索栏 */}
      <Form {...searchFormProps} layout="inline" style={{ marginBottom: 20 }}>
        <Form.Item name="q">
          <Input
            placeholder={translate("filters.stock_entries.placeholder")}
            prefix={<SearchOutlined />}
            style={{ width: 300 }}
          />
        </Form.Item>
        <Form.Item>
          <Button
            type="primary"
            icon={<SearchOutlined />}
            onClick={searchFormProps.form?.submit}
          >
            {translate("filters.stock_entries.submitButton")}
          </Button>
        </Form.Item>
      </Form>

      <ResponsiveTable {...tableProps} rowKey="id">
        <Table.Column
          dataIndex="reference_number"
          title={translate("stock_entries.fields.reference_number")}
          render={(val) => <b>{val || "---"}</b>}
        />

        <Table.Column
          dataIndex="type"
          title={translate("stock_entries.fields.type")}
          render={(val, record: StockEntryRow) => {
            // 手工调整：区分入库（盘盈）与出库（盘亏/报废），不再统一显示“库存盘盈”
            if (record.source_kind === "manual_adjust_out") {
              return <Tag color="red">{translate("stock_entries.options.adjust_out")}</Tag>;
            }
            if (record.source_kind === "manual_return") {
              return <Tag color="green">{translate("stock_entries.options.adjust_in")}</Tag>;
            }
            const tag = getTypeTag(val);
            return <Tag color={tag.color}>{translate(tag.label)}</Tag>;
          }}
        />

        <Table.Column
          dataIndex="reason_code"
          title={translate("stock_entries.fields.reason_code")}
          width={130}
          responsive={["md"]}
          render={(val: string | null) =>
            val ? (
              <Tag>{translate(`stock_entries.reason.${val}`)}</Tag>
            ) : (
              <span>—</span>
            )
          }
        />

        <Table.Column
          dataIndex="note"
          title={translate("stock_entries.fields.reason")}
          responsive={["lg"]}
          render={(val: string | null) =>
            val ? <span>{val}</span> : <span>—</span>
          }
        />

        <Table.Column
          title={translate("stock_entries.fields.operator")}
          render={(_, record: IStockEntry) => (
            <Space>
              <UserOutlined />
              <Space direction="vertical">
                {record.profiles?.full_name} {record.profiles?.email}
              </Space>
            </Space>
          )}
        />

        <Table.Column
          dataIndex="created_at"
          title={translate("stock_entries.fields.created_at")}
          render={(value) => (
            <DateField value={value} format="YYYY-MM-DD HH:mm" />
          )}
        />

        <Table.Column
          title={translate("table.actions")}
          align="center"
          width={110}
          render={(_, record: IStockEntry) => (
            // ⚠️ 严禁删除，只提供查看功能
            <ShowButton hideText size="small" recordItemId={record.id} />
          )}
        />
      </ResponsiveTable>
    </ListPage>
  );
};
