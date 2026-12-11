import { Space, Typography, theme } from "antd";
import type { ReactNode } from "react";

const { Title, Text } = Typography;

export interface PageHeaderProps {
  title: ReactNode;
  /** 一句话说明页面用途/口径，帮助新员工理解。 */
  description?: ReactNode;
  /** 标题右侧的主操作（最多 2–3 个）。 */
  extra?: ReactNode;
  /** 标题下方的次要信息（状态、单号、时间等）。 */
  meta?: ReactNode;
  /** 标题下方的标签页/分段筛选。 */
  tabs?: ReactNode;
  /** 返回按钮（详情/编辑页）。 */
  onBack?: () => void;
  backLabel?: ReactNode;
}

/**
 * 页面标题区（第六阶段 6.2）。
 *
 * 统一“标题 + 说明 + 主操作 + 元信息 + 标签页”的层级与间距，
 * 列表/详情/编辑/统计页共用同一套节奏，避免每个页面自己拼 Flex。
 */
export const PageHeader = ({
  title,
  description,
  extra,
  meta,
  tabs,
  onBack,
  backLabel,
}: PageHeaderProps) => {
  const { token } = theme.useToken();

  return (
    <div style={{ marginBottom: tabs ? 0 : 20 }}>
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          style={{
            background: "none",
            border: "none",
            padding: 0,
            marginBottom: 8,
            color: token.colorTextSecondary,
            cursor: "pointer",
            fontSize: token.fontSizeSM,
          }}
        >
          ← {backLabel}
        </button>
      )}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          alignItems: "flex-start",
          justifyContent: "space-between",
        }}
      >
        <div style={{ minWidth: 0, flex: "1 1 320px" }}>
          <Title
            level={3}
            style={{
              margin: 0,
              fontSize: token.fontSizeHeading3,
              fontWeight: 650,
              lineHeight: 1.35,
            }}
          >
            {title}
          </Title>
          {description && (
            <Text
              type="secondary"
              style={{ display: "block", marginTop: 4, maxWidth: 760 }}
            >
              {description}
            </Text>
          )}
          {meta && (
            <Space size={12} wrap style={{ marginTop: 8 }}>
              {meta}
            </Space>
          )}
        </div>
        {extra && (
          <Space wrap size={8} style={{ flexShrink: 0 }}>
            {extra}
          </Space>
        )}
      </div>
      {tabs && (
        <div
          style={{
            marginTop: 12,
            borderBottom: `1px solid ${token.colorSplit}`,
          }}
        >
          {tabs}
        </div>
      )}
    </div>
  );
};
