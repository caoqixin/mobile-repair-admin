import { Card, Skeleton, Space, Typography, theme } from "antd";
import type { ReactNode } from "react";
import { palettes, type ThemeMode } from "../../theme";

const { Text } = Typography;

export type StatTone = "default" | "primary" | "success" | "warning" | "danger" | "info";

export interface StatCardProps {
  title: ReactNode;
  /** 主数值：数字会用等宽数字对齐；字符串原样显示（例如 “—”）。 */
  value: ReactNode;
  unit?: ReactNode;
  /** 数值前的符号（通常是 €）。 */
  prefix?: ReactNode;
  icon?: ReactNode;
  tone?: StatTone;
  hint?: ReactNode;
  footer?: ReactNode;
  loading?: boolean;
  onClick?: () => void;
  /** 数据无法计算时显示“—”并置灰，避免把未知成本显示成 0。 */
  unavailable?: boolean;
  "data-testid"?: string;
}

const toneColor = (tone: StatTone, mode: ThemeMode): string => {
  const palette = palettes[mode];
  switch (tone) {
    case "primary":
      return palette.primary;
    case "success":
      return palette.success;
    case "warning":
      return palette.warning;
    case "danger":
      return palette.error;
    case "info":
      return palette.info;
    default:
      return palette.text;
  }
};

/**
 * 指标卡（第六阶段 6.1）。
 *
 * 取代原来的 `KpiCard`：统一数字排版、单位位置、图标弱化和“不可计算”状态。
 * 交互上整卡可点击时给出 hover 边框与键盘可达性，不做位移动画。
 */
export const StatCard = ({
  title,
  value,
  unit,
  prefix,
  icon,
  tone = "default",
  hint,
  footer,
  loading,
  onClick,
  unavailable,
  "data-testid": dataTestId,
}: StatCardProps) => {
  const { token } = theme.useToken();
  const mode: ThemeMode =
    token.colorBgContainer === palettes.dark.bgContainer ? "dark" : "light";
  const color = unavailable ? token.colorTextTertiary : toneColor(tone, mode);
  const interactive = Boolean(onClick) && !loading;

  return (
    <Card
      variant="outlined"
      data-testid={dataTestId}
      hoverable={interactive}
      onClick={interactive ? onClick : undefined}
      styles={{ body: { padding: 16 } }}
      style={{
        height: "100%",
        borderColor: token.colorBorder,
        cursor: interactive ? "pointer" : "default",
        transition: "border-color .15s ease",
      }}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={(event) => {
        if (!interactive) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick?.();
        }
      }}
    >
      <Skeleton loading={loading} active paragraph={{ rows: 1 }} title={false}>
        <Space
          align="start"
          style={{ width: "100%", justifyContent: "space-between" }}
        >
          <div style={{ minWidth: 0 }}>
            <Text
              type="secondary"
              style={{ fontSize: token.fontSizeSM, display: "block" }}
            >
              {title}
            </Text>
            <div
              style={{
                marginTop: 6,
                display: "flex",
                alignItems: "baseline",
                gap: 6,
                flexWrap: "wrap",
              }}
            >
              {prefix && (
                <span
                  style={{
                    color: token.colorTextTertiary,
                    fontSize: token.fontSizeSM,
                  }}
                >
                  {prefix}
                </span>
              )}
              <span
                className="numeric"
                style={{
                  fontSize: 24,
                  fontWeight: 650,
                  lineHeight: 1.2,
                  color,
                  letterSpacing: "-0.01em",
                }}
              >
                {unavailable ? "—" : value}
              </span>
              {unit && (
                <span
                  style={{
                    color: token.colorTextTertiary,
                    fontSize: token.fontSizeSM,
                  }}
                >
                  {unit}
                </span>
              )}
            </div>
            {hint && (
              <div style={{ marginTop: 6 }}>
                <Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
                  {hint}
                </Text>
              </div>
            )}
          </div>
          {icon && (
            <span
              aria-hidden
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 32,
                height: 32,
                borderRadius: 8,
                background: token.colorFillTertiary,
                color: token.colorTextTertiary,
                fontSize: 16,
                flexShrink: 0,
              }}
            >
              {icon}
            </span>
          )}
        </Space>
        {footer && (
          <div
            style={{
              marginTop: 10,
              paddingTop: 8,
              borderTop: `1px dashed ${token.colorSplit}`,
              color: token.colorTextTertiary,
              fontSize: token.fontSizeSM,
            }}
          >
            {footer}
          </div>
        )}
      </Skeleton>
    </Card>
  );
};
