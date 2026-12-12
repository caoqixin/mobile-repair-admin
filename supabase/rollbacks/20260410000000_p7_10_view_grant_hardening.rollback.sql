-- 回滚 7.10：不做任何恢复（恢复 anon 的视图权限属于安全回退，不建议）。
-- 如需临时排查，可手动执行：
--   grant select on public.v_document_income to anon;  -- 不推荐
select 1;
