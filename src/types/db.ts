/**
 * 数据库类型入口（第五阶段 5.1）。
 *
 * 数据源：`src/types/database.generated.ts`
 *   → 由 `npm run db:types` 从**本机** Supabase 结构生成，禁止手工修改。
 *
 * 本文件只提供**稳定别名**，让业务代码不必重复书写
 * `Database["public"]["Tables"]["x"]["Row"]` 这类路径，
 * 也让“生成文件换格式”只影响这一处。
 */
import type { Database, Json } from "./database.generated";

export type { Database, Json };

export type PublicSchema = Database["public"];

type TablesMap = PublicSchema["Tables"];
type ViewsMap = PublicSchema["Views"];
type FunctionsMap = PublicSchema["Functions"];

/** 表名（public schema）。 */
export type TableName = keyof TablesMap;
/** 视图名（public schema）。 */
export type ViewName = keyof ViewsMap;
/** RPC 函数名（public schema）。 */
export type RpcName = keyof FunctionsMap;

/** 表行（SELECT 结果）。 */
export type Row<T extends TableName> = TablesMap[T]["Row"];
/** 表插入载荷（INSERT）。 */
export type Insert<T extends TableName> = TablesMap[T]["Insert"];
/** 表更新载荷（UPDATE）。 */
export type Update<T extends TableName> = TablesMap[T]["Update"];

/** 视图行。 */
export type ViewRow<V extends ViewName> = ViewsMap[V]["Row"];

/** 数据库枚举值。 */
export type Enum<E extends keyof PublicSchema["Enums"]> =
  PublicSchema["Enums"][E];

/** RPC 命名参数。 */
export type RpcArgs<F extends RpcName> = FunctionsMap[F]["Args"];
/** RPC 返回类型。 */
export type RpcReturns<F extends RpcName> = FunctionsMap[F]["Returns"];
