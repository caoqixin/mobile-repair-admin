import { useEffect, useState, type PropsWithChildren } from "react";
import { Grid, Layout, theme } from "antd";
import { AppSider } from "./sider";
import { AppHeader } from "./header";
import { layoutMetrics } from "../../theme";

const COLLAPSE_KEY = "siderCollapsed";

/**
 * 应用外壳（第六阶段 6.2）。
 *
 * 结构：固定侧栏（桌面）+ 吸顶顶栏 + 内容区。
 * 内容最大宽度 1600px 并居中，超宽屏下表单/表格不会被拉散；
 * 小屏（<lg）隐藏侧栏，改用抽屉 + 顶栏菜单按钮（修复原实现按钮遮挡标题的问题）。
 */
export const ThemedLayout = ({ children }: PropsWithChildren) => {
  const { token } = theme.useToken();
  const breakpoint = Grid.useBreakpoint();
  const isMobile = !breakpoint.lg;
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem(COLLAPSE_KEY) === "true",
  );
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, String(collapsed));
  }, [collapsed]);

  // 路由变化时关闭移动端抽屉由各菜单项点击处理；屏幕变宽时也收起
  useEffect(() => {
    if (!isMobile) setMobileOpen(false);
  }, [isMobile]);

  const siderWidth = collapsed
    ? layoutMetrics.siderCollapsedWidth
    : layoutMetrics.siderWidth;

  return (
    <Layout style={{ minHeight: "100vh", background: token.colorBgLayout }}>
      {!isMobile && (
        <AppSider
          collapsed={collapsed}
          onToggleCollapsed={() => setCollapsed((value) => !value)}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
        />
      )}
      {isMobile && (
        <AppSider
          collapsed
          onToggleCollapsed={() => undefined}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
        />
      )}

      <Layout
        style={{
          marginInlineStart: isMobile ? 0 : siderWidth,
          transition: "margin-inline-start .2s ease",
          background: token.colorBgLayout,
          minWidth: 0,
        }}
      >
        <AppHeader onOpenMobileMenu={() => setMobileOpen(true)} />
        <Layout.Content>
          <div
            className="page-container"
            style={{
              padding: isMobile
                ? `${layoutMetrics.contentPaddingYMobile}px ${layoutMetrics.contentPaddingXMobile}px 32px`
                : `${layoutMetrics.contentPaddingY}px ${layoutMetrics.contentPaddingX}px 40px`,
              maxWidth: layoutMetrics.contentMaxWidth,
            }}
          >
            {children}
          </div>
        </Layout.Content>
      </Layout>
    </Layout>
  );
};
