import { useState } from "react";
import {
  useModalForm,
  useTable,
  DeleteButton,
  EditButton as BrandEditButton,
} from "@refinedev/antd";
import {
  Button,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Segmented,
  Space,
  Table,
  Typography,
} from "antd";
import {
  HttpError,
  useCan,
  useNavigation,
  useParsed,
  useShow,
  useTranslate,
} from "@refinedev/core";
import { PlusOutlined, SearchOutlined } from "@ant-design/icons";
import type { IDeviceModel } from "../../interface";
import { ErrorState, PageShell, ResponsiveTable, RowActions, SectionCard, StatusTag } from "../../components/ui";
import { useMutationNotify } from "../../hooks/useMutationNotify";

/**
 * 品牌详情：品牌信息 + 该品牌下的机型管理。
 *
 * 设计意图（8.x 重构）：列表页只负责「品牌」，进入品牌后集中管理机型，
 * 避免把品牌和机型混在同一张表里（原名“设备型号”容易误解）。
 */
export const DeviceModelShow = () => {
  const translate = useTranslate();
  const notify = useMutationNotify();
  const { list } = useNavigation();
  const { id } = useParsed();

  const { data: canManage } = useCan({
    resource: "device_models",
    action: "edit",
  });

  const { query } = useShow({
    resource: "brands",
    id,
  });
  const brand = query?.data?.data as { id?: number; name?: string } | undefined;

  const [search, setSearch] = useState("");

  const { tableProps, tableQuery } = useTable<IDeviceModel, HttpError>({
    resource: "models",
    syncWithLocation: false,
    pagination: { pageSize: 20 },
    filters: {
      permanent: [
        { field: "brand_id", operator: "eq", value: id },
        ...(search
          ? [{ field: "name", operator: "contains" as const, value: search }]
          : []),
      ],
    },
    sorters: { initial: [{ field: "name", order: "asc" }] },
  });

  const createModal = useModalForm({
    resource: "models",
    action: "create",
    defaultVisible: false,
    redirect: false,
    ...notify.create("models"),
    onMutationSuccess: () => tableQuery.refetch(),
  });

  const editModal = useModalForm({
    resource: "models",
    action: "edit",
    redirect: false,
    ...notify.update("models"),
    onMutationSuccess: () => tableQuery.refetch(),
  });

  const openCreate = () => {
    createModal.form.setFieldsValue({
      brand_id: Number(id),
      name: undefined,
      code: undefined,
      is_tablet: false,
      release_year: undefined,
    });
    createModal.show();
  };

  const total = tableProps.dataSource?.length ?? 0;

  return (
    <PageShell
      title={brand?.name ?? translate("brands.titles.brandList")}
      description={translate("brands.show.description", { count: total })}
      onBack={() => list("device_models")}
      backLabel={translate("buttons.backList")}
      loading={query?.isLoading}
      extra={
        canManage?.can ? (
          <BrandEditButton
            size="middle"
            resource="device_models"
            recordItemId={id}
          >
            {translate("brands.actions.editBrand")}
          </BrandEditButton>
        ) : null
      }
    >
      {query?.isError ? (
        <SectionCard title={translate("brands.show.brandCard")}>
          <ErrorState
            title={translate("errors.not_found")}
            description={translate("brands.show.loadFailed")}
            onRetry={() => query?.refetch()}
          />
        </SectionCard>
      ) : (
        <Space direction="vertical" size={16} style={{ width: "100%" }}>
          <SectionCard title={translate("brands.show.brandCard")}>
            <Row gutter={[24, 12]}>
              <Col xs={24} md={8}>
                <Typography.Text type="secondary">
                  {translate("brands.fields.name")}
                </Typography.Text>
                <div>
                  <Typography.Text strong style={{ fontSize: 16 }}>
                    {brand?.name ?? "—"}
                  </Typography.Text>
                </div>
              </Col>
              <Col xs={12} md={8}>
                <Typography.Text type="secondary">
                  {translate("brands.show.modelCount")}
                </Typography.Text>
                <div className="numeric">{total}</div>
              </Col>
              <Col xs={12} md={8}>
                <Typography.Text type="secondary">
                  {translate("brands.fields.id")}
                </Typography.Text>
                <div className="numeric">{brand?.id ?? "—"}</div>
              </Col>
            </Row>
          </SectionCard>

          <SectionCard
            title={translate("brands.models.title")}
            extra={
              <Space size={8} wrap>
                <Input
                  allowClear
                  value={search}
                  prefix={<SearchOutlined />}
                  placeholder={translate("brands.models.searchPlaceholder")}
                  style={{ width: 240 }}
                  onChange={(event) => setSearch(event.target.value)}
                  onPressEnter={() => tableQuery.refetch()}
                  onClear={() => setSearch("")}
                  data-testid="model-search"
                />
                {canManage?.can && (
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={openCreate}
                    data-testid="model-create"
                  >
                    {translate("brands.models.create.title")}
                  </Button>
                )}
              </Space>
            }
          >
            <ResponsiveTable
              {...tableProps}
              rowKey="id"
              pagination={{ ...tableProps.pagination, position: ["bottomRight"], size: "small" }}
              loading={tableQuery.isLoading}
              locale={{ emptyText: translate("brands.models.empty") }}
            >
              <Table.Column
                dataIndex="name"
                title={translate("brands.models.fields.name")}
                render={(value: string) => (
                  <Typography.Text strong>{value}</Typography.Text>
                )}
              />
              <Table.Column
                dataIndex="code"
                title={translate("brands.models.fields.code")}
                width={140}
                responsive={["md"]}
                render={(value: string | null) =>
                  value ? <span className="numeric">{value}</span> : "—"
                }
              />
              <Table.Column
                dataIndex="is_tablet"
                title={translate("brands.models.fields.deviceType")}
                width={110}
                render={(value: boolean) => (
                  <StatusTag
                    label={translate(
                      value ? "brands.models.options.tablet" : "brands.models.options.phone",
                    )}
                    tone={value ? "info" : "neutral"}
                    compact
                  />
                )}
              />
              <Table.Column
                dataIndex="release_year"
                title={translate("brands.models.fields.year")}
                width={110}
                responsive={["lg"]}
                render={(value: number | null) =>
                  value ? <span className="numeric">{value}</span> : "—"
                }
              />
              <Table.Column
                title={translate("table.actions")}
                dataIndex="actions"
                width={150}
                render={(_, record: IDeviceModel) => (
                  <RowActions>
                    {canManage?.can && (
                      <Button
                        size="small"
                        onClick={() => editModal.show(String(record.id))}
                        data-testid="model-edit"
                      >
                        {translate("buttons.edit")}
                      </Button>
                    )}
                  </RowActions>
                )}
              />
              <Table.Column
                title=""
                width={60}
                render={(_, record: IDeviceModel) =>
                  canManage?.can ? (
                    <DeleteButton
                      {...notify.delete("models")}
                      hideText
                      size="small"
                      resource="models"
                      recordItemId={record.id}
                      onSuccess={() => tableQuery.refetch()}
                    />
                  ) : null
                }
              />
            </ResponsiveTable>
          </SectionCard>
        </Space>
      )}

      <Modal
        {...createModal.modalProps}
        title={translate("brands.models.create.title")}
        okText={translate("buttons.save")}
        cancelText={translate("buttons.cancel")}
        destroyOnHidden
      >
        <Form {...createModal.formProps} layout="vertical">
          <Form.Item name="brand_id" hidden>
            <InputNumber />
          </Form.Item>
          <Form.Item
            label={translate("brands.models.fields.name")}
            name="name"
            rules={[{ required: true }]}
          >
            <Input size="large" autoFocus data-testid="model-name" />
          </Form.Item>
          <Form.Item label={translate("brands.models.fields.code")} name="code">
            <Input size="large" placeholder="A2890" data-testid="model-code" />
          </Form.Item>
          <Form.Item
            label={translate("brands.models.fields.deviceType")}
            name="is_tablet"
            initialValue={false}
          >
            <Segmented
              options={[
                { value: false, label: translate("brands.models.options.phone") },
                { value: true, label: translate("brands.models.options.tablet") },
              ]}
            />
          </Form.Item>
          <Form.Item label={translate("brands.models.fields.year")} name="release_year">
            <InputNumber size="large" min={1990} max={2100} style={{ width: 160 }} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        {...editModal.modalProps}
        title={translate("brands.models.edit.title")}
        okText={translate("buttons.save")}
        cancelText={translate("buttons.cancel")}
        destroyOnHidden
      >
        <Form {...editModal.formProps} layout="vertical">
          <Form.Item
            label={translate("brands.models.fields.name")}
            name="name"
            rules={[{ required: true }]}
          >
            <Input size="large" autoFocus data-testid="model-edit-name" />
          </Form.Item>
          <Form.Item label={translate("brands.models.fields.code")} name="code">
            <Input size="large" data-testid="model-edit-code" />
          </Form.Item>
          <Form.Item label={translate("brands.models.fields.deviceType")} name="is_tablet">
            <Segmented
              options={[
                { value: false, label: translate("brands.models.options.phone") },
                { value: true, label: translate("brands.models.options.tablet") },
              ]}
            />
          </Form.Item>
          <Form.Item label={translate("brands.models.fields.year")} name="release_year">
            <InputNumber size="large" min={1990} max={2100} style={{ width: 160 }} />
          </Form.Item>
        </Form>
      </Modal>
    </PageShell>
  );
};
