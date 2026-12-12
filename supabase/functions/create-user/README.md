# create-user（管理员专用 Edge Function）

系统内创建员工/伙伴账号的唯一入口。前端调用 `supabaseClient.functions.invoke("create-user")`。

## 安全规则

- **必须登录**：没有 `Authorization: Bearer <user token>` 直接 401。
- **必须是管理员**：服务端读取 `profiles.role`，非 `admin` 返回 403（前端也做了 CASL/路由守卫）。
- **角色白名单**：`admin | technician | front_desk | partner`，其它值 400。
- **服务端写档案**：建号后用 service role 显式 upsert `profiles`，不依赖 `handle_new_user` 对客户端元数据的信任（A01）。
- 不回显密码；不把密码/邮箱写日志。

## 部署

```sh
# 1) 密钥（Resend 可选；缺失时只建号不发邮件）
supabase secrets set RESEND_API=re_xxx LOGIN_URL=https://<你的域名>/login
# 2) 部署（需登录 supabase CLI）
supabase functions deploy create-user --project-ref <project-ref>
# 3) 关闭公开注册（控制台 Auth → Providers → Email → Disable signups）
```

本地联调：`supabase functions serve create-user --env-file supabase/functions/.env.local`
然后在 `.env.local` 里写 `RESEND_API=`（留空则跳过邮件）、`LOGIN_URL=http://127.0.0.1:5180/login`。

## 返回

| HTTP | code | 含义 |
| --- | --- | --- |
| 200 | `success: true` | 已建号，`email_sent` 表示欢迎邮件是否发出 |
| 400 | `INVALID_EMAIL` / `WEAK_PASSWORD` / `INVALID_NAME` / `INVALID_ROLE` | 参数不合法 |
| 401 | `UNAUTHORIZED` | 未登录或令牌失效 |
| 403 | `FORBIDDEN` | 调用者不是管理员 |
| 409 | `EMAIL_EXISTS` | 邮箱已存在 |
| 500 | `PROFILE_FAILED` / `SERVER_MISCONFIGURED` | 服务端问题（账号已回滚） |
