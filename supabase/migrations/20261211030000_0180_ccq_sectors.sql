-- 0180: CCQ sector of a time sheet (V2.4.390). Phase 1 of the multi-sector plan: data only, no pay rule changes.
--
-- Why: the owner wants the four conventions (institutionnel-commercial, industriel, résidentiel, génie civil et voirie)
-- available in Sparklog. The company works in institutionnel-commercial; another sector is rare, so only a manager marks
-- it, sheet by sheet (decision of 2026-12-11). profiles.sector is not touched (still 'I' = institutionnel-commercial).
--
-- What:
--   * jobs.sector: 'IC' | 'IND' | 'RES' | 'GCV', default 'IC' (every existing sheet is IC).
--   * Trigger jobs_set_sector: a sheet created by anyone but a manager is always 'IC' (a value sent by the browser is
--     ignored); on update only a manager can change the sector.
--   * The payroll engine, the CCQ rates, the benefits and the monthly CCQ report still use the institutionnel-commercial
--     rules for every sheet: the app says so next to a non-IC sector. Replayable.

alter table public.jobs add column if not exists sector text not null default 'IC';
alter table public.jobs drop constraint if exists jobs_sector_check;
alter table public.jobs add constraint jobs_sector_check check (sector in ('IC', 'IND', 'RES', 'GCV'));

create or replace function public.jobs_set_sector()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if coalesce(public.get_my_role(), '') = 'manager' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.sector := 'IC';
  else
    new.sector := old.sector;
  end if;
  return new;
end;
$$;

drop trigger if exists jobs_set_sector on public.jobs;
create trigger jobs_set_sector before insert or update of sector on public.jobs
  for each row execute function public.jobs_set_sector();

revoke all on function public.jobs_set_sector() from public, anon, authenticated;
