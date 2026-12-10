-- ==============================================================================
-- A01 · 注册角色信任客户端元数据（提案，未应用）
--
-- 业务前提（已确认）:
--   系统采用封闭式账号管理，禁止公开注册；员工与合作伙伴账号只能由管理员创建。
--   角色必须由可信服务端分配，客户端不得自行指定或提升权限。
--
-- 本文件位于 supabase/proposals/，Supabase CLI 不会自动执行它。
-- 应用前必须:
--   1. 取得外部 create-user 的源码或部署版本，确认它如何处理 profiles.role（见下方兼容性）;
--   2. 在隔离环境执行 supabase db reset，跑 supabase/tests-proposed/090_a01_signup_role.test.sql;
--   3. 在 Supabase 控制台确认 Auth 已关闭公开注册（本文件不能替代该设置）;
--   4. 确认现有管理员账号来源，并在应用后立即用管理员账号走一遍导航与员工编辑。
--
-- 影响分析与回滚见 docs/audit/SECURITY_A01_A02.md。
-- ==============================================================================

-- 1) 建档触发器不再采用客户端传入的 role。
--    GoTrue 的“自助注册”和“管理员创建用户”都以内置角色 supabase_auth_admin 插入
--    auth.users，触发器无法区分两者，因此不能把元数据 role 当作可信来源。
--    新档案统一 role = NULL（无任何业务权限），由管理员/可信后端随后授权。
--    full_name 仍允许来自客户端元数据，它只是展示字段。
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.profiles (id, email, full_name, role)
    values (
        new.id,
        new.email,
        new.raw_user_meta_data->>'full_name',
        null
    );
    return new;
end;
$$;

-- 2) 不再给 profiles.role 提供隐式默认值。
--    原默认 'front_desk' 会让“忘记指定角色”的插入路径静默获得前台权限。
--    授权必须显式写入，漏写就是无权限（fail closed）。
alter table public.profiles alter column role drop default;

-- 3) 删除“用户自助插入自己的档案”策略。
--    档案已由上面的 SECURITY DEFINER 触发器创建；保留该策略等于允许任意会话
--    自带 role 插入档案（RLS 的 get_my_role() 随后信任该角色）。
drop policy if exists "Users can insert own profile" on public.profiles;

-- 4) 允许用户读取自己的档案，保证登录后能加载身份并显示“无权限”，
--    而不是因为读不到档案被反复登出。此策略只按 auth.uid() 匹配，不泄露他人档案。
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile"
on public.profiles for select
to authenticated
using (auth.uid() = id);

-- 5) 触发器函数不需要被客户端直接调用。
revoke all on function public.handle_new_user() from public;
revoke all on function public.handle_new_user() from anon;
revoke all on function public.handle_new_user() from authenticated;
grant execute on function public.handle_new_user() to postgres;
grant execute on function public.handle_new_user() to service_role;

-- 6) 防御性约束：非管理员的常规连接不得修改 role 列。
--    即便将来误加了 profiles 自助更新策略，也不会被用来提权。
--    auth.uid() 为空表示 service_role / 可信后端 / 迁移 / 后台任务，放行。
create or replace function public.guard_profile_role_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.role is distinct from old.role then
        if auth.uid() is not null and coalesce(public.get_my_role()::text, '') <> 'admin' then
            raise exception 'profiles.role can only be changed by an admin'
                using errcode = '42501';
        end if;
    end if;
    return new;
end;
$$;

drop trigger if exists trg_guard_profile_role_change on public.profiles;
create trigger trg_guard_profile_role_change
before update on public.profiles
for each row execute function public.guard_profile_role_change();

revoke all on function public.guard_profile_role_change() from public, anon, authenticated;
grant execute on function public.guard_profile_role_change() to postgres;
grant execute on function public.guard_profile_role_change() to service_role;

-- ==============================================================================
-- create-user 兼容性（阻塞项，应用前必须确认）
--
-- 本提案**不假设**外部 create-user 的实现。按它可能的行为分三种情况:
--
--   A. create-user 只调用 Auth Admin API 创建用户，角色由管理员在
--      /settings/staff 页面单独设置（Refine 直接 UPDATE profiles）:
--      本提案完全兼容。管理员改角色的 UPDATE 会命中 guard，但调用者是 admin，
--      因此放行。新建账号在设置角色前无任何权限。
--
--   B. create-user 在创建用户后自行写 profiles.role（service_role 或后端连接）:
--      本提案兼容（auth.uid() 为空时 guard 放行，role 也不再有默认值）。
--      需确认它写入的是**显式角色**，否则账号会被建成为无权限。
--
--   C. create-user 依赖 raw_user_meta_data.role 让触发器建档:
--      本提案会把它建为 role = NULL，账号暂时不可用，必须修改 create-user
--      （改为创建后 UPDATE profiles.role，或由管理员在 UI 授权）。
--
-- 需要的资料（任一即可解除阻塞）:
--   - create-user 的源码/部署版本；或
--   - 其调用记录（请求参数中是否含 role、创建后是否 UPDATE profiles）；
--   - 或运维确认“建号后管理员手工设角色”的现行流程。
-- 在这些资料到位前，本文件保持为提案，不进入 migrations。
-- ==============================================================================

-- ==============================================================================
-- 回滚（仅用于紧急恢复）:
--   1. drop trigger if exists trg_guard_profile_role_change on public.profiles;
--   2. drop function if exists public.guard_profile_role_change();
--   3. drop policy if exists "Users read own profile" on public.profiles;
--   4. alter table public.profiles alter column role set default 'front_desk';
--   5. 用基线迁移里的旧版 handle_new_user 覆盖，并恢复
--      "Users can insert own profile" 策略（不建议）。
-- ==============================================================================
