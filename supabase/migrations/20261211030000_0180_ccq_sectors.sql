-- 0180: the four CCQ sectors can be chosen (V2.4.390). Phase 1 of the multi-sector plan: data only, no pay rule changes.
--
-- Why: the owner wants the four conventions (institutionnel-commercial, industriel, résidentiel, génie civil et voirie)
-- available in Sparklog; the company works in institutionnel-commercial, which stays the default. Until now
-- profiles.sector only accepted 'I' (= institutionnel-commercial, 0017 / baseline).
--
-- What:
--   * profiles.sector: codes 'IC' | 'IND' | 'RES' | 'GCV' (old 'I' becomes 'IC'), default 'IC'. Written by managers through
--     the existing profile policy; the employee stays outside the whitelist trigger (0018), as before.
--   * jobs.sector: same codes, default 'IC' (every existing sheet is IC). On insert the server copies the employee's sector
--     (a value sent by the browser is ignored); on update only a manager can change it.
--   * The payroll engine, the CCQ rates, the benefits and the monthly CCQ report still use the institutionnel-commercial
--     rules for every sheet: the app says so next to a non-IC sector. Replayable.

alter table public.profiles drop constraint if exists profiles_sector_check;
alter table public.profiles drop constraint if exists profiles_ccq_sector_code;
update public.profiles set sector = 'IC' where sector is distinct from 'IC' and sector not in ('IND', 'RES', 'GCV');
alter table public.profiles alter column sector set default 'IC';
alter table public.profiles alter column sector set not null;
alter table public.profiles add constraint profiles_ccq_sector_code check (sector in ('IC', 'IND', 'RES', 'GCV'));

alter table public.jobs add column if not exists sector text not null default 'IC';
alter table public.jobs drop constraint if exists jobs_sector_check;
alter table public.jobs add constraint jobs_sector_check check (sector in ('IC', 'IND', 'RES', 'GCV'));

create or replace function public.jobs_set_sector()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then
    new.sector := coalesce((select p.sector from public.profiles p where p.id = new.user_id), 'IC');
  elsif new.sector is distinct from old.sector and coalesce(public.get_my_role(), '') <> 'manager' then
    new.sector := old.sector;
  end if;
  return new;
end;
$$;

drop trigger if exists jobs_set_sector on public.jobs;
create trigger jobs_set_sector before insert or update of sector on public.jobs
  for each row execute function public.jobs_set_sector();

revoke all on function public.jobs_set_sector() from public, anon, authenticated;
