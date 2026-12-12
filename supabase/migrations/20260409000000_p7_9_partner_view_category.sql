-- =============================================================================
-- 第七阶段 7.9 · 报价视图补充配件分类
--
-- 业务需求：报价助手在选中机型后，要能按「有货/没货」和「配件分类」过滤。
--   - 有货/没货：视图已有 `in_stock`（boolean），客户端无需精确库存；
--   - 配件分类：视图缺少分类信息，合作商又不能直接读 `categories`（RLS），
--     因此在视图里补 `category_id` / `category_name`（视图为 definer 权限，
--     只暴露名称，不泄露成本或精确库存）。
--
-- 同时保留 7.8 的 `where c.is_active`：停用配件不进入报价。
-- 回滚：supabase/rollbacks/20260409000000_p7_9_partner_view_category.rollback.sql
-- =============================================================================

drop view if exists public.partner_inventory_view;
create view public.partner_inventory_view as
select
  c.id as component_id,
  c.name as component_name,
  c.quality,
  (c.stock_quantity > 0) as in_stock,
  c.partner_repair_price as price,
  b.name as brand_name,
  m.name as model_name,
  m.id as model_id,
  b.id as brand_id,
  c.category_id,
  cat.name as category_name
from public.inventory_components c
left join public.component_compatibility cc on c.id = cc.component_id
left join public.models m on cc.model_id = m.id
left join public.brands b on m.brand_id = b.id
left join public.categories cat on cat.id = c.category_id
where c.is_active;

comment on view public.partner_inventory_view is
  '合作商报价视图：仅启用配件；名称/质量/是否有货/伙伴价/品牌机型/分类；不含成本与精确库存';

revoke all on public.partner_inventory_view from public, anon;
grant select on public.partner_inventory_view to authenticated;
