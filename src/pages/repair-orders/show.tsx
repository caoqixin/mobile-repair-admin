import {
  useList,
  useNavigation,
  useShow,
  useTranslate,
} from "@refinedev/core";
import { DateField, EditButton } from "@refinedev/antd";
import {
  Button,
  Col,
  Descriptions,
  Divider,
  Row,
  Space,
  Timeline,
  Typography,
  theme,
} from "antd";
import {
  MobileOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { REPAIR_STATUS_OPTIONS } from "../../constants";
import {
  MoneyText,
  PageShell,
  SectionCard,
  ResponsiveTable,
  StatusTag,
} from "../../components/ui";
import { repairStatusTone } from "../../components/ui/status-tone";
import {
  CancelRepairButton,
  DeliverRepairButton,
  VoidRepairButton,
} from "../../components/buttons";
import { WARRANTY_STATUS_META, effectiveWarrantyStatus } from "../../lib/warranty";
import { isRepairEditable } from "../../lib/repair-status";
import { useTranslatedOptions } from "../../hooks/useTranslatedOptions";
import type { IRepairOrderPart, IRepairOrder } from "../../interface";
import type { Row as DbRow } from "../../types/db";

const { Text, Title } = Typography;

type WarrantyRef = {
  id: string;
  readable_id?: string | null;
  status?: string | null;
  end_date?: string | null;
};

type RepairEvent = DbRow<"document_events">;

/**
 * 维修详情（第六阶段 6.3）。
 *
 * 信息层级：左侧“客户/设备/配件/操作记录”，右侧“结算/保修”。
 * 交互：状态用文字 + 色调标签（不只靠颜色）；金额统一等宽数字；
 * 操作记录读取 `document_events`（只读审计表，不新增写入）。
 */
export const RepairOrderShow = () => {
  const translate = useTranslate();
  const { show, list } = useNavigation();
  const { token } = theme.useToken();
  const { query } = useShow<IRepairOrder>({
    meta: {
      select:
        "*, customers(full_name, phone), models(name), repair_order_parts(*, inventory_components(name, sku)), profiles(full_name,email), source_warranty:warranties!repair_orders_warranty_id_fkey(id, readable_id, status, end_date), own_warranty:warranties!warranties_repair_order_id_fkey(id, readable_id, status, end_date)",
    },
  });
  const { data, isLoading } = query;
  const record = data?.data;

  const statusOptions = useTranslatedOptions(REPAIR_STATUS_OPTIONS, translate);

  const eventsQuery = useList<RepairEvent>({
    resource: "document_events",
    pagination: { mode: "off" },
    sorters: [{ field: "created_at", order: "desc" }],
    filters: [
      { field: "entity", operator: "eq", value: "repair_order" },
      { field: "entity_id", operator: "eq", value: record?.id },
    ],
    queryOptions: { enabled: Boolean(record?.id) },
  });
  const events = eventsQuery.query.data?.data ?? [];

  const renderWarrantyLink = (warranty?: WarrantyRef | null) => {
    if (!warranty) return null;
    const state = effectiveWarrantyStatus(warranty);
    const meta = WARRANTY_STATUS_META[state];
    return (
      <Space wrap size={8}>
        <Button
          type="link"
          size="small"
          style={{ paddingInline: 0 }}
          icon={<SafetyCertificateOutlined />}
          onClick={() => show("warranties", warranty.id)}
        >
          {warranty.readable_id}
        </Button>
        {meta && (
          <StatusTag
            label={translate(meta.labelKey)}
            tone={state === "voided" ? "danger" : state === "claimable" ? "success" : "info"}
            compact
          />
        )}
        <Text type="secondary">
          <DateField value={warranty.end_date} format="DD/MM/YYYY" />
        </Text>
      </Space>
    );
  };

  const total = Number(record?.total_price ?? 0);
  const deposit = Number(record?.deposit ?? 0);

  return (
    <PageShell
      title={
        <Space size={12} wrap>
          <span className="numeric">{record?.readable_id ?? "—"}</span>
          {record?.status && (
            <StatusTag
              label={
                statusOptions.find((option) => option.value === record.status)?.label ??
                record.status
              }
              tone={repairStatusTone[record.status] ?? "neutral"}
            />
          )}
        </Space>
      }
      description={
        record
          ? `${record.models?.name ?? ""} · ${record.customers?.full_name ?? ""}`
          : undefined
      }
      onBack={() => list("repair_orders")}
      backLabel={translate("buttons.backList")}
      extra={
        <>
          {record && isRepairEditable(record.status ?? undefined) && (
            <EditButton
              resource="repair_orders"
              recordItemId={record.id}
              data-testid="repair-edit"
            >
              {translate("buttons.edit")}
            </EditButton>
          )}
          {record && <DeliverRepairButton record={record} />}
          {record && <CancelRepairButton record={record} />}
          {record && <VoidRepairButton record={record} />}
        </>
      }
      loading={isLoading}
    >
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={16}>
          <SectionCard
            title={
              <Space size={8}>
                <MobileOutlined />
                {translate("repair_orders.info.device.title")}
              </Space>
            }
            style={{ marginBottom: 16 }}
          >
            <Descriptions column={{ xs: 1, sm: 2 }} size="small">
              <Descriptions.Item label={translate("repair_orders.info.device.model")}>
                {record?.models?.name ?? "—"}
              </Descriptions.Item>
              <Descriptions.Item label={translate("repair_orders.info.device.imei")}>
                <span className="numeric">{record?.imei_sn || "—"}</span>
              </Descriptions.Item>
              <Descriptions.Item
                label={translate("repair_orders.info.device.problem")}
                span={2}
              >
                <Text strong>{record?.problem_description || "—"}</Text>
              </Descriptions.Item>
              <Descriptions.Item
                label={translate("repair_orders.info.device.notes")}
                span={2}
              >
                <Text type={record?.additional_notes ? undefined : "secondary"}>
                  {record?.additional_notes || "—"}
                </Text>
              </Descriptions.Item>
            </Descriptions>
          </SectionCard>

          <SectionCard
            title={
              <Space size={8}>
                <UserOutlined />
                {translate("repair_orders.info.customer.title")}
              </Space>
            }
            extra={
              record?.customer_id && (
                <Button
                  type="link"
                  size="small"
                  onClick={() => show("customers", record.customer_id)}
                >
                  {translate("buttons.show")}
                </Button>
              )
            }
            style={{ marginBottom: 16 }}
          >
            <Descriptions column={{ xs: 1, sm: 2 }} size="small">
              <Descriptions.Item label={translate("repair_orders.info.customer.name")}>
                {record?.customers?.full_name ?? "—"}
              </Descriptions.Item>
              <Descriptions.Item label={translate("repair_orders.info.customer.phone")}>
                <span className="numeric">{record?.customers?.phone || "—"}</span>
              </Descriptions.Item>
            </Descriptions>
          </SectionCard>

          <SectionCard
            title={translate("repair_orders.info.component.title")}
            description={translate("repair_orders.info.component.desc")}
            flush
            style={{ marginBottom: 16 }}
          >
            <ResponsiveTable<IRepairOrderPart>
              dataSource={record?.repair_order_parts ?? []}
              pagination={false}
              rowKey="id"
              size="small"
              locale={{ emptyText: translate("states.empty") }}
              columns={[
                {
                  title: translate("repair_orders.info.component.name"),
                  render: (_, part) => (
                    <Space direction="vertical" size={0}>
                      <Text>{part.inventory_components?.name ?? "—"}</Text>
                      <Text type="secondary" style={{ fontSize: 12 }} className="numeric">
                        {part.inventory_components?.sku ?? ""}
                      </Text>
                    </Space>
                  ),
                },
                {
                  title: translate("repair_orders.info.component.quantity"),
                  dataIndex: "quantity",
                  width: 96,
                  align: "right",
                },
                {
                  title: translate("repair_orders.info.component.unit_price"),
                  dataIndex: "unit_price",
                  width: 120,
                  align: "right",
                  render: (value: number | null) => <MoneyText value={value} />,
                },
                {
                  title: translate("repair_orders.info.component.price"),
                  width: 120,
                  align: "right",
                  render: (_, part) => (
                    <MoneyText
                      value={(part.unit_price ?? 0) * (part.quantity ?? 0)}
                      strong
                    />
                  ),
                },
              ]}
            />
          </SectionCard>

          <SectionCard
            title={translate("repair_orders.info.timeline")}
            description={translate("repair_orders.info.timeline_desc")}
          >
            {eventsQuery.query.isLoading ? (
              <Text type="secondary">{translate("states.searching")}</Text>
            ) : events.length === 0 ? (
              <Text type="secondary">{translate("states.empty")}</Text>
            ) : (
              <Timeline
                items={events.map((event) => ({
                  color:
                    event.event === "void"
                      ? token.colorError
                      : event.event === "create"
                        ? token.colorPrimary
                        : token.colorSuccess,
                  children: (
                    <Space direction="vertical" size={0}>
                      <Space size={8} wrap>
                        <Text strong>
                          {translate(`repair_orders.events.${event.event}`, {
                            defaultValue: event.event,
                          })}
                        </Text>
                        {event.to_state && (
                          <Text type="secondary">
                            → {translate(`repair_status.${event.to_state}`)}
                          </Text>
                        )}
                      </Space>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {new Date(event.created_at).toLocaleString("it-IT")}
                      </Text>
                    </Space>
                  ),
                }))}
              />
            )}
          </SectionCard>
        </Col>

        <Col xs={24} lg={8}>
          <SectionCard
            title={translate("repair_orders.info.checkout.title")}
            style={{ marginBottom: 16 }}
          >
            <Title
              level={2}
              style={{
                margin: 0,
                fontSize: 26,
                fontWeight: 650,
                letterSpacing: "-0.01em",
              }}
              className="numeric"
            >
              {total ? <MoneyText value={total} strong size="lg" /> : "—"}
            </Title>
            <Text type="secondary">{translate("repair_orders.info.checkout.total_price")}</Text>
            <Divider style={{ margin: "12px 0" }} />
            <Space direction="vertical" size={6} style={{ width: "100%" }}>
              <Row justify="space-between">
                <Text type="secondary">
                  {translate("repair_orders.info.checkout.deposit")}
                </Text>
                <MoneyText value={deposit} />
              </Row>
              <Row justify="space-between">
                <Text type="secondary">
                  {translate("repair_orders.info.checkout.rest")}
                </Text>
                <MoneyText value={Math.max(total - deposit, 0)} strong />
              </Row>
              {record?.status === "delivered" && record.payment_method && (
                <Row justify="space-between">
                  <Text type="secondary">
                    {translate("repair_orders.info.checkout.payment_method")}
                  </Text>
                  <Text>{translate(`payment.${record.payment_method}`)}</Text>
                </Row>
              )}
              <Row justify="space-between">
                <Text type="secondary">
                  {translate("repair_orders.info.order.created_at")}
                </Text>
                <Text>
                  <DateField value={record?.created_at} format="DD/MM/YYYY HH:mm" />
                </Text>
              </Row>
              <Row justify="space-between">
                <Text type="secondary">{translate("repair_orders.info.order.tech")}</Text>
                <Text>{record?.profiles?.full_name ?? record?.profiles?.email ?? "—"}</Text>
              </Row>
            </Space>
          </SectionCard>

          <SectionCard title={translate("repair_orders.info.checkout.warranty")}>
            {record?.source_warranty || record?.own_warranty ? (
              <Space direction="vertical" size={12} style={{ width: "100%" }}>
                {record?.source_warranty && (
                  <Space direction="vertical" size={2}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {translate("repair_orders.info.checkout.source_warranty")}
                    </Text>
                    {renderWarrantyLink(record.source_warranty)}
                  </Space>
                )}
                {record?.own_warranty && (
                  <Space direction="vertical" size={2}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {translate("repair_orders.info.checkout.own_warranty")}
                    </Text>
                    {renderWarrantyLink(record.own_warranty)}
                  </Space>
                )}
              </Space>
            ) : (
              <Text type="secondary">{translate("states.empty")}</Text>
            )}
          </SectionCard>
        </Col>
      </Row>
    </PageShell>
  );
};
