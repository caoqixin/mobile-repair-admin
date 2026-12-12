#!/usr/bin/env node
/**
 * 创建手动验收用的演示账号（仅本机 Supabase）。
 *
 * 用法：
 *   SUPABASE_URL=http://127.0.0.1:54321 \
 *   SUPABASE_SERVICE_ROLE_KEY=<local service_role> \
 *   node scripts/demo/create-demo-users.mjs
 *
 * 账号（密码统一为 Demo1234!）：
 *   admin@demo.test      管理员
 *   tech@demo.test       技师
 *   desk@demo.test       前台
 *   partner@demo.test    合作商
 *
 * 只在本机运行：拒绝非 localhost/127.0.0.1。不会写入任何真实凭据。
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?/.test(url)) {
  console.error("只允许本机 Supabase（localhost/127.0.0.1）。");
  process.exit(1);
}
if (!key) {
  console.error("缺少 SUPABASE_SERVICE_ROLE_KEY（本机 service_role key，不要提交）。");
  process.exit(1);
}

export const DEMO_PASSWORD = "Demo1234!";
const ACCOUNTS = [
  { email: "admin@demo.test", role: "admin", name: "Demo Admin" },
  { email: "tech@demo.test", role: "technician", name: "Marco Bianchi" },
  { email: "desk@demo.test", role: "front_desk", name: "Giulia Rossi" },
  { email: "partner@demo.test", role: "partner", name: "Partner Demo" },
];

const admin = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: list, error: listError } = await admin.auth.admin.listUsers({
  perPage: 200,
});
if (listError) throw listError;

for (const account of ACCOUNTS) {
  const existing = list.users.find((user) => user.email === account.email);
  if (existing) {
    const { error } = await admin.auth.admin.updateUserById(existing.id, {
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: account.name },
    });
    if (error) throw error;
    await admin
      .from("profiles")
      .update({ role: account.role, full_name: account.name })
      .eq("id", existing.id);
    console.log(`已更新 ${account.email} (${account.role})`);
    continue;
  }
  const { data, error } = await admin.auth.admin.createUser({
    email: account.email,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: account.name },
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  await admin
    .from("profiles")
    .update({ role: account.role, full_name: account.name })
    .eq("id", data.user.id);
  console.log(`已创建 ${account.email} (${account.role})`);
}

console.log(`\n完成。密码：${DEMO_PASSWORD}`);
