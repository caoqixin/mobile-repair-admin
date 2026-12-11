import { useMemo } from "react";

/**
 * 下拉选项的批量翻译（第五阶段 5.3/5.4）。
 *
 * 原来 9 个页面各写一份
 * `useMemo(() => CONST.map(o => ({...o, label: translate(o.label)})), [CONST, translate])`，
 * 其中 CONST 是模块级常量，被 ESLint 判为多余依赖（也就一直无法归零）。
 * 这里只把 `translate` 和 `options` 作为依赖：常量本身不会变，
 * 但语言切换时 `translate` 会变化，选项随之更新。
 */
export type TranslateFn = (key: string, options?: Record<string, unknown>) => string;

/** 选项的 label 必须是 i18n 键（字符串）；类型放宽以兼容 AntD 的 ReactNode。 */
export interface LabeledOption {
  label?: unknown;
}

const translateLabel = (label: unknown, translate: TranslateFn): string =>
  translate(typeof label === "string" ? label : "");

export const useTranslatedOptions = <T extends LabeledOption>(
  options: readonly T[],
  translate: TranslateFn,
): Array<Omit<T, "label"> & { label: string }> =>
  useMemo(
    () =>
      options.map((option) => ({
        ...option,
        label: translateLabel(option.label, translate),
      })),
    [options, translate],
  );

export interface LabeledOptionGroup<T extends LabeledOption> {
  label?: unknown;
  options: readonly T[];
}

/** 分组选项（例如配件质量：常规 / 苹果屏幕）。 */
export const useTranslatedGroupedOptions = <T extends LabeledOption>(
  groups: readonly LabeledOptionGroup<T>[],
  translate: TranslateFn,
): Array<{ label: string; options: Array<Omit<T, "label"> & { label: string }> }> =>
  useMemo(
    () =>
      groups.map((group) => ({
        label: translateLabel(group.label, translate),
        options: group.options.map((option) => ({
          ...option,
          label: translateLabel(option.label, translate),
        })),
      })),
    [groups, translate],
  );
