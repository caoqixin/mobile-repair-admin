import { Typography, theme } from "antd";
import { useTranslate } from "@refinedev/core";
import { ThunderboltFilled } from "@ant-design/icons";

/**
 * 品牌区块（第六阶段 6.2）。
 * 收起时只显示图标；展开时显示门店名与副标题（来自公开环境变量）。
 */
export const AppBrand = ({ collapsed }: { collapsed?: boolean }) => {
  const { token } = theme.useToken();
  const translate = useTranslate();
  const appName = import.meta.env.VITE_APP_NAME || "Luna Tech";
  const storeName = import.meta.env.VITE_APP_STORE_NAME || "";
  const subtitle =
    storeName || translate("documentTitle.default", { defaultValue: "" });

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: collapsed ? "14px 0" : "14px 16px",
        justifyContent: collapsed ? "center" : "flex-start",
        minHeight: 60,
      }}
    >
      <span
        aria-hidden
        style={{
          width: 32,
          height: 32,
          borderRadius: 9,
          background: token.colorPrimary,
          color: "#fff",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <ThunderboltFilled style={{ fontSize: 16 }} />
      </span>
      {!collapsed && (
        <div style={{ minWidth: 0 }}>
          <Typography.Text
            strong
            style={{ display: "block", lineHeight: 1.25, fontSize: 15 }}
            ellipsis
          >
            {appName}
          </Typography.Text>
          {subtitle && (
            <Typography.Text
              type="secondary"
              style={{ fontSize: 12, lineHeight: 1.3, display: "block" }}
              ellipsis
            >
              {subtitle}
            </Typography.Text>
          )}
        </div>
      )}
    </div>
  );
};
