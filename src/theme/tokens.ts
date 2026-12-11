/**
 * 设计令牌（第六阶段 6.1）
 *
 * 单一来源：所有颜色/间距/圆角/字号先在这里定义，再通过 Ant Design
 * `ConfigProvider.theme` 与组件 Token 下发。页面里**不要**再写死十六进制色值
 * （历史代码中的 `#999`、`#c1c1c1`、`#fafafa` 已在本次重构中清理）。
 *
 * 风格取向：现代商业管理后台——克制的中性底色、单一品牌色、语义状态色只用于
 * 状态本身，不使用渐变/大圆角/重阴影装饰。长时间柜台使用优先考虑对比度与密度。
 */

export type ThemeMode = "light" | "dark";

export interface Palette {
  /** 品牌主色（按钮、选中、链接、关键数据） */
  primary: string;
  primaryHover: string;
  primaryActive: string;
  /** 主色的极浅底色（选中行、标签底色） */
  primarySubtle: string;
  success: string;
  successSubtle: string;
  warning: string;
  warningSubtle: string;
  error: string;
  errorSubtle: string;
  info: string;
  infoSubtle: string;
  /** 页面底色（布局层） */
  bgLayout: string;
  /** 卡片/表格/表单底色 */
  bgContainer: string;
  /** 顶栏、侧栏、浮层底色 */
  bgElevated: string;
  /** 次级填充（表头、只读区、代码块） */
  bgSubtle: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  /** 表格行悬停 */
  rowHover: string;
  /** 选中行 */
  rowSelected: string;
}

export const palettes: Record<ThemeMode, Palette> = {
  light: {
    primary: "#2563eb",
    primaryHover: "#1d4ed8",
    primaryActive: "#1e40af",
    primarySubtle: "#eff4ff",
    success: "#15803d",
    successSubtle: "#ecfdf3",
    warning: "#b45309",
    warningSubtle: "#fffbeb",
    error: "#b91c1c",
    errorSubtle: "#fef2f2",
    info: "#0369a1",
    infoSubtle: "#f0f9ff",
    bgLayout: "#f5f6f8",
    bgContainer: "#ffffff",
    bgElevated: "#ffffff",
    bgSubtle: "#f8f9fb",
    border: "#e5e7eb",
    borderStrong: "#d5d9e0",
    text: "#111827",
    textSecondary: "#4b5563",
    textTertiary: "#8b93a1",
    rowHover: "#f7f9fc",
    rowSelected: "#f1f5ff",
  },
  dark: {
    primary: "#6d9bff",
    primaryHover: "#89b0ff",
    primaryActive: "#4f81f0",
    primarySubtle: "#1b2740",
    success: "#4ade80",
    successSubtle: "#14291d",
    warning: "#fbbf24",
    warningSubtle: "#2b2211",
    error: "#f87171",
    errorSubtle: "#2c1618",
    info: "#38bdf8",
    infoSubtle: "#0f2733",
    bgLayout: "#0e1116",
    bgContainer: "#161a21",
    bgElevated: "#1b2028",
    bgSubtle: "#1e242d",
    border: "#2a313b",
    borderStrong: "#3a4350",
    text: "#e6e9ee",
    textSecondary: "#a2acba",
    textTertiary: "#6f7a89",
    rowHover: "#1d232c",
    rowSelected: "#1b2740",
  },
};

/** 4px 基准的间距刻度，页面统一使用这些值。 */
export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

/** 克制的圆角：机器/柜台界面避免“气泡感”。 */
export const radius = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 10,
} as const;

/** 字号阶梯（px）。正文 14，表格 13–14，指标数字用 24–28。 */
export const fontSize = {
  caption: 12,
  small: 13,
  base: 14,
  title: 16,
  heading: 20,
  display: 26,
  hero: 32,
} as const;

export const fontFamily = [
  "Inter",
  "-apple-system",
  "BlinkMacSystemFont",
  "\"Segoe UI\"",
  "Roboto",
  "\"Helvetica Neue\"",
  "\"PingFang SC\"",
  "\"Hiragino Sans GB\"",
  "\"Microsoft YaHei\"",
  "system-ui",
  "sans-serif",
].join(", ");

/** 只用非常轻的阴影：卡片靠 1px 边框而不是投影分层。 */
export const shadow = {
  none: "none",
  card: "0 1px 2px rgba(16, 24, 40, 0.04)",
  popup: "0 8px 24px rgba(16, 24, 40, 0.12)",
} as const;

export const layoutMetrics = {
  headerHeight: 60,
  siderWidth: 232,
  siderCollapsedWidth: 72,
  /** 内容最大宽度：超宽屏下避免表单/表格被拉得过散。 */
  contentMaxWidth: 1600,
  contentPaddingX: 24,
  contentPaddingY: 20,
  contentPaddingXMobile: 12,
  contentPaddingYMobile: 12,
} as const;
