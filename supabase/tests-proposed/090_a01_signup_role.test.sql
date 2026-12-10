-- ==============================================================================
-- A01 封闭式账号与角色加固（pgTAP，需先应用提案）
--
-- 本目录的测试默认不随 supabase/tests 运行。应用 A01 提案后执行:
--   1. 把 supabase/proposals/20260103000000_a01_signup_role_hardening.proposed.sql
--      复制到 supabase/migrations/ 并保持时间戳顺序;
--   2. supabase db reset（或纯 PostgreSQL harness 重放）;
--   3. supabase test db supabase/tests-proposed（或 pg_prove 指定本文件）。
--
-- 覆盖: 客户端元数据角色被忽略、role 无默认值、自助建档被禁、非管理员不能提权、
--       可信后端（service_role，等价 create-user 场景 B）仍能授权、现有管理员不受影响。
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(11);

-- 1) 客户端元数据 role=admin 不再生效
insert into auth.users (id, email, raw_user_meta_data)
values (
    '11111111-1111-1111-1111-111111111111',
    'a01-signup-attempt@example.test',
    '{"full_name":"A01 Attempt","role":"admin"}'::jsonb
);

select is(
    (select role::text from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
    null,
    '注册元数据里的 role 被忽略，档案无角色'
);

select is(
    (select full_name from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
    'A01 Attempt',
    'full_name 仍作为展示字段保留'
);

-- 2) 结构收紧
select is(
    (select column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles' and column_name = 'role'),
    null,
    'profiles.role 不再有隐式默认值'
);

select is(
    (select count(*)::int from pg_policies
      where schemaname = 'public' and tablename = 'profiles'
        and policyname = 'Users can insert own profile'),
    0,
    '自助建档策略已删除'
);

-- 3) 模拟可信后端建号（等价 create-user 场景 B）：创建 Auth 用户后显式写角色
insert into auth.users (id, email, raw_user_meta_data)
values (
    '33333333-3333-3333-3333-333333333333',
    'a01-tech@example.test',
    '{"full_name":"A01 Tech"}'::jsonb
);

set local role service_role;

update public.profiles
set role = 'technician'
where id = '33333333-3333-3333-3333-333333333333';

reset role;

select is(
    (select role::text from public.profiles where id = '33333333-3333-3333-3333-333333333333'),
    'technician',
    'service_role（可信后端）可以分配员工角色'
);

-- 4) 普通登录会话不能自助建档
set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

select throws_ok(
    $$ insert into public.profiles (id, role) values ('44444444-4444-4444-4444-444444444444', 'admin') $$,
    '42501',
    null,
    'authenticated 不能插入带角色的档案'
);

-- 5) 非管理员不能提升自己的角色（RLS 过滤）
update public.profiles
set role = 'admin'
where id = '33333333-3333-3333-3333-333333333333';

reset role;

select is(
    (select role::text from public.profiles where id = '33333333-3333-3333-3333-333333333333'),
    'technician',
    '非管理员修改自身角色不生效'
);

-- 6) 触发器守卫：即使绕过 RLS 也不能改角色
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

select throws_ok(
    $$ update public.profiles set role = 'admin' where id = '33333333-3333-3333-3333-333333333333' $$,
    '42501',
    null,
    '非管理员改角色被触发器拒绝（RLS 之外的兜底）'
);

set local request.jwt.claims = '{}';

-- 7) 可信后端仍能授予管理员
insert into auth.users (id, email, raw_user_meta_data)
values (
    '22222222-2222-2222-2222-222222222222',
    'a01-admin@example.test',
    '{"full_name":"A01 Admin"}'::jsonb
);

set local role service_role;

update public.profiles
set role = 'admin'
where id = '22222222-2222-2222-2222-222222222222';

reset role;

select is(
    (select role::text from public.profiles where id = '22222222-2222-2222-2222-222222222222'),
    'admin',
    'service_role（可信后端）可以分配管理员角色'
);

-- 8) 现有管理员权限不受影响
set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select cmp_ok(
    (select count(*)::int from public.profiles),
    '>=',
    3,
    '管理员仍能读取全部档案'
);

update public.profiles
set role = 'front_desk'
where id = '33333333-3333-3333-3333-333333333333';

reset role;

select is(
    (select role::text from public.profiles where id = '33333333-3333-3333-3333-333333333333'),
    'front_desk',
    '管理员仍能修改其他员工角色'
);

select * from finish();
rollback;
