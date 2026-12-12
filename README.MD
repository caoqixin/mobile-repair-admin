# 📱 Mobile Repair Shop ERP

![Refine](https://img.shields.io/badge/Build_with-Refine-blue?style=flat-square&logo=refine)
![Supabase](https://img.shields.io/badge/Backend-Supabase-green?style=flat-square&logo=supabase)
![Ant Design](https://img.shields.io/badge/UI-Ant_Design-red?style=flat-square&logo=antdesign)

> **基于 Refine + Supabase 的现代化手机维修店管理系统**

这是一个专为提升维修业务效率设计的 ERP 系统。项目实现了从客户接待、维修开单、库存管理到财务报表的全流程数字化管理。前端采用 Refine (React) 构建，后端依托 Supabase (PostgreSQL) 强大的数据服务。

---

## ✨ 核心亮点

- **⚡ 极速开单体验**：采用分步式向导 + 模态框（Modal）设计。无需跳转页面即可在开单过程中即时录入新客户、新机型或新故障信息。
- **🔄 自动化供应链**：维修完成自动扣减库存、自动生成保修单、自动记录库存流水，告别繁琐的人工核销。
- **🚀 高性能仪表盘**：基于 **SQL View** 和 **Recharts** 构建。通过后端预聚合数据，实现海量统计数据的毫秒级加载。
- **🎨 现代化 UI**：基于 Ant Design 的响应式设计。包含左侧悬浮快捷操作栏，支持深色/浅色模式切换。

---

## 🛠 技术栈

| 类别            | 技术选型                      | 说明                                 |
| :-------------- | :---------------------------- | :----------------------------------- |
| **前端框架**    | [Refine](https://refine.dev/) | 基于 React & TypeScript 的企业级框架 |
| **UI 组件库**   | Ant Design                    | 专业的企业级 UI 设计语言             |
| **数据可视化**  | Recharts                      | 可组合的 React 图表库                |
| **后端/数据库** | Supabase                      | 开源 Firebase 替代品 (PostgreSQL)    |
| **日期处理**    | Day.js                        | 轻量级日期处理库                     |
| **状态管理**    | React Query                   | Refine 内置，强大的服务端状态管理    |

---

## 🚀 功能模块详解

### 1. 📊 仪表盘 (Dashboard)

全方位的业务指挥中心，通过后端 SQL View 预聚合数据，保障极致性能。

- **KPI 卡片**: 实时展示年度/月度收入、维修单量、库存总资产（区分维修配件与零售商品）、当前积压工单。
- **数据可视化**:
  - **营收趋势**: 双轴折线图（收入 vs 单量），支持年份筛选。
  - **状态分布**: 甜甜圈图直观展示订单状态占比。
  - **热门机型**: Top 5 维修机型排行榜（金银铜奖牌样式）。
- **快捷操作**: 左侧常驻悬浮入口，快速发起开单、收银、查件等高频操作。
- **体验优化**: 全面支持骨架屏 (Skeleton) 加载状态。

### 2. 🛠 维修订单管理 (Repair Orders)

系统的核心业务流引擎。

- **新建订单 (Create)**:
  - **分步向导**: 客户信息 -> 设备故障 -> 报价配件 -> 信息核对。
  - **即时创建**: 下拉选单支持直接新建关联数据，回填无缝衔接。
  - **自动算价**: 配件费 + 人工费自动计算。
- **订单列表 (List)**:
  - **Tab 分组**: 自动区分“进行中 (Active)”和“历史记录 (History)”。
  - **状态标签**: 彩色 Tag 直观展示进度。
- **订单编辑 (Edit)**:
  - 全功能操作台，支持状态流转、追加/移除配件。
  - **自动化触发 (Triggers)**:
    - `Completed`: 自动扣减库存（生成 `stock_entries`），自动生成保修单。
    - `Cancelled`: 自动释放已预选的配件。

### 3. 👥 客户管理 (CRM)

- **客户档案**: 基础信息管理。
- **维修历史**: 详情页关联展示该客户所有的历史维修记录、消费金额及设备信息。

### 4. 📦 库存与供应链 (Inventory)

- **双轨制库存**:
  - `inventory_components`: 维修专用配件（屏幕、电池等），强关联机型。
  - `inventory_items`: 零售商品（手机壳、数据线等），直接销售。
- **出入库管理**: 通过 `stock_entries` 记录所有变动（进货、维修消耗、损耗、盘点），库存有据可查。

### 5. ⚡️ 极速报价 (Quick Quote)

- 单搜索框设计，输入机型（如 "13 Pro"）即可快速查询所有兼容配件的维修价格（原装/副厂）及当前库存状态。

---

## 🗄️ 数据库设计 (Supabase)

项目大量利用 PostgreSQL 的特性来保证数据一致性和性能。

### 关键表结构

- `repair_orders`: 维修主表
- `repair_order_parts`: 维修耗材明细（关联表）
- `inventory_components` / `inventory_items`: 库存表
- `stock_entries` / `stock_entry_items`: 库存流水表
- `warranties`: 保修单表

### 自动化逻辑 (Database Functions & Triggers)

1.  **`handle_repair_status_change`**: 监听维修单状态。
    - 完成时 -> 插入 `warranties`，插入 `stock_entries` (Type: Repair)。
    - 取消时 -> 清理 `repair_order_parts`。
2.  **`update_inventory_from_entry`**: 监听 `stock_entry_items`，自动加减库存数量。
3.  **`check_and_expire_warranties`**: (配合 pg_cron) 每日定时任务，自动标记过期保修单。

### 性能优化 (SQL Views)

- `dashboard_yearly_stats`: 年度营收聚合
- `dashboard_monthly_stats`: 月度趋势聚合
- `dashboard_inventory_summary`: 库存资产分类汇总
- `dashboard_top_models`: 机型热度统计

---

## 🏁 开始使用 (Getting Started)

### 1. 克隆项目

```bash
git clone [https://github.com/your-username/mobile-repair-erp.git](https://github.com/your-username/mobile-repair-erp.git)
cd mobile-repair-erp

# Node >= 20（见 .nvmrc / package.json engines）
npm ci

```

### 在项目根目录创建 .env 文件，填入你的 Supabase 配置：

```bash
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_PUBLISHABLE_KEY=your_anon_or_publishable_key
```

完整变量清单见 `.env.example`。`VITE_` 变量会打包进浏览器，只能放公开配置；不要把 service_role key 或数据库密码写进去。

### 运行项目

```bash

npm run dev

```

## ✅ 检查与测试

```bash
npm run check              # 类型检查 + ESLint + 单元测试
npm run build              # 生产构建
npm run db:verify          # 纯 PostgreSQL 验证迁移/回滚/并发/原子性（无需 Docker）
npm run container:verify   # Docker 构建 + 启动 + SPA 深链验收
```

需要 Docker 时可用本地 Supabase 跑数据库与集成测试：

```bash
npm run db:start
npm run db:reset
npm run test:db
# 从 supabase status 取本地连接后：
npm run test:integration
```

测试只允许连接本机数据库；详细说明见 [docs/TESTING.md](docs/TESTING.md)。CI 见 [.github/workflows/ci.yml](.github/workflows/ci.yml)，只做检查，不做部署。

## 🗃 数据库迁移

`supabase/migrations/` 是唯一的安装/升级入口；`schema.sql` 只是基线快照。升级顺序、兼容性、回滚和上线检查清单见 [docs/migrations/README.md](docs/migrations/README.md) 与 [docs/migrations/PRODUCTION_CHECKLIST.md](docs/migrations/PRODUCTION_CHECKLIST.md)。

## ☁️ 部署

推送到 GitHub 后由 Cloudflare 自动部署。SPA 深链需要在托管侧配置回退（容器使用 `serve -s`；Cloudflare **Pages** 见 [docs/deploy/CLOUDFLARE_PAGES.md](docs/deploy/CLOUDFLARE_PAGES.md)）。Docker 构建需要传入公开的 `VITE_SUPABASE_URL`、`VITE_SUPABASE_PUBLISHABLE_KEY` 构建参数。
