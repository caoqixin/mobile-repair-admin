import React, { useMemo, useState } from "react";
import { useTable, useSelect } from "@refinedev/antd";
import { Table, Divider, Select, Typography, Space, Button, Tooltip, Empty, Tag } from "antd";
import {
  SearchOutlined,
  CopyOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
} from "@ant-design/icons";
import { useNotification, useTranslate } from "@refinedev/core";
import { formatCurrency } from "../../lib/utils";
import { PageShell, SectionCard, ResponsiveTable, StatusTag } from "../../components/ui";
import { useAuthStore } from "../../stores/authStore";
import {
  filterQuoteRows,
  quoteCategoryOptions,
  type QuoteStockFilter,
} from "../../lib/quote";

const { Text } = Typography;

/** 伙伴视图行（只含安全字段）。 */
type PartnerQuoteRow = {
  component_id: string;
  component_name?: string | null;
  quality?: string | null;
  in_stock?: boolean;
  category_id?: number | null;
  category_name?: string | null;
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
  const [stockFilter, setStockFilter] = useState<QuoteStockFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<number | null>(null);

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
  } = useTable<QuoteRow>({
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
          select: "*, inventory_components(*, categories(id, name))",
        },
    queryOptions: {
      enabled: !!selectedModel, // 只有选了型号才发请求
    },
  });

  const dataSource = tableProps.dataSource;
  const rows = useMemo(
    () => (dataSource ?? []) as QuoteRow[],
    [dataSource],
  );

  const categoryOptions = useMemo(
    () => quoteCategoryOptions(rows, isPartner),
    [rows, isPartner],
  );

  const filteredRows = useMemo(
    () =>
      filterQuoteRows(rows, { stock: stockFilter, categoryId: categoryFilter }, isPartner),
    [rows, stockFilter, categoryFilter, isPartner],
  );

  const resetFilters = () => {
    setStockFilter("all");
    setCategoryFilter(null);
  };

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
    <PageShell
      title={translate("quote.title")}
      description={translate("quote.description")}
    >
      <SectionCard>
        <div style={{ maxWidth: 560 }}>
          <Select
            {...modelSelectProps}
            data-testid="quote-model"
            showSearch
            placeholder={translate("quote.placeholder")}
            size="large"
            style={{ width: "100%" }}
            filterOption={false}
            suffixIcon={<SearchOutlined />}
            onChange={(val) => {
              setSelectedModel(Number(val) || null);
              resetFilters();
            }}
            notFoundContent={null}
            autoFocus
          />
        </div>

        <Divider style={{ margin: "20px 0 4px" }} />

        {!selectedModel ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={translate("quote.pendingSearch")}
            style={{ paddingBlock: 24 }}
          />
        ) : (
          <>
            <Space size={12} wrap style={{ marginBottom: 16 }}>
              <Space size={6}>
                <Text type="secondary">
                  {translate("quote.filters.stock")}
                </Text>
                <Select
                  size="middle"
                  style={{ width: 150 }}
                  value={stockFilter}
                  onChange={(value) => setStockFilter(value as QuoteStockFilter)}
                  options={[
                    { value: "all", label: translate("quote.filters.stockAll") },
                    { value: "in_stock", label: translate("quote.fields.inStock") },
                    { value: "out_of_stock", label: translate("quote.fields.outStock") },
                  ]}
                  data-testid="quote-stock-filter"
                />
              </Space>
              <Space size={6}>
                <Text type="secondary">
                  {translate("quote.filters.category")}
                </Text>
                <Select
                  size="middle"
                  style={{ width: 190 }}
                  allowClear
                  value={categoryFilter ?? undefined}
                  onChange={(value) => setCategoryFilter(value ?? null)}
                  placeholder={translate("quote.filters.categoryAll")}
                  options={categoryOptions}
                  data-testid="quote-category-filter"
                />
              </Space>
              <Tag className="numeric" data-testid="quote-result-count">
                {translate("quote.filters.count", { count: filteredRows.length })}
              </Tag>
              {(stockFilter !== "all" || categoryFilter !== null) && (
                <Button type="link" size="small" onClick={resetFilters}>
                  {translate("quote.filters.reset")}
                </Button>
              )}
            </Space>
            <ResponsiveTable
              {...tableProps}
              dataSource={filteredRows}
              rowKey={(record) =>
                isPartner ? String(record.component_id) : String(record.id)
              }
              pagination={false}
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
                  <StatusTag
                    label={String(
                      isPartner
                        ? record.quality
                        : record.inventory_components?.quality,
                    ).toUpperCase()}
                    tone={
                      (isPartner ? record.quality : record.inventory_components?.quality) ===
                      "originale"
                        ? "warning"
                        : "neutral"
                    }
                    compact
                  />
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
                  <StatusTag
                    label={`${translate("quote.fields.inStock")}${
                      isPartner
                        ? ""
                        : ` (${record.inventory_components?.stock_quantity})`
                    }`}
                    tone="success"
                    icon={<CheckCircleOutlined />}
                  />
                ) : (
                  <StatusTag
                    label={translate("quote.fields.outStock")}
                    tone="danger"
                    icon={<CloseCircleOutlined />}
                  />
                );
              }}
            />

            {/* 维修报价（内部价格，仅员工可见） */}
            {!isPartner && (
              <Table.Column
                title={translate("quote.fields.retail_price")}
                align="right"
                render={(_, record: QuoteRow) => (
                  <Text strong style={{ fontSize: 18 }}>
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
              render={(_, record: QuoteRow) => (
                <Text
                  strong={isPartner}
                  type={isPartner ? undefined : "secondary"}
                  style={isPartner ? { fontSize: 18 } : { fontSize: 13 }}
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
                <Tooltip title={translate("quote.copyTooltip")}>
                  <Button
                    type="dashed"
                    shape="circle"
                    icon={<CopyOutlined />}
                    onClick={() => handleCopyQuote(record)}
                  />
                </Tooltip>
              )}
            />
            </ResponsiveTable>
          </>
        )}
      </SectionCard>
    </PageShell>
  );
};
