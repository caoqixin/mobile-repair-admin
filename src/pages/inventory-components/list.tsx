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
import { useTranslate, HttpError, useCan } from "@refinedev/core";
import { useState } from "react";
import { IInventoryComponent } from "../../interface";
import { useInventoryOptions } from "../../hooks/useInventoryOptions";
import { normalizeModelIds } from "../../lib/component";
import { isRpcEnabled } from "../../services/flags";
import { ComponentDeleteButton } from "../../components/buttons";
import { ListPage, ResponsiveTable } from "../../components/ui";

type ComponentRow = IInventoryComponent & {
  component_compatibility?: Array<{ model_id?: number }> | null;
};

export const InventoryComponentsList = () => {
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
  } = useTable<
    IInventoryComponent,
    HttpError,
    { q: string; category_id: number; brand_id: number; model_id: number }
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
      const { q, category_id, model_id, brand_id } = params;
      setNeedsInnerJoin(Boolean(brand_id) || Boolean(model_id));

      return [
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
    },
  });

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
          dataIndex="actions"
          render={(_, record: IInventoryComponent) => (
            <Space>
              <ShowButton hideText size="small" recordItemId={record.id} />
              <EditButton hideText size="small" recordItemId={record.id} />
              {canDelete?.can &&
                (isRpcEnabled("catalog") ? (
                  <ComponentDeleteButton
                    record={record}
                    onDeleted={() => refetch?.()}
                  />
                ) : (
                  <DeleteButton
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
            </Space>
          )}
        />
      </ResponsiveTable>
    </ListPage>
  );
};
