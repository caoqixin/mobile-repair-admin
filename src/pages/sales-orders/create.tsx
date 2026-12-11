import { useState, useMemo } from "react";
import {
  useList,
  useCreate,
  useCreateMany,
  useGetIdentity,
  useNavigation,
  useTranslate,
  useNotification,
} from "@refinedev/core";
import {
  Alert,
  Row,
  Col,
  Card,
  Input,
  List,
  Button,
  Typography,
  Radio,
  Statistic,
  Empty,
  Spin,
  Badge,
  Flex,
} from "antd";
import {
  ShoppingOutlined,
  PlusOutlined,
  MinusOutlined,
  ShoppingCartOutlined,
  BarcodeOutlined,
  DeleteOutlined,
  PayCircleOutlined,
  BackwardOutlined,
} from "@ant-design/icons";
import type { IInventoryItem, PaymentMethod } from "../../interface";
import { formatCurrency } from "../../lib/utils";
import { PAYMENT_OPTIONS } from "../../constants";
import { isRpcEnabled } from "../../services/flags";
import { salesCheckout } from "../../services/business";
import { useTxInvalidation } from "../../hooks/useTxInvalidation";
import { toServiceError } from "../../services/errors";
import {
  addToCart,
  cartTotal,
  changeQuantity,
  removeFromCart,
  toCheckoutLines,
  type CartLine,
} from "../../lib/sales-cart";

const { Text, Title } = Typography;

export const SalesOrderCreate = () => {
  const translate = useTranslate();
  const { open } = useNotification();
  const { list } = useNavigation();
  const { data: user } = useGetIdentity();
  const { afterSalesCheckout } = useTxInvalidation();

  // 1. 创建订单主表 Hook
  const {
    mutateAsync: createOrder,
    mutation: { isPending: isCreatingOrder },
  } = useCreate();
  // 2. 批量创建订单子项 Hook
  const {
    mutateAsync: createOrderItems,
    mutation: { isPending: isCreatingItems },
  } = useCreateMany();

  // --- 状态管理 ---
  const [cart, setCart] = useState<CartLine[]>([]); // 购物车
  const [searchTerm, setSearchTerm] = useState(""); // 搜索词
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");

  // --- 数据获取 (商品库) ---
  const {
    query: {
      data: itemsDataResult,
      isLoading: itemsLoading,
      isError: itemsError,
    },
  } = useList<IInventoryItem>({
    resource: "inventory_items",
    pagination: {
      pageSize: 12,
      mode: "server",
    },
    filters: [
      { field: "stock_quantity", operator: "gt", value: 0 }, // 只卖有货的
      {
        operator: "or",
        value: [
          { field: "name", operator: "contains", value: searchTerm },
          { field: "sku", operator: "contains", value: searchTerm },
        ],
      },
    ],
    queryOptions: {
      enabled: true,
    },
  });

  const items = itemsDataResult?.data || [];

  // --- 购物车逻辑（纯函数，见 lib/sales-cart.ts） ---

  const handleAddToCart = (item: IInventoryItem) => {
    const result = addToCart(cart, item);
    setCart(result.cart);
    if (result.failure === "out_of_stock") {
      open?.({
        type: "error",
        message: translate("sales_orders.create.message.noStock"),
      });
    }
  };

  const handleQuantityChange = (id: string, diff: number) => {
    const result = changeQuantity(cart, id, diff);
    setCart(result.cart);
    if (result.failure === "stock_limit") {
      open?.({
        type: "error",
        message: translate("sales_orders.create.message.stockLimit"),
      });
    }
  };

  const handleRemoveLine = (id: string) => {
    setCart(removeFromCart(cart, id));
  };

  // 计算总价
  const totalAmount = useMemo(() => cartTotal(cart), [cart]);

  // --- 核心提交逻辑 ---
  const handleCheckout = async () => {
    if (cart.length === 0) {
      open?.({
        type: "error",
        message: translate("sales_orders.create.message.empty"),
      });
      return;
    }

    if (!user?.id) {
      open?.({
        type: "error",
        message: translate("sales_orders.create.message.user"),
      });
      return;
    }

    try {
      if (isRpcEnabled("sales")) {
        await salesCheckout({
          paymentMethod,
          lines: toCheckoutLines(cart),
        });
      } else {
      // 1. 创建 Sales Order 主表
      // Readable ID 由数据库触发器生成，前端无需传递
      const orderPayload = {
        seller_id: user.id,
        payment_method: paymentMethod,
        total_amount: totalAmount,
      };

      const { data: orderResponse } = await createOrder({
        resource: "sales_orders",
        values: orderPayload,
      });

      const orderId = orderResponse.id;

      // 2. 创建 Sales Order Items 子表
      const itemsPayload = cart.map((item) => ({
        sales_order_id: orderId,
        item_id: item.id,
        quantity: item.quantity,
        unit_price: item.retail_price,
      }));

      await createOrderItems({
        resource: "sales_order_items",
        values: itemsPayload,
      });
      }

      // 3. 成功后处理
      open?.({
        type: "success",
        message: translate("sales_orders.create.message.success"),
      });
      setCart([]); // 清空购物车
      await afterSalesCheckout();
    } catch (error) {
      const mapped = toServiceError(error);
      open?.({
        type: "error",
        message: translate(mapped.translationKey),
      });
    }
  };

  const isLoading = isCreatingOrder || isCreatingItems;

  return (
    <Card
      variant="borderless"
      style={{ height: "calc(100vh - 124px)", padding: "12px" }}
    >
      <Row gutter={24} style={{ height: "100%" }}>
        {/* --- 左侧：商品货架 (Product Grid) --- */}
        <Col
          span={16}
          style={{ height: "100%", display: "flex", flexDirection: "column" }}
        >
          <Card
            variant="borderless"
            style={{ height: "100%", display: "flex", flexDirection: "column" }}
            styles={{
              body: {
                flex: 1,
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                padding: "16px",
              },
            }}
          >
            {/* 搜索栏 */}
            <Input
              data-testid="product-search"
              size="large"
              placeholder={translate("sales_orders.create.placeholder")}
              prefix={<BarcodeOutlined />}
              allowClear
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ marginBottom: 16 }}
              autoFocus
            />

            {/* 商品列表 */}
            <div style={{ flex: 1, overflowY: "auto", overflowX: "hidden" }}>
              {itemsError ? (
                <Alert
                  type="error"
                  showIcon
                  data-testid="sales-items-error"
                  message={translate("sales_orders.create.message.loadFailed")}
                  style={{ marginTop: 24 }}
                />
              ) : itemsLoading ? (
                <Flex
                  justify="center"
                  align="center"
                  style={{ height: "100%" }}
                >
                  <Spin size="large" />
                </Flex>
              ) : (
                <List
                  grid={{
                    gutter: 16,
                    xs: 2,
                    sm: 2,
                    md: 3,
                    lg: 3,
                    xl: 4,
                    xxl: 4,
                  }}
                  dataSource={items}
                  renderItem={(item) => (
                    <List.Item>
                      <Badge.Ribbon
                        text={`${translate("sales_orders.create.stock")}: ${
                          item.stock_quantity ?? 0
                        }`}
                        color={(item.stock_quantity ?? 0) < 5 ? "red" : "green"}
                      >
                        <Card
                          hoverable
                          data-testid={`product-${item.sku}`}
                          onClick={() => handleAddToCart(item)}
                          size="small"
                          style={{ cursor: "pointer", overflow: "hidden" }}
                          styles={{ body: { padding: 12 } }}
                        >
                          <Text strong ellipsis style={{ display: "block" }}>
                            <ShoppingOutlined
                              style={{ fontSize: 28, color: "#bfbfbf" }}
                            />{" "}
                            {item.name}
                          </Text>
                          <Text type="secondary" style={{ fontSize: 12 }}>
                            {item.sku}
                          </Text>

                          <Flex
                            justify="space-between"
                            align="center"
                            style={{ marginTop: 8 }}
                          >
                            <Text
                              strong
                              style={{ color: "#fa541c", fontSize: 16 }}
                            >
                              {formatCurrency(item.retail_price ?? 0)}
                            </Text>
                            <Button
                              type="primary"
                              shape="circle"
                              size="small"
                              icon={<PlusOutlined />}
                            />
                          </Flex>
                        </Card>
                      </Badge.Ribbon>
                    </List.Item>
                  )}
                />
              )}
              {!itemsError && !itemsLoading && items.length === 0 && (
                <Empty
                  description={translate("sales_orders.create.empty")}
                  style={{ marginTop: 50 }}
                />
              )}
            </div>
          </Card>
        </Col>

        {/* --- 右侧：收银台 (Checkout) --- */}
        <Col span={8} style={{ height: "100%" }}>
          <Card
            title={
              <Flex align="center" justify="space-between" gap="small">
                <Title level={5}>
                  <ShoppingCartOutlined />{" "}
                  <span>{translate("sales_orders.create.current_order")}</span>
                </Title>

                <Button
                  type="default"
                  icon={<BackwardOutlined />}
                  onClick={() => list("sales_orders")}
                >
                  {translate("buttons.backList")}
                </Button>
              </Flex>
            }
            variant="borderless"
            style={{ height: "100%", display: "flex", flexDirection: "column" }}
            styles={{
              body: {
                flex: 1,
                display: "flex",
                flexDirection: "column",
                padding: 0,
                overflow: "hidden",
              },
              header: {
                padding: "0 16px",
              },
            }}
          >
            {/*  购物车清单 (Scrollable) */}
            <div style={{ flex: 1, overflowY: "auto", padding: "0 16px" }}>
              {cart.length === 0 ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={translate("sales_orders.create.shopCartEmpty")}
                  style={{ marginTop: 40 }}
                />
              ) : (
                <List
                  itemLayout="horizontal"
                  dataSource={cart}
                  renderItem={(item) => (
                    <List.Item
                      actions={[
                        <Button
                          type="text"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => handleRemoveLine(item.id)}
                        />,
                      ]}
                    >
                      <List.Item.Meta
                        title={item.name}
                        description={
                          <Flex align="center" justify="space-between">
                            <Text type="secondary">
                              {formatCurrency(item.retail_price ?? 0)}
                            </Text>
                          </Flex>
                        }
                      />
                      <Flex align="center" gap="small">
                        <Button
                          size="small"
                          icon={<MinusOutlined />}
                          onClick={() => handleQuantityChange(item.id, -1)}
                        />
                        <Text
                          strong
                          style={{ minWidth: 20, textAlign: "center" }}
                        >
                          {item.quantity}
                        </Text>
                        <Button
                          size="small"
                          icon={<PlusOutlined />}
                          onClick={() => handleQuantityChange(item.id, 1)}
                        />
                        <Text strong style={{ width: 60, textAlign: "right" }}>
                          {formatCurrency(item.retail_price * item.quantity)}
                        </Text>
                      </Flex>
                    </List.Item>
                  )}
                />
              )}
            </div>

            {/* 3. 结算底栏 (Fixed) */}
            <div
              style={{
                padding: 16,
                background: "#fafafa",
                borderTop: "1px solid #f0f0f0",
              }}
            >
              <div style={{ marginBottom: 16 }}>
                <Text
                  type="secondary"
                  style={{ display: "block", marginBottom: 8 }}
                >
                  {translate("sales_orders.fields.payment_method")}:
                </Text>
                <Radio.Group
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  buttonStyle="solid"
                  size="middle"
                  style={{ width: "100%", display: "flex" }}
                >
                  {PAYMENT_OPTIONS.map((o) => (
                    <Radio.Button
                      key={o.value}
                      value={o.value}
                      style={{ flex: 1, textAlign: "center" }}
                    >
                      {translate(o.label)}
                    </Radio.Button>
                  ))}
                </Radio.Group>
              </div>

              <Flex
                justify="space-between"
                align="flex-end"
                style={{ marginBottom: 16 }}
              >
                <Text style={{ fontSize: 16 }}>
                  {translate("sales_orders.create.total")}:
                </Text>
                <Statistic
                  value={totalAmount}
                  precision={2}
                  prefix="€"
                  valueStyle={{
                    color: "#3f8600",
                    fontWeight: "bold",
                    fontSize: 28,
                  }}
                />
              </Flex>

              <Button
                type="primary"
                size="large"
                block
                data-testid="checkout"
                icon={<PayCircleOutlined />}
                onClick={handleCheckout}
                loading={isLoading}
                disabled={cart.length === 0}
                style={{ height: 50, fontSize: 18, fontWeight: "bold" }}
              >
                {isLoading
                  ? translate("sales_orders.create.isLoading")
                  : translate("sales_orders.create.checkout")}
              </Button>
            </div>
          </Card>
        </Col>
      </Row>
    </Card>
  );
};
