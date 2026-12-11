import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTranslate } from "@refinedev/core";
import { theme } from "antd";
import type { MonthlySeriesPoint } from "../../lib/dashboard";
import { formatCurrency } from "../../lib/utils";

interface MonthlyRevenueProps {
  data: MonthlySeriesPoint[];
}

/**
 * 收入趋势（第六阶段 6.5）。
 *
 * 展示层变化：
 * - 使用面积图 + 细线，弱化网格与坐标轴；
 * - 12 个月固定横轴（缺失月份补 0，见 `toMonthlyRevenueSeries`）；
 * - 双轴：左金额、右单量；颜色来自主题 Token。
 * 统计口径不变（`dashboard_monthly_stats`）。
 */
export const MonthlyRevenue = ({ data }: MonthlyRevenueProps) => {
  const translate = useTranslate();
  const { token } = theme.useToken();
  const primary = token.colorPrimary;
  const success = token.colorSuccess;

  return (
    <ResponsiveContainer width="100%" height={320}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={success} stopOpacity={0.22} />
            <stop offset="100%" stopColor={success} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid
          vertical={false}
          strokeDasharray="3 3"
          stroke={token.colorSplit}
        />
        <XAxis
          dataKey="month_str"
          tickFormatter={(value: string) => value.slice(5)}
          tickLine={false}
          axisLine={false}
          tick={{ fill: token.colorTextTertiary, fontSize: 12 }}
          padding={{ left: 8, right: 8 }}
        />
        <YAxis
          yAxisId="left"
          tickFormatter={(value: number) => `€${value}`}
          tickLine={false}
          axisLine={false}
          width={64}
          tick={{ fill: token.colorTextTertiary, fontSize: 12 }}
        />
        <YAxis
          yAxisId="right"
          orientation="right"
          tickLine={false}
          axisLine={false}
          width={36}
          allowDecimals={false}
          tick={{ fill: token.colorTextTertiary, fontSize: 12 }}
        />
        <Tooltip
          contentStyle={{
            borderRadius: token.borderRadiusLG,
            border: `1px solid ${token.colorSplit}`,
            boxShadow: token.boxShadowSecondary,
            background: token.colorBgElevated,
            fontSize: token.fontSizeSM,
          }}
          formatter={(value, name) =>
            name === translate("charts.monthly.total_revenue")
              ? [formatCurrency(Number(value)), name]
              : [String(value), name]
          }
        />
        <Legend
          verticalAlign="top"
          height={32}
          iconType="plainline"
          wrapperStyle={{ fontSize: token.fontSizeSM }}
        />
        <Area
          yAxisId="left"
          type="linear"
          dataKey="revenue"
          name={translate("charts.monthly.total_revenue")}
          stroke={success}
          strokeWidth={2}
          dot={{ r: 2.5, strokeWidth: 0, fill: success }}
          fill="url(#revenueFill)"
          activeDot={{ r: 4 }}
          isAnimationActive={false}
        />
        <Area
          yAxisId="right"
          type="linear"
          dataKey="repairCount"
          name={translate("charts.monthly.repair_count")}
          stroke={primary}
          strokeWidth={2}
          fill="transparent"
          strokeDasharray="4 4"
          activeDot={{ r: 4 }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
};
