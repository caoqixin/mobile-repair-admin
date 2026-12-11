import type React from "react";
import { Pie, PieChart, ResponsiveContainer, Sector, Tooltip } from "recharts";
import { IRepairStatusStats } from "../../interface";

interface RepairStatusStatsProps {
  chartData: IRepairStatusStats[];
}

type PieShapeProps = React.ComponentProps<typeof Sector> & {
  /** recharts 会把原始数据挂在 payload 上（含我们在 chartData 里定义的 color） */
  payload?: IRepairStatusStats;
};

const CustomPieShape = ({ payload, ...rest }: PieShapeProps) => (
  <Sector
    {...rest}
    fill={payload?.color ?? "#8884d8"}
    stroke="#fff"
    strokeWidth={2}
  />
);

export const RepairStatusStats = ({ chartData }: RepairStatusStatsProps) => {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie
          data={chartData}
          cx="50%"
          cy="50%"
          innerRadius="80%"
          outerRadius="100%"
          // Corner radius is the rounded edge of each pie slice
          cornerRadius="50%"
          fill="#8884d8"
          // padding angle is the gap between each pie slice
          paddingAngle={5}
          label
          dataKey="value"
          shape={CustomPieShape}
          isAnimationActive={true}
        />
        <Tooltip />
      </PieChart>
    </ResponsiveContainer>
  );
};
