# 手机维修管理系统 · 项目概述

审查日期 2026-12-10，基线为 `master` 分支 `3965bf0`。审查开始时 Git 工作树干净。基线跟踪 140 个文件，`src/` 有 121 个文件，`src/pages/` 有 17 个一级页面目录。本报告描述本地检出的版本；生产环境的版本和数据状况待核对。

> **第三阶段更新（2026-12-10）**　P0–P4 已实现并在本地 Supabase / 纯 PostgreSQL 验证（RPC、幂等、账本/财务来源、状态机、权限收口、对账视图）；新增 9 个迁移与 `src/services/*`。生产迁移与 Cloudflare 切换未执行，见 [PROGRESS](../PROGRESS.md)。

> **第二阶段更新（2026-12-10）**　ESLint 错误已修复（0 错误 / 115 警告）；已加入 Vitest 单元测试（24 用例）、pgTAP（28 断言）、本地 Supabase 集成测试（9 用例）、纯 PostgreSQL 验证 runner、`supabase/migrations` 迁移基线与回滚脚本；Node 统一为 20，Dockerfile/.dockerignore/SPA 回退已完善并完成容器验收；GitHub Actions CI 已配置（未推送运行）。下文的检查结果和“无测试脚本”等描述是基线快照，当前状态见 [进展记录](../PROGRESS.md)、[测试基础](../TESTING.md)、[迁移机制](../migrations/README.md) 和 [部署说明](../deploy/CLOUDFLARE_WORKERS.md)。

## 产品与边界

系统面向门店前台、技师、管理员和报价合作方。一个浏览器应用覆盖客户接待、维修、零售、采购、库存、保修、财务流水和经营报表。仓库包含 React 客户端和 PostgreSQL 架构脚本。身份、数据 API、实时订阅、员工开户函数由 Supabase 提供或承载。门店打印由浏览器完成。仓库内没有单独的业务 API 服务或员工开户函数实现。

核心单据已串联起来，实施优化时应优先对齐三个决定账实的事件：维修完成时如何扣件，零售成交时如何同时记账与扣货，采购入库时以哪一版明细为准。问题与验收标准见 [代码审查](CODE_AUDIT.md) 和 [优化计划](OPTIMIZATION_PLAN.md)。

## 技术栈与目录

| 层次 | 当前实现与入口 |
| --- | --- |
| 应用和路由 | React 19.2.3、React Router 7.12.0、Refine Core 5.0.8。`src/index.tsx` 挂载，`src/App.tsx` 组装 provider 和路由，`src/resources.tsx` 描述资源、菜单和操作路径。版本取锁文件。 |
| UI 与本地状态 | Ant Design 5.29.3、Refine AntD、Recharts、Day.js、react-to-print。Zustand 持久化用户档案，AntD Form 保存表单草稿，Refine 查询维护服务端数据。 |
| 数据与访问 | `src/providers/` 集中 Supabase 客户端、Refine 数据适配、认证和 CASL。前端使用 public schema；PostgreSQL RLS、约束和触发器决定真实数据行为。 |
| 页面与共用逻辑 | `src/pages/` 按业务组织列表、表单及详情，小票和保修打印在各自详情页。`src/components/` 包含布局、认证表单、返修按钮、图表与加载态。`src/hooks/` 含库存选项联动和密码生成，`src/lib/` 含金额、进度及标题工具。 |
| 类型和语言 | `src/interface/index.d.ts` 手写数据类型，`src/constants/` 定义枚举和展示映射。`src/i18n.ts` 加载 `public/locales/{zh,it}/common.json`；中意语各有 641 个叶子键，键集合一致。`src/contexts/color-mode/` 管理主题。 |
| 数据库与交付 | 根 `schema.sql` 有 20 张业务表、9 个视图、13 个函数、13 个触发器和 45 条建策略声明。`package.json`、`package-lock.json`、`.npmrc`、两套 TS 配置、ESLint、Vite 和 Dockerfile 在根目录。`dist/`、`node_modules/` 为本地生成目录；`bundle-stats.html` 已被 Git 跟踪。 |

## 运行、构建和部署

以下是运维或开发人员在合适环境中使用的项目入口。本轮只执行了后面的静态检查。

1. 以 `package-lock.json` 和 `.npmrc` 为安装基线，干净环境使用 `npm ci`。Refine Core、React Router 和 Supabase JS 的锁定版本都声明 Node ≥20；本次只读检查使用 Node 24.22.3。Docker 当前指定 Node 18，详见 A17。
2. Vite 客户端读取 `VITE_SUPABASE_URL` 和 `VITE_SUPABASE_PUBLISHABLE_KEY`。`VITE_APP_NAME` 用于标题或加载页，`VITE_APP_STORE_NAME`、`VITE_APP_STORE_ADDRESS`、`VITE_APP_STORE_TEL` 用于门店显示/票据。配置键在仓库外通过受控环境提供；所有 `VITE_` 值按浏览器可见处理。README 第 129 行给的键名与客户端不同。实际值未收入报告。
3. `npm run dev` 启动 Refine/Vite 开发入口。`npm run build` 先执行 `tsc`，再由 Refine/Vite 构建 `dist/`。`npm start` 执行 `refine start`，安装版 CLI 对 Vite 项目选择 `preview`。`npm run lint` 检查源码；`lint:fix` 会写文件。
4. Dockerfile 先根据锁文件安装，再复制构建上下文并构建，最终镜像从 builder 复制静态产物，以 `refine` 用户启动全局安装的 `serve`。客户端配置在构建期注入。BrowserRouter 的深链依赖静态主机将应用路由回退至 `index.html`。实际反代、域名、缓存和发布流水线在本仓库不可见。
5. 后端要求匹配的 Supabase Auth、public 表/策略、触发器及所需的 Realtime 发布配置；员工开户依赖 `create-user`。`schema.sql` 是审查基线，空库循环外键和策略重跑问题见 A08。保修到期调度语句目前是注释，部署者需核实实际调度状态。

## 审查进度与验证边界

| 模块 | 审查进度及证据 |
| --- | --- |
| 身份、导航与员工 | 已追踪登录、MFA、恢复密码、角色首页、个人中心、员工开户调用和角色编辑。对照了 `auth.ts`、CASL、路由和全部仓库 RLS 声明。 |
| 维修、客户与保修 | 已追踪建单、改件、完成/交付/取消、定金与总价、客户历史、返修及保修打印。以写入顺序和 SQL 事件交叉核对。 |
| 采购、库存与零售 | 已追踪采购建单/收货、手工变动、双库存、机型兼容、购物车结账及小票。检查了主从提交和库存更新路径。 |
| 设置、报价与报表 | 已对照品牌/机型、故障、分类、供应商、伙伴报价、仪表盘和财务页的路由、查询、统计口径与可见性。 |
| 工程与界面 | 已扫描全部 src 文件的语法树、模块引用与静态翻译调用；精读关键写路径，抽查展示组件、响应式属性、语言文件、容器和已有产物。图标、第三方依赖内部实现及历史打包报告未逐行审查。 |

| 本轮检查 | 结果 |
| --- | --- |
| `node node_modules/typescript/bin/tsc --noEmit --incremental false --pretty false` | 应用配置通过，退出码 0。 |
| 同命令加 `--project tsconfig.node.json` | Vite 配置通过，退出码 0。 |
| `node node_modules/eslint/bin/eslint.js . --no-cache`（结果按规则汇总） | 退出码 1，4 个错误、117 个警告。4 个错误均在 `src/components/charts/faults-stats.tsx`。 |
| 测试与运行态 | 仓库未找到测试脚本、受版本控制的测试套件、CI 工作流或版本化数据库迁移目录。未安装依赖、重新构建、启动应用、连接 Supabase 或执行 SQL。未访问日志、备份、边缘函数正文、生产授权、浏览器实测及压测结果。 |

## 项目文档

- [系统架构、数据模型与依赖](ARCHITECTURE.md)
- [现行业务流程与业务规则](BUSINESS_LOGIC.md)
- [分级问题、证据与兼容性](CODE_AUDIT.md)
- [实施顺序、验收与回退](OPTIMIZATION_PLAN.md)
- [仓库协作指引](../../AGENTS.md)
