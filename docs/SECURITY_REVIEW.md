# 最终安全审查（第七阶段 7.4）

范围：四种角色的 RLS/ACL/RPC/CASL/路由、`SECURITY DEFINER` 与 `search_path`、
内部函数暴露面、合作商隔离、财务与客户数据、MFA/会话、旁路写入、构建产物与密钥、输入校验。

状态分三类：

- **本地已解决**：已在本机隔离环境验证，可在生产核对后生效；
- **生产待确认**：需要生产只读核对/控制台配置，仓库无法证明；
- **外部阻塞**：依赖外部系统或业务决策（不得自行实施）。

> 结论（本地）：**没有发现新的可利用的提权/越权路径**；本轮新增 1 项纵深防御缺口
> （TRUNCATE/REFERENCES/TRIGGER 与视图写权限仍在客户端角色上）并已用迁移收口。
> 生产侧的函数所有者/ACL、Auth 配置、Storage/Realtime、Edge Functions 仍需只读核对。

---

## 1. 逐项结论

| 编号 | 主题 | 本地结论 | 状态 |
| --- | --- | --- | --- |
| P7-SEC-01 | 客户端角色持有 `TRUNCATE/REFERENCES/TRIGGER`（RLS 不防护 TRUNCATE） | 已撤销（`20260404`），pgTAP 与 runner 断言 | 本地已解决；生产待核对 |
| P7-SEC-02 | 业务/伙伴视图对客户端可写（权限面） | 已撤销视图 DML 权限 | 本地已解决 |
| P7-SEC-03 | `app_*` 内部副作用函数暴露给 `PUBLIC/anon/authenticated` | 仅 2 个供 `security_invoker` 视图使用的纯函数开放；其余 19 个仅 `postgres/service_role`（pgTAP 090/140 锁定） | 本地已解决（4.4 完成，7.4 复核） |
| P7-SEC-04 | `SECURITY DEFINER` 函数未固定 `search_path` | 43 个 definer 函数全部固定 `search_path`（0 例外） | 本地已解决 |
| P7-SEC-05 | `generate_tech_id` 可被客户端直接调用/字符注入 | 仅 `postgres/service_role` 可执行；前缀白名单 + `%I/%L`；直接调用返回 42501 | 本地已解决（A02） |
| P7-SEC-06 | 单号超长截断导致重复 → 唯一约束拒绝写入 | 已修复（`20260401`），24k 单验证 | 本地已解决 |
| P7-SEC-07 | 旧表写权限（绕过 RPC） | P4 已撤销交易表写权限；字典表（客户/机型/品牌/供应商/分类/故障/兼容/档案）仍保留 DML，由 RLS 策略约束（legacy 页面需要） | **设计内**，见 §3 风险 |
| P7-SEC-08 | 合作商数据隔离 | `partner_inventory_view` 只含名称/质量/是否有货/伙伴价/品牌机型；配件表/财务/客户不可读；pgTAP 130 + 集成用例 | 本地已解决 |
| P7-SEC-09 | 财务数据 | 员工只读（表权限 + 页面守卫）；手工收支/冲销/盘亏/改价/作废仅管理员（RPC 角色校验） | 本地已解决 |
| P7-SEC-10 | 客户数据 | 员工可读写（业务需要）；合作商不可读；删除受策略限制；应用不记录客户明文到日志 | 本地已解决 |
| P7-SEC-11 | 路由/菜单权限 | `ResourceGuard`（CASL）+ 侧栏按同一矩阵过滤 + RPC/RLS 兜底；29 个 E2E 覆盖四角色 | 本地已解决 |
| P7-SEC-12 | A01 注册角色信任客户端元数据 | 前端已移除注册入口；服务端提案未应用（闭源 `create-user` 未知） | **外部阻塞** |
| P7-SEC-13 | 账号停用 | 无 `disabled` 列/语义，未实现 | 未确认，未实施 |
| P7-SEC-14 | 服务端 MFA 强制 | 仅浏览器端 AAL 一致性；服务端不强制 AAL2 | 未确认，未实施 |
| P7-SEC-15 | 生产 RLS/ACL/函数所有者漂移 | 仓库无法证明；只读核对 SQL 已备（`scripts/prod/readonly-audit.sql`） | 生产待确认 |
| P7-SEC-16 | Storage / Realtime / Edge Functions（`create-user`） | 本地未启用 Realtime 发布；Storage 表存在；Edge Function 不在仓库 | 生产待确认 / 外部阻塞 |
| P7-SEC-17 | 构建产物与密钥 | `.env*` 不入库/不入镜像（容器验收检查）；`VITE_*` 仅公开配置；无 service_role 进入前端 | 本地已解决 |
| P7-SEC-18 | 依赖漏洞 | 无网络环境无法运行 `npm audit`；依赖锁定、无新增运行时依赖（第六阶段移除 2 个未使用包） | 待在有网环境执行 |
| P7-SEC-19 | XSS / 输入校验 | React 默认转义；未使用 `dangerouslySetInnerHTML`；文本字段在数据库/表单双重约束；RPC 服务端校验 | 本地已解决 |
| P7-SEC-20 | 旁路调用内部函数（PostgREST `/rpc/app_*`） | 返回 42501（pgTAP 090）；生产需核对日志中是否有历史调用 | 本地已解决；生产待确认 |

---

## 2. 本地证据（可复现）

```sh
# 结构/权限汇总（本机 Supabase）
docker exec supabase_db_<project> psql -U postgres -d postgres -c "
select p.proname, p.prosecdef,
       coalesce(array_to_string(p.proconfig, ','), '') as proconfig,
       r.rolname as owner
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
join pg_roles r on r.oid = p.proowner
where n.nspname = 'public' and p.proname like 'app\_%'
order by 1;"
```

第七阶段收口后的实测值（本机，`db reset` 后）：

| 指标 | 值 |
| --- | ---: |
| `app_*` 函数 | 21 |
| 对 `PUBLIC/anon/authenticated` 开放的 `app_*` | 2（`app_finance_category_key`、`app_warranty_effective_status`，供视图使用） |
| `SECURITY DEFINER` 函数 | 43 |
| 未固定 `search_path` 的 definer 函数 | **0** |
| 启用 RLS 的表 | 22 / 22 |
| RLS 策略 | 47 |
| `authenticated` 对交易表的 INSERT/UPDATE/DELETE | 0（P4 收口） |
| `authenticated`/`anon` 的 TRUNCATE | **0**（`20260404`） |
| 视图对客户端的写权限 | **0**（`20260404`） |

自动化：`supabase/tests/090_rpc_security_audit.test.sql`（DEFINER/search_path/anon 权限）、
`130_p4_4_access.test.sql`（伙伴隔离/财务只读/改价守卫）、
`140_p7_performance.test.sql`（TRUNCATE/视图写权限/单号函数权限）。

---

## 3. 已接受的风险与前提

1. **字典表保留 `authenticated` 写入**：客户、机型、品牌、供应商、分类、故障、配件兼容、
   员工档案仍可由员工通过 Refine CRUD 直接写表（RLS 策略约束角色与行）。这是 legacy 页面
   的工作方式；只有在生产完全切换 RPC 之后才可考虑收口（届时需新增 RPC 并改页面）。
   本期**不删除**，以免破坏生产回滚路径。
2. **`anon` 仍可 SELECT 表**：由 Supabase 默认授权提供，实际数据访问由 RLS 拒绝
   （未认证请求在策略上不匹配任何行）。保留是为了不改变平台默认行为。
3. **MFA 只做前端一致性**：业务已确认不在服务端强制 AAL2（需要全员先绑定 MFA）。
4. **账号停用/创建流程**：依赖外部 `create-user`，A01 提案未应用。

## 4. 生产只读核对清单（需授权）

按 `docs/migrations/PRODUCTION_MIGRATION_GUIDE.md` 第 3 步执行
`scripts/prod/readonly-audit.sql`，重点确认：

- [ ] 函数所有者与 ACL（是否与本地一致；`SECURITY DEFINER` 的所有者权限不要高于必要）
- [ ] `app_*` 是否有任何客户端 EXECUTE（期望 0）
- [ ] `authenticated/anon` 是否持有交易表写权限或 TRUNCATE（期望 0）
- [ ] 客户/合作商可见范围（`partner_inventory_view` 的字段与授权）
- [ ] 控制台：Auth 注册开关、邮件/短信、MFA 策略、JWT 过期
- [ ] Storage bucket 的 public/私有与策略
- [ ] Realtime publication 是否为空（本地为空；生产未知，**不删除** `liveProvider`）
- [ ] Edge Functions（`create-user`）的部署版本、调用者校验与密钥来源
- [ ] PostgREST `max_rows` 与超时设置（影响选择器与导出）

## 5. 处置建议（按优先级）

| 优先级 | 动作 | 需谁确认 |
| --- | --- | --- |
| 高 | 应用 `20260404`（TRUNCATE/视图写权限收口）+ 只读核对函数 ACL | 运维/授权人 |
| 高 | 确认 A01：`create-user` 行为 + 控制台注册开关；决定是否应用提案 | 业务/运维 |
| 中 | 关闭字典表直写（需先实现对应 RPC 并切换前端） | 业务（排期） |
| 中 | 服务端 MFA 强制（全员绑定后再启用） | 业务 |
| 低 | 账号停用语义（`disabled` 列 + 登录/RLS 检查） | 业务 |
| 低 | 有网环境补跑 `npm audit` 与依赖升级评估 | 开发 |
