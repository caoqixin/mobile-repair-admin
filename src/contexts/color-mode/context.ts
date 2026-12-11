import { createContext } from "react";

/**
 * 颜色模式上下文（第五阶段 5.6）。
 *
 * 单独放在非组件文件里：原文件同时导出 Provider 组件和 Context 常量，
 * 触发 `react-refresh/only-export-components`（热更新会把文件当组件处理）。
 */
export interface ColorModeContextType {
  mode: string;
  setMode: (mode: string) => void;
}

export const ColorModeContext = createContext<ColorModeContextType>(
  {} as ColorModeContextType,
);
