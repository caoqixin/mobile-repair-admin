import { Tag, theme } from "antd";
import type { ReactNode } from "react";
import { palettes, type ThemeMode } from "../../theme";
import { statusToneColors, type StatusTone } from "./status-tone";

export type { StatusTone } from "./status-tone";

export interface StatusTagProps {
  label: ReactNode;
  tone?: StatusTone;
  icon?: ReactNode;
  /** 紧凑模式用于表格内。 */
  compact?: boolean;
  title?: string;
  "data-testid"?: string;
}

/**
 * 状态标签（第六阶段 6.1 / 6.6）。
 *
 * 规则：**不只用颜色表达状态**——始终带文字，必要时带图标；
 * 颜色只做辅助，保证色弱、灰度打印、深色主题下都可读。
 */
export const StatusTag = ({
  label,
  tone = "neutral",
  icon,
  compact,
  title,
  "data-testid": dataTestId,
}: StatusTagProps) => {
  const { token } = theme.useToken();
  const mode: ThemeMode =
    token.colorBgContainer === palettes.dark.bgContainer ? "dark" : "light";
  const colors = statusToneColors(tone, mode);

  return (
    <Tag
      data-testid={dataTestId}
      title={title}
      bordered
      style={{
        margin: 0,
        paddingInline: compact ? 6 : 8,
        paddingBlock: compact ? 0 : 1,
        borderRadius: 6,
        fontWeight: 500,
        color: colors.color,
        background: colors.background,
        borderColor: mode === "dark" ? colors.border : `${colors.border}33`,
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        whiteSpace: "nowrap",
      }}
    >
      {icon}
      {label}
    </Tag>
  );
};
