-- ==============================================================================
-- A02 单号生成函数加固回归（pgTAP）
--
-- 运行前提: 本地 Supabase 已执行 supabase db reset（含
--           20260102000000_a02_readable_id_hardening.sql）。
-- 验证点: SECURITY DEFINER + 固定 search_path、非法前缀拒绝、digits 归一、
--         普通登录角色不能直接调用。
-- ==============================================================================
create extension if not exists pgtap;

begin;

select plan(7);

select ok(
    (
        select p.prosecdef
        from pg_proc p
        where p.oid = 'public.generate_tech_id(text,integer)'::regprocedure
    ),
    'generate_tech_id is SECURITY DEFINER'
);

select ok(
    (
        select coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%'
        from pg_proc p
        where p.oid = 'public.generate_tech_id(text,integer)'::regprocedure
    ),
    'generate_tech_id pins search_path'
);

select ok(
    not has_function_privilege('anon', 'public.generate_tech_id(text,integer)', 'EXECUTE'),
    'anon cannot execute generate_tech_id directly'
);

select ok(
    not has_function_privilege('authenticated', 'public.generate_tech_id(text,integer)', 'EXECUTE'),
    'authenticated cannot execute generate_tech_id directly'
);

select throws_ok(
    $$ select public.generate_tech_id('ro''; select 1; --') $$,
    '22023',
    null,
    'invalid prefix is rejected instead of being concatenated'
);

select matches(
    public.generate_tech_id('TS'),
    '^TS-[0-9]{4}-[0-9]{4,}$',
    'valid prefix produces PREFIX-YYYY-NNNN'
);

select matches(
    public.generate_tech_id('TS', 1),
    '^TS-[0-9]{4}-[0-9]{4,}$',
    'digits below 4 is normalised instead of truncating the id'
);

select * from finish();
rollback;
