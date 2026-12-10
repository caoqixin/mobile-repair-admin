# 待确认 SQL 提案

本目录保存**尚未批准、不会自动执行**的 SQL。Supabase CLI 只执行 `supabase/migrations/`，放在这里的文件无论命名如何都不会进入 `db push` / `db reset`。

用途：需要业务或 DBA 确认的授权、角色、历史数据调整。每个提案都要写清影响、验证方式和回滚。

| 文件 | 条目 | 状态 | 前置条件 |
| --- | --- | --- | --- |
| `20260103000000_a01_signup_role_hardening.proposed.sql` | A01 注册角色 | 待确认 | 确认云端注册开关与现有账号角色来源；在本地库跑 `supabase/tests/001_a01_signup_role.test.sql` |

批准后的流程：把文件移动到 `supabase/migrations/`（保留时间戳顺序），在隔离环境执行 `supabase db reset` 并通过对应测试，再按 `docs/migrations/README.md` 的升级/回滚流程上线。
