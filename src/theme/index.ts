import { theme as antdTheme, type ThemeConfig } from "antd";
import {
  fontFamily,
  fontSize,
  layoutMetrics,
  palettes,
  radius,
  shadow,
  spacing,
  type ThemeMode,
} from "./tokens";

export * from "./tokens";

/**
 * Ant Design 5 主题（第六阶段 6.1）。
 *
 * 只通过 Token 定制外观：
 * - 全局 Token：色板、字号、圆角、间距、控件高度、字体；
 * - 组件 Token：Layout/Menu/Card/Table/Form/Button/Tag/Descriptions…
 *
 * 组件内部若有 Token 覆盖不到的地方，页面里用 `theme.useToken()` 取值，
 * 不再写死颜色。
 */
export const buildTheme = (mode: ThemeMode): ThemeConfig => {
  const palette = palettes[mode];
  const isDark = mode === "dark";
  const { defaultAlgorithm, darkAlgorithm } = antdTheme;
  const algorithm = isDark ? darkAlgorithm : defaultAlgorithm;

  return {
    algorithm,
    // 生成 --ant-* CSS 变量：允许内联样式与 global.css 使用设计令牌，
    // 也是暗色模式下固定定位组件（底部结算条等）能跟随主题的前提。
    cssVar: { key: "app" },
    hashed: true,
    token: {
      colorPrimary: palette.primary,
      colorInfo: palette.info,
      colorSuccess: palette.success,
      colorWarning: palette.warning,
      colorError: palette.error,
      colorLink: palette.primary,

      colorBgLayout: palette.bgLayout,
      colorBgContainer: palette.bgContainer,
      colorBgElevated: palette.bgElevated,
      colorFillAlter: palette.bgSubtle,
      colorFillSecondary: isDark ? "#333a45" : "#eef1f5",
      colorFillTertiary: isDark ? "#2b323c" : "#f3f5f8",

      colorBorder: palette.border,
      colorBorderSecondary: palette.border,
      colorSplit: palette.border,

      colorText: palette.text,
      colorTextSecondary: palette.textSecondary,
      colorTextTertiary: palette.textTertiary,
      colorTextQuaternary: palette.textTertiary,

      fontFamily,
      fontSize: fontSize.base,
      fontSizeSM: fontSize.small,
      fontSizeLG: fontSize.title,
      fontSizeHeading1: fontSize.hero,
      fontSizeHeading2: fontSize.display,
      fontSizeHeading3: fontSize.heading,
      fontSizeHeading4: fontSize.title,
      fontSizeHeading5: fontSize.base,
      lineHeight: 1.55,

      borderRadius: radius.md,
      borderRadiusSM: radius.sm,
      borderRadiusLG: radius.lg,
      borderRadiusXS: radius.xs,

      sizeStep: 4,
      sizeUnit: 4,
      controlHeight: 34,
      controlHeightSM: 28,
      controlHeightLG: 40,
      controlOutlineWidth: 3,

      boxShadow: shadow.card,
      boxShadowSecondary: shadow.popup,
      boxShadowTertiary: shadow.card,

      padding: spacing.md,
      paddingSM: spacing.sm,
      paddingLG: spacing.lg,
      paddingXS: spacing.xs,
      paddingXXS: spacing.xxs,
      margin: spacing.md,
      marginSM: spacing.sm,
      marginLG: spacing.lg,
      marginXS: spacing.xs,

      wireframe: false,
      motionDurationMid: "0.15s",
      motionDurationSlow: "0.2s",
    },
    components: {
      Layout: {
        headerBg: palette.bgElevated,
        headerHeight: layoutMetrics.headerHeight,
        headerPadding: `0 ${spacing.lg}px`,
        siderBg: palette.bgElevated,
        bodyBg: palette.bgLayout,
        footerBg: palette.bgLayout,
        triggerBg: palette.bgSubtle,
        triggerColor: palette.textSecondary,
      },
      Menu: {
        itemHeight: 38,
        itemBorderRadius: radius.md,
        itemMarginInline: spacing.xs,
        itemMarginBlock: 2,
        itemPaddingInline: 10,
        iconSize: 16,
        collapsedIconSize: 18,
        itemBg: "transparent",
        subMenuItemBg: "transparent",
        itemColor: palette.textSecondary,
        itemHoverBg: palette.bgSubtle,
        itemHoverColor: palette.text,
        itemSelectedBg: palette.primarySubtle,
        itemSelectedColor: palette.primary,
        activeBarWidth: 0,
        groupTitleColor: palette.textTertiary,
        groupTitleFontSize: fontSize.caption,
        collapsedWidth: layoutMetrics.siderCollapsedWidth,
        popupBg: palette.bgElevated,
      },
      Card: {
        paddingLG: spacing.lg,
        headerHeight: 52,
        headerFontSize: fontSize.base,
        headerBg: "transparent",
        borderRadiusLG: radius.lg,
        boxShadowTertiary: "none",
        colorBorderSecondary: palette.border,
      },
      Table: {
        headerBg: palette.bgSubtle,
        headerColor: palette.textSecondary,
        headerSplitColor: "transparent",
        borderColor: palette.border,
        rowHoverBg: palette.rowHover,
        rowSelectedBg: palette.rowSelected,
        rowSelectedHoverBg: palette.rowSelected,
        cellPaddingBlock: 12,
        cellPaddingInline: 16,
        cellPaddingBlockSM: 8,
        cellPaddingInlineSM: 12,
        headerBorderRadius: 0,
        footerBg: palette.bgSubtle,
      },
      Button: {
        controlHeight: 34,
        controlHeightLG: 40,
        fontWeight: 500,
        primaryShadow: "none",
        defaultShadow: "none",
        dangerShadow: "none",
        defaultBorderColor: palette.borderStrong,
        paddingInline: 14,
      },
      Input: {
        paddingBlock: 6,
        paddingInline: 11,
        activeShadow: isDark
          ? `0 0 0 3px rgba(109, 155, 255, 0.24)`
          : `0 0 0 3px rgba(37, 99, 235, 0.12)`,
        hoverBorderColor: palette.primaryHover,
      },
      InputNumber: {
        activeShadow: isDark
          ? `0 0 0 3px rgba(109, 155, 255, 0.24)`
          : `0 0 0 3px rgba(37, 99, 235, 0.12)`,
      },
      Select: {
        optionSelectedBg: palette.primarySubtle,
        optionSelectedColor: palette.primary,
        optionHeight: 32,
        optionPadding: "6px 10px",
      },
      Form: {
        labelColor: palette.textSecondary,
        labelFontSize: fontSize.small,
        verticalLabelPadding: "0 0 6px",
        itemMarginBottom: spacing.md,
        labelRequiredMarkColor: palette.error,
      },
      Tabs: {
        horizontalItemPadding: "10px 2px",
        horizontalItemGutter: 24,
        titleFontSize: fontSize.base,
        itemColor: palette.textSecondary,
        itemSelectedColor: palette.primary,
        itemHoverColor: palette.text,
        inkBarColor: palette.primary,
        cardBg: "transparent",
      },
      Segmented: {
        itemSelectedBg: palette.bgContainer,
        itemSelectedColor: palette.primary,
        trackBg: palette.bgSubtle,
        trackPadding: 3,
        itemColor: palette.textSecondary,
      },
      Tag: {
        defaultBg: palette.bgSubtle,
        defaultColor: palette.textSecondary,
        borderRadiusSM: radius.sm,
        fontSizeSM: fontSize.caption,
        lineHeight: 1.5,
      },
      Statistic: {
        contentFontSize: fontSize.display,
        titleFontSize: fontSize.small,
      },
      Descriptions: {
        labelBg: palette.bgSubtle,
        titleMarginBottom: spacing.sm,
        itemPaddingBottom: 12,
        colonMarginRight: spacing.xs,
      },
      Modal: {
        titleFontSize: fontSize.title,
        headerBg: palette.bgContainer,
        contentBg: palette.bgContainer,
        footerBg: "transparent",
      },
      Drawer: {
        footerPaddingBlock: spacing.md,
        footerPaddingInline: spacing.lg,
      },
      Breadcrumb: {
        itemColor: palette.textTertiary,
        lastItemColor: palette.textSecondary,
        linkColor: palette.textTertiary,
        linkHoverColor: palette.primary,
        separatorColor: palette.textTertiary,
        fontSize: fontSize.small,
      },
      Divider: {
        colorSplit: palette.border,
        marginLG: spacing.lg,
      },
      Progress: {
        defaultColor: palette.primary,
      },
      Notification: {
        paddingMD: spacing.md,
        width: 360,
      },
      Alert: {
        borderRadiusLG: radius.md,
      },
      Skeleton: {
        borderRadiusSM: radius.sm,
      },
      Steps: {
        iconSize: 28,
        titleLineHeight: 28,
        dotSize: 8,
      },
      Popover: {
        borderRadiusLG: radius.md,
      },
      Tooltip: {
        borderRadius: radius.sm,
        fontSize: fontSize.small,
      },
      Empty: {
        colorTextDescription: palette.textTertiary,
      },
    },
  };
};
