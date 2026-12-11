import React, { useState } from "react";
import { useTable, useSelect } from "@refinedev/antd";
import {
  Table,
  Card,
  Select,
  Typography,
  Tag,
  Space,
  Button,
  Tooltip,
  Empty,
} from "antd";
import {
  SearchOutlined,
  CopyOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { useNotification, useTranslate } from "@refinedev/core";
import { formatCurrency } from "../../lib/utils";
import { useAuthStore } from "../../stores/authStore";

const { Title, Text } = Typography;

/** 伙伴视图行（只含安全字段）。 */
type PartnerQuoteRow = {
  component_id: string;
  component_name?: string | null;
  quality?: string | null;
  in_stock?: boolean;
  price?: number | null;
  brand_name?: string | null;
  model_name?: string | null;
  model_id?: number | null;
  brand_id?: number | null;
};

/** 员工侧联表行（配件档案 + 分类）。 */
type StaffQuoteRow = {
  id: number;
  inventory_components?: {
    sku?: string | null;
    name?: string | null;
    quality?: string | null;
    stock_quantity?: number | null;
    suggested_repair_price?: number | null;
    partner_repair_price?: number | null;
    categories?: { name?: string | null } | null;
  } | null;
};

type QuoteRow = PartnerQuoteRow & Partial<StaffQuoteRow>;

/**
 * 报价页（A09）。
 *
 * - 合作商：只能读 `partner_inventory_view`（名称/质量/是否有货/伙伴价/品牌机型），
 *   看不到成本、精确库存与内部维修报价（数据库已同步收紧）；
 * - 员工/管理员：沿用配件档案，额外显示建议维修价与精确库存。
 */
export const Quote = () => {
  const translate = useTranslate();
  const { open } = useNotification();
  const role = useAuthStore((state) => state.user?.role);
  const isPartner = role === "partner";

  const [selectedModel, setSelectedModel] = useState<number | null>(null);
  const [isSearchEnabled, setIsSearchEnabled] = useState(false);

  // --- 1. 机型搜索 (Select)：伙伴与员工都可读 models（RLS 允许） ---
  const { selectProps: modelSelectProps } = useSelect({
    resource: "models",
    optionLabel: "name",
    optionValue: "id",
    onSearch: (value) => {
      if (value && value.trim().length > 0) {
        setIsSearchEnabled(true); // 开启请求
        return [
          {
            field: "name",
            operator: "contains",
            value,
          },
        ];
      }
      setIsSearchEnabled(false); // 关闭请求
      return [];
    },
    queryOptions: {
      enabled: isSearchEnabled, // false 时完全不发网络请求
    },
  });

  // --- 2. 报价列表 ---
  // 伙伴：伙伴视图（不含成本/精确库存）；员工：配件档案联表查询
  const {
    tableProps,
    tableQuery: { isLoading },
  } = useTable({
    resource: isPartner ? "partner_inventory_view" : "component_compatibility",
    syncWithLocation: false,
    pagination: { mode: "off" }, // 报价列表不分页
    filters: {
      permanent: isPartner
        ? [
            {
              field: "model_id",
              operator: "eq",
              value: selectedModel || -1,
            },
          ]
        : [
            {
              field: "model_id",
              operator: "eq",
              value: selectedModel || -1, // 未选中时传无效ID避免查出数据
            },
          ],
    },
    meta: isPartner
      ? undefined
      : {
          select: "*, inventory_components(*, categories(name))",
        },
    queryOptions: {
      enabled: !!selectedModel, // 只有选了型号才发请求
    },
  });

  // --- 交互逻辑 ---

  // 复制报价文本（等待剪贴板结果，失败时明确报错）
  const handleCopyQuote = async (record: QuoteRow) => {
    const text = isPartner
      ? [
          record.component_name,
          record.brand_name,
          record.model_name,
          typeof record.price === "number" ? formatCurrency(record.price) : "",
        ]
          .filter(Boolean)
          .join(" | ")
      : `${record.inventory_components?.sku ?? ""}`;

    if (!text) return;

    try {
      await navigator.clipboard.writeText(text);
      open?.({
        message: translate("quote.copied"),
        type: "success",
      });
    } catch {
      open?.({
        message: translate("quote.copyFailed"),
        type: "error",
      });
    }
  };

  const recordName = (record: QuoteRow) =>
    isPartner ? record.component_name : record.inventory_components?.name;

  return (
    <div style={{ padding: 12, maxWidth: 1200, margin: "0 auto" }}>
      <Card variant="borderless" className="shadow-sm">
        {/* 顶部极简搜索区 */}
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <Title level={3} style={{ marginBottom: 8 }}>
            <ThunderboltOutlined style={{ color: "#faad14" }} />{" "}
            {translate("quote.title")}
          </Title>
          <Text type="secondary">{translate("quote.description")}</Text>
        </div>

        <div style={{ maxWidth: 500, margin: "0 auto 32px" }}>
          <Select
            {...modelSelectProps}
            data-testid="quote-model"
            showSearch
            placeholder={translate("quote.placeholder")}
            size="large"
            style={{ width: "100%" }}
            filterOption={false}
            suffixIcon={<SearchOutlined />}
            onChange={(val) => setSelectedModel(val as unknown as number)}
            notFoundContent={null}
            autoFocus
          />
        </div>

        {/* 结果展示区 */}
        {!selectedModel ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={translate("quote.pendingSearch")}
            style={{ color: "#999" }}
          />
        ) : (
          <Table
            {...tableProps}
            rowKey={(record) => {
              const row = record as unknown as QuoteRow;
              return isPartner ? String(row.component_id) : String(row.id);
            }}
            pagination={false}
            size="middle"
            loading={isLoading}
            locale={{ emptyText: translate("quote.emptyResult") }}
          >
            {/* 配件名称 */}
            <Table.Column
              title={translate("quote.fields.name")}
              render={(_, record: QuoteRow) => (
                <Space direction="vertical" size={0}>
                  <Text strong style={{ fontSize: 16 }}>
                    {recordName(record)}
                  </Text>
                  {!isPartner && (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {record.inventory_components?.sku}
                    </Text>
                  )}
                  <Tag
                    color={
                      (isPartner ? record.quality : record.inventory_components?.quality) ===
                      "originale"
                        ? "gold"
                        : "blue"
                    }
                  >
                    {(
                      isPartner
                        ? record.quality
                        : record.inventory_components?.quality
                    )?.toUpperCase()}
                  </Tag>
                </Space>
              )}
            />
            {/* 配件分类（仅员工可见） */}
            {!isPartner && (
              <Table.Column
                title={translate("quote.fields.category")}
                render={(_, record: QuoteRow) => (
                  <Text strong style={{ fontSize: 16 }}>
                    {record.inventory_components?.categories?.name}
                  </Text>
                )}
              />
            )}

            {/* 库存状态：伙伴只看到“是否有货” */}
            <Table.Column
              title={translate("quote.fields.quantity")}
              align="center"
              width={110}
              render={(_, record: QuoteRow) => {
                const inStock = isPartner
                  ? record.in_stock === true
                  : (record.inventory_components?.stock_quantity || 0) > 0;
                return inStock ? (
                  <Tag
                    color="success"
                    style={{ width: "100%", textAlign: "center" }}
                  >
                    <CheckCircleOutlined />{" "}
                    {translate("quote.fields.inStock")}
                    {!isPartner &&
                      `(${record.inventory_components?.stock_quantity})`}
                  </Tag>
                ) : (
                  <Tag
                    color="error"
                    style={{ width: "100%", textAlign: "center" }}
                  >
                    <CloseCircleOutlined /> {translate("quote.fields.outStock")}
                  </Tag>
                );
              }}
            />

            {/* 维修报价（内部价格，仅员工可见） */}
            {!isPartner && (
              <Table.Column
                title={translate("quote.fields.retail_price")}
                align="right"
                render={(_, record: QuoteRow) => (
                  <Text strong style={{ fontSize: 20, color: "#3f8600" }}>
                    {formatCurrency(
                      record.inventory_components?.suggested_repair_price ?? 0,
                    )}
                  </Text>
                )}
              />
            )}

            {/* 同行价 */}
            <Table.Column
              title={translate("quote.fields.collabor_price")}
              align="right"
              responsive={["sm"]}
              render={(_, record: QuoteRow) => (
                <Text
                  strong={isPartner}
                  type={isPartner ? undefined : "secondary"}
                  style={
                    isPartner
                      ? { fontSize: 18, color: "#3f8600" }
                      : { fontSize: 13 }
                  }
                >
                  {formatCurrency(
                    (isPartner
                      ? record.price
                      : record.inventory_components?.partner_repair_price) ?? 0,
                  )}
                </Text>
              )}
            />

            {/* 操作 */}
            <Table.Column
              title={translate("table.actions")}
              align="center"
              width={80}
              render={(_, record: QuoteRow) => (
                <Tooltip title={translate("quote.copied")}>
                  <Button
                    type="dashed"
                    shape="circle"
                    icon={<CopyOutlined />}
                    onClick={() => handleCopyQuote(record)}
                  />
                </Tooltip>
              )}
            />
          </Table>
        )}
      </Card>
    </div>
  );
};
