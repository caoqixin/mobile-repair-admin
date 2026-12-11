import { useShow, useTranslate, useOne } from "@refinedev/core";
import { Show, DateField } from "@refinedev/antd";
import {
  Card,
  Col,
  Descriptions,
  Divider,
  Row,
  Skeleton,
  Statistic,
  Tag,
  Typography,
} from "antd";
import {
  AppstoreOutlined,
  BarcodeOutlined,
  DropboxOutlined,
  MobileOutlined,
  ShopOutlined,
} from "@ant-design/icons";
import { getQualityColor } from "../../lib/utils";

export const InventoryComponentsShow = () => {
  const translate = useTranslate();
  const {
    result: record,
    query: { isLoading },
  } = useShow({
    meta: {
      // 不用 !inner：没有兼容行的配件也要能查看（A15）
      select: "*, component_compatibility(id, model_id, models(name))",
    },
  });

  const {
    result: categoryData,
    query: { isLoading: categoryIsLoading },
  } = useOne({
    resource: "categories",
    id: record?.category_id || "",
    queryOptions: {
      enabled: !!record,
    },
  });

  const {
    result: supplierData,
    query: { isLoading: supplierIsLoading },
  } = useOne({
    resource: "suppliers",
    id: record?.supplier_id || "",
    queryOptions: {
      enabled: !!record,
    },
  });

  const categoryName = categoryData?.name;
  const supplierName = supplierData?.name;

  return (
    <Show
      isLoading={isLoading}
      title={translate("inventory_components.titles.show")}
    >
      {/* 顶部：核心识别信息 */}
      <div style={{ marginBottom: 24 }}>
        <Typography.Title level={3} style={{ margin: 0 }}>
          {record?.name || <Skeleton.Input active size="small" />}
        </Typography.Title>
        <Tag
          icon={<BarcodeOutlined />}
          color="geekblue"
          style={{ marginTop: 8 }}
        >
          SKU: {record?.sku}
        </Tag>
      </div>

      <Row gutter={[24, 24]}>
        {/* 左侧：基本属性 */}
        <Col xs={24} lg={16}>
          <Card
            title={translate("inventory_components.titles.detail")}
            variant="borderless"
            className="shadow-sm"
          >
            <Descriptions
              column={1}
              styles={{ label: { width: "120px", fontWeight: "bold" } }}
            >
              <Descriptions.Item
                label={translate("inventory_components.fields.category")}
              >
                {categoryIsLoading ? (
                  <Skeleton.Input size="small" active />
                ) : (
                  <span>
                    <AppstoreOutlined
                      style={{ marginRight: 8, color: "var(--ant-color-primary)" }}
                    />
                    {categoryName}
                  </span>
                )}
              </Descriptions.Item>

              <Descriptions.Item
                label={translate("inventory_components.fields.supplier")}
              >
                {supplierIsLoading ? (
                  <Skeleton.Input size="small" active />
                ) : (
                  <span>
                    <ShopOutlined
                      style={{ marginRight: 8, color: "var(--ant-color-text-tertiary)" }}
                    />
                    {supplierName}
                  </span>
                )}
              </Descriptions.Item>

              <Descriptions.Item
                label={translate("inventory_components.fields.quality")}
              >
                <Tag color={getQualityColor(record?.quality)}>
                  {record?.quality}
                </Tag>
              </Descriptions.Item>

              <Descriptions.Item
                label={translate("inventory_components.fields.created_at")}
              >
                <DateField
                  value={record?.created_at}
                  format="YYYY-MM-DD HH:mm"
                />
              </Descriptions.Item>
            </Descriptions>
          </Card>

          <Card
            title={translate("inventory_components.titles.compatible_model")}
            variant="borderless"
            className="shadow-sm"
          >
            <Descriptions
              column={1}
              styles={{ label: { width: "120px", fontWeight: "bold" } }}
            >
              <Descriptions.Item
                label={translate("inventory_components.labels.models")}
              >
                {(record?.component_compatibility ?? []).length === 0 ? (
                  <Tag color="warning">
                    {translate("inventory_components.compat.empty")}
                  </Tag>
                ) : (
                  (record?.component_compatibility ?? []).map(
                    (models: { id?: number; models?: { name?: string } }) => (
                      <Tag
                        key={models.id ?? models.models?.name}
                        icon={<MobileOutlined />}
                      >
                        {models.models?.name}
                      </Tag>
                    ),
                  )
                )}
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>

        {/* 右侧：库存与财务 (高亮显示) */}
        <Col xs={24} lg={8}>
          <Card
            title={translate("inventory_components.titles.stock_price")}
            variant="borderless"
            style={{ height: "100%" }}
            styles={{ header: { backgroundColor: "var(--ant-color-fill-alter)" } }}
          >
            {/* 库存展示 */}
            <div style={{ textAlign: "center", marginBottom: 20 }}>
              <Statistic
                title={translate("inventory_components.fields.stock")}
                value={record?.stock_quantity}
                prefix={<DropboxOutlined />}
                valueStyle={{
                  color:
                    (record?.stock_quantity || 0) < 5 ? "var(--ant-color-error)" : "var(--ant-color-success)",
                }}
              />
              {(record?.stock_quantity || 0) < 5 && (
                <Tag color="error">
                  {translate("inventory_components.text.sold_out")}
                </Tag>
              )}
            </div>

            <Divider />

            {/* 价格展示 */}
            <Descriptions column={1} size="small">
              <Descriptions.Item
                label={translate("inventory_components.labels.cost_price")}
              >
                <Statistic
                  value={record?.cost_price}
                  precision={2}
                  prefix="€"
                  valueStyle={{ fontSize: 16 }}
                />
              </Descriptions.Item>

              <Descriptions.Item
                label={translate(
                  "inventory_components.labels.suggested_repair_price",
                )}
              >
                <Statistic
                  value={record?.suggested_repair_price}
                  precision={2}
                  prefix="€"
                  valueStyle={{
                    color: "var(--ant-color-primary)",
                    fontSize: 20,
                    fontWeight: "bold",
                  }}
                />
              </Descriptions.Item>

              <Descriptions.Item
                label={translate(
                  "inventory_components.labels.partner_repair_price",
                )}
              >
                <Statistic
                  value={record?.partner_repair_price}
                  precision={2}
                  prefix="€"
                  valueStyle={{ color: "var(--ant-color-warning)", fontSize: 16 }}
                />
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>
      </Row>
    </Show>
  );
};
