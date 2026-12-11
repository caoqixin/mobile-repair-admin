import { useMemo, useState } from "react";
import { useList, useTranslate } from "@refinedev/core";
import {
  Alert,
  Button,
  Empty,
  Flex,
  List,
  Modal,
  Space,
  Table,
  Tag,
  Typography,
  theme,
} from "antd";
import { RightOutlined, WarningOutlined } from "@ant-design/icons";
import { Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

import { FAULT_COLORS } from "../../constants";
import {
  toFaultStatsRows,
  type FaultStatsRow,
  type FaultStatsViewRow,
} from "../../lib/stats";
import { SectionCard } from "../ui";

const { Text } = Typography;

/**
 * 故障分布（第六阶段 6.5）。
 *
 * 展示层重做：环形图不再画外置标签（中文/意大利文文本长度差异会互相遮挡），
 * 改为“图 + 列表图例”；明细仍通过弹窗表格查看。
 * 数据口径与解析逻辑不变（`lib/stats.ts`，解析失败会提示而不是显示成 0 明细）。
 */
export const FaultStats = () => {
  const translate = useTranslate();
  const { token } = theme.useToken();
  const [isModalOpen, setIsModalOpen] = useState(false);

  const { query } = useList<FaultStatsViewRow>({
    resource: "dashboard_fault_stats",
    pagination: { mode: "off" },
  });

  const rows = useMemo(() => toFaultStatsRows(query.data?.data), [query.data]);
  const hasInvalidBreakdown = useMemo(
    () => rows.some((row) => row.breakdownInvalid),
    [rows],
  );

  const pieData = useMemo(() => {
    const top = rows.slice(0, 5).map((row, index) => ({
      name: row.fault_name,
      value: row.repair_count,
      fill: FAULT_COLORS[index % FAULT_COLORS.length],
    }));
    const others = rows.slice(5);
    if (others.length > 0) {
      top.push({
        name: translate("dashboard.others"),
        value: others.reduce((sum, row) => sum + row.repair_count, 0),
        fill: token.colorFillSecondary,
      });
    }
    return top.filter((item) => item.value > 0);
  }, [rows, translate, token.colorFillSecondary]);

  const total = pieData.reduce((sum, item) => sum + item.value, 0);

  return (
    <>
      <SectionCard
        title={
          <Space size={8}>
            <WarningOutlined style={{ color: token.colorWarning }} />
            {translate("dashboard.fault_stats")}
          </Space>
        }
        description={translate("dashboard.fault_stats_desc")}
        loading={query.isLoading}
        style={{ height: "100%" }}
      >
        {query.isError ? (
          <Alert
            type="error"
            showIcon
            message={translate("states.loadFailed")}
            action={
              <Button size="small" onClick={() => query.refetch?.()}>
                {translate("states.retry")}
              </Button>
            }
          />
        ) : (
          <>
            {hasInvalidBreakdown && (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 12 }}
                message={translate("dashboard.fault_breakdown_invalid")}
              />
            )}
            {total === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={translate("states.empty")}
              />
            ) : (
              <Flex gap={16} align="center" wrap>
                <div style={{ position: "relative", width: 220, height: 200 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={60}
                        outerRadius={88}
                        paddingAngle={2}
                        stroke="none"
                        isAnimationActive={false}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: token.borderRadiusLG,
                          border: `1px solid ${token.colorSplit}`,
                          background: token.colorBgElevated,
                          fontSize: token.fontSizeSM,
                        }}
                        formatter={(value) => [
                          `${String(value ?? 0)} ${translate("dashboard.count")}`,
                          translate("dashboard.repair_count"),
                        ]}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      pointerEvents: "none",
                    }}
                  >
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {translate("dashboard.total")}
                    </Text>
                    <span style={{ fontSize: 22, fontWeight: 650 }}>{total}</span>
                  </div>
                </div>
                <List
                  size="small"
                  split={false}
                  style={{ flex: 1, minWidth: 200 }}
                  dataSource={pieData}
                  renderItem={(item) => (
                    <List.Item style={{ padding: "4px 0" }}>
                      <Flex justify="space-between" style={{ width: "100%" }}>
                        <Space size={8}>
                          <span
                            aria-hidden
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 2,
                              background: item.fill,
                              display: "inline-block",
                            }}
                          />
                          <Text ellipsis style={{ maxWidth: 220 }}>
                            {item.name}
                          </Text>
                        </Space>
                        <Text strong className="numeric">
                          {item.value}
                        </Text>
                      </Flex>
                    </List.Item>
                  )}
                />
              </Flex>
            )}
            <div style={{ marginTop: 8 }}>
              <Button
                type="link"
                size="small"
                style={{ paddingInline: 0 }}
                onClick={() => setIsModalOpen(true)}
              >
                {translate("dashboard.view_details")} <RightOutlined />
              </Button>
            </div>
          </>
        )}
      </SectionCard>

      <Modal
        title={translate("dashboard.fault_details")}
        open={isModalOpen}
        onCancel={() => setIsModalOpen(false)}
        footer={null}
        width={760}
        destroyOnHidden
      >
        <Table<FaultStatsRow>
          dataSource={rows}
          rowKey="fault_name"
          size="small"
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          columns={[
            {
              title: translate("dashboard.fault_rank"),
              key: "rank",
              width: 72,
              render: (_, __, index) => <Tag>#{index + 1}</Tag>,
            },
            {
              title: translate("dashboard.fault_name"),
              dataIndex: "fault_name",
              key: "fault_name",
              render: (value: string) => <Text strong>{value}</Text>,
            },
            {
              title: translate("dashboard.repair_count"),
              dataIndex: "repair_count",
              key: "repair_count",
              sorter: (a, b) => a.repair_count - b.repair_count,
              render: (value: number) => (
                <Text className="numeric">
                  {translate("dashboard.fault_count", { count: value })}
                </Text>
              ),
            },
          ]}
          expandable={{
            expandedRowRender: (row) => (
              <Table
                dataSource={row.parsed_breakdown}
                rowKey="model_name"
                size="small"
                pagination={{ pageSize: 10, hideOnSinglePage: true }}
                columns={[
                  {
                    title: translate("dashboard.model_name"),
                    dataIndex: "model_name",
                    key: "model_name",
                  },
                  {
                    title: translate("dashboard.repair_count"),
                    dataIndex: "count",
                    key: "count",
                    width: 120,
                    render: (value: number) => (
                      <Tag>
                        {translate("dashboard.fault_count", { count: value })}
                      </Tag>
                    ),
                  },
                ]}
              />
            ),
            rowExpandable: (row) => row.parsed_breakdown.length > 0,
          }}
        />
      </Modal>
    </>
  );
};
