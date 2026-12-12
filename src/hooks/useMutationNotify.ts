import { useTranslate } from "@refinedev/core";
import type { OpenNotificationParams } from "@refinedev/core";
import { toServiceError } from "../services/errors";
import {
  errorKey,
  notifyParams,
  successKey,
  type MutationKind,
} from "../lib/notify";

/**
 * CRUD 通知（替代 refine 默认文案）。
 *
 * 用法（页面只需注入两个属性，不再出现 "Error when creating sales_order"）：
 *
 * ```tsx
 * const notify = useMutationNotify();
 * const { formProps } = useForm({ ...notify.form("customers") });
 * const { mutate } = useDelete({ ...notify.delete("customers") });
 * ```
 *
 * - 成功：`客户已保存` / `维修工单已删除`（无技术描述，避免噪音）
 * - 失败：标题是动作失败，描述经 `toServiceError()` 映射成业务语言
 *   （版本冲突 / 无权限 / 库存不足 …），不再暴露 SQLSTATE 与英文原文
 */
export const useMutationNotify = () => {
  const translate = useTranslate();

  const build = (kind: MutationKind, resource?: string) => {
    const params = notifyParams(resource, (key) => translate(key));

    const success = (): OpenNotificationParams => ({
      type: "success",
      message: translate(successKey(kind), params),
    });

    const error = (error?: unknown): OpenNotificationParams => ({
      type: "error",
      message: translate(errorKey(kind), params),
      description: translate(toServiceError(error).translationKey),
    });

    return {
      successNotification: success,
      errorNotification: error,
    };
  };

  return {
    /** 新增/编辑表单（保存成功后统一提示“已保存”） */
    form: (resource?: string) => build("save", resource),
    create: (resource?: string) => build("create", resource),
    update: (resource?: string) => build("update", resource),
    delete: (resource?: string) => build("delete", resource),
    /** 批量写入（明细行）不单独提示，避免一次操作弹多条 */
    silent: () => ({
      successNotification: false as const,
      errorNotification: false as const,
    }),
  };
};
