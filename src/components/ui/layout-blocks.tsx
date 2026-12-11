import { Card, Table, Typography, theme, type TableProps } from "antd";
import type { ReactNode } from "react";
import { formatCurrency } from "../../lib/utils";

/**
 * 表格与分组容器（第六阶段 6.1 / 6.6）。
 *
 * - `ResponsiveTable`：统一尺寸、横向滚动与外壳 class，小屏不会被挤成逐字换行；
 * - `SectionCard`：页面内的分组（标题 + 说明 + 操作 + 内容），列表页/详情页共用。
 */

export const ResponsiveTable = <T extends object>({
  scroll,
  size = "middle",
  ...props
}: TableProps<T>) => (
  <div className="responsive-table">
    <Table<T>
      size={size}
      scroll={{ x: "max-content", ...scroll }}
      {...props}
    />
  </div>
);

export interface SectionCardProps {
  title?: ReactNode;
  description?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  /** 表格/列表类内容去掉内边距，让表头贴边。 */
  flush?: boolean;
  loading?: boolean;
  style?: React.CSSProperties;
  "data-testid"?: string;
}

export const SectionCard = ({
  title,
  description,
  extra,
  children,
  flush,
  loading,
  style,
  "data-testid": dataTestId,
}: SectionCardProps) => {
  const { token } = theme.useToken();

  return (
    <Card
      variant="outlined"
      loading={loading}
      data-testid={dataTestId}
      style={{ borderColor: token.colorBorder, ...style }}
      styles={{ body: { padding: flush ? 0 : 20 } }}
      title={
        title ? (
          <div style={{ paddingBlock: 2 }}>
            <div style={{ fontWeight: 600 }}>{title}</div>
            {description && (
              <Typography.Text
                type="secondary"
                style={{ fontSize: token.fontSizeSM, fontWeight: 400 }}
              >
                {description}
              </Typography.Text>
            )}
          </div>
        ) : undefined
      }
      extra={extra}
    >
      {children}
    </Card>
  );
};

export interface MoneyTextProps {
  /** `null/undefined` 表示成本未知：显示 “—” 而不是 0（A16 口径）。 */
  value: number | null | undefined;
  currency?: string;
  strong?: boolean;
  muted?: boolean;
  size?: "sm" | "md" | "lg";
}

export const MoneyText = ({
  value,
  strong,
  muted,
  size = "md",
}: MoneyTextProps) => {
  const { token } = theme.useToken();
  const unknown = value === null || value === undefined;

  return (
    <span
      className="numeric"
      style={{
        fontWeight: strong ? 600 : 400,
        color: unknown || muted ? token.colorTextTertiary : token.colorText,
        fontSize:
          size === "lg" ? 18 : size === "sm" ? token.fontSizeSM : undefined,
        whiteSpace: "nowrap",
      }}
      title={unknown ? "unknown" : undefined}
    >
      {unknown ? "—" : formatCurrency(value)}
    </span>
  );
};

/** 详情页的“标签 + 值”行，替代各页面自己写的 inline 样式。 */
export const Field = ({
  label,
  value,
  span,
}: {
  label: ReactNode;
  value: ReactNode;
  span?: number;
}) => {
  const { token } = theme.useToken();
  return (
    <div style={{ gridColumn: span ? `span ${span}` : undefined, minWidth: 0 }}>
      <div
        style={{
          fontSize: token.fontSizeSM,
          color: token.colorTextTertiary,
          marginBottom: 2,
        }}
      >
        {label}
      </div>
      <div style={{ color: token.colorText, wordBreak: "break-word" }}>
        {value ?? "—"}
      </div>
    </div>
  );
};

export const FieldGrid = ({
  children,
  columns = 2,
  gap = 16,
}: {
  children: ReactNode;
  columns?: number;
  gap?: number;
}) => (
  <div
    style={{
      display: "grid",
      gridTemplateColumns: `repeat(auto-fit, minmax(${columns > 2 ? 180 : 240}px, 1fr))`,
      gap,
    }}
  >
    {children}
  </div>
);
