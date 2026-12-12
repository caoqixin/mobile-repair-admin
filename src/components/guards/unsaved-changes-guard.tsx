import { useEffect, useRef } from "react";
import { App, Typography } from "antd";
import { useTranslate, useWarnAboutChange } from "@refinedev/core";
import {
  UNSAFE_NavigationContext as NavigationContext,
  useLocation,
} from "react-router";
import { useContext } from "react";
import { consumeUnsavedGuardBypass } from "../../lib/unsaved-guard";

/**
 * 未保存修改的离开确认（第七阶段重写）。
 *
 * 背景：Refine 自带的 `UnsavedChangesNotifier` 在应用内跳转时调用
 * `window.confirm`，样式与 Ant Design 不一致；浏览器原生对话框也无法定制。
 *
 * 处理：
 * - **应用内跳转**（菜单、返回列表、编辑/详情等）→ 用 AntD `Modal.confirm`：
 *   标题/说明/确认/取消均为中意双语，危险操作用危险按钮；
 * - **真实卸载**（刷新、关闭标签页、地址栏跳转）→ 浏览器只允许原生确认框
 *   （平台限制，无法替换）；这是有意保留的保护，避免误丢失表单内容。
 *
 * 与 `useSaveNavigation` 配合：保存成功后先 `setWarnWhen(false)`，这里通过 ref
 * 读取最新状态，直接放行，不再弹确认框。
 */
export const UnsavedChangesGuard = () => {
  const translate = useTranslate();
  const { warnWhen, setWarnWhen } = useWarnAboutChange();
  const { navigator } = useContext(NavigationContext);
  const { pathname } = useLocation();
  const { modal } = App.useApp();

  const warnRef = useRef(warnWhen);
  warnRef.current = warnWhen;

  // 离开当前路由（含卸载）后清除警告，避免残留到下一个页面
  useEffect(() => {
    return () => setWarnWhen?.(false);
  }, [pathname, setWarnWhen]);

  useEffect(() => {
    if (!warnWhen) return;

    type NavFn = (...args: unknown[]) => void;
    const original = {
      push: navigator.push as NavFn,
      replace: navigator.replace as NavFn,
      go: navigator.go as NavFn,
    };

    const guard = (action: NavFn): NavFn => {
      return (...args) => {
        // 登录/退出相关跳转不做未保存拦截（退出时表单内容本就该丢弃）
        const target = args[0];
        if (
          typeof target === "string" &&
          (target.startsWith("/login") || target.startsWith("/forgot-password"))
        ) {
          action(...args);
          return;
        }
        if (consumeUnsavedGuardBypass()) {
          action(...args);
          return;
        }
        if (!warnRef.current) {
          action(...args);
          return;
        }
        modal.confirm({
          title: translate("unsavedChanges.title"),
          content: (
            <Typography.Text type="secondary">
              {translate("unsavedChanges.description")}
            </Typography.Text>
          ),
          okText: translate("unsavedChanges.ok"),
          cancelText: translate("unsavedChanges.cancel"),
          okButtonProps: { danger: true, "data-testid": "unsaved-changes-leave" },
          cancelButtonProps: { "data-testid": "unsaved-changes-stay" },
          onOk: () => {
            setWarnWhen?.(false);
            action(...args);
          },
        });
      };
    };

    navigator.push = guard(original.push);
    navigator.replace = guard(original.replace);
    navigator.go = guard(original.go);

    return () => {
      navigator.push = original.push;
      navigator.replace = original.replace;
      navigator.go = original.go;
    };
  }, [navigator, warnWhen, modal, translate, setWarnWhen]);

  // 浏览器对“关闭/刷新页面”只提供原生对话框（不可定制），保留保护
  useEffect(() => {
    if (!warnWhen) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [warnWhen]);

  return null;
};
