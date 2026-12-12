-- 回滚：移除备份/恢复的 RPC 与表清单函数。
-- 只影响新功能；不涉及表结构、业务触发器或既有数据。
drop function if exists public.api_backup_restore(uuid, jsonb);
drop function if exists public.api_backup_export(text[]);
drop function if exists public.api_backup_catalog();
drop function if exists public.app_backup_tables();
