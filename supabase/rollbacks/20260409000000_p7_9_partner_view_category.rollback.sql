-- 回滚 7.9：报价视图移除分类字段（回到 7.8 的列）。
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
  b.id as brand_id
from public.inventory_components c
left join public.component_compatibility cc on c.id = cc.component_id
left join public.models m on cc.model_id = m.id
left join public.brands b on m.brand_id = b.id
where c.is_active;

revoke all on public.partner_inventory_view from public, anon;
grant select on public.partner_inventory_view to authenticated;
