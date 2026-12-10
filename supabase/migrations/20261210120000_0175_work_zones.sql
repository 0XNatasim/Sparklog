-- 0175: zones de travail + entrepôt principal par employé (V2.4.377).
--
-- Why: an entrepôt (a group of employee_groups, 0114) is not a zone: e.g. the Rive-Sud de Montréal has 3 zones and 2 entrepôts, so
-- ratios and stats by entrepôt mix zones that are nothing alike. Each field employee now has ONE zone (work_zones, a list the managers
-- keep) and ONE principal entrepôt (profiles.warehouse_group_id, a group). The two are independent. A manager picks them when
-- activating a new employee and can change them at any time (a person changes zone or entrepôt: one call, audited).
-- Managers only (get_my_role() = 'manager', two-factor since 0103); employees never write them (the profile whitelist trigger keeps
-- every column it does not list out of reach, like ten_hour_days 0135 / foreman_from 0168). Replayable.

create table if not exists public.work_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  note text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint work_zones_name_chk check (char_length(btrim(name)) between 1 and 60),
  constraint work_zones_note_chk check (note is null or char_length(note) <= 300)
);
create unique index if not exists work_zones_name_uniq on public.work_zones (lower(btrim(name)));

alter table public.work_zones enable row level security;
drop policy if exists "work_zones: managers" on public.work_zones;
create policy "work_zones: managers" on public.work_zones
  for all to authenticated
  using (public.get_my_role() = 'manager')
  with check (public.get_my_role() = 'manager');
revoke all on public.work_zones from anon, public, authenticated;
grant select, insert, update, delete on public.work_zones to authenticated;

alter table public.profiles add column if not exists zone_id uuid references public.work_zones(id) on delete set null;
alter table public.profiles add column if not exists warehouse_group_id uuid references public.employee_groups(id) on delete set null;

-- Catch-up: a person who is in exactly one group has that group as principal entrepôt (the others are left for the manager).
update public.profiles p
set warehouse_group_id = m.group_id
from (
  select user_id, min(group_id::text)::uuid as group_id
  from public.employee_group_members
  group by user_id
  having count(*) = 1
) m
where m.user_id = p.id and p.warehouse_group_id is null;

-- One call changes the zone and the principal entrepôt of a person, keeps the group membership in step
-- (the old entrepôt membership is removed, the new one added) and writes one audit line.
create or replace function public.set_employee_location(p_user_id uuid, p_zone_id uuid, p_group_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  actor_id uuid := auth.uid();
  old_zone uuid;
  old_group uuid;
  person_name text;
begin
  if actor_id is null or public.get_my_role() <> 'manager' then
    raise exception using errcode = '42501', message = 'manager_role_required';
  end if;
  select zone_id, warehouse_group_id, full_name into old_zone, old_group, person_name from public.profiles where id = p_user_id;
  if not found then raise exception using errcode = 'P0002', message = 'employee_not_found'; end if;
  if p_zone_id is not null and not exists (select 1 from public.work_zones where id = p_zone_id) then
    raise exception using errcode = '22023', message = 'zone_not_found';
  end if;
  if p_group_id is not null and not exists (select 1 from public.employee_groups where id = p_group_id) then
    raise exception using errcode = '22023', message = 'warehouse_not_found';
  end if;

  update public.profiles set zone_id = p_zone_id, warehouse_group_id = p_group_id where id = p_user_id;

  if old_group is not null and old_group is distinct from p_group_id then
    delete from public.employee_group_members where group_id = old_group and user_id = p_user_id;
  end if;
  if p_group_id is not null then
    insert into public.employee_group_members (group_id, user_id) values (p_group_id, p_user_id) on conflict do nothing;
  end if;

  if old_zone is distinct from p_zone_id or old_group is distinct from p_group_id then
    insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
    values (actor_id, public.audit_actor_name(actor_id), 'employee_location_changed', p_user_id, person_name,
      jsonb_build_object('zone_from', old_zone, 'zone_to', p_zone_id, 'warehouse_from', old_group, 'warehouse_to', p_group_id));
  end if;
end;
$function$;

revoke all on function public.set_employee_location(uuid, uuid, uuid) from public, anon;
grant execute on function public.set_employee_location(uuid, uuid, uuid) to authenticated;
