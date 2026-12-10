-- P0: 销售出库需要独立的流水类型（枚举值必须单独迁移添加）
alter type public.stock_entry_type add value if not exists 'sale';
