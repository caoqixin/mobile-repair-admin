import React from "react";
import { CanAccess } from "@refinedev/core";
import { AccessDenied } from "../error/auth";

type Props = {
  resource: string;
  action?: "list" | "show" | "create" | "edit" | "delete";
  children: React.ReactNode;
};

/**
 * 资源级路由守卫（A28）。
 *
 * 隐藏菜单不是安全措施：直接输入 URL 时也要按 CASL 判断。
 * 数据库（RLS/RPC）继续作为最终授权边界。
 */
export const ResourceGuard = ({ resource, action = "list", children }: Props) => (
  <CanAccess resource={resource} action={action} fallback={<AccessDenied />}>
    {children}
  </CanAccess>
);
