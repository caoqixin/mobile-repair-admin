import { useCallback, useEffect, useRef, useState } from "react";
import { APP_VERSION } from "../lib/app-version";

/**
 * 旧客户端检测（第七阶段 7.6）。
 *
 * - 页面加载时把版本写到 `html[data-app-version]`（供自动化/运维核对）；
 * - 窗口重新获得焦点时（以及每 15 分钟）读取 `/version.json` 对比；
 * - 版本不一致 → `stale = true`，界面提示"有新版本，点击刷新"。
 *
 * 只在聚焦时请求一个 ~50 字节的静态文件；失败（离线/开发环境无该文件）静默忽略。
 */
const CHECK_INTERVAL_MS = 15 * 60 * 1000;

export interface AppVersionState {
  version: string;
  latest?: string;
  stale: boolean;
  reload: () => void;
}

export const useAppVersion = (): AppVersionState => {
  const [latest, setLatest] = useState<string | undefined>(undefined);
  const lastCheck = useRef(0);

  useEffect(() => {
    document.documentElement.dataset.appVersion = APP_VERSION;
  }, []);

  const check = useCallback(async () => {
    if (Date.now() - lastCheck.current < 60_000) return;
    lastCheck.current = Date.now();
    try {
      const response = await fetch("/version.json", { cache: "no-store" });
      if (!response.ok) return;
      const data: unknown = await response.json();
      if (
        typeof data === "object" &&
        data !== null &&
        typeof (data as { version?: unknown }).version === "string"
      ) {
        setLatest((data as { version: string }).version);
      }
    } catch {
      // 离线、开发环境或静态文件缺失：忽略
    }
  }, []);

  useEffect(() => {
    void check();
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    const timer = window.setInterval(() => void check(), CHECK_INTERVAL_MS);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(timer);
    };
  }, [check]);

  return {
    version: APP_VERSION,
    latest,
    stale: Boolean(latest && latest !== APP_VERSION && APP_VERSION !== "dev"),
    reload: () => window.location.reload(),
  };
};
