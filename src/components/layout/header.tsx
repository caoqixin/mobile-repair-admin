import {
  Avatar,
  Breadcrumb,
  Button,
  Dropdown,
  Layout,
  Space,
  Tag,
  Tooltip,
  Typography,
  theme,
  type MenuProps,
} from "antd";
import {
  DownOutlined,
  LogoutOutlined,
  MenuOutlined,
  MoonOutlined,
  ReloadOutlined,
  SunOutlined,
  UserOutlined,
} from "@ant-design/icons";
import {
  useGetIdentity,
  useLogout,
  useResourceParams,
  useTranslate,
} from "@refinedev/core";
import { useI18nChangeLocale } from "../../hooks/useI18nChangeLocale";
import { bypassUnsavedGuardOnce } from "../../lib/unsaved-guard";
import { useTranslation as useI18nextTranslation } from "react-i18next";
import { useContext } from "react";
import { Link } from "react-router";
import { ColorModeContext } from "../../contexts/color-mode/context";
import { USER_ROLE_MAP } from "../../constants";
import { resourceLabelKeys } from "./nav";
import { QuickCreate } from "./quick-create";
import { useAppVersion } from "../../hooks/useAppVersion";
import type { IProfile, UserRole } from "../../interface";
import { layoutMetrics } from "../../theme";

interface AppHeaderProps {
  onOpenMobileMenu: () => void;
}

/**
 * 顶部栏（第六阶段 6.2）。
 *
 * 左：移动端菜单按钮 + 面包屑（当前资源 / 动作），让用户在深层页面也知道位置。
 * 右：语言、主题、用户菜单。所有控件都是 34px 高度，触屏可点区域一致。
 */
export const AppHeader = ({ onOpenMobileMenu }: AppHeaderProps) => {
  const { token } = theme.useToken();
  const translate = useTranslate();
  const { data: user } = useGetIdentity<IProfile>();
  const { mode, setMode } = useContext(ColorModeContext);
  const { i18n } = useI18nextTranslation();
  // 语言切换走 Refine 的 i18nProvider（App.tsx 中映射到 i18next.changeLanguage）
  const { changeLocale } = useI18nChangeLocale();
  const { mutate: logout } = useLogout();
  const { resource, action } = useResourceParams();
  const { version, stale, reload } = useAppVersion();

  const currentLocale = i18n.language;
  const resourceName = resource?.name;
  const resourceLabel = resourceName
    ? translate(resourceLabelKeys[resourceName] ?? resourceName)
    : undefined;
  // Dashboard/报价页只有“列表”这一种形态，不再显示多余的动作层级
  const showAction =
    Boolean(action) && !["dashboard", "quote"].includes(resourceName ?? "");
  const actionLabel = showAction ? translate(`actions.${action}`) : undefined;

  const languageItems: MenuProps["items"] = ["it", "zh"].map((lang) => ({
    key: lang,
    onClick: () => changeLocale(lang),
    icon: <Avatar size={16} src={`/images/flags/${lang}.svg`} alt="" />,
    label: lang === "it" ? "Italiano" : "简体中文",
  }));

  const roleLabel = user?.role
    ? translate(USER_ROLE_MAP[user.role as UserRole])
    : undefined;

  const userItems: MenuProps["items"] = [
    {
      key: "profile",
      icon: <UserOutlined />,
      label: <Link to="/my">{translate("pages.myProfile.menu.my")}</Link>,
    },
    {
      key: "version",
      disabled: true,
      label: (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          v{version}
        </Typography.Text>
      ),
    },
    { type: "divider" },
    {
      key: "logout",
      danger: true,
      icon: <LogoutOutlined />,
      label: translate("pages.myProfile.menu.logout"),
      onClick: () => {
        // 退出是导航动作：先放行未保存守卫，避免在列表页（搜索表单 dirty）
        // 被“放弃修改？”弹窗拦下，导致点了退出却停在原页面
        bypassUnsavedGuardOnce();
        logout();
      },
    },
  ];

  return (
    <Layout.Header
      style={{
        position: "sticky",
        top: 0,
        zIndex: 20,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        height: layoutMetrics.headerHeight,
        paddingInline: token.paddingLG,
        background: token.colorBgElevated,
        borderBottom: `1px solid ${token.colorSplit}`,
        lineHeight: "normal",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
        <Button
          type="text"
          className="mobile-only"
          aria-label={translate("nav.openMenu")}
          icon={<MenuOutlined />}
          onClick={onOpenMobileMenu}
          data-testid="mobile-menu"
        />
        {resourceLabel && (
          <Breadcrumb
            className="header-breadcrumb"
            items={[
              { title: resourceLabel },
              ...(actionLabel ? [{ title: actionLabel }] : []),
            ]}
            style={{ whiteSpace: "nowrap" }}
          />
        )}
      </div>

      <Space size={4} align="center">
        {stale && (
          <Tooltip title={translate("nav.updateAvailableHint", { version })}>
            <Button
              size="small"
              type="primary"
              ghost
              data-testid="app-update"
              onClick={reload}
              icon={<ReloadOutlined />}
            >
              {translate("nav.updateAvailable")}
            </Button>
          </Tooltip>
        )}
        <QuickCreate />
        <Tooltip title={translate("nav.language")}>
          <Dropdown menu={{ items: languageItems, selectedKeys: [currentLocale] }}>
            <Button type="text" data-testid="language-switch" icon={<span aria-hidden>🌐</span>}>
              <span className="header-label">
                {currentLocale === "it" ? "Italiano" : "简体中文"}
              </span>
            </Button>
          </Dropdown>
        </Tooltip>

        <Tooltip
          title={translate(
            mode === "dark" ? "nav.themeLight" : "nav.themeDark",
          )}
        >
          <Button
            type="text"
            aria-label={translate("nav.themeToggle")}
            data-testid="theme-toggle"
            icon={mode === "dark" ? <SunOutlined /> : <MoonOutlined />}
            onClick={() => setMode(mode === "dark" ? "light" : "dark")}
          />
        </Tooltip>

        {user && (
          <Dropdown menu={{ items: userItems }} trigger={["click"]}>
            <Button
              type="text"
              data-testid="user-menu"
              style={{ height: 40, paddingInline: 8 }}
            >
              <Space size={8}>
                <Avatar
                  size={28}
                  style={{
                    background: token.colorPrimaryBg,
                    color: token.colorPrimary,
                    fontSize: 13,
                  }}
                >
                  {(user.full_name || user.email || "?").slice(0, 1).toUpperCase()}
                </Avatar>
                <span className="header-user-text" style={{ textAlign: "left", lineHeight: 1.2 }}>
                  <Typography.Text
                    style={{ display: "block", fontSize: token.fontSizeSM, fontWeight: 600 }}
                  >
                    {user.full_name || user.email}
                  </Typography.Text>
                  {roleLabel && (
                    <Tag
                      bordered={false}
                      style={{
                        margin: 0,
                        paddingInline: 4,
                        fontSize: 11,
                        lineHeight: "16px",
                        background: "transparent",
                        color: token.colorTextTertiary,
                      }}
                    >
                      {roleLabel}
                    </Tag>
                  )}
                </span>
                <DownOutlined style={{ fontSize: 10, color: token.colorTextTertiary }} />
              </Space>
            </Button>
          </Dropdown>
        )}
      </Space>
    </Layout.Header>
  );
};
