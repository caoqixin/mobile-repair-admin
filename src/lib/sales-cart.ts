import type { IInventoryItem } from "../interface";
import type { CheckoutLineInput } from "../services/types";

/**
 * 收银购物车（第五阶段 5.3）。
 *
 * 原实现把"库存上限校验 + 提示"混在 `setCart` 的 updater 里，既产生副作用
 * （在 updater 内调用通知），又依赖闭包里的 `translate`。这里改成纯函数：
 * 返回新购物车 + 失败原因，由组件决定如何提示。
 *
 * 规则与改动前一致：
 * - 同一商品重复点击只增加数量；
 * - 数量不能超过当前库存快照（服务端在 RPC 中再次核价/核库存）；
 * - 数量减到 0 时移除该行。
 */
export interface CartLine {
  id: string;
  name: string;
  sku: string | null;
  /** 单价（零售价快照）。 */
  retail_price: number;
  /** 加入时的库存快照，仅用于前端上限提示。 */
  stock_quantity: number;
  quantity: number;
}

export type CartFailure = "out_of_stock" | "stock_limit" | "not_found";

export interface CartResult {
  cart: CartLine[];
  failure?: CartFailure;
}

const num = (value: number | null | undefined): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

/** 商品行 → 购物车行（可空列归一）。 */
export const toCartLine = (item: IInventoryItem): CartLine => ({
  id: item.id,
  name: item.name,
  sku: item.sku ?? null,
  retail_price: num(item.retail_price),
  stock_quantity: num(item.stock_quantity),
  quantity: 1,
});

/** 加入购物车；已达库存上限时返回 `out_of_stock` 且购物车不变。 */
export const addToCart = (
  cart: CartLine[],
  item: IInventoryItem,
): CartResult => {
  const line = toCartLine(item);
  const existing = cart.find((row) => row.id === line.id);

  if (!existing) {
    return { cart: [...cart, line] };
  }

  if (existing.quantity >= line.stock_quantity) {
    return { cart, failure: "out_of_stock" };
  }

  return {
    cart: cart.map((row) =>
      row.id === line.id ? { ...row, quantity: row.quantity + 1 } : row,
    ),
  };
};

/** 调整数量：超过库存返回 `stock_limit`，减到 0 或以下移除该行。 */
export const changeQuantity = (
  cart: CartLine[],
  id: string,
  diff: number,
): CartResult => {
  const line = cart.find((row) => row.id === id);
  if (!line) return { cart, failure: "not_found" };

  const nextQuantity = line.quantity + diff;
  if (nextQuantity <= 0) {
    return { cart: cart.filter((row) => row.id !== id) };
  }

  if (nextQuantity > line.stock_quantity) {
    return { cart, failure: "stock_limit" };
  }

  return {
    cart: cart.map((row) =>
      row.id === id ? { ...row, quantity: nextQuantity } : row,
    ),
  };
};

export const removeFromCart = (cart: CartLine[], id: string): CartLine[] =>
  cart.filter((row) => row.id !== id);

/** 购物车合计（单价 × 数量）。 */
export const cartTotal = (cart: CartLine[]): number =>
  cart.reduce((sum, line) => sum + line.retail_price * line.quantity, 0);

/** 结算载荷：只上传商品 id 与数量，价格由服务端核（P1 规则）。 */
export const toCheckoutLines = (cart: CartLine[]): CheckoutLineInput[] =>
  cart.map((line) => ({ item_id: line.id, quantity: line.quantity }));
