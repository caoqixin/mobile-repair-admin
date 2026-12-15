import {
  useTable,
  EditButton,
  ShowButton,
  DeleteButton,
  NumberField,
} from "@refinedev/antd";
import {
  Table,
  Form,
  Input,
  Select,
  Card,
  Space,
  Tag,
  Row,
  Col,
  Button,
} from "antd";
import { SearchOutlined } from "@ant-design/icons";
import {
  useTranslate,
  HttpError,
  useCan,
  type CrudFilters,
} from "@refinedev/core";
import { useState } from "react";
import { IInventoryComponent } from "../../interface";
import { useInventoryOptions } from "../../hooks/useInventoryOptions";
import {
  buildComponentFilters,
  normalizeModelIds,
  type ActiveFilter,
  type StockFilter,
} from "../../lib/component";
import { isRpcEnabled } from "../../services/flags";
import {
  ComponentActivateButton,
  ComponentDeleteButton,
  StockOutButton,
} from "../../components/buttons";
import { ListPage, ResponsiveTable, RowActions } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

type ComponentRow = IInventoryComponent & {
  component_compatibility?: Array<{ model_id?: number }> | null;
};

export const InventoryComponentsList = () => {
  const notify = useMutationNotify();
  const translate = useTranslate();
  // 只有按品牌/机型筛选时才用 !inner（PostgREST 只有 inner 才会过滤主表行）；
  // 默认用 left join，让“未关联机型”的配件仍然可见（A15）。
  const [needsInnerJoin, setNeedsInnerJoin] = useState(false);
  const { data: canDelete } = useCan({
    resource: "inventory_components",
    action: "delete",
  });
  const {
    tableProps,
    searchFormProps,
    tableQuery: { isLoading, refetch },
    setCurrentPage,
    pageCount,
    setFilters,
  } = useTable<
    IInventoryComponent,
    HttpError,
    {
      q: string;
      category_id: number;
      brand_id: number;
      model_id: number;
      stock: StockFilter;
      active: ActiveFilter;
    }
  >({
    syncWithLocation: true,
    resource: "inventory_components",
    meta: {
      // 联表查询：分类、供应商
      // 不用 !inner：没有兼容行的配件仍要出现在列表里（A15 孤立记录可见/可修复）
      select:
        `*, categories(id, name), suppliers(id, name), ` +
        `component_compatibility${needsInnerJoin ? "!inner" : ""}(model_id, models(brand_id))`,
    },
    onSearch: (params) => {
      setNeedsInnerJoin(Boolean(params.brand_id) || Boolean(params.model_id));
      return buildFilters(params);
    },
  });

  /**
   * 组装列表过滤器（搜索表单 + 库存/启用快捷筛选共用）。
   *
   * 快捷筛选必须用 `setFilters(filters, "replace")`：refine 默认 merge，
   * 会把上一次的 `stock_quantity=lte.0` 留在过滤器里，导致切回“全部”仍为空。
   */
  const buildFilters = (params: {
    q?: string;
    category_id?: number | null;
    model_id?: number | null;
    brand_id?: number | null;
    stock?: StockFilter;
    active?: ActiveFilter;
  }): CrudFilters => {
    const { q, category_id, model_id, brand_id, stock, active } = params;

    const filters: CrudFilters = [
        ...buildComponentFilters(stock ?? "all", active ?? "active"),
        {
          operator: "or",
          value: [
            { field: "name", operator: "contains", value: q },
            { field: "sku", operator: "contains", value: q },
          ],
        },
        {
          field: "category_id",
          operator: "eq",
          value: category_id,
        },
        {
          field: "component_compatibility.models.brand_id",
          operator: "eq",
          value: brand_id,
        },
        {
          field: "component_compatibility.model_id",
          operator: "eq",
          value: model_id,
        },
    ];

    return filters;
  };

  const applyQuickFilter = (patch: {
    stock?: StockFilter;
    active?: ActiveFilter;
  }) => {
    const values = (searchFormProps.form?.getFieldsValue(true) ?? {}) as Record<
      string,
      unknown
    >;
    searchFormProps.form?.setFieldsValue(patch);
    setFilters(
      buildFilters({
        q: values.q as string | undefined,
        category_id: values.category_id as number | null,
        brand_id: values.brand_id as number | null,
        model_id: values.model_id as number | null,
        stock: (patch.stock ?? values.stock) as StockFilter,
        active: (patch.active ?? values.active) as ActiveFilter,
      }),
      "replace",
    );
  };

  const {
    categorySelectProps,
    brandSelectProps,
    modelSelectProps,
    handleBrandChange,
    selectedBrand,
  } = useInventoryOptions();


  return (
    <ListPage title={translate("inventory_components.titles.list")} resource="inventory_components" loading={isLoading}>
      {/* --- 顶部搜索筛选栏 --- */}
      <Card variant="borderless" styles={{ body: { padding: "24px" } }}>
        <Form
          {...searchFormProps}
          layout="vertical"
          initialValues={{
            q: "",
            category_id: null,
            brand_id: null,
            model_id: null,
            stock: "all",
            active: "active",
          }}
        >
          <Row gutter={[12, 0]}>
            <Col xs={24} md={8} lg={6}>
              <Form.Item
                label={translate("inventory_components.search.label.query")}
                name="q"
              >
                <Input
                  placeholder={translate(
                    "inventory_components.search.placeholder.query",
                  )}
                  prefix={<SearchOutlined />}
                  allowClear
                  onClear={searchFormProps.form?.submit}
                  onPressEnter={searchFormProps.form?.submit}
                />
              </Form.Item>
            </Col>
            <Col xs={12} md={4}>
              <Form.Item
                label={translate("inventory_components.search.label.category")}
                name="category_id"
              >
                <Select
                  {...categorySelectProps}
                  allowClear
                  placeholder={translate(
                    "inventory_components.search.placeholder.category",
                  )}
                  onSearch={undefined}
                  filterOption={true}
                  optionFilterProp="label"
                  onClear={searchFormProps.form?.submit}
                />
              </Form.Item>
            </Col>
            <Col xs={12} md={4}>
              <Form.Item
                label={translate("inventory_components.search.label.brand")}
                name="brand_id"
              >
                <Select
                  {...brandSelectProps}
                  allowClear
                  onClear={searchFormProps.form?.submit}
                  placeholder={translate(
                    "inventory_components.search.placeholder.brand",
                  )}
                  onSearch={undefined}
                  filterOption={true}
                  optionFilterProp="label"
                  onChange={(val) => {
                    // 单选品牌：归一成 number（空值表示清除）
                    const [newBrandIds] = normalizeModelIds(val);

                    // 2. 更新品牌状态
                    handleBrandChange([newBrandIds]);

                    // 3. 使用最新传入的 newBrandIds 来判断，完美避开 state 异步导致的数据不同步
                    if (!newBrandIds) {
                      searchFormProps.form?.setFieldValue("model_id", []);
                    }
                  }}
                />
              </Form.Item>
            </Col>
            <Col xs={12} md={4} lg={6}>
              <Form.Item
                label={translate("inventory_components.search.label.model")}
                name="model_id"
              >
                <Select
                  {...modelSelectProps}
                  allowClear
                  onSearch={undefined}
                  filterOption={true}
                  optionFilterProp="label"
                  placeholder={
                    selectedBrand?.length !== 0
                      ? translate(
                          "inventory_components.search.placeholder.model",
                        )
                      : translate(
                          "inventory_components.search.placeholder.noModel",
                        )
                  }
                  disabled={selectedBrand?.length === 0}
                />
              </Form.Item>
            </Col>
            <Col xs={12} md={4}>
              <Form.Item
                label={translate("inventory_components.search.label.stock")}
                name="stock"
              >
                <Select
                  allowClear
                  options={[
                    { value: "all", label: translate("inventory_components.stock.all") },
                    { value: "in_stock", label: translate("inventory_components.stock.in_stock") },
                    { value: "out_of_stock", label: translate("inventory_components.stock.out_of_stock") },
                  ]}
                  onChange={(value) =>
                    applyQuickFilter({ stock: (value as StockFilter) ?? "all" })
                  }
                  data-testid="component-stock-filter"
                />
              </Form.Item>
            </Col>
            <Col xs={12} md={4}>
              <Form.Item
                label={translate("inventory_components.search.label.active")}
                name="active"
              >
                <Select
                  options={[
                    { value: "active", label: translate("inventory_components.active.only") },
                    { value: "inactive", label: translate("inventory_components.active.inactive") },
                    { value: "all", label: translate("inventory_components.active.all") },
                  ]}
                  onChange={(value) =>
                    applyQuickFilter({
                      active: (value as ActiveFilter) ?? "active",
                    })
                  }
                  data-testid="component-active-filter"
                />
              </Form.Item>
            </Col>
            <Col xs={12} md={4} style={{ display: "flex", alignItems: "flex-end" }}>
              <Form.Item>
                <Button
                  type="primary"
                  icon={<SearchOutlined />}
                  onClick={searchFormProps.form?.submit}
                >
                  {translate("inventory_components.search.label.button")}
                </Button>
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Card>

      {/* --- 表格区域 --- */}
      <ResponsiveTable {...tableProps} rowKey="id">
        <Table.Column
          dataIndex="sku"
          title={translate("inventory_components.fields.sku")}
          width={120}
        />
        <Table.Column
          dataIndex="name"
          title={translate("inventory_components.fields.name")}
          width={250}
          render={(val, record: ComponentRow) => (
            <Space size={4} wrap>
              <span>{val}</span>
              {record.is_active === false && (
                <Tag color="default">
                  {translate("inventory_components.active.inactive_tag")}
                </Tag>
              )}
            </Space>
          )}
        />
        <Table.Column
          dataIndex={["categories", "name"]}
          title={translate("inventory_components.fields.category")}
          render={(val) => (val ? <Tag>{val}</Tag> : "-")}
        />
        <Table.Column
          dataIndex="quality"
          title={translate("inventory_components.fields.quality")}
          render={(val) => {
            const colors: Record<string, string> = {
              original: "gold",
              compatible: "blue",
            };
            return <Tag color={colors[val] || "default"}>{val}</Tag>;
          }}
        />
        <Table.Column
          title={translate("inventory_components.compat.title")}
          render={(_, record: ComponentRow) => {
            const count = record?.component_compatibility?.length ?? 0;
            return count > 0 ? (
              <Tag color="geekblue">
                {translate("inventory_components.compat.count", { count })}
              </Tag>
            ) : (
              <Tag color="warning">
                {translate("inventory_components.compat.empty")}
              </Tag>
            );
          }}
        />
        <Table.Column
          dataIndex="stock_quantity"
          title={translate("inventory_components.fields.stock")}
          render={(val) => (
            <Tag color={val > 0 ? "green" : "red"}>
              {val > 0
                ? `${val} ${translate("inventory_components.fields.inStock")}`
                : translate("inventory_components.fields.outStock")}
            </Tag>
          )}
          sorter
        />
        <Table.Column
          dataIndex="cost_price"
          title={translate("inventory_components.fields.cost")}
          align="right"
          render={(val) => (
            <NumberField
              value={val}
              options={{ style: "currency", currency: "EUR" }}
            />
          )}
        />
        <Table.Column
          dataIndex="suggested_repair_price"
          title={translate("inventory_components.fields.repair_price")}
          align="right"
          render={(val) => (
            <NumberField
              value={val}
              options={{ style: "currency", currency: "EUR" }}
            />
          )}
        />
        <Table.Column
          dataIndex="partner_repair_price"
          title={translate("inventory_components.fields.partner_price")}
          align="right"
          render={(val) => (
            <NumberField
              value={val}
              options={{ style: "currency", currency: "EUR" }}
            />
          )}
        />
        <Table.Column
          title={translate("table.actions")}
          align="center"
          width={250}
          dataIndex="actions"
          render={(_, record: IInventoryComponent) => (
            <RowActions>
              <ShowButton hideText size="small" recordItemId={record.id} />
              <EditButton hideText size="small" recordItemId={record.id} />
              <StockOutButton
                kind="component"
                record={record}
                onDone={() => refetch?.()}
              />
              {canDelete?.can &&
                record.is_active === false &&
                isRpcEnabled("catalog") && (
                  <ComponentActivateButton
                    record={record}
                    onActivated={() => refetch?.()}
                  />
                )}
              {canDelete?.can &&
                (isRpcEnabled("catalog") ? (
                  <ComponentDeleteButton
                    record={record}
                    onDeleted={() => refetch?.()}
                  />
                ) : (
                  <DeleteButton
{...notify.delete("inventory_components")} 
                      hideText
                    size="small"
                    recordItemId={record.id}
                    onSuccess={() => {
                      if (tableProps.dataSource?.length! <= 1) {
                        setCurrentPage(pageCount - 1);
                      }
                    }}
                  />
                ))}
            </RowActions>
          )}
        />
      </ResponsiveTable>
    </ListPage>
  );
};
