import { App as AntdApp, ConfigProvider } from "antd";
import { type PropsWithChildren, useEffect, useState } from "react";
import { buildTheme, type ThemeMode } from "../../theme";
import { ColorModeContext } from "./context";

export { ColorModeContext } from "./context";

const STORAGE_KEY = "colorMode";

const readInitialMode = (): ThemeMode => {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
};

/**
 * 主题与暗色模式（第六阶段 6.1）。
 *
 * - 设计令牌集中在 `src/theme`，这里只负责把当前模式交给 ConfigProvider；
 * - 暗色跟随系统偏好，用户切换后写入 localStorage；
 * - `html[data-color-mode]` 供 `global.css` 处理 `color-scheme`（原生控件、滚动条）。
 */
export const ColorModeContextProvider: React.FC<PropsWithChildren> = ({
  children,
}) => {
  const [mode, setMode] = useState<ThemeMode>(readInitialMode);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, mode);
    document.documentElement.dataset.colorMode = mode;
  }, [mode]);

  const toggleMode = () => setMode((current) => (current === "light" ? "dark" : "light"));

  return (
    <ColorModeContext.Provider value={{ setMode: toggleMode, mode }}>
      <ConfigProvider theme={buildTheme(mode)} componentSize="middle">
        <AntdApp notification={{ placement: "topRight", duration: 4 }}>
          {children}
        </AntdApp>
      </ConfigProvider>
    </ColorModeContext.Provider>
  );
};
