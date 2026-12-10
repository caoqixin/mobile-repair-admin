-- ==============================================================================
-- P0 新表权限与 RLS
-- ==============================================================================

alter table public.api_requests enable row level security;
alter table public.document_events enable row level security;

-- 幂等登记：客户端完全不可见；仅函数内部（DEFINER）读写。
revoke all on table public.api_requests from anon, authenticated;
grant select on table public.api_requests to service_role;

-- 审计：员工可读，不可写/删。
revoke insert, update, delete on table public.document_events from anon, authenticated;
grant select on table public.document_events to authenticated;

drop policy if exists "Staff read document events" on public.document_events;
create policy "Staff read document events"
on public.document_events for select
to authenticated
using (public.get_my_role() in ('admin', 'technician', 'front_desk'));

-- 历史上可能存在的宽泛默认授权：显式收紧到最小
revoke insert, update, delete on table public.document_events from public;
