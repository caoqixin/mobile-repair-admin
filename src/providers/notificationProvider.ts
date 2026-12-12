import { App } from "antd";
import type { NotificationProvider } from "@refinedev/core";

/**
 * 全局通知（替代 refine 自带实现）。
 *
 * refine 的 `useNotificationProvider` 固定 `duration: 0`（通知永不消失），
 * 结果有两个问题：
 *   1. 提示一直在右上角堆积，遮住页面头部的用户菜单/主题按钮（E2E 点击被拦截）；
 *   2. 用户必须手动关闭每条提示。
 *
 * 这里改用 AntD `notification`：4 秒自动关闭、最多 3 条、位于顶栏下方。
 * 不实现 undoable（本项目删除都走确认弹窗 + 受控 RPC，没有 undo 需求）。
 */
export const useNotificationProvider = (): NotificationProvider => {
  const { notification } = App.useApp();

  // top 让提示落在顶栏下方，避免遮住用户菜单/主题按钮
  const config = {
    placement: "topRight" as const,
    top: 80,
    duration: 4,
  };

  return {
    open: ({ message, description, type, key }) => {
      const args = {
        ...config,
        key,
        message,
        description: description ?? undefined,
      };

      switch (type) {
        case "success":
          notification.success(args);
          break;
        case "error":
          notification.error(args);
          break;
        case "progress":
          notification.info(args);
          break;
        default:
          notification.open(args);
          break;
      }
    },
    close: (key) => notification.destroy(key),
  };
};
