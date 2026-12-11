import React, { Suspense, useCallback, useMemo, useState } from "react";
import { useList, useNavigation, useTranslate } from "@refinedev/core";
import {
  Alert,
  Row,
  Col,
  Card,
  Typography,
  Tag,
  Progress,
  List,
  Flex,
  Space,
  Button,
  Badge,
  Skeleton,
  Spin,
  Statistic,
} from "antd";
import {
  DollarCircleOutlined,
  ToolOutlined,
  SyncOutlined,
  HistoryOutlined,
  BarChartOutlined,
  MobileOutlined,
  RightOutlined,
  TrophyFilled,
  CalendarOutlined,
  ShopOutlined,
} from "@ant-design/icons";

import dayjs from "dayjs";
// 引入刚刚创建的悬浮组件
import { KpiCard } from "../../components/cards";

import { COLORS_BASE } from "../../constants";
import { getRankColor } from "../../lib/utils";
import {
  IBusinessOverview,
  IInventorySummary,
  IMonthlyStats,
  IRepairStatusStats,
  IStatusStats,
  ITopModels,
  IYearlyStats,
} from "../../interface";
import {
  REPAIR_STATUS_GROUPS,
  groupRepairStatusCounts,
} from "../../lib/finance";
import {
  hasUnknownCost,
  pickInventoryStats,
  pickMonthStats,
  pickYearStats,
  toOverview,
  toStatusCounts,
  toTopModels,
} from "../../lib/dashboard";

const QuickActionsWidget = React.lazy(() =>
  import("../../components/actions").then((module) => ({
    default: module.QuickActionsWidget,
  })),
);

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

const RepairStatusStats = React.lazy(() =>
  import("../../components/charts").then((module) => ({
    default: module.RepairStatusStats,
  })),
);

const FaultStats = React.lazy(() =>
  import("../../components/charts").then((module) => ({
    default: module.FaultStats,
  })),
);
const { Text } = Typography;

export const Dashboard = () => {
  const translate = useTranslate();
  const { list } = useNavigation();

  // --- 状态控制 ---
  const [isYearlyModalOpen, setIsYearlyModalOpen] = useState(false);
  const [isMonthlyModalOpen, setIsMonthlyModalOpen] = useState(false);
  const [isModelsModalOpen, setIsModelsModalOpen] = useState(false);

  const openYearlyModal = useCallback(() => setIsYearlyModalOpen(true), []);
  const openMonthlyModal = useCallback(() => setIsMonthlyModalOpen(true), []);
  const openModelsModal = useCallback(() => setIsModelsModalOpen(true), []);

  // --- 从 SQL View 获取数据 ---
  // 每个查询都取 isError：查询失败必须显示错误，不能退化成 0（A22）。

  // 年度数据
  const {
    query: {
      data: yearlyData,
      isLoading: yearlyLoading,
      isError: yearlyError,
    },
  } = useList<IYearlyStats>({
    resource: "dashboard_yearly_stats",
    pagination: { mode: "off" },
    sorters: [{ field: "year", order: "desc" }],
  });

  // 月度数据
  const {
    query: {
      data: monthlyData,
      isLoading: monthlyLoading,
      isError: monthlyError,
    },
  } = useList<IMonthlyStats>({
    resource: "dashboard_monthly_stats",
    pagination: { mode: "off" },
    sorters: [{ field: "month_str", order: "asc" }], // 按时间正序排列以便画图
    filters: [
      { field: "year", operator: "eq", value: dayjs().year() }, // 只取今年的用于默认展示
    ],
  });

  // 库存汇总
  const {
    query: {
      data: inventoryData,
      isLoading: inventoryLoading,
      isError: inventoryError,
    },
  } = useList<IInventorySummary>({
    resource: "dashboard_inventory_summary",
    pagination: { mode: "off" },
  });

  // 状态分布
  const {
    query: {
      data: statusData,
      isLoading: statusLoading,
      isError: statusError,
    },
  } = useList<IStatusStats>({
    resource: "dashboard_status_stats",
    pagination: { mode: "off" },
  });

  // 热门机型
  const {
    query: {
      data: topModelsData,
      isLoading: modelsLoading,
      isError: modelsError,
    },
  } = useList<ITopModels>({
    resource: "dashboard_top_models",
    pagination: { mode: "off" },
  });

  // 经营概览（4.3）：已确认收入拆分、待取机订单额、库存估值、成本缺失提示
  const {
    query: {
      data: overviewData,
      isLoading: overviewLoading,
      isError: overviewError,
    },
  } = useList<IBusinessOverview>({
    resource: "v_business_overview",
    pagination: { mode: "off" },
  });
  const overview = toOverview(overviewData?.data?.[0]);

  /** 任一报表查询失败 → 顶部提示，而不是把失败显示成 0 元。 */
  const hasQueryError =
    yearlyError ||
    monthlyError ||
    inventoryError ||
    statusError ||
    modelsError ||
    overviewError;

  // ---  数据处理（纯函数，见 lib/dashboard.ts） ---

  const currentYearStats = useMemo(
    () => pickYearStats(yearlyData?.data, dayjs().year()),
    [yearlyData],
  );

  // 本月数据
  const currentMonthStats = useMemo(
    () => pickMonthStats(monthlyData?.data, dayjs().month() + 1),
    [monthlyData],
  );

  // 库存细分数据
  const componentsStats = useMemo(
    () => pickInventoryStats(inventoryData?.data, "components"),
    [inventoryData],
  );
  const itemsStats = useMemo(
    () => pickInventoryStats(inventoryData?.data, "items"),
    [inventoryData],
  );

  const statusCounts = useMemo(
    () => toStatusCounts(statusData?.data),
    [statusData],
  );

  // 状态分组集中维护（lib/finance）：覆盖全部 8 个状态，包含 approved
  const pieChartData = useMemo(() => {
    return groupRepairStatusCounts(statusCounts)
      .map((group) => {
        const meta = REPAIR_STATUS_GROUPS.find((g) => g.key === group.key);
        return {
          name: translate(meta?.labelKey as string),
          value: group.value,
          color: meta?.color ?? COLORS_BASE.primary,
        };
      })
      .filter((i) => i.value > 0);
  }, [statusCounts, translate]);

  const activeRepairsCount = useMemo(
    () =>
      groupRepairStatusCounts(statusCounts)
        .filter((g) =>
          ["pending", "approved", "in_progress"].includes(g.key as string),
        )
        .reduce((a, b) => a + b.value, 0),
    [statusCounts],
  );

  const allModels = useMemo(
    () => toTopModels(topModelsData?.data),
    [topModelsData],
  );
  const top5Models = allModels.slice(0, 5);
  const maxModelCount = allModels[0]?.repair_count || 1;

  return (
    <div style={{ padding: 0 }}>
      {hasQueryError && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          data-testid="dashboard-query-error"
          message={translate("dashboard.load_error")}
        />
      )}
      {/* 左侧悬浮操作窗 */}
      <Suspense
        fallback={
          <div style={{ height: 60, width: "100%", background: "#f0f2f5" }}>
            <Spin spinning />
          </div>
        }
      >
        <QuickActionsWidget />
      </Suspense>
      {/* 顶部 KPI 区域 */}
      {/* 第一行：年度核心数据 */}
      <Row gutter={[24, 24]}>
        <Col xs={24} sm={12} lg={6}>
          <KpiCard
            loading={yearlyLoading}
            title={translate("dashboard.yearly_income", {
              year: dayjs().year(),
            })}
            value={currentYearStats.revenue}
            prefix="€"
            color={COLORS_BASE.success}
            icon={<DollarCircleOutlined />}
            footer={
              <Space>
                <HistoryOutlined /> {translate("dashboard.last_year")}
              </Space>
            }
            onClick={openYearlyModal}
          />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <KpiCard
            loading={yearlyLoading}
            title={translate("dashboard.yearly_repair", {
              year: dayjs().year(),
            })}
            value={currentYearStats.repairCount}
            suffix={translate("dashboard.count")}
            color={COLORS_BASE.primary}
            icon={<BarChartOutlined />}
            footer={
              <Space>
                <HistoryOutlined /> {translate("dashboard.last_year")}
              </Space>
            }
            onClick={openYearlyModal}
          />
        </Col>

        {/* 月度数据 */}
        <Col xs={24} sm={12} lg={6}>
          <KpiCard
            loading={monthlyLoading}
            title={translate("dashboard.monthly", {
              month: dayjs().month() + 1,
            })}
            value={currentMonthStats.revenue}
            prefix="€"
            suffix={translate("dashboard.monthly_suffix", {
              count: currentMonthStats.repairCount,
            })}
            color={COLORS_BASE.cyan}
            icon={<CalendarOutlined />}
            footer={
              <Space>
                <RightOutlined />
                {translate("dashboard.year_statistic")}
              </Space>
            }
            onClick={openMonthlyModal}
          />
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <KpiCard
            loading={statusLoading}
            title={translate("dashboard.kpi.title.active")}
            value={activeRepairsCount}
            suffix={translate("dashboard.kpi.suffix.active")}
            color={COLORS_BASE.warning}
            icon={<SyncOutlined spin />}
            footer={translate("dashboard.kpi.footer.active")}
            onClick={() => list("repair_orders")}
          />
        </Col>
      </Row>

      {/* 第二行：库存资产详情 */}
      <Row gutter={[24, 24]} style={{ marginTop: 24 }}>
        <Col xs={24} sm={12} lg={12}>
          {/* 🔥 维修配件统计 */}
          <KpiCard
            loading={inventoryLoading}
            title={translate("dashboard.kpi.title.parts")}
            value={componentsStats.value}
            prefix="€"
            suffix={translate("dashboard.kpi.suffix.parts", {
              count: componentsStats.quantity,
            })}
            color={COLORS_BASE.purple}
            icon={<ToolOutlined />}
            footer={translate("dashboard.kpi.footer.parts")}
            onClick={() => list("inventory_components")}
          />
        </Col>
        <Col xs={24} sm={12} lg={12}>
          {/* 🔥 前台商品统计 */}
          <KpiCard
            loading={inventoryLoading}
            title={translate("dashboard.kpi.title.retail")}
            value={itemsStats.value}
            prefix="€"
            suffix={translate("dashboard.kpi.suffix.retail", {
              count: itemsStats.quantity,
            })}
            color={COLORS_BASE.pink}
            icon={<ShopOutlined />}
            footer={translate("dashboard.kpi.footer.retail")}
            onClick={() => list("inventory_items")}
          />
        </Col>
        {/* 这里留了两个空位，可以根据需要扩展，或者让上面的卡片宽一点 */}
      </Row>

      {/* 第三行：经营概览（4.3 统一口径） */}
      <Row gutter={[24, 24]} style={{ marginTop: 24 }}>
        <Col span={24}>
          <Card
            variant="borderless"
            title={translate("dashboard.overview.title")}
            loading={overviewLoading}
            extra={
              hasUnknownCost(overview) ? (
                <Tag color="warning">
                  {translate("dashboard.overview.unknown_cost", {
                    parts: overview?.unknown_cost_parts ?? 0,
                    sales: overview?.unknown_cost_sales ?? 0,
                  })}
                </Tag>
              ) : null
            }
          >
            <Row gutter={[16, 16]}>
              <Col xs={12} md={8} lg={4}>
                <Statistic
                  title={translate("dashboard.overview.repair_income")}
                  value={overview?.year_repair_income ?? undefined}
                  precision={2}
                  prefix="€"
                  valueStyle={{ color: COLORS_BASE.success }}
                />
              </Col>
              <Col xs={12} md={8} lg={4}>
                <Statistic
                  title={translate("dashboard.overview.retail_income")}
                  value={overview?.year_retail_income ?? undefined}
                  precision={2}
                  prefix="€"
                  valueStyle={{ color: COLORS_BASE.cyan }}
                />
              </Col>
              <Col xs={12} md={8} lg={4}>
                <Statistic
                  title={translate("dashboard.overview.manual_income")}
                  value={overview?.year_manual_income ?? undefined}
                  precision={2}
                  prefix="€"
                  valueStyle={{ color: COLORS_BASE.primary }}
                />
              </Col>
              <Col xs={12} md={8} lg={4}>
                <Statistic
                  title={translate("dashboard.overview.pending_pickup")}
                  value={overview?.pending_pickup_amount ?? undefined}
                  precision={2}
                  prefix="€"
                  suffix={translate("dashboard.overview.pending_pickup_suffix", {
                    count: overview?.pending_pickup_count ?? 0,
                  })}
                  valueStyle={{ color: COLORS_BASE.warning }}
                />
              </Col>
              <Col xs={12} md={8} lg={4}>
                <Statistic
                  title={translate("dashboard.overview.inventory_value")}
                  value={overview?.inventory_value ?? undefined}
                  precision={2}
                  prefix="€"
                  valueStyle={{ color: COLORS_BASE.purple }}
                />
              </Col>
              <Col xs={12} md={8} lg={4}>
                <Statistic
                  title={translate("dashboard.overview.year_expense")}
                  value={overview?.year_expense ?? undefined}
                  precision={2}
                  prefix="€"
                  valueStyle={{ color: COLORS_BASE.pink }}
                />
              </Col>
            </Row>
          </Card>
        </Col>
      </Row>

      <Row gutter={[24, 24]} style={{ marginTop: 24 }}>
        {/* --- 主图表：本年趋势 --- */}
        <Col xs={24} lg={16}>
          <Card
            variant="borderless"
            title={translate("dashboard.chart.income", {
              year: dayjs().year(),
            })}
            style={{ height: "100%" }}
            extra={
              <Button type="link" size="small" onClick={openYearlyModal}>
                {translate("dashboard.chart.buttons.last_year")}
              </Button>
            }
          >
            <Suspense
              fallback={
                <Skeleton
                  loading={monthlyLoading}
                  active
                  style={{ width: "100%" }}
                />
              }
            >
              <MonthlyRevenue data={monthlyData?.data || []} />
            </Suspense>
          </Card>
        </Col>

        {/* --- 饼图：状态分布 --- */}
        <Col xs={24} lg={8}>
          <Card
            title={translate("dashboard.chart.status")}
            variant="borderless"
            style={{ height: "100%" }}
          >
            <Suspense
              fallback={
                <Skeleton
                  loading={statusLoading}
                  active
                  style={{ width: "100%", height: 220 }}
                />
              }
            >
              <RepairStatusStats chartData={pieChartData} />
            </Suspense>

            {/* 底部文字数据列表 */}
            <div style={{ marginTop: 0 }}>
              {statusLoading ? (
                <Skeleton
                  active
                  paragraph={{ rows: 3 }}
                  title={false}
                  style={{ marginTop: 20 }}
                />
              ) : (
                <List
                  size="small"
                  dataSource={pieChartData}
                  split={false}
                  renderItem={(item: IRepairStatusStats) => (
                    <List.Item style={{ padding: "6px 0" }}>
                      <Flex justify="space-between" style={{ width: "100%" }}>
                        <Space>
                          <Badge color={item.color} />
                          <Text>{item.name}</Text>
                        </Space>
                        <Text strong>
                          {item.value}
                          {translate("dashboard.count")}
                        </Text>
                      </Flex>
                    </List.Item>
                  )}
                />
              )}
            </div>
          </Card>
        </Col>

        {/* --- 热门机型 (Top 5 & 颜色优化) --- */}
        <Col xs={24} lg={12}>
          <Card
            title={
              <Space>
                <MobileOutlined /> {translate("dashboard.top")}
              </Space>
            }
            variant="borderless"
            style={{ height: "100%" }}
          >
            {/* 🔥 列表 Loading 处理 */}
            <Skeleton loading={modelsLoading} active paragraph={{ rows: 5 }}>
              <List
                itemLayout="horizontal"
                dataSource={top5Models}
                renderItem={(item: { model_name: string; repair_count: number }, index: number) => {
                  const percent = (item.repair_count / maxModelCount) * 100;
                  const rankColor = getRankColor(index);
                  return (
                    <List.Item style={{ border: "none", padding: "10px 0" }}>
                      <div style={{ width: "100%" }}>
                        <Flex
                          justify="space-between"
                          align="center"
                          style={{ marginBottom: 6 }}
                        >
                          <Space>
                            {index < 3 ? (
                              <TrophyFilled
                                style={{ color: rankColor, fontSize: 16 }}
                              />
                            ) : (
                              <Tag color="default">#{index + 1}</Tag>
                            )}
                            <Text strong>{item.model_name}</Text>
                          </Space>
                          <Text strong>
                            {item.repair_count} {translate("dashboard.count")}
                          </Text>
                        </Flex>
                        <Progress
                          percent={percent}
                          showInfo={false}
                          strokeColor={rankColor}
                          size="small"
                          trailColor="#f5f5f5"
                        />
                      </div>
                    </List.Item>
                  );
                }}
              />
              {allModels.length > 5 && (
                <div style={{ textAlign: "center", marginTop: 16 }}>
                  <Button onClick={openModelsModal}>
                    {translate("dashboard.rank")} <RightOutlined />
                  </Button>
                </div>
              )}
            </Skeleton>
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          {/* 使用 Suspense 包裹，在图表代码块加载完成前显示骨架屏或 Loading 卡片 */}
          <Suspense
            fallback={
              <Card style={{ height: "100%" }} loading={true}>
                {translate("loading")}
              </Card>
            }
          >
            <FaultStats />
          </Suspense>
        </Col>
      </Row>

      {/* --- Modal: 历史年份数据 --- */}
      <Suspense fallback={<Spin spinning />}>
        <YearlyDataModal
          open={isYearlyModalOpen}
          onCanel={() => setIsYearlyModalOpen(false)}
          data={yearlyData?.data}
        />
      </Suspense>

      {/* --- Modal: 本年月度详情 --- */}
      <Suspense fallback={<Spin spinning />}>
        <MonthlyDataModal
          open={isMonthlyModalOpen}
          onCancel={() => setIsMonthlyModalOpen(false)}
          data={monthlyData?.data}
        />
      </Suspense>
      {/* --- Modal: 所有机型排行 --- */}
      <Suspense fallback={<Spin spinning />}>
        <ModelsDataModal
          open={isModelsModalOpen}
          data={allModels}
          onCancel={() => setIsModelsModalOpen(false)}
        />
      </Suspense>
    </div>
  );
};
