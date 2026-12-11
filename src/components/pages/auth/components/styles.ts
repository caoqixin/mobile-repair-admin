import type { CSSProperties } from "react";

/**
 * 登录/找回密码/设置密码页面样式（第六阶段 6.2）。
 *
 * 统一使用主题令牌的 CSS 变量（`--ant-*`），因此浅色/深色自动一致：
 * - 卡片：10px 圆角 + 1px 边框 + 极浅阴影（不再用多层阴影模拟悬浮）；
 * - 标题：20px/650，与系统页头一致；
 * - 布局：登录页在超宽屏限制宽度，移动端自适应。
 */

export const layoutStyles: CSSProperties = {
  background: "var(--ant-color-bg-layout)",
};

export const containerStyles: CSSProperties = {
  width: "100%",
  maxWidth: 400,
  margin: "auto",
  padding: 28,
  background: "var(--ant-color-bg-container)",
  border: "1px solid var(--ant-color-border)",
  borderRadius: 10,
  boxShadow: "0 1px 2px rgba(16, 24, 40, 0.04)",
};

export const headStyles: CSSProperties = {
  borderBottom: 0,
  padding: 0,
};

export const bodyStyles: CSSProperties = { padding: 0, marginTop: 24 };

export const titleStyles: CSSProperties = {
  textAlign: "center",
  marginBottom: 0,
  fontSize: 20,
  lineHeight: "28px",
  fontWeight: 650,
  overflowWrap: "break-word",
  hyphens: "manual",
  textOverflow: "unset",
  whiteSpace: "pre-wrap",
};
