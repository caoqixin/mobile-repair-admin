import { Card, Col, Empty, Flex, Row, Skeleton, Typography, theme } from "antd";
import { useList, useTranslate } from "@refinedev/core";
import { PieChart, Pie, Tooltip, ResponsiveContainer } from "recharts";
import { COLORS_EXPENSE, COLORS_INCOME } from "../../constants";
import { financeCategoryLabel } from "../../lib/finance";
import { MoneyText, StatusTag } from "../ui";
import type { ICategoryStats, IFinancialSummary } from "../../interface";

const { Text } = Typography;

/**
 * 财务概览（第六阶段 6.5）。
 *
 * 原实现用一整块大卡片 + 两个 300px 高的饼图占满首屏，表格被推到下方。
 * 现在收敛为：4 个紧凑指标 + 两个 160px 的分类占比图，
 * 口径不变（`dashboard_financial_summary` / `dashboard_category_stats`）。
 */
export const FinancialStats = () => {
  const translate = useTranslate();
  const { token } = theme.useToken();

  const summaryQuery = useList<IFinancialSummary>({
    resource: "dashboard_financial_summary",
    pagination: { mode: "off" },
  });
  const categoryQuery = useList<ICategoryStats>({
    resource: "dashboard_category_stats",
    pagination: { mode: "off" },
  });

  const stats = summaryQuery.query.data?.data?.[0];
  const categories = categoryQuery.query.data?.data ?? [];
  const income = categories.filter((row) => row.type === "income");
  const expense = categories.filter((row) => row.type === "expense");
  const loading = summaryQuery.query.isLoading || categoryQuery.query.isLoading;

  const renderPie = (
    data: ICategoryStats[],
    colors: string[],
    emptyLabel: string,
  ) => {
    if (data.length === 0) {
      return (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={emptyLabel}
          style={{ margin: 0, paddingBlock: 12 }}
        />
      );
    }
    const chartData = data.map((item, index) => ({
      label: financeCategoryLabel(translate, item),
      value: Number(item.total_amount ?? 0),
      fill: colors[index % colors.length],
    }));
    const total = chartData.reduce((sum, item) => sum + item.value, 0);

    return (
      <Flex gap={12} align="center" wrap={false}>
        <div style={{ width: 140, height: 140, flexShrink: 0 }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                innerRadius={44}
                outerRadius={66}
                paddingAngle={2}
                dataKey="value"
                nameKey="label"
                stroke="none"
                isAnimationActive={false}
              />
              <Tooltip
                formatter={(value) => <MoneyText value={Number(value)} />}
                contentStyle={{
                  borderRadius: token.borderRadiusLG,
                  border: `1px solid ${token.colorSplit}`,
                  background: token.colorBgElevated,
                  fontSize: token.fontSizeSM,
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          {chartData.map((item) => (
            <Flex
              key={item.label}
              justify="space-between"
              gap={8}
              style={{ paddingBlock: 2 }}
            >
              <Flex align="center" gap={6} style={{ minWidth: 0 }}>
                <span
                  aria-hidden
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 2,
                    background: item.fill,
                    flexShrink: 0,
                  }}
                />
                <Text ellipsis style={{ fontSize: token.fontSizeSM }}>
                  {item.label}
                </Text>
              </Flex>
              <Text type="secondary" className="numeric" style={{ fontSize: token.fontSizeSM }}>
                {total > 0 ? `${Math.round((item.value / total) * 100)}%` : "—"}
              </Text>
            </Flex>
          ))}
        </div>
      </Flex>
    );
  };

  return (
    <div style={{ padding: 16 }}>
      <Row gutter={[12, 12]}>
        {[
          { title: "transactions.chart.month_income", value: stats?.month_income, tone: "success" as const },
          { title: "transactions.chart.month_expense", value: stats?.month_expense, tone: "danger" as const },
          { title: "transactions.chart.year_income", value: stats?.year_income, tone: "success" as const },
          { title: "transactions.chart.year_expense", value: stats?.year_expense, tone: "danger" as const },
        ].map((item) => (
          <Col xs={12} lg={6} key={item.title}>
            <Skeleton loading={loading} active paragraph={{ rows: 1 }} title={false}>
              <Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
                {translate(item.title)}
              </Text>
              <div style={{ fontSize: 22, fontWeight: 650, marginTop: 2 }}>
                <MoneyText value={item.value ?? 0} strong size="lg" />
              </div>
            </Skeleton>
          </Col>
        ))}
      </Row>

      <Row gutter={[12, 12]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={12}>
          <Card
            variant="outlined"
            size="small"
            title={
              <Flex justify="space-between" align="center">
                <span>{translate("transactions.chart.income_analysis")}</span>
                <StatusTag label={translate("transactions.options.income")} tone="success" compact />
              </Flex>
            }
          >
            {renderPie(income, COLORS_INCOME, translate("transactions.chart.empty"))}
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card
            variant="outlined"
            size="small"
            title={
              <Flex justify="space-between" align="center">
                <span>{translate("transactions.chart.expense_analys")}</span>
                <StatusTag label={translate("transactions.options.expense")} tone="danger" compact />
              </Flex>
            }
          >
            {renderPie(expense, COLORS_EXPENSE, translate("transactions.chart.empty"))}
          </Card>
        </Col>
      </Row>
    </div>
  );
};
