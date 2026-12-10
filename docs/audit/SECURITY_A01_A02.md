# A01 / A02 安全核对、加固与验收

第二阶段（安全性、稳定性与工程基础）安全篇。审查基线 `3965bf0`。实现与验证记录见 `docs/PROGRESS.md`。

**结论**：A01 的技术加固方案已在隔离环境验证，但**应用仍阻塞**于外部 `create-user` 的实现；A02 的加固迁移已在本地 Supabase 与纯 PostgreSQL 16 实测通过，生产尚未应用。生产 Supabase 的注册开关、函数所有者、ACL 与策略漂移未取证。

| 改动 | 位置 | 状态 |
| --- | --- | --- |
| 注册不再把 `role` 写进 Auth 元数据 | `src/providers/auth.ts` | 已实现（前端，未上线） |
| A02 单号函数加固 + 权限收紧 | `supabase/migrations/20260102000000_a02_readable_id_hardening.sql` | 已实现、**已在隔离环境验证**、未上云 |
| A02 回滚 | `supabase/rollbacks/20260102000000_a02_readable_id_hardening.rollback.sql` | 已验证 |
| A01 建档角色加固 | `supabase/proposals/20260103000000_a01_signup_role_hardening.proposed.sql` | 已实现、已验证；**应用阻塞** |
| A01 回滚 | `supabase/rollbacks/20260103000000_a01_signup_role_hardening.rollback.sql` | 已验证 |

## A01 · 封闭开户与角色分配

### 已确认的业务规则

系统采用封闭式账号管理：**禁止公开注册**；员工与合作伙伴账号只能由管理员创建；角色必须由可信服务端分配，客户端不得指定或提升权限。

### 现状核对（仓库快照仍然存在的问题）

| 环节 | 当前实现 | 风险 |
| --- | --- | --- |
| 建档触发器 | `handle_new_user()` 读 `raw_user_meta_data->>'role'`，缺失/非法时落 `technician` | 客户端可控字段决定数据库角色 |
| 自助建档策略 | `"Users can insert own profile"`：`to authenticated, anon`，仅校验 `auth.uid() = id` | 任意会话可插入自带 `admin` 的档案 |
| 授权判定 | `get_my_role()` 读 `profiles.role`，全部业务 RLS 依赖它 | 档案角色即权限 |
| 前端注册 | `register()` 已不再上传 role；仓库内无注册路由 | 不能证明托管项目关闭了注册 |
| 员工开户 | `src/pages/profiles/create.tsx` 调用外部 `create-user`，源码不在本仓库 | 调用者校验与角色来源无法核对 |

### 提案内容（已实现并验证）

1. `handle_new_user()` 忽略客户端 role，新档案 `role = NULL`；`full_name` 仍作展示字段。
2. `profiles.role` 删除默认值（漏写角色 = 无权限，fail closed）。
3. 删除自助建档策略；新增“只能读自己档案”策略（避免空角色账号被反复登出）。
4. `role` 变更守卫：`auth.uid()` 非空且调用者不是 admin 时拒绝；`auth.uid()` 为空的可信后端放行。
5. 撤销触发器函数的客户端 EXECUTE。

### 已验证（隔离环境）

- 本地 Supabase 应用提案成功；`supabase/tests-proposed/090_a01_signup_role.test.sql` 11/11 通过：
  - 元数据 `role=admin` 注册 → 档案 `role` 为 NULL；
  - `role` 无默认值；自助建档策略不存在；
  - authenticated 不能插入带角色的档案；
  - 非管理员改自身角色被 RLS 过滤；即使绕过 RLS 也被触发器以 42501 拒绝；
  - service_role（等价可信后端）可分配 admin/员工角色；
  - 管理员仍能读取全部档案、修改其他员工角色（**现有管理员不会失去访问权限**）。
- 应用提案后，原有 9 个 supabase-js 集成测试仍全部通过，说明业务 RLS 与建单路径未被破坏。
- 回滚脚本实测：恢复 `Users can insert own profile` 策略与 `front_desk` 默认值。

### 阻塞：`create-user` 兼容性（不假设其实现）

GoTrue 的“自助注册”和“管理员创建用户”都以 `supabase_auth_admin` 插入 `auth.users`，**触发器无法区分**。因此不能靠“只在管理员创建时采用元数据 role”来实现。外部 `create-user` 的行为决定提案是否可直接上线：

| 情况 | create-user 行为 | 本提案兼容性 |
| --- | --- | --- |
| A | 仅调用 Auth Admin API 创建用户；角色由管理员在 `/settings/staff` 设置 | 完全兼容（新建账号在授权前无权限） |
| B | 创建后自行写 `profiles.role`（service_role/后端连接） | 兼容；已用 service_role 路径模拟验证 |
| C | 依赖注册元数据 `role` 让触发器建档 | **不兼容**：账号会被建为无权限，必须改 create-user |

需要的资料（任一即可解除阻塞）：

- `create-user` 的源码或部署版本；
- 其调用记录：请求是否含 `role`、创建后是否 `UPDATE profiles`；
- 或运维确认“建号后管理员手工设角色”的现行流程。

### 仍需在控制台确认

- Supabase Auth 的 “Allow new users to sign up” 已关闭（提案不能替代该设置）。
- 现有账号角色分布，尤其是首批管理员是谁授予的。
- 应用后通知管理员：新建账号在设置角色前无任何业务权限。

### 应用与回滚

按 [生产迁移检查清单](../migrations/PRODUCTION_CHECKLIST.md) 的 A01 章节执行；回滚脚本为 `supabase/rollbacks/20260103000000_a01_signup_role_hardening.rollback.sql`（会重新引入注册角色信任问题，仅用于紧急恢复）。

## A02 · 单号生成函数加固

### 现状核对（仍然成立）

- `generate_tech_id(prefix, digits)` 为 SECURITY DEFINER，无 `SET search_path`，把 `prefix` 拼进动态 SQL。
- 快照没有对该函数或 `set_readable_id_trigger` 的 `REVOKE/GRANT`；PostgreSQL 默认给 `PUBLIC` EXECUTE。
- `digits` 无上下界，`lpad` 会截断超长序号。
- 旧实现用未加引号的动态 SQL 建序列，实际序列名为小写 `seq_ro_2026`。

### 已实现的加固

`supabase/migrations/20260102000000_a02_readable_id_hardening.sql`：

1. `SET search_path = ''`，动态 SQL 只用 `%I/%L` 且 schema 限定。
2. `prefix` 白名单 `^[A-Z]{2,4}$`（覆盖 RO/SO/PO/WAR），否则 `22023`。
3. `digits` 归一到 4–10（默认 4），避免截断。
4. `pg_advisory_xact_lock` + `CREATE SEQUENCE IF NOT EXISTS` 处理跨年并发。
5. `set_readable_id_trigger` 改为 SECURITY DEFINER 并固定 `search_path`。
6. 撤销 `PUBLIC/anon/authenticated` EXECUTE，保留 `postgres/service_role`。

### 已验证（本地 Supabase + 纯 PostgreSQL 16）

- 空库应用成功；重复应用不重置序列（`MC-…-0001 → 0002`）。
- 升级前 authenticated 可执行该函数；升级后被拒（权限收紧生效）。
- **关键假设已验证**：收紧 EXECUTE 后，authenticated 通过触发器插入维修单/销售单仍成功，单号格式 `RO-/SO-YYYY-NNNN` 且序号递增（`supabase/tests/040`）。
- 直接 RPC 调用被拒（42501）。
- 新前缀并发 12 会话只创建一个序列，得到 12 个唯一单号；并发插入销售单同样唯一。
- A02 回滚脚本恢复 PUBLIC 权限后仍能建单；再次应用加固成功。
- 单请求内失败（配件数量非法）整体回滚：状态、出库单、库存均未被部分写入。

### 剩余风险（未验证）

- 生产函数所有者、表/列 GRANT、策略漂移、Postgres 主版本（本地 16，Supabase 默认配置 17）。
- 若 `generate_tech_id` 的所有者不是 `postgres`，`SECURITY DEFINER` 的实际权限需重新确认。
- 线上是否存在直接调用 `generate_tech_id` 的外部脚本（仓库内没有）。

### 应用与回滚

按 [生产迁移检查清单](../migrations/PRODUCTION_CHECKLIST.md) 第 4–6 节执行；回滚脚本恢复基线函数体与 PUBLIC 权限（会重新暴露风险）。

## 仍需人工取证（只读）

```sql
select p.proname, p.prosecdef, p.proconfig, r.rolname as owner, p.proacl
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
join pg_roles r on r.oid = p.proowner
where n.nspname = 'public'
  and p.proname in ('generate_tech_id','set_readable_id_trigger','get_my_role','handle_new_user');

select has_function_privilege('anon','public.generate_tech_id(text,integer)','EXECUTE') as anon_exec,
       has_function_privilege('authenticated','public.generate_tech_id(text,integer)','EXECUTE') as authenticated_exec;

select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies where schemaname = 'public' order by 2, 3;
```

结果中不要记录会话、邮箱、电话、IMEI 或密钥。

## 明确不在本轮范围

A09（伙伴机型检索与读取范围）、A10（MFA 服务端强制）、A12（保修状态/调度）、A24（找回密码路由）保持原状。本轮没有修改生产数据库、部署环境或历史数据，也没有应用任何迁移。
