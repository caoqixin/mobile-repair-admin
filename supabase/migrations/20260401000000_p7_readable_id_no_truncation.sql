-- =============================================================================
-- 第七阶段 7.2 · 单号生成不再截断（A25 残余）
--
-- 背景：A02 把 digits 归一到 4..10，但默认仍传 4；Postgres 的 lpad 在字符串
--       超过目标长度时会**截断**：lpad('10000', 4, '0') = '1000'。
--       同一前缀当年超过 9999 单时，会出现重复单号（P4 的唯一索引会直接拒绝
--       写入，表现为“建单失败”）。第七阶段的大数据基准测试复现了该问题。
--
-- 变更：仅在序号长度已超过 digits 时，按实际长度补齐（不再截断）。
--       序号 <= 9999 时输出与之前完全一致（PREFIX-YYYY-NNNN）。
--       不修改任何历史 readable_id、不重置序列。
--
-- 影响：函数替换（create or replace），无锁表、无数据回填；旧前端不受影响。
-- 回滚：supabase/rollbacks/20260401000000_p7_readable_id_no_truncation.rollback.sql
-- =============================================================================

create or replace function public.generate_tech_id(prefix text, digits integer default 4)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    year_str text;
    seq_name text;
    next_val bigint;
    safe_digits integer;
    padded text;
begin
    if prefix is null or prefix !~ '^[A-Z]{2,4}$' then
        raise exception 'generate_tech_id: invalid prefix %', prefix
            using errcode = '22023';
    end if;

    safe_digits := coalesce(digits, 4);
    if safe_digits < 4 then
        safe_digits := 4;
    elsif safe_digits > 10 then
        safe_digits := 10;
    end if;

    year_str := to_char(now(), 'YYYY');
    seq_name := lower(format('seq_%s_%s', prefix, year_str));

    perform pg_advisory_xact_lock(hashtext('public.' || seq_name));

    execute format('create sequence if not exists public.%I start 1', seq_name);
    execute format('select nextval(%L)', format('public.%I', seq_name)) into next_val;

    -- 关键：lpad 在超长时会截断，这里显式取实际长度，保留完整数字（A25）
    padded := lpad(next_val::text, greatest(safe_digits, length(next_val::text)), '0');

    return prefix || '-' || year_str || '-' || padded;
end;
$$;

comment on function public.generate_tech_id(text, integer) is
  '生成可读单号 PREFIX-YYYY-NNNN；超过 digits 位时保留完整序号（不再截断）。';

-- 权限保持与 A02 一致：只有 postgres/service_role 可执行，员工通过触发器调用。
revoke all on function public.generate_tech_id(text, integer) from public, anon, authenticated;
grant execute on function public.generate_tech_id(text, integer) to postgres, service_role;
