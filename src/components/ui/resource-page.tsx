import { useNavigation } from "@refinedev/core";
import { CreateButton } from "@refinedev/antd";
import { resources } from "../../resources";
import type { ReactNode } from "react";
import { PageShell } from "./page-shell";
import { SectionCard } from "./layout-blocks";

/**
 * 资源页外壳（第六阶段 6.2）。
 *
 * Refine 自带的 `List/Create/Edit/Show` 会渲染固定样式的标题与卡片，
 * 无法与设计系统对齐（边框、间距、按钮位置都不同）。
 * 这里用同一套 PageShell 承担“标题 + 描述 + 主操作 + 卡片容器”，
 * 数据与表单 hooks 仍来自 Refine。
 */

export interface ListPageProps {
  title: ReactNode;
  description?: ReactNode;
  extra?: ReactNode;
  /**
   * 资源名。
   * 是否显示“新建”按钮由 `resources.tsx` 是否声明了 `create` 路由决定
   * （例如保修单只能由交付生成，没有 create 路由，就不应出现新建按钮）。
   */
  resource?: string;
  loading?: boolean;
  children: ReactNode;
}

const hasCreateRoute = (resource?: string): boolean =>
  Boolean(resource && resources.find((item) => item.name === resource)?.create);

export const ListPage = ({
  title,
  description,
  extra,
  resource,
  loading,
  children,
}: ListPageProps) => (
  <PageShell
    title={title}
    description={description}
    loading={loading}
    extra={
      <>
        {extra}
        {hasCreateRoute(resource) ? <CreateButton resource={resource} /> : null}
      </>
    }
  >
    <SectionCard flush>
      <div className="list-body">{children}</div>
    </SectionCard>
  </PageShell>
);

export interface DetailPageProps {
  title: ReactNode;
  description?: ReactNode;
  extra?: ReactNode;
  loading?: boolean;
  /** 返回箭头：默认回到资源列表。 */
  resource?: string;
  backLabel?: ReactNode;
  children: ReactNode;
}

export const DetailPage = ({
  title,
  description,
  extra,
  loading,
  resource,
  backLabel,
  children,
}: DetailPageProps) => {
  const { list } = useNavigation();
  return (
    <PageShell
      title={title}
      description={description}
      extra={extra}
      loading={loading}
      onBack={resource ? () => list(resource) : undefined}
      backLabel={backLabel}
    >
      {children}
    </PageShell>
  );
};

export interface FormPageProps {
  title: ReactNode;
  description?: ReactNode;
  extra?: ReactNode;
  loading?: boolean;
  resource?: string;
  backLabel?: ReactNode;
  children: ReactNode;
}

/** 创建/编辑页：表单自己决定分区，这里只统一标题与返回。 */
export const FormPage = ({
  title,
  description,
  extra,
  loading,
  resource,
  backLabel,
  children,
}: FormPageProps) => {
  const { list } = useNavigation();
  return (
    <PageShell
      title={title}
      description={description}
      extra={extra}
      loading={loading}
      onBack={resource ? () => list(resource) : undefined}
      backLabel={backLabel}
    >
      {children}
    </PageShell>
  );
};
