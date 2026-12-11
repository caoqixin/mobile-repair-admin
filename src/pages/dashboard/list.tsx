import React, { Suspense, useMemo, useState } from "react";
import { useList, useNavigation, useTranslate } from "@refinedev/core";
import {
  Button,
  Col,
  Divider,
  Empty,
  Flex,
  List,
  Progress,
  Row,
  Space,
  Skeleton,
  Spin,
  Tag,
  Typography,
  theme,
} from "antd";
import {
  CalendarOutlined,
  DollarCircleOutlined,
  InboxOutlined,
  MobileOutlined,
  ReloadOutlined,
  RightOutlined,
  SyncOutlined,
  ToolOutlined,
  TrophyFilled,
  WalletOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";

import {
  ErrorState,
  Field,
  MoneyText,
  PageShell,
  SectionCard,
  StatCard,
} from "../../components/ui";
import {
  REPAIR_STATUS_GROUPS,
  groupRepairStatusCounts,
} from "../../lib/finance";
import {
  hasUnknownCost,
  pickInventoryStats,
  pickMonthStats,
  pickYearStats,
  toMonthlySeries,
  toOverview,
  toStatusCounts,
  toTopModels,
} from "../../lib/dashboard";
import type {
  IBusinessOverview,
  IInventorySummary,
  IMonthlyStats,
  IStatusStats,
  ITopModels,
  IYearlyStats,
} from "../../interface";

const YearlyDataModal = React.lazy(() =>
  import("../../components/modals").then((module) => ({
    default: module.YearlyDataModal,
  })),
);
const MonthlyDataModal = React.lazy(() =>
  import("../../components/modals").then((module) => ({
    default: module.MonthlyDataModal,
  })),
);
const ModelsDataModal = React.lazy(() =>
  import("../../components/modals").then((module) => ({
    default: module.ModelsDataModal,
  })),
);
const MonthlyRevenue = React.lazy(() =>
  import("../../components/charts").then((module) => ({
    default: module.MonthlyRevenue,
  })),
);
const FaultStats = React.lazy(() =>
  import("../../components/charts").then((module) => ({
    default: module.FaultStats,
  })),
);

const { Text } = Typography;

type ModalKey = "yearly" | "monthly" | "models" | null;

/**
 * Dashboard（第六阶段 6.5）。
 *
 * 设计原则：
 * - 先回答“今天/今年赚了多少、还有多少活、多少钱没取”，再给趋势与排行；
 * - 口径不变（`v_business_overview` 与 `dashboard_*` 视图，第四阶段确认）；
 * - 查询失败显示错误 + 重试，不把失败渲染成 0（A22）；
 * - 成本缺失显示“未知成本”提示，不用 0 顶替（A16）。
 */
export const Dashboard = () => {
  const translate = useTranslate();
  const { list } = useNavigation();
  const { token } = theme.useToken();
  const [openModal, setOpenModal] = useState<ModalKey>(null);

  const overviewQuery = useList<IBusinessOverview>({
    resource: "v_business_overview",
    pagination: { mode: "off" },
  });
  const monthlyQuery = useList<IMonthlyStats>({
    resource: "dashboard_monthly_stats",
    pagination: { mode: "off" },
    sorters: [{ field: "month_str", order: "asc" }],
    filters: [{ field: "year", operator: "eq", value: dayjs().year() }],
  });
  const yearlyQuery = useList<IYearlyStats>({
    resource: "dashboard_yearly_stats",
    pagination: { mode: "off" },
    sorters: [{ field: "year", order: "desc" }],
  });
  const statusQuery = useList<IStatusStats>({
    resource: "dashboard_status_stats",
    pagination: { mode: "off" },
  });
  const modelsQuery = useList<ITopModels>({
    resource: "dashboard_top_models",
    pagination: { mode: "off" },
  });
  const inventoryQuery = useList<IInventorySummary>({
    resource: "dashboard_inventory_summary",
    pagination: { mode: "off" },
  });

  const overview = toOverview(overviewQuery.query.data?.data?.[0]);
  const statusCounts = useMemo(
    () => toStatusCounts(statusQuery.query.data?.data),
    [statusQuery.query.data],
  );
  const groups = useMemo(
    () => groupRepairStatusCounts(statusCounts),
    [statusCounts],
  );
  const activeCount = useMemo(
    () =>
      groups
        .filter((group) => ["pending", "approved", "in_progress"].includes(group.key))
        .reduce((sum, group) => sum + group.value, 0),
    [groups],
  );
  const completedCount = useMemo(
    () => groups.find((group) => group.key === "completed")?.value ?? 0,
    [groups],
  );
  const topModels = useMemo(
    () => toTopModels(modelsQuery.query.data?.data),
    [modelsQuery.query.data],
  );
  const components = useMemo(
    () => pickInventoryStats(inventoryQuery.query.data?.data, "components"),
    [inventoryQuery.query.data],
  );
  const items = useMemo(
    () => pickInventoryStats(inventoryQuery.query.data?.data, "items"),
    [inventoryQuery.query.data],
  );
  const monthlySeries = useMemo(
    () => toMonthlySeries(monthlyQuery.query.data?.data, dayjs().year()),
    [monthlyQuery.query.data],
  );
  const yearStats = useMemo(
    () => pickYearStats(yearlyQuery.query.data?.data, dayjs().year()),
    [yearlyQuery.query.data],
  );
  const monthStats = useMemo(
    () => pickMonthStats(monthlyQuery.query.data?.data, dayjs().month() + 1),
    [monthlyQuery.query.data],
  );

  const loading = overviewQuery.query.isLoading;
  const overviewFailed = overviewQuery.query.isError;
  const sidebarFailed =
    statusQuery.query.isError ||
    modelsQuery.query.isError ||
    inventoryQuery.query.isError;
  const chartFailed = monthlyQuery.query.isError;

  const refetchAll = () => {
    overviewQuery.query.refetch?.();
    monthlyQuery.query.refetch?.();
    statusQuery.query.refetch?.();
    modelsQuery.query.refetch?.();
    inventoryQuery.query.refetch?.();
  };

  const maxModelCount = topModels[0]?.repair_count || 1;
  const statusTotal = groups.reduce((sum, group) => sum + group.value, 0);
  const pendingPickup = overview?.pending_pickup_amount ?? 0;

  return (
    <PageShell
      title={translate("dashboard.title")}
      description={translate("dashboard.description")}
      loading={loading && !overview}
      extra={
        <Button icon={<ReloadOutlined />} onClick={refetchAll}>
          {translate("buttons.refresh")}
        </Button>
      }
    >
      {overviewFailed ? (
        <SectionCard>
          <ErrorState onRetry={() => overviewQuery.query.refetch?.()} />
        </SectionCard>
      ) : (
        <>
          {/* 第一层：经营结果 */}
          <Row gutter={[16, 16]}>
            <Col xs={24} sm={12} xl={6}>
              <StatCard
                title={translate("dashboard.kpi.year_income", {
                  year: dayjs().year(),
                })}
                value={<MoneyText value={overview?.year_income ?? 0} strong />}
                icon={<DollarCircleOutlined />}
                tone="success"
                hint={translate("dashboard.kpi.year_income_hint")}
                onClick={() => setOpenModal("yearly")}
              />
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <StatCard
                title={translate("dashboard.kpi.month_income", {
                  month: dayjs().month() + 1,
                })}
                value={<MoneyText value={overview?.month_income ?? monthStats.revenue} strong />}
                icon={<CalendarOutlined />}
                tone="primary"
                hint={translate("dashboard.kpi.month_income_hint", {
                  count: monthStats.repairCount,
                })}
                onClick={() => setOpenModal("monthly")}
              />
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <StatCard
                title={translate("dashboard.kpi.active")}
                value={activeCount}
                unit={translate("dashboard.count")}
                icon={<SyncOutlined />}
                tone="warning"
                hint={translate("dashboard.kpi.active_hint", {
                  count: completedCount,
                })}
                onClick={() => list("repair_orders")}
              />
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <StatCard
                title={translate("dashboard.kpi.pending_pickup")}
                value={<MoneyText value={pendingPickup} strong />}
                icon={<WalletOutlined />}
                tone={pendingPickup > 0 ? "warning" : "default"}
                hint={translate("dashboard.kpi.pending_pickup_hint", {
                  count: overview?.pending_pickup_count ?? 0,
                })}
              />
            </Col>
          </Row>

          {/* 第二层：收入结构 + 库存 */}
          <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
            <Col xs={24} lg={16}>
              <SectionCard
                title={translate("dashboard.sections.income")}
                description={translate("dashboard.sections.income_desc")}
                extra={
                  hasUnknownCost(overview) && (
                    <Tag color="warning">
                      {translate("dashboard.overview.unknown_cost", {
                        parts: overview?.unknown_cost_parts ?? 0,
                        sales: overview?.unknown_cost_sales ?? 0,
                      })}
                    </Tag>
                  )
                }
                style={{ height: "100%" }}
              >
                {overviewQuery.query.isError ? (
                  <ErrorState compact onRetry={() => overviewQuery.query.refetch?.()} />
                ) : (
                  <Row gutter={[16, 16]}>
                    <Col xs={12} md={6}>
                      <Field
                        label={translate("dashboard.overview.repair_income")}
                        value={<MoneyText value={overview?.year_repair_income} strong />}
                      />
                    </Col>
                    <Col xs={12} md={6}>
                      <Field
                        label={translate("dashboard.overview.retail_income")}
                        value={<MoneyText value={overview?.year_retail_income} strong />}
                      />
                    </Col>
                    <Col xs={12} md={6}>
                      <Field
                        label={translate("dashboard.overview.manual_income")}
                        value={<MoneyText value={overview?.year_manual_income} strong />}
                      />
                    </Col>
                    <Col xs={12} md={6}>
                      <Field
                        label={translate("dashboard.overview.year_expense")}
                        value={<MoneyText value={overview?.year_expense} strong />}
                      />
                    </Col>
                  </Row>
                )}
                <Divider style={{ margin: "14px 0" }} />
                <Row gutter={[16, 16]}>
                  <Col xs={24} sm={12}>
                    <Space align="center" size={10}>
                      <ToolOutlined style={{ color: token.colorTextTertiary }} />
                      <div>
                        <Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
                          {translate("dashboard.kpi.parts")}
                        </Text>
                        <div>
                          <MoneyText value={components.value} strong />{" "}
                          <Text type="secondary">
                            {translate("dashboard.pieces", {
                              count: components.quantity,
                            })}
                          </Text>
                        </div>
                      </div>
                    </Space>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Space align="center" size={10}>
                      <InboxOutlined style={{ color: token.colorTextTertiary }} />
                      <div>
                        <Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
                          {translate("dashboard.kpi.retail")}
                        </Text>
                        <div>
                          <MoneyText value={items.value} strong />{" "}
                          <Text type="secondary">
                            {translate("dashboard.pieces", {
                              count: items.quantity,
                            })}
                          </Text>
                        </div>
                      </div>
                    </Space>
                  </Col>
                </Row>
              </SectionCard>
            </Col>
            <Col xs={24} lg={8}>
              <SectionCard
                title={translate("dashboard.sections.inventory")}
                description={translate("dashboard.sections.inventory_desc")}
                style={{ height: "100%" }}
              >
                {sidebarFailed ? (
                  <ErrorState compact onRetry={refetchAll} />
                ) : (
                  <Space direction="vertical" size={14} style={{ width: "100%" }}>
                    <div>
                      <Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
                        {translate("dashboard.overview.inventory_value")}
                      </Text>
                      <div style={{ fontSize: 22, fontWeight: 650 }}>
                        <MoneyText value={overview?.inventory_value ?? 0} strong size="lg" />
                      </div>
                    </div>
                    <div>
                      <Flex justify="space-between" style={{ marginBottom: 4 }}>
                        <Text type="secondary">
                          {translate("dashboard.kpi.parts")}
                        </Text>
                        <MoneyText value={components.value} size="sm" />
                      </Flex>
                      <Progress
                        percent={
                          overview?.inventory_value
                            ? Math.round(
                                (components.value / overview.inventory_value) * 100,
                              )
                            : 0
                        }
                        showInfo={false}
                        size="small"
                        strokeColor={token.colorPrimary}
                      />
                    </div>
                    <div>
                      <Flex justify="space-between" style={{ marginBottom: 4 }}>
                        <Text type="secondary">
                          {translate("dashboard.kpi.retail")}
                        </Text>
                        <MoneyText value={items.value} size="sm" />
                      </Flex>
                      <Progress
                        percent={
                          overview?.inventory_value
                            ? Math.round(
                                (items.value / overview.inventory_value) * 100,
                              )
                            : 0
                        }
                        showInfo={false}
                        size="small"
                        strokeColor={token.colorPrimary}
                      />
                    </div>
                    <Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
                      {translate("dashboard.sections.inventory_foot", {
                        repairs: yearStats.repairCount,
                      })}
                    </Text>
                  </Space>
                )}
              </SectionCard>
            </Col>
          </Row>

          {/* 第三层：趋势 + 状态 */}
          <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
            <Col xs={24} xl={16}>
              <SectionCard
                title={translate("dashboard.chart.income", { year: dayjs().year() })}
                description={translate("dashboard.chart.income_desc")}
                extra={
                  <Button type="link" size="small" onClick={() => setOpenModal("yearly")}>
                    {translate("dashboard.chart.buttons.last_year")}
                  </Button>
                }
                style={{ height: "100%" }}
              >
                {chartFailed ? (
                  <ErrorState compact onRetry={() => monthlyQuery.query.refetch?.()} />
                ) : (
                  <Suspense fallback={<Spin />}>
                    <MonthlyRevenue data={monthlySeries} />
                  </Suspense>
                )}
              </SectionCard>
            </Col>
            <Col xs={24} xl={8}>
              <SectionCard
                title={translate("dashboard.chart.status")}
                description={translate("dashboard.chart.status_desc")}
                style={{ height: "100%" }}
              >
                {sidebarFailed ? (
                  <ErrorState compact onRetry={refetchAll} />
                ) : statusTotal === 0 ? (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={translate("states.empty")}
                  />
                ) : (
                  <List
                    size="small"
                    split={false}
                    dataSource={groups}
                    renderItem={(group) => {
                      const meta = REPAIR_STATUS_GROUPS.find((item) => item.key === group.key);
                      const percent = statusTotal
                        ? Math.round((group.value / statusTotal) * 100)
                        : 0;
                      return (
                        <List.Item style={{ padding: "8px 0" }}>
                          <div style={{ width: "100%" }}>
                            <Flex justify="space-between" align="center">
                              <Space size={8}>
                                <span
                                  aria-hidden
                                  style={{
                                    width: 8,
                                    height: 8,
                                    borderRadius: 2,
                                    background: meta?.color,
                                    display: "inline-block",
                                  }}
                                />
                                <Text>
                                  {translate(meta?.labelKey ?? "dashboard.count")}
                                </Text>
                              </Space>
                              <Text strong className="numeric">
                                {group.value}
                              </Text>
                            </Flex>
                            <Progress
                              percent={percent}
                              showInfo={false}
                              size="small"
                              strokeColor={meta?.color}
                              style={{ marginTop: 4 }}
                            />
                          </div>
                        </List.Item>
                      );
                    }}
                  />
                )}
              </SectionCard>
            </Col>
          </Row>

          {/* 第四层：排行 + 故障 */}
          <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
            <Col xs={24} xl={12}>
              <SectionCard
                title={
                  <Space size={8}>
                    <MobileOutlined />
                    {translate("dashboard.top")}
                  </Space>
                }
                description={translate("dashboard.top_desc")}
                extra={
                  topModels.length > 5 && (
                    <Button type="link" size="small" onClick={() => setOpenModal("models")}>
                      {translate("dashboard.rank")} <RightOutlined />
                    </Button>
                  )
                }
                style={{ height: "100%" }}
              >
                {sidebarFailed ? (
                  <ErrorState compact onRetry={refetchAll} />
                ) : topModels.length === 0 ? (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={translate("states.empty")}
                  />
                ) : (
                  <List
                    size="small"
                    split={false}
                    dataSource={topModels.slice(0, 5)}
                    renderItem={(item, index) => (
                      <List.Item style={{ padding: "8px 0" }}>
                        <div style={{ width: "100%" }}>
                          <Flex justify="space-between" align="center">
                            <Space size={8}>
                              {index < 3 ? (
                                <TrophyFilled style={{ color: "#d4a017" }} />
                              ) : (
                                <Tag style={{ margin: 0 }}>#{index + 1}</Tag>
                              )}
                              <Text>{item.model_name}</Text>
                            </Space>
                            <Text strong className="numeric">
                              {item.repair_count}
                            </Text>
                          </Flex>
                          <Progress
                            percent={Math.round((item.repair_count / maxModelCount) * 100)}
                            showInfo={false}
                            size="small"
                            strokeColor={token.colorPrimary}
                            style={{ marginTop: 4 }}
                          />
                        </div>
                      </List.Item>
                    )}
                  />
                )}
              </SectionCard>
            </Col>
            <Col xs={24} xl={12}>
              <Suspense
                fallback={
                  <SectionCard title={translate("dashboard.fault_stats")}>
                    <Skeleton active paragraph={{ rows: 6 }} />
                  </SectionCard>
                }
              >
                <FaultStats />
              </Suspense>
            </Col>
          </Row>

          <Suspense fallback={<Spin />}>
            <YearlyDataModal
              open={openModal === "yearly"}
              onCanel={() => setOpenModal(null)}
              data={yearlyQuery.query.data?.data}
            />
          </Suspense>
          <Suspense fallback={<Spin />}>
            <MonthlyDataModal
              open={openModal === "monthly"}
              onCancel={() => setOpenModal(null)}
              data={monthlyQuery.query.data?.data}
            />
          </Suspense>
          <Suspense fallback={<Spin />}>
            <ModelsDataModal
              open={openModal === "models"}
              data={topModels}
              onCancel={() => setOpenModal(null)}
            />
          </Suspense>
        </>
      )}
    </PageShell>
  );
};
