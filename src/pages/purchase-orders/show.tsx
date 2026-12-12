import {
  useNotification,
  useShow,
  useTranslate,
  useUpdate,
} from "@refinedev/core";
import { Show, DateField } from "@refinedev/antd";
import {
  Typography,
  Descriptions,
  Table,
  Tag,
  Card,
  Row,
  Col,
  Statistic,
  Divider,
  Space,
  Alert,
  Popconfirm,
  Button,
} from "antd";
import {
  ShoppingCartOutlined,
  ToolOutlined,
  ShopOutlined,
  CalendarOutlined,
  EuroCircleOutlined,
  FileTextOutlined,
  LockOutlined,
  ImportOutlined,
  CheckCircleOutlined,
} from "@ant-design/icons";
import { formatCurrency } from "../../lib/utils";
import { isRpcEnabled } from "../../services/flags";
import { purchaseReceive } from "../../services/business";
import { useTxInvalidation } from "../../hooks/useTxInvalidation";
import { toServiceError } from "../../services/errors";
import type { IPurchaseOrderItem } from "../../interface";
import { useMutationNotify } from "../../hooks/useMutationNotify";

const { Title, Text } = Typography;

export const PurchaseOrderShow = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  const { query } = useShow({
    resource: "purchase_orders",
    meta: {
      // 联表查询：供应商名称，以及 items 下的配件详情
      select:
        /* P0 给 purchase_orders 增加了 received_by → profiles，必须显式指定外键，否则 PostgREST 返回 300 */
        "*, suppliers(name), creator:profiles!purchase_orders_created_by_fkey(full_name), purchase_order_items(*, inventory_components(sku, name), inventory_items(sku, name))",
    },
  });

  const { mutate: updateStatus, mutation } = useUpdate({ ...notify.update("purchase_orders"), });
  const { open } = useNotification();
  const { afterPurchaseReceive } = useTxInvalidation();

  const { data, isLoading } = query;
  const record = data?.data;

  // 处理确认收货
  const handleConfirmReceipt = async () => {
    if (isRpcEnabled("purchase") && record?.id) {
      try {
        await purchaseReceive({
          id: String(record.id),
          expectedVersion: Number(record.version ?? 0),
        });
        open?.({
          type: "success",
          message: translate("purchase_orders.message.success"),
        });
        await afterPurchaseReceive(String(record.id));
      } catch (error) {
        open?.({ type: "error", message: translate(toServiceError(error).translationKey) });
      }
      return;
    }

    updateStatus({
      resource: "purchase_orders",
      id: record?.id,
      values: {
        status: "received", // 只需更改状态，后端触发器会处理库存和价格
      },
      successNotification: {
        message: translate("purchase_orders.message.success"),
        description: translate("purchase_orders.message.successDescription"),
        type: "success",
      },
      errorNotification: {
        message: translate("purchase_orders.message.error"),
        description: translate("purchase_orders.message.errorDescription"),
        type: "error",
      },
    });
  };

  // 判断是否已入库锁定
  const isReceived = record?.status === "received";

  // 状态颜色映射
  const getStatusColor = (status: string) => {
    switch (status) {
      case "draft":
        return "default";
      case "ordered":
        return "processing";
      case "received":
        return "success";
      default:
        return "default";
    }
  };

  return (
    <Show
      isLoading={isLoading}
      title={translate("purchase_orders.titles.show", {
        id: record?.readable_id,
      })}
      canEdit={!isReceived}
    >
      {/* 顶部状态栏 */}
      {/* 顶部状态与操作区 */}
      <Card
        variant="borderless"
        style={{ marginBottom: 24 }}
        styles={{ body: { padding: 16 } }}
      >
        <Row justify="space-between" align="middle">
          <Col>
            <Space size="middle">
              <Title level={4} style={{ margin: 0 }}>
                <ShopOutlined /> {record?.suppliers?.name}
              </Title>
              <Tag
                color={getStatusColor(record?.status)}
                style={{ fontSize: 14, padding: "4px 10px" }}
              >
                {record?.status?.toUpperCase()}
              </Tag>
            </Space>
          </Col>
          <Col>
            {/* 核心操作区 */}
            {isReceived ? (
              <Alert
                message={translate("purchase_orders.message.locked")}
                type="success"
                showIcon
                icon={<LockOutlined />}
                style={{ padding: "4px 12px" }}
              />
            ) : (
              <Space>
                {/* 只有状态为 'ordered' 时才允许确认收货，草稿状态需要先去编辑页改为 ordered */}
                {record?.status === "ordered" && (
                  <Popconfirm
                    title={translate("purchase_orders.confirm.title")}
                    description={translate(
                      "purchase_orders.confirm.description",
                    )}
                    onConfirm={handleConfirmReceipt}
                    okText={translate("purchase_orders.confirm.okText")}
                    cancelText={translate("purchase_orders.confirm.cancelText")}
                    okButtonProps={{ loading: mutation.isPending }}
                  >
                    <Button
                      type="primary"
                      icon={<ImportOutlined />}
                      loading={mutation.isPending}
                    >
                      {translate("purchase_orders.confirm.confirmText")}
                    </Button>
                  </Popconfirm>
                )}
              </Space>
            )}
          </Col>
        </Row>
      </Card>

      <Row gutter={[24, 24]}>
        {/* 左侧：基本信息 */}
        <Col xs={24} lg={16}>
          <Card variant="borderless" className="shadow-sm">
            <Descriptions
              bordered
              column={{ xxl: 2, xl: 2, lg: 2, md: 1, sm: 1, xs: 1 }}
            >
              <Descriptions.Item
                label={translate("purchase_orders.fields.readable_id")}
              >
                <Text copyable>{record?.readable_id || record?.id}</Text>
              </Descriptions.Item>
              <Descriptions.Item
                label={translate("purchase_orders.fields.operator")}
              >
                {record?.creator?.full_name}
              </Descriptions.Item>
              <Descriptions.Item
                label={translate(
                  "purchase_orders.fields.expected_arrival_date",
                )}
              >
                <Space>
                  <CalendarOutlined />{" "}
                  <DateField
                    value={record?.expected_arrival_date}
                    format="DD/MM/YYYY"
                  />
                </Space>
              </Descriptions.Item>
              <Descriptions.Item
                label={translate("purchase_orders.fields.created_at")}
              >
                <DateField value={record?.created_at} format="DD/MM/YYYY" />
              </Descriptions.Item>
            </Descriptions>

            <Divider orientation="left" style={{ marginTop: 32 }}>
              <FileTextOutlined /> {translate("purchase_orders.text.list")}
            </Divider>

            <Table
              dataSource={record?.purchase_order_items}
              rowKey="id"
              pagination={false}
              size="small"
            >
              <Table.Column
                title={translate("purchase_orders.text.type.title")}
                key="type"
                width={100}
                render={(_, item: IPurchaseOrderItem) =>
                  item.component_id ? (
                    <Tag icon={<ToolOutlined />} color="blue">
                      {translate("purchase_orders.text.type.component")}
                    </Tag>
                  ) : (
                    <Tag icon={<ShoppingCartOutlined />} color="cyan">
                      {translate("purchase_orders.text.type.item")}
                    </Tag>
                  )
                }
              />
              <Table.Column
                title="SKU"
                render={(_, item: IPurchaseOrderItem) => (
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    {item.inventory_components?.sku ||
                      item.inventory_items?.sku ||
                      "-"}
                  </Text>
                )}
              />
              <Table.Column
                title={translate("purchase_orders.text.name")}
                render={(_, item: IPurchaseOrderItem) => (
                  <Space direction="vertical" size={0}>
                    <Text strong>
                      {item.inventory_components?.name ||
                        item.inventory_items?.name}
                    </Text>
                    {/* 如果有 product_name 且与原名不同，可以显示备注名 */}
                    {item.product_name &&
                      item.product_name !==
                        (item.inventory_components?.name ||
                          item.inventory_items?.name) && (
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          ({item.product_name})
                        </Text>
                      )}
                  </Space>
                )}
              />
              <Table.Column
                title={translate("purchase_orders.text.quantity")}
                dataIndex="quantity"
                align="center"
                width={80}
              />
              <Table.Column
                title={translate("purchase_orders.text.unit_cost")}
                dataIndex="unit_cost"
                align="right"
                width={100}
                render={(val) => formatCurrency(val)}
              />
              <Table.Column
                title={translate("purchase_orders.text.cost")}
                align="right"
                width={120}
                render={(_, item: IPurchaseOrderItem) => (
                  <Text strong>
                    {formatCurrency(
                      (item.quantity ?? 0) * (item.unit_cost ?? 0),
                    )}
                  </Text>
                )}
              />
            </Table>
          </Card>
        </Col>

        {/* 右侧：财务统计 */}
        <Col xs={24} lg={8}>
          <Card
            title={translate("purchase_orders.text.orderTotal")}
            variant="borderless"
            styles={{ header: { background: "var(--ant-color-fill-alter)" } }}
          >
            <Statistic
              title={translate("purchase_orders.text.estimated_cost")}
              value={record?.total_estimated_cost}
              precision={2}
              prefix={<EuroCircleOutlined />}
              valueStyle={{
                color: isReceived ? "var(--ant-color-success)" : "var(--ant-color-warning)",
                fontWeight: "bold",
              }}
            />
            <Divider />
            {isReceived ? (
              <div style={{ textAlign: "center", color: "var(--ant-color-success)" }}>
                <CheckCircleOutlined
                  style={{ fontSize: 24, marginBottom: 8 }}
                />
                <div>{translate("purchase_orders.text.purchased")}</div>
              </div>
            ) : (
              <div style={{ color: "#8c8c8c" }}>
                {translate("purchase_orders.text.status")}: {record?.status} (
                {translate("purchase_orders.text.tips")})
              </div>
            )}
          </Card>
        </Col>
      </Row>
    </Show>
  );
};
