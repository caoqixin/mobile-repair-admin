/**
 * 请求键管理。
 *
 * 规则（与 docs/design 一致）：
 * - 键按“操作 + 请求内容”复用：相同内容重试使用同一键；
 * - 成功的请求清除键；失败/结果未知时保留键，不因时间自动换新键；
 * - 页面刷新后仍复用 sessionStorage 中的键，避免“已扣库存但未看到结果”时重复提交；
 * - 内容变化产生新的签名，因此不会把不同业务内容复用同一个键。
 */
const STORAGE_KEY = "mr_tx_request_keys_v1";
const MAX_ENTRIES = 50;

type Entry = { key: string; ts: number };
type Store = Record<string, Entry>;

const memoryStore: Store = {};

const readStore = (): Store => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...memoryStore };
    const parsed = JSON.parse(raw) as Store;
    return { ...parsed, ...memoryStore };
  } catch {
    return { ...memoryStore };
  }
};

const writeStore = (store: Store): void => {
  Object.keys(memoryStore).forEach((key) => delete memoryStore[key]);
  Object.assign(memoryStore, store);
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // 隐私模式/测试环境：仅内存保存
  }
};

const prune = (store: Store): Store => {
  const entries = Object.entries(store).sort((a, b) => b[1].ts - a[1].ts);
  return Object.fromEntries(entries.slice(0, MAX_ENTRIES));
};

/** 稳定序列化：对象键排序，数组保持顺序，用于生成请求签名。 */
export const stableStringify = (value: unknown): string => {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(",")}}`;
};

const signature = (operation: string, payload: unknown): string =>
  `${operation}:${stableStringify(payload)}`;

const newKey = (): string => {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
};

export const getOrCreateRequestKey = (
  operation: string,
  payload: unknown,
): string => {
  const store = readStore();
  const sig = signature(operation, payload);
  const existing = store[sig];
  if (existing) return existing.key;

  const key = newKey();
  store[sig] = { key, ts: Date.now() };
  writeStore(prune(store));
  return key;
};

export const completeRequestKey = (
  operation: string,
  payload: unknown,
): void => {
  const store = readStore();
  delete store[signature(operation, payload)];
  writeStore(store);
};

/** 仅用于测试：清空内存与 sessionStorage。 */
export const resetRequestKeys = (): void => {
  Object.keys(memoryStore).forEach((key) => delete memoryStore[key]);
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
};
