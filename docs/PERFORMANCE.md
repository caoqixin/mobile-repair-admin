# 性能基线与优化（第七阶段 A20）

本文件记录**可复现**的测量方法与结果。所有数据来自本机隔离数据库与合成数据，
不涉及生产环境；生产体量下的复核步骤见文末。

- 测量脚本：`scripts/bench/run-bench.sh`（建库 → 迁移 → 灌数 → EXPLAIN ANALYZE）
- 数据集：`scripts/bench/seed-perf.sql`（scale=1 约 2k 客户 / 8k 维修单 / 15k 流水）
- 查询集：`scripts/bench/queries.sql`（基线）+ `queries-p7.sql`（第七阶段新增列）
- 原始输出：`scripts/bench/out/*-{before,after}.log`（gitignore）

---

## 1. 方法与口径

1. 每次测量都 **重建隔离库**（`dropdb/createdb`），应用迁移、灌入合成数据、`analyze`；
2. "before" = 应用第七阶段之前的迁移；"after" = 叠加 `20260402`（索引）与
   `20260403`（搜索列）；`20260401`（单号修复）在灌数前应用（否则 24k 单会因
   A25 截断冲突而无法灌入——这本身就是基线阶段的发现）；
3. 使用 `EXPLAIN (ANALYZE, BUFFERS)` 的 **Execution Time**，同一库内 A/B；
4. 查询按前端真实形态构造：默认排序 + 状态过滤 + 联表 + `limit`，RLS 查询以
   `authenticated` 角色执行。

```sh
# 复现
wsl -d Ubuntu-24.04 -- bash -lc "cd '<repo>' && \
  PGHOST=127.0.0.1 PGPORT=<db> PGUSER=postgres PGPASSWORD=postgres \
  WITH_INDEX=1 SCALE=1 bash scripts/bench/run-bench.sh"
```

---

## 2. 结果（scale=1：2k 客户 / 8k 维修单 / 15k 流水）

| 查询 | before | after | 提升 |
| --- | ---: | ---: | ---: |
| 维修列表首页（状态过滤 + 联表 + 排序 + limit 10） | 6.2 ms | **0.3 ms** | 20× |
| 维修列表 RLS（authenticated 角色，同一查询） | 66.0 ms | **0.4 ms** | 173× |
| 流水列表（90 天 + 联表 + 排序 + limit） | 10.1 ms | **0.3 ms** | 33× |
| 保修列表（客户联表 + 状态过滤） | 1.0 ms | **0.07 ms** | 14× |
| 采购列表（供应商联表 + 排序） | 0.39 ms | **0.10 ms** | 4× |
| 维修明细按单号（详情页） | 3.5 ms | **0.07 ms** | 53× |
| 客户维修历史（详情页） | 0.67 ms | **0.07 ms** | 9.5× |
| 流水按维修单查（详情/对账） | 3.5 ms | **0.05 ms** | 66× |
| 维修搜索（旧：计算函数，全表 + join） | 78.6 ms | 84.9 ms | 1×（保留兼容） |
| 维修搜索（新：`search_text` 存储列 + trigram） | — | **0.87 ms** | ≈95× |
| Dashboard 月度聚合视图 | 18.0 ms | 20.6 ms | 聚合，受索引影响小 |
| 状态分布视图 | 1.9 ms | 2.0 ms | 聚合 |

## 3. 结果（scale=3：24k 维修单 / 12k 零售 / 45k 流水）

| 查询 | before | after | 提升 |
| --- | ---: | ---: | ---: |
| 维修列表首页 | 19.0 ms | **0.47 ms** | 40× |
| 维修列表 RLS | 191 ms | **0.40 ms** | 475× |
| 流水列表 | 29.8 ms | **0.59 ms** | 50× |
| 保修列表 | 3.15 ms | **0.10 ms** | 33× |
| 采购列表 | 0.95 ms | **0.18 ms** | 5× |
| 维修明细按单号 | 9.74 ms | **0.07 ms** | 139× |
| 客户维修历史 | 2.26 ms | **0.07 ms** | 31× |
| 流水按维修单 | 9.43 ms | **0.05 ms** | 205× |
| 维修搜索（旧计算列） | 240 ms | 249 ms | 1×（兼容保留） |
| 维修搜索（新存储列） | — | **1.79 ms** | ≈134× |
| Dashboard 月度聚合 | 53 ms | 63 ms | 聚合扫描，未变 |
| 库存账本差异视图 | 4.1 ms | 2.9 ms | 1.4× |

> 结论：**索引让“按单据/状态/时间”的读取从线性扫描变成索引命中**（20–475×）；
> 聚合视图仍然扫描明细，属于可接受范围（本店规模下 < 100 ms），未引入物化视图
> 以避免额外的刷新与一致性复杂度。

---

## 4. 数据库改动（`20260402` / `20260403` / `20260401` / `20260404`）

### 4.1 索引（53 个，纯加法）

| 类别 | 内容 |
| --- | --- |
| 外键 | 维修（customer/model/technician/warranty）、明细、零售行、采购头/行、入库头/行、流水（repair/sales/created_by）、兼容关系 model_id |
| 列表排序 | `created_at desc`（维修/流水/保修/零售/采购/入库） |
| 高频过滤 | 维修 `(status, created_at)`、流水 `(type, created_at)`、采购 `status`、保修 `(status, end_date)`、流水 `category_key` |
| 文本搜索 | `pg_trgm` GIN：客户姓名/电话、配件名称/SKU、商品名称/SKU、机型、供应商、故障 |
| 搜索列 | `repair_orders.search_text`（trigram GIN） |

### 4.2 维修搜索存储列（Expand）

- 原实现是**计算函数** `repair_orders_search_text(ro)`（拼接单号 + IMEI + 客户姓名 + 电话），
  每次搜索全表求值 + join，无法索引；
- 新增可空列 `search_text`，由 `AFTER INSERT/UPDATE` 触发器维护（readable_id 由另一个
  BEFORE 触发器生成，因此必须用 AFTER + 值比较避免递归）；客户改名/改电话时刷新其工单；
- 幂等回填 + trigram 索引；**原函数保留**，旧前端/报表继续可用；
- 新前端 `repair-orders/list.tsx` 改为筛选 `search_text`；
- 一致性有测试锁定：`search_text = repair_orders_search_text(ro)`（pgTAP 140、对账脚本）。

### 4.3 单号不截断（A25 残余，基准确认）

- `lpad('10000', 4, '0')` 会截断为 `1000`，同年前缀超过 9999 单时产生重复单号，
  P4 的唯一索引会直接拒绝写入（柜台表现为“建单失败”）；
- `20260401` 改为 `lpad(next_val::text, greatest(digits, length(next_val::text)), '0')`；
- 基准在 scale=3（24k 单）复现了冲突，修复后 24000 个单号全部唯一，长度 13 位；
- 输出格式在 ≤9999 时完全不变。

### 4.4 权限纵深（`20260404`）

- 撤销 `anon/authenticated` 对表的 `TRUNCATE/REFERENCES/TRIGGER`（RLS 不防护 TRUNCATE）；
- 撤销 `anon/authenticated` 对视图的写权限；
- 内部 `app_*` 函数保持仅 `postgres/service_role` 可执行（两个供视图使用的纯函数除外）。

---

## 5. 前端优化（7.1）

| 项 | 处理 |
| --- | --- |
| 请求上限 | PostgREST `max_rows=1000`：维修列表/详情改为索引查询；大表选择器保留服务端搜索；列表统一分页 |
| 重复请求 | 收银台搜索加 300 ms 防抖（原先每个按键一次查询） |
| 表单/弹窗生命周期 | 快速建档弹窗改为常驻挂载 + `<Form name>` 前缀：消除开发期 `useForm is not connected` 警告，同时避免与主表单字段 id 冲突 |
| 页面外壳 | 采购/库存的创建编辑页统一为 `FormPage`（标题 + 描述 + 保存按钮 + 返回），小屏自适应 |
| 首屏与分块 | 保持现有懒加载分包；`vendor-antd-refine-lib` 约 576 KB(gzip) 未再扩大，未引入新依赖 |
| 渲染 | Dashboard 指标/图表按查询隔离失败状态，不复用大对象；表格使用 `ResponsiveTable` 横向滚动 |

构建产物（`npm run build`，gzip）：

| chunk | 大小 |
| --- | ---: |
| `vendor-antd-refine-lib` | 576 KB |
| `vendor-charts` | 113 KB |
| `index`（主业务） | 69 KB |
| `vendor-utils` | 16 KB |
| `vendor-react` | 14 KB |

---

## 6. 仍存在的热点与后续建议

1. **Dashboard 聚合**（月度/状态/概览视图）随数据量线性增长：24k 单约 20–60 ms。
   如需进一步优化，可考虑按业务日预聚合表（需要新的写入副作用与回填，属于业务/架构变更，未实施）。
2. **`useSelect` 深分页**：选择器默认只加载第一页，服务端搜索已生效；超过 1000 条的历史数据
   需要用户输入关键字（这是 PostgREST 上限，不是缺陷）。
3. **Realtime**：生产发布配置尚未核实（见 `docs/SECURITY_REVIEW.md`）。
4. **写成本**：新增 53 个索引会增加写入开销；本店写入频率低（每天几十单），
   实测 RPC 仍为个位数毫秒级；如未来批量导入，可在导入前临时关闭非必要索引（未提供脚本）。

## 7. 生产复核指引（不含执行）

在生产只读副本/低峰窗口复核（需要授权）：

```sql
-- 1) 确认关键索引已存在（scripts/prod/readonly-audit.sql 第 8 节）
select idx, to_regclass('public.' || idx) is not null as present
from unnest(array['repair_orders_created_at_idx','transactions_created_at_idx']) idx;

-- 2) 抽样真实查询计划（把值换成真实客户/单号）
explain (analyze, buffers)
select ro.id from public.repair_orders ro
where ro.search_text ilike '%<关键字>%' order by ro.created_at desc limit 10;

-- 3) 确认顺序扫描消失（预期出现 Index Scan / Bitmap Index Scan）
```

若真实数据下的计划仍为 Seq Scan，先核对 `analyze` 是否执行、统计信息是否过期，
再评估是否需要 `CREATE INDEX CONCURRENTLY` 重建或调整查询。
