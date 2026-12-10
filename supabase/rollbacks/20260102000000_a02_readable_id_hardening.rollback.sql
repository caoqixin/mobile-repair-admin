-- ==============================================================================
-- A02 回滚脚本（仅在确认加固导致写入失败时使用）
--
-- 效果: 恢复基线版本的 generate_tech_id / set_readable_id_trigger，并恢复
--       PUBLIC 执行权限。**回滚会让 A02 的注入与权限风险重新暴露**。
-- 不修改: 已生成的 readable_id、已存在的 seq_* 序列（不会从 1 重新计数）。
-- 验证: supabase/harness/run-plain-postgres.sh 的 rollback 场景。
-- ==============================================================================

create or replace function public.generate_tech_id(prefix text, digits integer default 4)
returns text
language plpgsql
security definer
as $$
DECLARE
    year_str text;
    seq_name text;
    next_val integer;
    new_id text;
BEGIN
    year_str := to_char(now(), 'YYYY');
    seq_name := 'seq_' || prefix || '_' || year_str;

    BEGIN
        EXECUTE 'SELECT nextval(''' || seq_name || ''')' INTO next_val;
    EXCEPTION WHEN undefined_table THEN
        EXECUTE 'CREATE SEQUENCE ' || seq_name || ' START 1';
        EXECUTE 'SELECT nextval(''' || seq_name || ''')' INTO next_val;
    END;

    new_id := prefix || '-' || year_str || '-' || lpad(next_val::text, digits, '0');
    RETURN new_id;
END;
$$;

create or replace function public.set_readable_id_trigger()
returns trigger as $$
DECLARE
    prefix_code text;
BEGIN
    CASE TG_TABLE_NAME
        WHEN 'repair_orders' THEN prefix_code := 'RO';
        WHEN 'sales_orders'  THEN prefix_code := 'SO';
        WHEN 'purchase_orders' THEN prefix_code := 'PO';
        WHEN 'warranties'    THEN prefix_code := 'WAR';
        ELSE RAISE EXCEPTION 'Table % not supported for readable_id generation', TG_TABLE_NAME;
    END CASE;

    IF NEW.readable_id IS NULL THEN
        NEW.readable_id := public.generate_tech_id(prefix_code);
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

grant execute on function public.generate_tech_id(text, integer) to public;
grant execute on function public.set_readable_id_trigger() to public;
