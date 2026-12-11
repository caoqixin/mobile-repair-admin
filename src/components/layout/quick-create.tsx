import { Button, Dropdown, Tooltip, type MenuProps } from "antd";
import {
  DownOutlined,
  ImportOutlined,
  PlusOutlined,
  ShoppingOutlined,
  ToolOutlined,
} from "@ant-design/icons";
import { useCan, useNavigation, useTranslate } from "@refinedev/core";

/**
 * 顶栏“快速新建”（第六阶段 6.2）。
 *
 * 取代原来贴在屏幕右侧的浮动快捷面板：不再遮挡内容，也不覆盖移动端，
 * 同时保留柜台最常用的三个入口（建维修单 / 开零售单 / 手工入库）。
 * 入口按 CASL 权限过滤；数据库仍是最终授权边界。
 */
export const QuickCreate = () => {
  const translate = useTranslate();
  const { create } = useNavigation();
  const { data: canRepair } = useCan({
    resource: "repair_orders",
    action: "create",
  });
  const { data: canSale } = useCan({
    resource: "sales_orders",
    action: "create",
  });
  const { data: canStock } = useCan({
    resource: "stock_entries",
    action: "create",
  });

  const items: MenuProps["items"] = [
    canRepair?.can && {
      key: "repair",
      icon: <ToolOutlined />,
      label: translate("quick_actions.actions.repair"),
      onClick: () => create("repair_orders"),
    },
    canSale?.can && {
      key: "sale",
      icon: <ShoppingOutlined />,
      label: translate("quick_actions.actions.pos"),
      onClick: () => create("sales_orders"),
    },
    canStock?.can && {
      key: "stock",
      icon: <ImportOutlined />,
      label: translate("quick_actions.actions.purchase"),
      onClick: () => create("stock_entries"),
    },
  ].filter(Boolean) as MenuProps["items"];

  if (!items || items.length === 0) return null;

  return (
    <Dropdown menu={{ items }} trigger={["click"]}>
      <Tooltip title={translate("quick_actions.title")} placement="bottom">
        <Button type="primary" data-testid="quick-create" aria-label={translate("quick_actions.create")}>
          <PlusOutlined />
          <span className="header-quick-label" style={{ marginInlineStart: 6 }}>
            {translate("quick_actions.create")}
          </span>
          <DownOutlined style={{ fontSize: 10, marginInlineStart: 4 }} />
        </Button>
      </Tooltip>
    </Dropdown>
  );
};
