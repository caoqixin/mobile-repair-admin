import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe } from "vitest";

/**
 * 本地 Supabase 集成测试的环境与夹具。
 *
 * 安全边界: 只允许 localhost / 127.0.0.1 / ::1。即使误把线上地址写进
 * TEST_SUPABASE_URL，测试也会直接抛错而不是连过去。
 */
export interface LocalSupabaseEnv {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export const readLocalSupabaseEnv = (
  env: NodeJS.ProcessEnv = process.env,
): LocalSupabaseEnv | null => {
  const url = env.TEST_SUPABASE_URL?.trim();
  const anonKey = env.TEST_SUPABASE_ANON_KEY?.trim();
  const serviceRoleKey = env.TEST_SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !anonKey || !serviceRoleKey) return null;

  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error("TEST_SUPABASE_URL 不是合法的 URL");
  }

  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `集成测试只允许本机 Supabase（localhost/127.0.0.1），当前 host 为 ${host}。`,
    );
  }

  return { url, anonKey, serviceRoleKey };
};

export const localEnv = readLocalSupabaseEnv();

if (!localEnv) {
  console.info(
    "[integration] 未设置 TEST_SUPABASE_URL / TEST_SUPABASE_ANON_KEY / TEST_SUPABASE_SERVICE_ROLE_KEY，跳过本地数据库集成测试。",
  );
}

/** 只有配置了本地 Supabase 时才执行；否则整组跳过。 */
export const describeIfLocal = localEnv ? describe : describe.skip;

export const createServiceClient = (): SupabaseClient =>
  createClient(localEnv!.url, localEnv!.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

export const createAnonClient = (): SupabaseClient =>
  createClient(localEnv!.url, localEnv!.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

export interface TestFixtures {
  suffix: string;
  customerId: string;
  modelId: number;
  componentId: string;
  itemId: string;
}

const insertOne = async (
  admin: SupabaseClient,
  table: string,
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> => {
  const { data, error } = await admin
    .from(table)
    .insert(values)
    .select("id")
    .single();

  if (error) {
    throw new Error(`插入 ${table} 失败: ${error.message}`);
  }

  return data as Record<string, unknown>;
};

export const createFixtures = async (
  admin: SupabaseClient,
): Promise<TestFixtures> => {
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;

  const customer = await insertOne(admin, "customers", {
    full_name: `集成测试客户 ${suffix}`,
    phone: `+39${suffix}`,
  });
  const brand = await insertOne(admin, "brands", {
    name: `集成测试品牌 ${suffix}`,
  });
  const model = await insertOne(admin, "models", {
    brand_id: brand.id,
    name: `集成测试型号 ${suffix}`,
  });
  const component = await insertOne(admin, "inventory_components", {
    name: `集成测试配件 ${suffix}`,
    sku: `IT-P-${suffix}`,
    stock_quantity: 10,
    cost_price: 5,
    suggested_repair_price: 20,
    partner_repair_price: 18,
  });
  const item = await insertOne(admin, "inventory_items", {
    name: `集成测试商品 ${suffix}`,
    sku: `IT-I-${suffix}`,
    stock_quantity: 5,
    cost_price: 2,
    retail_price: 6,
  });

  return {
    suffix,
    customerId: customer.id as string,
    modelId: model.id as number,
    componentId: component.id as string,
    itemId: item.id as string,
  };
};

export const readStock = async (
  admin: SupabaseClient,
  table: "inventory_components" | "inventory_items",
  id: string,
): Promise<number> => {
  const { data, error } = await admin
    .from(table)
    .select("stock_quantity")
    .eq("id", id)
    .single();

  if (error) {
    throw new Error(`读取 ${table} 库存失败: ${error.message}`);
  }

  return (data as { stock_quantity: number }).stock_quantity;
};
