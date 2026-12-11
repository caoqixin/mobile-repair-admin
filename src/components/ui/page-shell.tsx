import { Card, Tabs, theme } from "antd";
import type { ReactNode } from "react";
import { PageHeader, PageLoading } from ".";
import { spacing } from "../../theme";

export interface PageShellProps {
  title: ReactNode;
  description?: ReactNode;
  extra?: ReactNode;
  meta?: ReactNode;
  tabs?: ReactNode;
  onBack?: () => void;
  backLabel?: ReactNode;
  loading?: boolean;
  children: ReactNode;
  /** 页面主内容是否包一层卡片（表格页通常自己包 SectionCard）。 */
  padded?: boolean;
}

/**
 * 页面外壳（第六阶段 6.2）。
 *
 * 统一列表/详情/编辑/统计页的标题区、间距与加载骨架，
 * 取代 Refine 自带的 `List/Create/Edit/Show` 外层（它们无法与设计系统对齐，
 * 且标题/面包屑样式固定）。数据与表单逻辑仍然使用 Refine 的 hooks。
 */
export const PageShell = ({
  title,
  description,
  extra,
  meta,
  tabs,
  onBack,
  backLabel,
  loading,
  children,
  padded = false,
}: PageShellProps) => {
  return (
    <div className="page-container">
      <PageHeader
        title={title}
        description={description}
        extra={extra}
        meta={meta}
        tabs={tabs}
        onBack={onBack}
        backLabel={backLabel}
      />
      {loading ? (
        <PageLoading />
      ) : padded ? (
        <Card variant="outlined" styles={{ body: { padding: spacing.lg } }}>
          {children}
        </Card>
      ) : (
        <div style={{ marginTop: tabs ? 16 : 0 }}>{children}</div>
      )}
    </div>
  );
};

/** 页内一级/二级分区标题（不属于卡片时使用）。 */
export const SectionTitle = ({
  title,
  extra,
}: {
  title: ReactNode;
  extra?: ReactNode;
}) => {
  const { token } = theme.useToken();
  return (
    <div
      style={{
        display: "flex",
        alignItems: "baseline",
        justifyContent: "space-between",
        gap: 12,
        margin: "24px 0 12px",
      }}
    >
      <div style={{ fontWeight: 600, color: token.colorText }}>{title}</div>
      {extra}
    </div>
  );
};

/** 页面内的标签页（与 PageHeader 的 tabs 插槽配合）。 */
export const PageTabs = ({
  items,
  activeKey,
  onChange,
}: {
  items: Array<{ key: string; label: ReactNode }>;
  activeKey: string;
  onChange: (key: string) => void;
}) => (
  <Tabs
    items={items}
    activeKey={activeKey}
    onChange={onChange}
    tabBarStyle={{ marginBottom: 0 }}
  />
);
