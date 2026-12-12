import { useCallback } from "react";
import { useWarnAboutChange } from "@refinedev/core";
import { useNavigate } from "react-router";
import { bypassUnsavedGuardOnce } from "../lib/unsaved-guard";

/**
 * 保存成功后的页面跳转（第七阶段修复）。
 *
 * 问题：关键写入走 RPC 后没有经过 Refine 的表单提交生命周期，表单仍是 "dirty"，
 * 此时用 `window.location.assign` 或 Refine 的 `list()` 跳转会触发浏览器的
 * "离开页面？" 确认框（beforeunload / useBlocker），用户点取消就不跳转。
 *
 * 处理：先清除未保存警告（warnWhen=false），等一帧让 blocker 卸下，再做客户端跳转。
 * 这样：
 * - 不再出现浏览器 alert；
 * - 跳转是 SPA 内切页（不会整页刷新，缓存与状态保留）。
 */
export const useSaveNavigation = (): ((path: string) => void) => {
  const navigate = useNavigate();
  const { setWarnWhen } = useWarnAboutChange();

  return useCallback(
    (path: string) => {
      // 同步放行，避免 setWarnWhen 的异步渲染让守卫抢先拦下
      bypassUnsavedGuardOnce();
      setWarnWhen(false);
      // 让 UnsavedChangesNotifier 先卸载 blocker / beforeunload，再导航
      window.setTimeout(() => {
        navigate(path, { replace: true });
      }, 0);
    },
    [navigate, setWarnWhen],
  );
};
