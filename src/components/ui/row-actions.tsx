import { Space } from "antd";
import type { ReactNode } from "react";

/**
 * 表格行内操作区（8.2）。
 *
 * 统一列表页「操作」列的按钮尺寸与间距：图标按钮 32×32、文字按钮高度 32、
 * 按钮间隙 6px；保持单行不换行（窄屏时表格自己横向滚动，ResponsiveTable 已处理）。
 */
export const RowActions = ({ children }: { children: ReactNode }) => (
  <Space size={6} align="center" className="row-actions" style={{ whiteSpace: "nowrap" }}>
    {children}
  </Space>
);
