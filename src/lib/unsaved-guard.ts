/**
 * 未保存修改守卫的“保存后放行”通道（第七阶段修复）。
 *
 * 背景：保存成功后要立刻切页，但 `setWarnWhen(false)` 是异步渲染，
 * 同一事件循环内发起的导航仍会被守卫拦下（弹出“放弃修改？”）。
 *
 * 这里用一个模块级一次性标记：`useSaveNavigation` 在导航前同步打标记，
 * 守卫在拦截函数里优先消费它并直接放行。不参与持久化，页面刷新即清空。
 */
let bypassOnce = false;

/** 打标记：下一次导航直接放行（保存成功后调用）。 */
export const bypassUnsavedGuardOnce = (): void => {
  bypassOnce = true;
};

/** 消费标记：返回 true 表示本次导航应放行。 */
export const consumeUnsavedGuardBypass = (): boolean => {
  if (!bypassOnce) return false;
  bypassOnce = false;
  return true;
};
