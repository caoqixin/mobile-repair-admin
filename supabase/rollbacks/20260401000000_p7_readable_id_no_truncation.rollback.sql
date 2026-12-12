-- 回滚：恢复 A02 版本的 generate_tech_id（lpad 在超长时截断）。
-- 仅在确认新函数导致问题时使用；回滚后同年前缀超过 9999 单会再次产生重复单号。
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
        raise exception 'generate_tech_id: invalid prefix %', prefix using errcode = '22023';
    end if;
    safe_digits := coalesce(digits, 4);
    if safe_digits < 4 then safe_digits := 4;
    elsif safe_digits > 10 then safe_digits := 10;
    end if;
    year_str := to_char(now(), 'YYYY');
    seq_name := lower(format('seq_%s_%s', prefix, year_str));
    perform pg_advisory_xact_lock(hashtext('public.' || seq_name));
    execute format('create sequence if not exists public.%I start 1', seq_name);
    execute format('select nextval(%L)', format('public.%I', seq_name)) into next_val;
    return prefix || '-' || year_str || '-' || lpad(next_val::text, safe_digits, '0');
end;
$$;
revoke all on function public.generate_tech_id(text, integer) from public, anon, authenticated;
grant execute on function public.generate_tech_id(text, integer) to postgres, service_role;
