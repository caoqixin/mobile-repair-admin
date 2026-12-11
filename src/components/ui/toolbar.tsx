import { Button, Input, Space, theme } from "antd";
import type { ReactNode } from "react";
import { SearchOutlined } from "@ant-design/icons";
import { useTranslate } from "@refinedev/core";

/**
 * 列表页工具栏（第六阶段 6.2）。
 *
 * 固定结构：左侧筛选/搜索（可换行），右侧次要操作（导出、刷新等），
 * 主操作（新建）放在页面标题右侧，避免多个同权重按钮抢注意力。
 */
export interface ToolbarProps {
  children?: ReactNode;
  /** 右侧操作。 */
  actions?: ReactNode;
  /** 搜索框（受控由调用方传入 Form.Item 时留空）。 */
  search?: ReactNode;
}

export const Toolbar = ({ children, actions, search }: ToolbarProps) => {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 12,
        alignItems: "center",
        justifyContent: "space-between",
        paddingBlock: 12,
      }}
    >
      <Space size={8} wrap style={{ flex: "1 1 260px" }}>
        {search}
        {children}
      </Space>
      {actions && (
        <Space size={8} wrap>
          {actions}
        </Space>
      )}
    </div>
  );
};

/** 只读提示/说明条：用于页面口径说明（例如统计口径、权限范围）。 */
export const InfoNote = ({ children }: { children: ReactNode }) => {
  const { token } = theme.useToken();
  return (
    <div
      style={{
        padding: "8px 12px",
        borderRadius: token.borderRadius,
        background: token.colorFillTertiary,
        color: token.colorTextSecondary,
        fontSize: token.fontSizeSM,
      }}
    >
      {children}
    </div>
  );
};

/** 搜索输入 + 查询按钮的固定组合，供行内表单复用。 */
export const SearchInput = ({
  placeholder,
  onSearch,
  value,
  onChange,
  allowClear,
  width,
}: {
  placeholder?: string;
  onSearch?: () => void;
  value?: string;
  onChange?: (value: string) => void;
  allowClear?: boolean;
  width?: number;
}) => {
  const translate = useTranslate();
  return (
    <Space size={8} wrap>
      <Input
        placeholder={placeholder}
        prefix={<SearchOutlined />}
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
        allowClear={allowClear}
        style={{ width: width ?? 280 }}
        onPressEnter={onSearch}
      />
      {onSearch && (
        <Button onClick={onSearch} icon={<SearchOutlined />}>
          {translate("filters.search")}
        </Button>
      )}
    </Space>
  );
};
