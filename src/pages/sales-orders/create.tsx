import { useEffect, useMemo, useState } from "react";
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
  Badge,
  Button,
  Card,
  Col,
  Empty,
  Flex,
  Input,
  List,
  Row,
  Radio,
  Space,
  Spin,
  Tag,
  Typography,
  theme,
} from "antd";
import {
  BarcodeOutlined,
  DeleteOutlined,
  MinusOutlined,
  PlusOutlined,
  ShoppingCartOutlined,
  ShoppingOutlined,
} from "@ant-design/icons";
import type { IInventoryItem, PaymentMethod } from "../../interface";
import { formatCurrency } from "../../lib/utils";
import { PAYMENT_OPTIONS } from "../../constants";
import { isRpcEnabled } from "../../services/flags";
import { salesCheckout } from "../../services/business";
import { toServiceError } from "../../services/errors";
import { useTxInvalidation } from "../../hooks/useTxInvalidation";
import {
  addToCart,
  cartTotal,
  changeQuantity,
  removeFromCart,
  toCheckoutLines,
  type CartLine,
} from "../../lib/sales-cart";
import { MoneyText, PageHeader } from "../../components/ui";

const { Text, Title } = Typography;

const PAGE_STEP = 12;

/**
 * 零售收银（第六阶段 6.4）。
 *
 * 柜台效率优先：
 * - 商品区按屏幕宽度自适应列数，搜索自动聚焦，支持“加载更多”（A21）；
 * - 购物车在桌面固定右侧、平板/手机折叠为底部结算条 + 抽屉；
 * - 数量调整、删除、支付方式、总额一眼可见；结账按钮始终可点（无悬浮动画）；
 * - 结算成功后清空购物车并失效库存/流水缓存（RPC 语义不变）。
 */
export const SalesOrderCreate = () => {
  const translate = useTranslate();
  const { open } = useNotification();
  const { list } = useNavigation();
  const { data: user } = useGetIdentity();
  const { token } = theme.useToken();
  const { afterSalesCheckout } = useTxInvalidation();

  const {
    mutateAsync: createOrder,
    mutation: { isPending: isCreatingOrder },
  } = useCreate();
  const {
    mutateAsync: createOrderItems,
    mutation: { isPending: isCreatingItems },
  } = useCreateMany();

  const [cart, setCart] = useState<CartLine[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  // 输入防抖：避免每个按键都发一次 PostgREST 查询（收银台连续输入很常见）
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [pageSize, setPageSize] = useState(PAGE_STEP);
  const [cartOpen, setCartOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const {
    query: { data: itemsDataResult, isLoading: itemsLoading, isError: itemsError, refetch },
  } = useList<IInventoryItem>({
    resource: "inventory_items",
    pagination: { pageSize, mode: "server" },
    filters: [
      { field: "stock_quantity", operator: "gt", value: 0 },
      {
        operator: "or",
        value: [
          { field: "name", operator: "contains", value: debouncedSearch },
          { field: "sku", operator: "contains", value: debouncedSearch },
        ],
      },
    ],
  });

  const items = itemsDataResult?.data ?? [];
  const total = itemsDataResult?.total ?? items.length;

  const handleAdd = (item: IInventoryItem) => {
    const result = addToCart(cart, item);
    setCart(result.cart);
    if (result.failure === "out_of_stock") {
      open?.({ type: "error", message: translate("sales_orders.create.message.noStock") });
    }
  };

  const handleQuantity = (id: string, diff: number) => {
    const result = changeQuantity(cart, id, diff);
    setCart(result.cart);
    if (result.failure === "stock_limit") {
      open?.({ type: "error", message: translate("sales_orders.create.message.stockLimit") });
    }
  };

  const totalAmount = useMemo(() => cartTotal(cart), [cart]);
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0);

  const handleCheckout = async () => {
    if (cart.length === 0) {
      open?.({ type: "error", message: translate("sales_orders.create.message.empty") });
      return;
    }
    if (!user?.id) {
      open?.({ type: "error", message: translate("sales_orders.create.message.user") });
      return;
    }

    try {
      if (isRpcEnabled("sales")) {
        await salesCheckout({ paymentMethod, lines: toCheckoutLines(cart) });
      } else {
        const { data: orderResponse } = await createOrder({
          resource: "sales_orders",
          values: {
            seller_id: user.id,
            payment_method: paymentMethod,
            total_amount: totalAmount,
          },
        });
        await createOrderItems({
          resource: "sales_order_items",
          values: cart.map((line) => ({
            sales_order_id: orderResponse.id,
            item_id: line.id,
            quantity: line.quantity,
            unit_price: line.retail_price,
          })),
        });
      }
      open?.({ type: "success", message: translate("sales_orders.create.message.success") });
      setCart([]);
      setCartOpen(false);
      await afterSalesCheckout();
    } catch (error) {
      open?.({ type: "error", message: translate(toServiceError(error).translationKey) });
    }
  };

  const isLoading = isCreatingOrder || isCreatingItems;

  const cartPanel = (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ flex: 1, overflowY: "auto", minHeight: 120 }}>
        {cart.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={translate("sales_orders.create.shopCartEmpty")}
            style={{ marginTop: 32 }}
          />
        ) : (
          <List
            dataSource={cart}
            split={false}
            renderItem={(line) => (
              <List.Item style={{ paddingInline: 0 }}>
                <Flex justify="space-between" style={{ width: "100%" }} gap={8}>
                  <div style={{ minWidth: 0 }}>
                    <Text strong ellipsis style={{ display: "block" }}>
                      {line.name}
                    </Text>
                    <Text type="secondary" style={{ fontSize: 12 }} className="numeric">
                      {line.sku ?? "—"} · {formatCurrency(line.retail_price)}
                    </Text>
                  </div>
                  <Space size={4} align="center">
                    <Button
                      size="small"
                      icon={<MinusOutlined />}
                      aria-label="-"
                      onClick={() => handleQuantity(line.id, -1)}
                    />
                    <Text strong className="numeric" style={{ minWidth: 24, textAlign: "center" }}>
                      {line.quantity}
                    </Text>
                    <Button
                      size="small"
                      icon={<PlusOutlined />}
                      aria-label="+"
                      onClick={() => handleQuantity(line.id, 1)}
                    />
                    <Text strong className="numeric" style={{ minWidth: 70, textAlign: "right" }}>
                      {formatCurrency(line.retail_price * line.quantity)}
                    </Text>
                    <Button
                      type="text"
                      danger
                      size="small"
                      icon={<DeleteOutlined />}
                      aria-label={translate("buttons.delete")}
                      onClick={() => setCart(removeFromCart(cart, line.id))}
                    />
                  </Space>
                </Flex>
              </List.Item>
            )}
          />
        )}
      </div>

      <div style={{ borderTop: `1px solid ${token.colorSplit}`, paddingTop: 12 }}>
        <Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
          {translate("sales_orders.fields.payment_method")}
        </Text>
        <Radio.Group
          value={paymentMethod}
          onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}
          optionType="button"
          buttonStyle="solid"
          style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 6, width: "100%" }}
        >
          {PAYMENT_OPTIONS.map((option) => (
            <Radio.Button
              key={option.value}
              value={option.value}
              style={{ flex: "1 1 auto", textAlign: "center" }}
            >
              {translate(option.label)}
            </Radio.Button>
          ))}
        </Radio.Group>
        <Flex justify="space-between" align="baseline" style={{ marginTop: 16 }}>
          <Text>{translate("sales_orders.create.total")}</Text>
          <Title level={2} style={{ margin: 0, fontSize: 28, fontWeight: 700 }} className="numeric">
            <MoneyText value={totalAmount} strong size="lg" />
          </Title>
        </Flex>
        <Button
          type="primary"
          size="large"
          block
          data-testid="checkout"
          onClick={handleCheckout}
          loading={isLoading}
          disabled={cart.length === 0}
          style={{ marginTop: 12, height: 46, fontWeight: 600 }}
        >
          {isLoading
            ? translate("sales_orders.create.isLoading")
            : translate("sales_orders.create.checkout")}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="page-container">
      <PageHeader
        title={translate("sales_orders.titles.create")}
        description={translate("sales_orders.create.description")}
        extra={
          <Button onClick={() => list("sales_orders")}>
            {translate("buttons.backList")}
          </Button>
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={16} xl={17}>
          <Card variant="outlined" styles={{ body: { padding: 16 } }}>
            <Space direction="vertical" size={12} style={{ width: "100%" }}>
              <Input
                data-testid="product-search"
                size="large"
                placeholder={translate("sales_orders.create.placeholder")}
                prefix={<BarcodeOutlined />}
                allowClear
                value={searchTerm}
                onChange={(event) => {
                  setSearchTerm(event.target.value);
                  setPageSize(PAGE_STEP);
                }}
                autoFocus
              />
              <Flex justify="space-between" align="center">
                <Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
                  {translate("sales_orders.create.results", { count: total })}
                </Text>
                {cart.length > 0 && (
                  <Button
                    type="text"
                    icon={<ShoppingCartOutlined />}
                    onClick={() => setCartOpen(true)}
                    className="cart-trigger"
                  >
                    {translate("sales_orders.create.viewCart", { count: itemCount })}
                  </Button>
                )}
              </Flex>

              {itemsError ? (
                <Alert
                  type="error"
                  showIcon
                  data-testid="sales-items-error"
                  message={translate("sales_orders.create.message.loadFailed")}
                  action={
                    <Button size="small" onClick={() => refetch?.()}>
                      {translate("states.retry")}
                    </Button>
                  }
                />
              ) : itemsLoading ? (
                <Flex justify="center" style={{ paddingBlock: 48 }}>
                  <Spin />
                </Flex>
              ) : items.length === 0 ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={translate("sales_orders.create.empty")}
                  style={{ paddingBlock: 32 }}
                />
              ) : (
                <>
                  <Row gutter={[12, 12]}>
                    {items.map((item) => {
                      const inCart = cart.find((line) => line.id === item.id);
                      const stock = item.stock_quantity ?? 0;
                      return (
                        <Col xs={12} sm={8} md={6} xl={6} key={item.id}>
                          <Card
                            hoverable
                            size="small"
                            data-testid={`product-${item.sku}`}
                            onClick={() => handleAdd(item)}
                            styles={{ body: { padding: 12 } }}
                            style={{
                              height: "100%",
                              borderColor: inCart
                                ? token.colorPrimary
                                : token.colorBorder,
                            }}
                          >
                            <Flex
                              justify="space-between"
                              align="start"
                              gap={8}
                              style={{ minHeight: 44 }}
                            >
                              <Text
                                strong
                                style={{
                                  display: "-webkit-box",
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: "vertical",
                                  overflow: "hidden",
                                  fontSize: token.fontSizeSM,
                                }}
                              >
                                {item.name}
                              </Text>
                              {inCart && (
                                <Badge
                                  count={inCart.quantity}
                                  style={{ flexShrink: 0 }}
                                />
                              )}
                            </Flex>
                            <Text
                              type="secondary"
                              className="numeric"
                              style={{ fontSize: 11, display: "block", marginTop: 4 }}
                              ellipsis
                            >
                              {item.sku ?? "—"}
                            </Text>
                            <Flex
                              justify="space-between"
                              align="center"
                              style={{ marginTop: 10 }}
                            >
                              <Text strong className="numeric" style={{ fontSize: 15 }}>
                                {formatCurrency(item.retail_price ?? 0)}
                              </Text>
                              <Tag
                                bordered={false}
                                color={stock < 3 ? "red" : stock < 6 ? "orange" : "green"}
                                style={{ margin: 0, fontSize: 11 }}
                              >
                                {translate("sales_orders.create.stock")} {stock}
                              </Tag>
                            </Flex>
                          </Card>
                        </Col>
                      );
                    })}
                  </Row>
                  {items.length < total && (
                    <Flex justify="center" style={{ marginTop: 4 }}>
                      <Button onClick={() => setPageSize((size) => size + PAGE_STEP)}>
                        {translate("sales_orders.create.loadMore", {
                          count: total - items.length,
                        })}
                      </Button>
                    </Flex>
                  )}
                </>
              )}
            </Space>
          </Card>
        </Col>

        <Col xs={24} lg={8} xl={7}>
          <Card
            variant="outlined"
            style={{
              position: "sticky",
              top: 76,
              height: "calc(100vh - 120px)",
              maxHeight: 760,
            }}
            styles={{ body: { height: "100%", padding: 16, overflow: "hidden" } }}
            className="cart-panel"
            title={
              <Space size={8}>
                <ShoppingOutlined />
                {translate("sales_orders.create.current_order")}
              </Space>
            }
            extra={
              <Text type="secondary" className="numeric">
                {itemCount} {translate("dashboard.pieces", { count: itemCount }).replace(/\d+\s*/, "")}
              </Text>
            }
          >
            {cartPanel}
          </Card>
        </Col>
      </Row>

      {/* 平板/手机：底部结算条 + 抽屉 */}
      <div className="cart-bar no-print">
        <Flex justify="space-between" align="center" gap={12}>
          <div>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {translate("sales_orders.create.itemCount", { count: itemCount })}
            </Text>
            <div style={{ fontSize: 18, fontWeight: 700 }} className="numeric">
              <MoneyText value={totalAmount} strong size="lg" />
            </div>
          </div>
          <Space>
            <Button
              disabled={cart.length === 0}
              onClick={() => setCartOpen(true)}
              icon={<ShoppingCartOutlined />}
            >
              {translate("sales_orders.create.viewCartShort")}
            </Button>
          </Space>
        </Flex>
      </div>

      {cartOpen && (
        <div
          role="dialog"
          aria-label={translate("sales_orders.create.current_order")}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            display: "flex",
            alignItems: "flex-end",
            background: "rgba(15, 23, 42, 0.35)",
          }}
          onClick={() => setCartOpen(false)}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{
              width: "100%",
              maxHeight: "85vh",
              background: token.colorBgElevated,
              borderTopLeftRadius: token.borderRadiusLG,
              borderTopRightRadius: token.borderRadiusLG,
              padding: 16,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <Flex justify="space-between" align="center" style={{ marginBottom: 8 }}>
              <Text strong>{translate("sales_orders.create.current_order")}</Text>
              <Button type="text" onClick={() => setCartOpen(false)}>
                {translate("buttons.cancel")}
              </Button>
            </Flex>
            <div style={{ flex: 1, overflowY: "auto" }}>{cartPanel}</div>
          </div>
        </div>
      )}
    </div>
  );
};
