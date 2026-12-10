-- 0176: zone et entrepôt DATÉS (V2.4.378).
--
-- Why: 0175 gave each field employee one zone and one principal entrepôt, but only the CURRENT value. When a person changes zone
-- (e.g. in January) the stats of the months before would move to the new zone. employee_location_history keeps each change with its
-- first day: a job is attributed to the zone / entrepôt in force on its job_date (the Google Sheet reads that through
-- push_approved_batch). profiles.zone_id / warehouse_group_id stay the values in force TODAY (the card, the activation gate).
-- A change dated in the future is stored now and applied by apply_due_locations() (daily). The first classification of a person covers
-- every earlier day (effective_from 2000-01-01). Managers only (get_my_role() = 'manager'). Replayable.

create table if not exists public.employee_location_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  zone_id uuid references public.work_zones(id) on delete set null,
  warehouse_group_id uuid references public.employee_groups(id) on delete set null,
  effective_from date not null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint employee_location_history_uniq unique (user_id, effective_from)
);
create index if not exists employee_location_history_user_idx on public.employee_location_history (user_id, effective_from desc);

alter table public.employee_location_history enable row level security;
drop policy if exists "employee_location_history: managers read" on public.employee_location_history;
create policy "employee_location_history: managers read" on public.employee_location_history
  for select to authenticated using (public.get_my_role() = 'manager');
revoke all on public.employee_location_history from anon, public, authenticated;
grant select on public.employee_location_history to authenticated;

-- Catch-up: whoever is already classified (0175) is classified since forever.
insert into public.employee_location_history (user_id, zone_id, warehouse_group_id, effective_from)
select p.id, p.zone_id, p.warehouse_group_id, date '2000-01-01'
from public.profiles p
where (p.zone_id is not null or p.warehouse_group_id is not null)
  and not exists (select 1 from public.employee_location_history h where h.user_id = p.id)
on conflict do nothing;

-- Internal: puts profiles.zone_id / warehouse_group_id (and the entrepôt group membership) in line with the row in force today.
create or replace function public.sync_employee_location(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  today date := (now() at time zone 'America/Toronto')::date;
  cur record;
  old_group uuid;
begin
  select h.zone_id, h.warehouse_group_id into cur
  from public.employee_location_history h
  where h.user_id = p_user_id and h.effective_from <= today
  order by h.effective_from desc limit 1;
  if not found then return; end if;
  select warehouse_group_id into old_group from public.profiles where id = p_user_id;
  update public.profiles set zone_id = cur.zone_id, warehouse_group_id = cur.warehouse_group_id where id = p_user_id;
  if old_group is not null and old_group is distinct from cur.warehouse_group_id then
    delete from public.employee_group_members where group_id = old_group and user_id = p_user_id;
  end if;
  if cur.warehouse_group_id is not null then
    insert into public.employee_group_members (group_id, user_id) values (cur.warehouse_group_id, p_user_id) on conflict do nothing;
  end if;
end;
$function$;
revoke all on function public.sync_employee_location(uuid) from public, anon, authenticated;

-- A dated change replaces the 3-argument version of 0175 (two overloads differing only by a default would make each call ambiguous).
drop function if exists public.set_employee_location(uuid, uuid, uuid);

create or replace function public.set_employee_location(p_user_id uuid, p_zone_id uuid, p_group_id uuid, p_effective_from date default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  actor_id uuid := auth.uid();
  today date := (now() at time zone 'America/Toronto')::date;
  eff date := coalesce(p_effective_from, (now() at time zone 'America/Toronto')::date);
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
  if eff > today + 366 or eff < date '2000-01-01' then
    raise exception using errcode = '22023', message = 'invalid_effective_date';
  end if;

  if not exists (select 1 from public.employee_location_history where user_id = p_user_id) then
    -- First classification of the person: it covers every earlier day. A future-dated first change keeps what is there until then.
    if eff <= today then
      eff := date '2000-01-01';
    else
      insert into public.employee_location_history (user_id, zone_id, warehouse_group_id, effective_from)
      values (p_user_id, old_zone, old_group, date '2000-01-01');
    end if;
  end if;

  -- No date given and the person only has their first classification: it is corrected in place (choosing the entrepôt, then the zone,
  -- must not leave the earlier days with one of the two missing). A given date is a real change from that day.
  if p_effective_from is null and eff = today
     and (select count(*) from public.employee_location_history where user_id = p_user_id) = 1
     and exists (select 1 from public.employee_location_history where user_id = p_user_id and effective_from = date '2000-01-01') then
    eff := date '2000-01-01';
  end if;

  insert into public.employee_location_history (user_id, zone_id, warehouse_group_id, effective_from)
  values (p_user_id, p_zone_id, p_group_id, eff)
  on conflict (user_id, effective_from) do update
    set zone_id = excluded.zone_id, warehouse_group_id = excluded.warehouse_group_id, created_by = auth.uid(), created_at = now();

  perform public.sync_employee_location(p_user_id);

  insert into public.audit_log (actor_id, actor_name, action, target_user_id, target_name, details)
  values (actor_id, public.audit_actor_name(actor_id), 'employee_location_changed', p_user_id, person_name,
    jsonb_build_object('zone_from', old_zone, 'zone_to', p_zone_id, 'warehouse_from', old_group, 'warehouse_to', p_group_id, 'effective_from', eff));
end;
$function$;
revoke all on function public.set_employee_location(uuid, uuid, uuid, date) from public, anon;
grant execute on function public.set_employee_location(uuid, uuid, uuid, date) to authenticated;

-- Daily: a change whose first day has come is applied to the card (profiles) and the group membership.
create or replace function public.apply_due_locations()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  today date := (now() at time zone 'America/Toronto')::date;
  r record;
  n integer := 0;
begin
  for r in
    select distinct h.user_id from public.employee_location_history h
    join public.profiles p on p.id = h.user_id
    where h.effective_from <= today
      and (h.zone_id is distinct from p.zone_id or h.warehouse_group_id is distinct from p.warehouse_group_id)
  loop
    perform public.sync_employee_location(r.user_id);
    n := n + 1;
  end loop;
  return n;
end;
$function$;
revoke all on function public.apply_due_locations() from public, anon, authenticated;

select cron.unschedule('apply-due-locations') where exists (select 1 from cron.job where jobname = 'apply-due-locations');
select cron.schedule('apply-due-locations', '10 5 * * *', $$select public.apply_due_locations();$$);
