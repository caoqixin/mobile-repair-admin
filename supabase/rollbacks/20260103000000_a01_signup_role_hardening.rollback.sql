-- ==============================================================================
-- A01 回滚脚本（仅用于紧急恢复；会重新引入注册角色信任问题）
--
-- 效果: 恢复基线版本的 handle_new_user（采用客户端元数据 role）、
--       profiles.role 默认值、自助建档策略，并删除 guard 触发器/函数。
-- 不修改: 已写入的档案角色（新档案会按元数据角色创建）。
-- ==============================================================================

drop trigger if exists trg_guard_profile_role_change on public.profiles;
drop function if exists public.guard_profile_role_change();

drop policy if exists "Users read own profile" on public.profiles;

alter table public.profiles alter column role set default 'front_desk';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  user_full_name text;
  user_role_text text;
  final_role public.user_role;
begin
  user_full_name := new.raw_user_meta_data->>'full_name';
  user_role_text := new.raw_user_meta_data->>'role';

  begin
    if user_role_text is null or user_role_text = '' then
      final_role := 'technician'::public.user_role;
    else
      final_role := user_role_text::public.user_role;
    end if;
  exception when others then
    final_role := 'technician'::public.user_role;
  end;

  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email, user_full_name, final_role);

  return new;
end;
$$;

grant execute on function public.handle_new_user() to postgres, service_role, anon, authenticated;

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
on public.profiles for insert
to authenticated, anon
with check (auth.uid() = id);
