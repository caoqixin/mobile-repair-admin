import { useMemo } from "react";
import {
  useGetIdentity,
  useMenu,
  useTranslate,
  type TreeMenuItem,
} from "@refinedev/core";
import { resources } from "../../resources";
import { defineAbilitiesFor } from "../../providers/accessControlProvider";
import type { IProfile } from "../../interface";

/**
 * 侧边导航结构（第六阶段 6.2）。
 *
 * 设计目标：
 * - 按“门店日常工作 → 档案 → 库存 → 财务 → 设置”分组，常用功能一眼可见；
 * - 不再使用“库存/设置”折叠子菜单（原实现要两次点击且容易迷失）；
 * - 顺序由本文件的 `NAV_GROUPS` 决定，与 `resources.tsx` 的声明顺序解耦；
 * - 权限过滤：与 CASL 矩阵（`accessControlProvider`）同源。
 *   Refine 的 `useMenu` 本身不按权限过滤，默认侧栏是用 `<CanAccess>` 逐项包裹；
 *   这里构建的是 AntD `items`（无法包组件），因此直接用同一个
 *   `defineAbilitiesFor(role).can("list", resource)` 过滤，fail closed。
 */

interface NavGroup {
  key: string;
  labelKey: string;
  resources: string[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    key: "operations",
    labelKey: "nav.groups.operations",
    resources: [
      "dashboard",
      "repair_orders",
      "sales_orders",
      "warranties",
      "quote",
    ],
  },
  {
    key: "registry",
    labelKey: "nav.groups.registry",
    resources: ["customers", "suppliers"],
  },
  {
    key: "inventory",
    labelKey: "nav.groups.inventory",
    resources: [
      "inventory_components",
      "inventory_items",
      "purchase_orders",
      "stock_entries",
    ],
  },
  {
    key: "finance",
    labelKey: "nav.groups.finance",
    resources: ["transactions"],
  },
  {
    key: "settings",
    labelKey: "nav.groups.settings",
    resources: ["device_models", "categories", "faults", "profiles", "system"],
  },
];

export const resourceLabelKeys: Record<string, string> = Object.fromEntries(
  resources
    .filter((resource) => resource.meta?.translateKey)
    .map((resource) => [resource.name, String(resource.meta?.translateKey)]),
);

export interface NavLeaf {
  key: string;
  label: string;
  icon?: React.ReactNode;
  /** 列表路由（Refine 资源声明里的 `list`）。 */
  route: string;
}

export interface NavGroupResult {
  key: string;
  label: string;
  items: NavLeaf[];
}

const flatten = (items: TreeMenuItem[]): TreeMenuItem[] =>
  items.flatMap((item) => [item, ...flatten(item.children ?? [])]);

export interface AppMenuResult {
  groups: NavGroupResult[];
  selectedKey?: string;
  /** 当前用户可访问的资源名（权限过滤后的结果）。 */
  availableResources: Set<string>;
}

export const useAppMenu = (): AppMenuResult => {
  const translate = useTranslate();
  const { menuItems, selectedKey } = useMenu();
  const { data: identity } = useGetIdentity<IProfile>();
  const role = identity?.role ?? "";

  return useMemo(() => {
    const ability = defineAbilitiesFor(role);
    const flat = flatten(menuItems as TreeMenuItem[]);
    const byName = new Map(flat.map((item) => [item.name, item]));

    const groups = NAV_GROUPS.map((group) => ({
      key: group.key,
      label: translate(group.labelKey),
      items: group.resources
        .map((resourceName) => byName.get(resourceName))
        .filter((item): item is TreeMenuItem => Boolean(item))
        .filter((item) => ability.can("list", item.name))
        .map((item) => {
          const route = (item.list ?? item.route ?? "") as string;
          return {
            key: item.key,
            label: translate(item.meta?.translateKey ?? item.name),
            icon: item.meta?.icon as React.ReactNode,
            route,
          };
        })
        .filter((item) => item.route.length > 0),
    })).filter((group) => group.items.length > 0);

    return {
      groups,
      selectedKey,
      availableResources: new Set(
        [...byName.keys()].filter((name) => ability.can("list", name)),
      ),
    };
  }, [menuItems, selectedKey, translate, role]);
};
