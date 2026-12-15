import { useMemo, useState } from "react";
import { useList, useNavigation, useTranslate, type HttpError } from "@refinedev/core";
import { CreateButton, EditButton, ShowButton, useTable } from "@refinedev/antd";
import {
  Button,
  Col,
  Form,
  Input,
  Row,
  Space,
  Tooltip,
  Typography,
  theme,
} from "antd";
import {
  CheckCircleOutlined,
  InboxOutlined,
  ReloadOutlined,
  SearchOutlined,
  SyncOutlined,
  ToolOutlined,
} from "@ant-design/icons";
import type { IRepairOrder, IStatusStats } from "../../interface";
import { MoneyText, PageShell, RowActions, SectionCard, StatCard, StatusTag } from "../../components/ui";
import { repairStatusTone } from "../../components/ui/status-tone";
import {
  CancelRepairButton,
  DeliverRepairButton,
  VoidRepairButton,
} from "../../components/buttons";
import { REPAIR_STATUS_OPTIONS } from "../../constants";
import { useTranslatedOptions } from "../../hooks/useTranslatedOptions";
import { toStatusCounts } from "../../lib/dashboard";
import { isRepairEditable } from "../../lib/repair-status";
import { ResponsiveTable, Toolbar } from "../../components/ui";

const { Text } = Typography;

type Tab = "active" | "history";

const ACTIVE_STATUSES = [
  "pending_check",
  "pending_quote",
  "approved",
  "repairing",
  "waiting_parts",
  "completed",
];

/**
 * 维修列表（第六阶段 6.3）。
 *
 * 柜台视角重排：
 * - 顶部四个可点指标（进行中 / 等待配件 / 待取件 / 已交付）直接跳到对应上下文；
 * - 列表保留“进行中 / 历史”两段（原业务分组不变）；
 * - 每行突出单号、设备、客户、状态与金额；低优先级列在窄屏隐藏，表格可横向滚动；
 * - 点击行进入详情（减少找“查看”按钮的时间），操作按钮仍可单独点击。
 * 数据与状态机口径不变：动作按钮的可用性来自 `lib/repair-status`。
 */
export const RepairOrderList = () => {
  const translate = useTranslate();
  const { token } = theme.useToken();
  const { show } = useNavigation();
  const [activeTab, setActiveTab] = useState<Tab>("active");

  const {
    tableProps,
    searchFormProps,
    tableQuery: { isLoading, isError, refetch },
  } = useTable<IRepairOrder, HttpError, { q?: string }>({
    syncWithLocation: true,
    meta: {
      // 搜索走 search_text 存储列（20260403 迁移维护，带 trigram 索引）；
      // 不再 select 计算函数 repair_orders_search_text（逐行 join，代价高）。
      select: "*, customers(full_name, phone), models(name)",
    },
    sorters: { initial: [{ field: "created_at", order: "desc" }] },
    filters: {
      permanent: [
        {
          field: "status",
          operator: "in",
          value: activeTab === "active" ? ACTIVE_STATUSES : ["delivered", "cancelled"],
        },
      ],
    },
    onSearch: (params) => [
      {
        field: "search_text",
        operator: "contains",
        value: params.q,
      },
    ],
  });

  const statusOptions = useTranslatedOptions(REPAIR_STATUS_OPTIONS, translate);
  const statusLabel = useMemo(
    () => new Map(statusOptions.map((option) => [option.value, option.label])),
    [statusOptions],
  );

  const statusQuery = useList<IStatusStats>({
    resource: "dashboard_status_stats",
    pagination: { mode: "off" },
  });
  const counts = useMemo(
    () => toStatusCounts(statusQuery.query.data?.data),
    [statusQuery.query.data],
  );
  const sumOf = (statuses: string[]) =>
    statuses.reduce((total, status) => total + (counts[status] ?? 0), 0);

  const switchTab = (tab: Tab) => {
    searchFormProps.form?.setFieldValue("q", undefined);
    searchFormProps.form?.submit();
    setActiveTab(tab);
  };

  return (
    <PageShell
      title={translate("repair_orders.titles.list")}
      description={translate("repair_orders.list.description")}
      tabs={
        <Space size={4}>
          {(
            [
              { key: "active", label: translate("repair_orders.tabs.active") },
              { key: "history", label: translate("repair_orders.tabs.history") },
            ] as Array<{ key: Tab; label: string }>
          ).map((tab) => (
            <Button
              key={tab.key}
              type="text"
              data-testid={`repair-tab-${tab.key}`}
              onClick={() => switchTab(tab.key)}
              style={{
                borderRadius: 0,
                paddingInline: 4,
                marginInlineEnd: 16,
                color:
                  activeTab === tab.key ? token.colorPrimary : token.colorTextSecondary,
                fontWeight: activeTab === tab.key ? 600 : 400,
                borderBottom:
                  activeTab === tab.key
                    ? `2px solid ${token.colorPrimary}`
                    : "2px solid transparent",
              }}
            >
              {tab.label}
            </Button>
          ))}
        </Space>
      }
      extra={
        <>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => refetch?.()}
            aria-label={translate("buttons.refresh")}
          />
          <CreateButton data-testid="repair-create" />
        </>
      }
    >
      <Row gutter={[12, 12]}>
        <Col xs={12} lg={6}>
          <StatCard
            title={translate("repair_orders.list.kpi.active")}
            value={sumOf([
              "pending_check",
              "pending_quote",
              "approved",
              "repairing",
            ])}
            unit={translate("dashboard.count")}
            icon={<SyncOutlined />}
            tone="primary"
            hint={translate("repair_orders.list.kpi.active_hint")}
          />
        </Col>
        <Col xs={12} lg={6}>
          <StatCard
            title={translate("repair_orders.list.kpi.waiting_parts")}
            value={counts.waiting_parts ?? 0}
            unit={translate("dashboard.count")}
            icon={<InboxOutlined />}
            tone="warning"
            hint={translate("repair_orders.list.kpi.waiting_parts_hint")}
          />
        </Col>
        <Col xs={12} lg={6}>
          <StatCard
            title={translate("repair_orders.list.kpi.to_pickup")}
            value={counts.completed ?? 0}
            unit={translate("dashboard.count")}
            icon={<ToolOutlined />}
            tone={counts.completed ? "warning" : "default"}
            hint={translate("repair_orders.list.kpi.to_pickup_hint")}
          />
        </Col>
        <Col xs={12} lg={6}>
          <StatCard
            title={translate("repair_orders.list.kpi.delivered")}
            value={counts.delivered ?? 0}
            unit={translate("dashboard.count")}
            icon={<CheckCircleOutlined />}
            tone="success"
            hint={translate("repair_orders.list.kpi.delivered_hint")}
          />
        </Col>
      </Row>

      <SectionCard
        style={{ marginTop: 16 }}
        flush
        title={translate("repair_orders.list.table_title")}
      >
        <div style={{ paddingInline: 16 }}>
          <Form {...searchFormProps} layout="inline" onFinish={(values) => searchFormProps.onFinish?.(values)}>
            <Toolbar
              search={
                <Form.Item name="q" style={{ marginBottom: 0 }}>
                  <Input
                    placeholder={translate("filters.repair_orders.placeholder")}
                    prefix={<SearchOutlined />}
                    style={{ width: 300 }}
                    allowClear
                    onClear={searchFormProps.form?.submit}
                  />
                </Form.Item>
              }
              actions={
                <Space size={8}>
                  <Button
                    type="primary"
                    icon={<SearchOutlined />}
                    onClick={searchFormProps.form?.submit}
                  >
                    {translate("filters.repair_orders.submitButton")}
                  </Button>
                </Space>
              }
            />
          </Form>
        </div>

        <ResponsiveTable<IRepairOrder>
          {...tableProps}
          rowKey="id"
          loading={isLoading}
          onRow={(record) => ({
            onClick: (event) => {
              const target = event.target as HTMLElement;
              if (target.closest("button, a")) return;
              show("repair_orders", record.id);
            },
            style: { cursor: "pointer" },
          })}
          locale={{
            emptyText: isError ? (
              <Space direction="vertical" size={8} style={{ padding: 24 }}>
                <Text type="danger">{translate("states.loadFailed")}</Text>
                <Button size="small" onClick={() => refetch?.()}>
                  {translate("states.retry")}
                </Button>
              </Space>
            ) : (
              <Text type="secondary" style={{ padding: 24, display: "block" }}>
                {translate("states.noResults")}
              </Text>
            ),
          }}
          columns={[
            {
              key: "readable_id",
              title: translate("repair_orders.fields.readable_id"),
              dataIndex: "readable_id",
              width: 148,
              render: (value: string, record) => (
                <Space direction="vertical" size={0}>
                  <Text strong className="numeric" style={{ letterSpacing: "0.01em" }}>
                    {value || record.id.slice(0, 8)}
                  </Text>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    {record.created_at
                      ? new Date(record.created_at).toLocaleString("it-IT", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "—"}
                  </Text>
                </Space>
              ),
            },
            {
              key: "device",
              title: translate("repair_orders.fields.device"),
              render: (_, record) => (
                <Space direction="vertical" size={0} style={{ maxWidth: 260 }}>
                  <Text strong ellipsis>
                    {record.models?.name ?? "—"}
                  </Text>
                  <Text type="secondary" style={{ fontSize: 12 }} className="numeric">
                    {record.imei_sn || "—"}
                  </Text>
                </Space>
              ),
            },
            {
              key: "customer",
              title: translate("repair_orders.fields.customer"),
              responsive: ["lg"],
              render: (_, record) => (
                <Space direction="vertical" size={0} style={{ maxWidth: 220 }}>
                  <Text ellipsis>{record.customers?.full_name ?? "—"}</Text>
                  <Text type="secondary" style={{ fontSize: 12 }} className="numeric">
                    {record.customers?.phone || "—"}
                  </Text>
                </Space>
              ),
            },
            {
              key: "problem",
              title: translate("repair_orders.list.problem"),
              dataIndex: "problem_description",
              responsive: ["xl"],
              render: (value: string | null) => (
                <Text type="secondary" ellipsis style={{ maxWidth: 240, display: "inline-block" }}>
                  {value || "—"}
                </Text>
              ),
            },
            {
              key: "status",
              title: translate("repair_orders.fields.status"),
              dataIndex: "status",
              width: 132,
              render: (value: string) => (
                <StatusTag
                  label={statusLabel.get(value) ?? value}
                  tone={repairStatusTone[value] ?? "neutral"}
                />
              ),
            },
            {
              key: "total_price",
              title: translate("repair_orders.fields.total_price"),
              dataIndex: "total_price",
              width: 132,
              align: "right",
              render: (value: number | null, record) =>
                Number(value) === 0 ? (
                  <StatusTag
                    label={translate("repair_orders.fields.warranty")}
                    tone="info"
                    compact
                  />
                ) : (
                  <Space direction="vertical" size={0} style={{ alignItems: "flex-end" }}>
                    <MoneyText value={value} strong />
                    {record.status === "delivered" && record.payment_method && (
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {translate(`payment.${record.payment_method}`)}
                      </Text>
                    )}
                  </Space>
                ),
            },
            {
              key: "actions",
              title: translate("table.actions"),
              width: 230,
              align: "center",
              render: (_, record) => (
                <RowActions>
                  {isRepairEditable(record.status ?? undefined) && (
                    <EditButton hideText size="small" recordItemId={record.id} />
                  )}
                  <Tooltip title={translate("buttons.show")}>
                    <ShowButton hideText size="small" recordItemId={record.id} />
                  </Tooltip>
                  <span
                    onClick={(event) => event.stopPropagation()}
                    style={{ display: "inline-flex", gap: 6 }}
                  >
                    <DeliverRepairButton record={record} iconOnly />
                    <CancelRepairButton record={record} iconOnly />
                    <VoidRepairButton record={record} iconOnly />
                  </span>
                </RowActions>
              ),
            },
          ]}
          pagination={{
            ...tableProps.pagination,
            showSizeChanger: false,
            size: "small",
          }}
        />
      </SectionCard>
    </PageShell>
  );
};
