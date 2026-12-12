import { useContext } from "react";
import { Button, Dropdown, Space, Tooltip, Typography, theme } from "antd";
import { MoonOutlined, SunOutlined } from "@ant-design/icons";
import type { MenuProps } from "antd";
import { useTranslate } from "@refinedev/core";
import { ColorModeContext } from "../../../../contexts/color-mode/context";
import { useI18nChangeLocale } from "../../../../hooks/useI18nChangeLocale";

/**
 * 登录相关页面的身份标识与偏好切换（第七阶段 7.11）。
 *
 * 替代 refine `ThemedTitle`：登录页不再出现 refine 的 Logo/「Refine Project」，
 * 只显示本系统的「LT + 应用名 + 门店名」。同时在右上角提供语言与明暗主题切换，
 * 让未登录用户也能切到意大利语/暗色（之前只能登录后再切）。
 */
export const AuthBrand = () => {
  const { token } = theme.useToken();
  const appName = import.meta.env.VITE_APP_NAME || "Luna Tech";
  const storeName = import.meta.env.VITE_APP_STORE_NAME || "";

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        marginBottom: 20,
      }}
    >
      <span
        aria-hidden
        style={{
          width: 34,
          height: 34,
          borderRadius: 9,
          background: token.colorPrimary,
          color: "#fff",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 700,
        }}
      >
        LT
      </span>
      <div style={{ lineHeight: 1.25 }}>
        <Typography.Text strong style={{ display: "block", fontSize: 15 }}>
          {appName}
        </Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {storeName}
        </Typography.Text>
      </div>
    </div>
  );
};

/** 右上角的语言 + 主题切换；定位固定，不随卡片滚动。 */
export const AuthPreferences = () => {
  const translate = useTranslate();
  const { changeLocale, currentLocale } = useI18nChangeLocale();
  const colorMode = useContext(ColorModeContext);
  const mode = colorMode.mode;

  const languageItems: MenuProps["items"] = ["it", "zh"].map((lang) => ({
    key: lang,
    onClick: () => void changeLocale(lang),
    label: lang === "it" ? "Italiano" : "简体中文",
  }));

  const setMode = (next: string) => {
    colorMode.setMode?.(next);
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 16,
        right: 16,
        zIndex: 20,
      }}
    >
      <Space size={4}>
        <Dropdown
          menu={{ items: languageItems, selectedKeys: [currentLocale] }}
          trigger={["click"]}
        >
          <Button type="text" data-testid="login-language-switch">
            <span aria-hidden>🌐</span>{" "}
            {currentLocale === "it" ? "Italiano" : "简体中文"}
          </Button>
        </Dropdown>
        <Tooltip
          title={translate(
            mode === "dark" ? "nav.themeLight" : "nav.themeDark",
          )}
        >
          <Button
            type="text"
            aria-label={translate("nav.themeToggle")}
            data-testid="login-theme-toggle"
            icon={mode === "dark" ? <SunOutlined /> : <MoonOutlined />}
            onClick={() => setMode(mode === "dark" ? "light" : "dark")}
          />
        </Tooltip>
      </Space>
    </div>
  );
};
