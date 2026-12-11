import { describe, expect, it } from "vitest";
import {
  addToCart,
  cartTotal,
  changeQuantity,
  removeFromCart,
  toCartLine,
  toCheckoutLines,
  type CartLine,
} from "../../src/lib/sales-cart";
import type { IInventoryItem } from "../../src/interface";

/**
 * 收银购物车（5.3 重构）：原逻辑写在 `setCart` 的 updater 里并带副作用，
 * 这里锁定提取后的行为等价性。
 */
const item = (overrides: Partial<IInventoryItem> = {}): IInventoryItem => ({
  id: "item-1",
  name: "Screen protector",
  sku: "SKU-1",
  category_id: null,
  stock_quantity: 3,
  cost_price: 1,
  retail_price: 9.5,
  created_at: null,
  ...overrides,
});

describe("收银购物车", () => {
  it("可空列归一为数字与 null", () => {
    const line = toCartLine(
      item({ sku: null, retail_price: null, stock_quantity: null }),
    );
    expect(line).toEqual({
      id: "item-1",
      name: "Screen protector",
      sku: null,
      retail_price: 0,
      stock_quantity: 0,
      quantity: 1,
    });
  });

  it("重复加入只增加数量", () => {
    const first = addToCart([], item());
    const second = addToCart(first.cart, item());
    expect(second.cart).toHaveLength(1);
    expect(second.cart[0].quantity).toBe(2);
    expect(second.failure).toBeUndefined();
  });

  it("达到库存上限时拒绝并保持购物车不变", () => {
    const cart: CartLine[] = [{ ...toCartLine(item()), quantity: 3 }];
    const result = addToCart(cart, item());
    expect(result.failure).toBe("out_of_stock");
    expect(result.cart).toBe(cart);
  });

  it("数量不能超过库存快照", () => {
    const cart = addToCart([], item()).cart;
    const result = changeQuantity(cart, "item-1", 5);
    expect(result.failure).toBe("stock_limit");
    expect(result.cart[0].quantity).toBe(1);
  });

  it("数量减到 0 时移除该行", () => {
    const cart = addToCart([], item()).cart;
    const result = changeQuantity(cart, "item-1", -1);
    expect(result.failure).toBeUndefined();
    expect(result.cart).toHaveLength(0);
  });

  it("调整不存在的行不抛错", () => {
    expect(changeQuantity([], "missing", 1).failure).toBe("not_found");
  });

  it("合计与结算载荷只上传 id 与数量（价格由服务端核）", () => {
    const cart = changeQuantity(addToCart([], item()).cart, "item-1", 1).cart;
    expect(cartTotal(cart)).toBe(19);
    expect(toCheckoutLines(cart)).toEqual([{ item_id: "item-1", quantity: 2 }]);
  });

  it("删除行按 id 过滤", () => {
    const cart = addToCart([], item()).cart;
    expect(removeFromCart(cart, "item-1")).toEqual([]);
    expect(removeFromCart(cart, "other")).toHaveLength(1);
  });
});
