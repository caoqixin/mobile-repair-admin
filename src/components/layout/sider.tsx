import { Link } from "react-router";
import { Button, Drawer, Grid, Layout, Menu, theme, type MenuProps } from "antd";
import {
  CloseOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
} from "@ant-design/icons";
import { useTranslate } from "@refinedev/core";
import { AppBrand } from "./title";
import { useAppMenu } from "./nav";
import { layoutMetrics } from "../../theme";

interface AppSiderProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** 移动端抽屉是否打开。 */
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

/**
 * 侧边导航（第六阶段 6.2）。
 *
 * 桌面：固定列 + 分组菜单（没有二级折叠，任意页面一次点击可达）。
 * 平板/手机：抽屉；点击菜单项后自动关闭，避免遮挡内容。
 */
export const AppSider = ({
  collapsed,
  onToggleCollapsed,
  mobileOpen,
  onCloseMobile,
}: AppSiderProps) => {
  const { token } = theme.useToken();
  const translate = useTranslate();
  const breakpoint = Grid.useBreakpoint();
  const isMobile = !breakpoint.lg;
  const { groups, selectedKey } = useAppMenu();

  const items: MenuProps["items"] = groups.map((group) => ({
    type: "group",
    key: group.key,
    label: (
      <span style={{ fontWeight: 600, letterSpacing: "0.04em" }}>
        {group.label}
      </span>
    ),
    children: group.items.map((item) => ({
      key: item.key,
      icon: item.icon,
      label: <Link to={item.route}>{item.label}</Link>,
    })),
  }));

  const menu = (
    <Menu
      mode="inline"
      items={items}
      selectedKeys={selectedKey ? [selectedKey] : []}
      style={{ borderInlineEnd: "none", background: "transparent" }}
      onClick={() => {
        if (isMobile) onCloseMobile();
      }}
    />
  );

  if (isMobile) {
    return (
      <Drawer
        open={mobileOpen}
        onClose={onCloseMobile}
        placement="left"
        width={layoutMetrics.siderWidth}
        closable={false}
        styles={{
          body: {
            padding: 0,
            display: "flex",
            flexDirection: "column",
            height: "100%",
            background: token.colorBgElevated,
          },
          header: { display: "none" },
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: `1px solid ${token.colorSplit}`,
          }}
        >
          <AppBrand />
          <Button
            type="text"
            aria-label={translate("nav.closeMenu")}
            icon={<CloseOutlined />}
            onClick={onCloseMobile}
            style={{ marginInlineEnd: 8 }}
          />
        </div>
        <div style={{ flex: 1, overflowY: "auto", paddingBlock: 8 }}>
          {menu}
        </div>
      </Drawer>
    );
  }

  return (
    <Layout.Sider
      width={layoutMetrics.siderWidth}
      collapsedWidth={layoutMetrics.siderCollapsedWidth}
      collapsed={collapsed}
      trigger={null}
      theme="light"
      style={{
        position: "fixed",
        insetInlineStart: 0,
        top: 0,
        bottom: 0,
        zIndex: 30,
        background: token.colorBgElevated,
        borderInlineEnd: `1px solid ${token.colorSplit}`,
      }}
    >
      <div
        style={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div style={{ borderBottom: `1px solid ${token.colorSplit}` }}>
          <AppBrand collapsed={collapsed} />
        </div>
        <div style={{ flex: 1, overflowY: "auto", paddingBlock: 8 }}>
          {menu}
        </div>
        <div
          style={{
            borderTop: `1px solid ${token.colorSplit}`,
            padding: 8,
            display: "flex",
            justifyContent: collapsed ? "center" : "flex-end",
          }}
        >
          <Button
            type="text"
            onClick={onToggleCollapsed}
            aria-label={translate("nav.toggle")}
            data-testid="sider-toggle"
            icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
          />
        </div>
      </div>
    </Layout.Sider>
  );
};
