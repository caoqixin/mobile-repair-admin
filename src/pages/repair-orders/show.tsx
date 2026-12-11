import { useShow, useTranslate, useNavigation } from "@refinedev/core";
import { Show, DateField } from "@refinedev/antd";
import {
  Typography,
  Card,
  Descriptions,
  Table,
  Tag,
  Row,
  Col,
  Divider,
  Space,
  Button,
} from "antd";
import {
  UserOutlined,
  MobileOutlined,
  SafetyCertificateOutlined,
} from "@ant-design/icons";
import { REPAIR_STATUS_OPTIONS } from "../../constants";
import { formatCurrency } from "../../lib/utils";
import {
  CancelRepairButton,
  VoidRepairButton,
} from "../../components/buttons";
import { WARRANTY_STATUS_META, effectiveWarrantyStatus } from "../../lib/warranty";
import type { IRepairOrderPart } from "../../interface";

const { Title, Text } = Typography;

type WarrantyRef = {
  id: string;
  readable_id?: string | null;
  status?: string | null;
  end_date?: string | null;
};

export const RepairOrderShow = () => {
  const translate = useTranslate();
  const { show } = useNavigation();
  const { query } = useShow({
    meta: {
      select:
        "*, customers(full_name, phone), models(name), repair_order_parts(*, inventory_components(name, sku)), profiles(full_name,email), source_warranty:warranties!repair_orders_warranty_id_fkey(id, readable_id, status, end_date), own_warranty:warranties!warranties_repair_order_id_fkey(id, readable_id, status, end_date)",
    },
  });
  const { data, isLoading } = query;
  const record = data?.data;

  const renderWarrantyLink = (warranty?: WarrantyRef | null) => {
    if (!warranty) return null;
    const state = effectiveWarrantyStatus(warranty);
    const meta = WARRANTY_STATUS_META[state];
    return (
      <Space wrap>
        <Button
          type="link"
          size="small"
          icon={<SafetyCertificateOutlined />}
          onClick={() => show("warranties", warranty.id)}
        >
          {warranty.readable_id}
        </Button>
        {meta && <Tag color={meta.color}>{translate(meta.labelKey)}</Tag>}
        <Text type="secondary">
          <DateField value={warranty.end_date} format="DD/MM/YYYY" />
        </Text>
      </Space>
    );
  };

  return (
    <Show
      isLoading={isLoading}
      title={translate("repair_orders.titles.show", {
        id: record?.readable_id,
      })}
      headerButtons={({ defaultButtons }) => (
        <>
          {record && <CancelRepairButton record={record} />}
          {record && <VoidRepairButton record={record} />}
          {defaultButtons}
        </>
      )}
    >
      <Row gutter={24}>
        <Col span={16}>
          <Card variant="borderless" style={{ marginBottom: 24 }}>
            <Title level={4}>
              <MobileOutlined /> {translate("repair_orders.info.device.title")}
            </Title>
            <Descriptions column={2}>
              <Descriptions.Item
                label={translate("repair_orders.info.device.model")}
              >
                {record?.models?.name}
              </Descriptions.Item>
              <Descriptions.Item
                label={translate("repair_orders.info.device.imei")}
              >
                {record?.imei_sn}
              </Descriptions.Item>
              <Descriptions.Item
                label={translate("repair_orders.info.device.problem")}
                span={2}
              >
                {record?.problem_description}
              </Descriptions.Item>
              {record?.additional_notes && (
                <Descriptions.Item
                  label={translate("repair_orders.info.device.notes")}
                  span={2}
                >
                  {record.additional_notes}
                </Descriptions.Item>
              )}
            </Descriptions>
            <Divider />
            <Title level={4}>
              <UserOutlined /> {translate("repair_orders.info.customer.title")}
            </Title>
            <Descriptions column={2}>
              <Descriptions.Item
                label={translate("repair_orders.info.customer.name")}
              >
                {record?.customers?.full_name}
              </Descriptions.Item>
              <Descriptions.Item
                label={translate("repair_orders.info.customer.phone")}
              >
                {record?.customers?.phone}
              </Descriptions.Item>
            </Descriptions>
          </Card>

          <Card
            title={translate("repair_orders.info.component.title")}
            variant="borderless"
          >
            <Table
              dataSource={record?.repair_order_parts}
              pagination={false}
              rowKey="id"
              size="small"
            >
              <Table.Column
                title={translate("repair_orders.info.component.name")}
                render={(_, r: IRepairOrderPart) => r.inventory_components?.name}
              />
              <Table.Column
                title={translate("repair_orders.info.component.unit_price")}
                dataIndex="unit_price"
                render={(v) => `€${v}`}
              />
              <Table.Column
                title={translate("repair_orders.info.component.quantity")}
                dataIndex="quantity"
              />
              <Table.Column
                title={translate("repair_orders.info.component.price")}
                render={(_, r: IRepairOrderPart) =>
                  formatCurrency((r.unit_price ?? 0) * (r.quantity ?? 0))
                }
              />
            </Table>
          </Card>
        </Col>

        <Col span={8}>
          <Card
            title={translate("repair_orders.info.order.title")}
            variant="borderless"
            style={{ marginBottom: 24 }}
          >
            <div style={{ textAlign: "center", marginBottom: 20 }}>
              <Tag color="blue" style={{ fontSize: 18, padding: "5px 15px" }}>
                {translate(
                  REPAIR_STATUS_OPTIONS.find(
                    (option) => option.value === record?.status,
                  )?.label as string,
                )}
              </Tag>
            </div>
            <Descriptions column={1}>
              <Descriptions.Item
                label={translate("repair_orders.info.order.created_at")}
              >
                <DateField value={record?.created_at} format="DD/MM/YYYY" />
              </Descriptions.Item>
              <Descriptions.Item
                label={translate("repair_orders.info.order.tech")}
              >
                {record?.profiles?.full_name ?? record?.profiles?.email}
              </Descriptions.Item>
            </Descriptions>
          </Card>

          <Card
            title={translate("repair_orders.info.checkout.title")}
            variant="borderless"
          >
            <Descriptions column={1} bordered size="small">
              {record?.status === "delivered" && (
                <Descriptions.Item
                  label={translate(
                    "repair_orders.info.checkout.payment_method",
                  )}
                >
                  <Text strong style={{ color: "#3f8600", fontSize: 16 }}>
                    {record?.payment_method}
                  </Text>
                </Descriptions.Item>
              )}
              <Descriptions.Item
                label={translate("repair_orders.info.checkout.total_price")}
              >
                <Text strong style={{ color: "#3f8600", fontSize: 16 }}>
                  {formatCurrency(record?.total_price)}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item
                label={translate("repair_orders.info.checkout.deposit")}
              >
                - {formatCurrency(record?.deposit)}
              </Descriptions.Item>
              <Descriptions.Item
                label={translate("repair_orders.info.checkout.rest")}
              >
                <Text strong>
                  {formatCurrency(record?.total_price - record?.deposit)}
                </Text>
              </Descriptions.Item>
              {(record?.source_warranty || record?.own_warranty) && (
                <Descriptions.Item
                  label={translate("repair_orders.info.checkout.warranty")}
                >
                  <Space direction="vertical" size={4}>
                    {record?.source_warranty && (
                      <Space direction="vertical" size={0}>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {translate("repair_orders.info.checkout.source_warranty")}
                        </Text>
                        {renderWarrantyLink(record.source_warranty)}
                      </Space>
                    )}
                    {record?.own_warranty && (
                      <Space direction="vertical" size={0}>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {translate("repair_orders.info.checkout.own_warranty")}
                        </Text>
                        {renderWarrantyLink(record.own_warranty)}
                      </Space>
                    )}
                  </Space>
                </Descriptions.Item>
              )}
            </Descriptions>
          </Card>
        </Col>
      </Row>
    </Show>
  );
};
