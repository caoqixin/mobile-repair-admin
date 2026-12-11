import { useTranslation } from "react-i18next";

/**
 * 语言切换（第六阶段 6.2）。
 *
 * Refine 的 `useTranslate()` 只返回 `translate`，切换语言需要 i18nProvider 的
 * `changeLocale`。这里直接用 i18next 实例，并同步 Refine 的通知/校验文案来源
 * （两者都监听同一个 i18next 实例）。
 */
export const useI18nChangeLocale = (): {
  changeLocale: (language: string) => Promise<unknown>;
  currentLocale: string;
} => {
  const { i18n } = useTranslation();
  return {
    changeLocale: (language: string) => i18n.changeLanguage(language),
    currentLocale: i18n.language,
  };
};
