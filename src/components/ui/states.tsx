import { Alert, Button, Card, Empty, Result, Skeleton, Space, Typography, theme } from "antd";
import type { ReactNode } from "react";
import { ReloadOutlined } from "@ant-design/icons";
import { useTranslate } from "@refinedev/core";

const { Text } = Typography;

/**
 * 通用状态块（第六阶段 6.6）。
 *
 * 三种状态必须能在界面上区分开：加载中 / 没有数据 / 读取失败。
 * 失败时提供重试入口，**不允许**退化成“空数据”或 0（A22）。
 */

export const PageLoading = ({
  rows = 6,
  label,
}: {
  rows?: number;
  label?: ReactNode;
}) => {
  const { token } = theme.useToken();
  return (
    <Card variant="outlined" style={{ borderColor: token.colorBorder }}>
      <Skeleton active title={false} paragraph={{ rows }} />
      {label && (
        <Text type="secondary" style={{ marginTop: 12, display: "block" }}>
          {label}
        </Text>
      )}
    </Card>
  );
};

export const EmptyState = ({
  title,
  description,
  action,
  compact,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) => (
  <Empty
    image={Empty.PRESENTED_IMAGE_SIMPLE}
    description={
      <Space direction="vertical" size={2}>
        {title && <Text strong>{title}</Text>}
        {description && <Text type="secondary">{description}</Text>}
      </Space>
    }
    style={{ paddingBlock: compact ? 16 : 40, margin: 0 }}
  >
    {action}
  </Empty>
);

export const ErrorState = ({
  title,
  description,
  onRetry,
  compact,
}: {
  title?: ReactNode;
  description?: ReactNode;
  onRetry?: () => void;
  compact?: boolean;
}) => {
  const translate = useTranslate();
  if (compact) {
    return (
      <Alert
        type="error"
        showIcon
        message={title ?? translate("states.loadFailed")}
        description={description}
        action={
          onRetry ? (
            <Button size="small" icon={<ReloadOutlined />} onClick={onRetry}>
              {translate("states.retry")}
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <Result
      status="warning"
      title={title ?? translate("states.loadFailed")}
      subTitle={description ?? translate("states.loadFailedHint")}
      extra={
        onRetry ? (
          <Button type="primary" icon={<ReloadOutlined />} onClick={onRetry}>
            {translate("states.retry")}
          </Button>
        ) : undefined
      }
    />
  );
};

/** 权限不足（路由守卫/按钮级）用同一套视觉。 */
export const NoPermissionState = ({ hint }: { hint?: ReactNode }) => {
  const translate = useTranslate();
  return (
    <Result
      status="403"
      title={translate("pages.authorization.title")}
      subTitle={hint ?? translate("pages.authorization.description")}
    />
  );
};
