-- ==============================================================================
-- A02 · 高权限单号生成函数加固
--
-- 背景: public.generate_tech_id(prefix, digits) 为 SECURITY DEFINER，原实现把调用
--       参数直接拼进动态 SQL，且未固定 search_path、未收紧 EXECUTE 权限。
-- 本迁移只改这两点，不改变单号格式（PREFIX-YYYY-NNNN），也不改历史单号。
--
-- 变更:
--   1. 固定 search_path = ''，动态 SQL 全部使用 %I/%L 与 public. 前缀;
--   2. prefix 只允许 2-4 位大写字母（与现有 RO/SO/PO/WAR 一致）;
--   3. digits 归一到 4..10，避免 lpad 截断（A25 的一部分）;
--   4. 用事务级 advisory lock + CREATE SEQUENCE IF NOT EXISTS 处理跨年并发建序列;
--   5. 撤销 anon/authenticated/PUBLIC 对 generate_tech_id 的 EXECUTE，仅保留
--      postgres/service_role 直接调用；插入仍由触发器内部调用。
--      配套把 set_readable_id_trigger 改为 SECURITY DEFINER 并固定 search_path，
--      否则普通员工插入时会在函数内部失去 EXECUTE 权限。
--
-- 未验证: 本迁移未在真实数据库执行（本机无 Docker/Postgres）。在隔离环境用
--        supabase/tests/002_a02_generate_tech_id.test.sql 验证插入与直接调用后再上云。
-- 回滚:   见文件末尾的回滚注释（恢复旧函数体与授权）。
-- ==============================================================================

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
    -- 与旧实现保持一致：旧代码用未加引号的动态 SQL 建序列，Postgres 会把
    -- seq_RO_2026 折叠成小写 seq_ro_2026。这里显式小写，复用已有序列。
    seq_name := lower(format('seq_%s_%s', prefix, year_str));

    -- 跨年首次并发创建同名序列时只允许一个事务建表，其余等待后复用。
    perform pg_advisory_xact_lock(hashtext('public.' || seq_name));

    execute format('create sequence if not exists public.%I start 1', seq_name);
    execute format('select nextval(%L)', format('public.%I', seq_name)) into next_val;

    return prefix || '-' || year_str || '-' || lpad(next_val::text, safe_digits, '0');
end;
$$;

-- 触发器函数改为 DEFINER：调用方（员工）对 generate_tech_id 已无 EXECUTE。
create or replace function public.set_readable_id_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    prefix_code text;
begin
    case TG_TABLE_NAME
        when 'repair_orders'   then prefix_code := 'RO';
        when 'sales_orders'    then prefix_code := 'SO';
        when 'purchase_orders' then prefix_code := 'PO';
        when 'warranties'      then prefix_code := 'WAR';
        else
            raise exception 'Table % not supported for readable_id generation', TG_TABLE_NAME;
    end case;

    if NEW.readable_id is null then
        NEW.readable_id := public.generate_tech_id(prefix_code);
    end if;

    return NEW;
end;
$$;

revoke all on function public.generate_tech_id(text, integer) from public;
revoke all on function public.generate_tech_id(text, integer) from anon;
revoke all on function public.generate_tech_id(text, integer) from authenticated;
grant execute on function public.generate_tech_id(text, integer) to postgres;
grant execute on function public.generate_tech_id(text, integer) to service_role;

revoke all on function public.set_readable_id_trigger() from public;
revoke all on function public.set_readable_id_trigger() from anon;
revoke all on function public.set_readable_id_trigger() from authenticated;
grant execute on function public.set_readable_id_trigger() to postgres;
grant execute on function public.set_readable_id_trigger() to service_role;

-- 触发器绑定未变（BEFORE INSERT 四张业务表），此处不重建。
-- 如果目标库的触发器由非 postgres 角色创建，重建一次以确保所有者一致：
-- drop trigger if exists trg_set_id_repair on public.repair_orders;
-- create trigger trg_set_id_repair before insert on public.repair_orders
--   for each row execute function public.set_readable_id_trigger();

-- ==============================================================================
-- 回滚（手工执行，需 DBA 确认）:
--   grant execute on function public.generate_tech_id(text, integer) to public;
--   grant execute on function public.set_readable_id_trigger() to public;
--   再用基线迁移中的旧函数体 create or replace 两个函数。
-- 说明: 回滚不会删除 seq_* 序列，也不会修改已生成的 readable_id。
-- ==============================================================================
