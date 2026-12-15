import { useTable, ShowButton, DateField } from "@refinedev/antd";
import {
  Table,
  Tag,
  Space,
  Typography,
  Progress,
  Tooltip,
  Form,
  Input,
  Button,
} from "antd";
import {
  UserOutlined,
  HistoryOutlined,
  SearchOutlined,
  ToolOutlined,
} from "@ant-design/icons";

import { CreateReturnButton, VoidWarrantyButton } from "../../components/buttons";
import { useTranslate } from "@refinedev/core";
import {
  WARRANTY_STATUS_META,
  effectiveWarrantyStatus,
  warrantyProgress,
} from "../../lib/warranty";
import type { IWarranty } from "../../interface";
import { ListPage, ResponsiveTable, RowActions, StatusTag } from "../../components/ui";
import { warrantyStatusTone } from "../../components/ui/status-tone";

const { Text } = Typography;

type WarrantyRow = {
  status?: string | null;
  end_date?: string | null;
};

export const WarrantyList = () => {
  const translate = useTranslate();
  const {
    tableProps,
    searchFormProps,
    tableQuery: { isLoading },
  } = useTable({
    syncWithLocation: true,
    meta: {
      // 关联查询：维修单号、客户姓名
      select:
        "*, repair_orders!warranties_repair_order_id_fkey(readable_id, model_id, imei_sn, problem_description), customers!inner(full_name, phone)",
    },
    sorters: {
      initial: [
        {
          field: "created_at",
          order: "desc",
        },
      ],
    },
    onSearch: (params: { q?: string }) => {
      const { q } = params;

      return [
        {
          field: "customers.phone",
          operator: "contains",
          value: q,
        },
      ];
    },
  });

  // 状态颜色映射：统一走 lib/warranty（与服务端 app_warranty_effective_status 同口径）
  const getStatusTag = (record: WarrantyRow) => {
    const state = effectiveWarrantyStatus(record);
    const conf = WARRANTY_STATUS_META[state] ?? {
      labelKey: "warranty.status.active",
    };
    return (
      <StatusTag
        label={translate(conf.labelKey)}
        tone={warrantyStatusTone[state] ?? "neutral"}
      />
    );
  };

  return (
    <ListPage title={translate("warranty.titles.list")} resource="warranties" loading={isLoading}>
      {/* 搜索栏 */}
      <Form {...searchFormProps} layout="inline" style={{ marginBottom: 20 }}>
        <Form.Item name="q">
          <Input
            placeholder={translate("filters.warranty.placeholder")}
            prefix={<SearchOutlined />}
            style={{ width: 300 }}
            allowClear
            onClear={searchFormProps.form?.submit}
          />
        </Form.Item>
        <Form.Item>
          <Button
            type="primary"
            onClick={searchFormProps.form?.submit}
            icon={<SearchOutlined />}
          >
            {translate("filters.warranty.submitButton")}
          </Button>
        </Form.Item>
      </Form>
      <ResponsiveTable {...tableProps} rowKey="id">
        <Table.Column
          dataIndex="readable_id"
          title={translate("warranty.fields.readable_id")}
          render={(val) => <b>{val || "---"}</b>}
        />

        <Table.Column
          title={translate("warranty.fields.associate")}
          render={(_, record: IWarranty) => (
            <Tag icon={<ToolOutlined />}>
              {record.repair_orders?.readable_id || "---"}
            </Tag>
          )}
        />

        <Table.Column
          title={translate("warranty.fields.customer")}
          render={(_, record: IWarranty) => (
            <Space>
              <UserOutlined />
              <Space direction="vertical">
                {record.customers?.full_name}
                {record.customers?.phone}
              </Space>
            </Space>
          )}
        />

        <Table.Column
          dataIndex="status"
          title={translate("warranty.fields.status")}
          render={(_, record: IWarranty) => getStatusTag(record)}
        />

        <Table.Column
          title={translate("warranty.fields.duration")}
          width={200}
          render={(_, record: IWarranty) => {
            const percent = warrantyProgress(
              record.start_date,
              record.end_date,
            );
            const state = effectiveWarrantyStatus(record);
            const isExpired = state === "expired" || state === "voided";

            return (
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 12,
                  }}
                >
                  <DateField value={record.start_date} format="MM/DD" />
                  <Text type="secondary">→</Text>
                  <DateField value={record.end_date} format="MM/DD" />
                </div>
                <Tooltip
                  title={
                    isExpired
                      ? translate(
                          state === "voided"
                            ? "warranty.status.void"
                            : "warranty.status.expired",
                        )
                      : `${translate("warranty.text.until")} ${record.end_date}`
                  }
                >
                  <Progress
                    percent={percent}
                    showInfo={false}
                    size="small"
                    status={isExpired ? "exception" : "active"}
                    strokeColor={
                      state === "voided"
                        ? "#ffccc7"
                        : isExpired
                          ? "var(--ant-color-text-quaternary)"
                          : "var(--ant-color-success)"
                    }
                  />
                </Tooltip>
              </div>
            );
          }}
        />

        <Table.Column
          title={translate("warranty.fields.claim")}
          dataIndex="claim_count"
          align="center"
          render={(val, record) =>
            val > 0 ? (
              <Space direction="vertical">
                <Tag color="orange" icon={<HistoryOutlined />}>
                  {val} {translate("warranty.text.count")}
                </Tag>
                <DateField value={record.last_claim_date} format="DD/MM/YYYY" />
              </Space>
            ) : (
              <Text type="secondary">-</Text>
            )
          }
        />

        <Table.Column
          title={translate("table.actions")}
          align="center"
          width={250}
          render={(_, record: IWarranty) => (
            <RowActions>
              <ShowButton hideText size="small" recordItemId={record.id} />
              <CreateReturnButton record={record} />
              <VoidWarrantyButton record={record} />
            </RowActions>
          )}
        />
      </ResponsiveTable>
    </ListPage>
  );
};
