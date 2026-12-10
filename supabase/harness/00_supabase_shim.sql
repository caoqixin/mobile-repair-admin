-- ==============================================================================
-- 纯 PostgreSQL 验证用 Supabase 兼容层（不是 Supabase 本身）
--
-- 用途: 在没有 Docker、无法运行 `supabase start` 的机器上，用普通 PostgreSQL 16
--       执行 supabase/migrations 与 pgTAP 测试，验证 SQL 结构、触发器、RLS 和函数权限。
--
-- 它模拟的对象（与托管环境保持一致的部分）:
--   - 角色 anon / authenticated / service_role（service_role 带 BYPASSRLS）
--   - schema auth、auth.users（只含触发器用到的列）、auth.uid()
--   - public 表/序列对上述角色的表级授权（Supabase 默认自动暴露）
-- 它**不**模拟: PostgREST、GoTrue（登录/注册/MFA）、Realtime、Storage、
--   Supabase Auth 的管理 API。需要验证这些时必须使用 `supabase start`。
--
-- 顺序: 先执行本文件，再执行 migrations，最后执行 runner 里的 GRANT 段落。
-- ==============================================================================

do $roles$
begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then
        create role anon nologin noinherit;
    end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then
        create role authenticated nologin noinherit;
    end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then
        create role service_role nologin noinherit bypassrls;
    end if;
end;
$roles$;

create schema if not exists auth;

create table if not exists auth.users (
    instance_id uuid,
    id uuid primary key,
    email text,
    encrypted_password text,
    email_confirmed_at timestamp with time zone,
    raw_app_meta_data jsonb default '{}'::jsonb,
    raw_user_meta_data jsonb default '{}'::jsonb,
    created_at timestamp with time zone default now()
);

-- 与 Supabase 当前实现一致：优先 request.jwt.claim.sub，其次 request.jwt.claims->>'sub'。
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
    select coalesce(
        nullif(current_setting('request.jwt.claim.sub', true), ''),
        nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    )::uuid
$$;

grant usage on schema auth to anon, authenticated, service_role;
grant select on auth.users to service_role;
