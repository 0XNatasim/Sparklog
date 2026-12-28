-- 0195: work schedule of a time sheet (V2.4.471, payroll engine 2.14.0): evening, night, moved schedule, out of hours.
--
-- Why: owner request of 2026-12-27: no evening or night work today, but Sparklog must be able to calculate it. The hours alone cannot
-- tell a second shift from a moved schedule or plain overtime, so a manager marks the sheet. Source: convention ICI 2025-2029, 20.06,
-- 21.01, 22.02 2) e), 22.04 4) e).
--
-- What:
--   * jobs.shift: 'JOUR' (default, every existing sheet) | 'EQ2' (2e équipe) | 'EQ3' (3e équipe) | 'DEPL' (horaire déplacé) |
--     'HORS' (hors des limites horaires, all overtime).
--   * Trigger jobs_set_shift: a sheet created by anyone but a manager is 'JOUR' (a value sent by the browser is ignored); on update only
--     a manager can change it. Same rule as jobs.sector (0180). Replayable. No pay changes until a sheet is marked.

alter table public.jobs add column if not exists shift text not null default 'JOUR';
alter table public.jobs drop constraint if exists jobs_shift_check;
alter table public.jobs add constraint jobs_shift_check check (shift in ('JOUR', 'EQ2', 'EQ3', 'DEPL', 'HORS'));

create or replace function public.jobs_set_shift()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if coalesce(public.get_my_role(), '') = 'manager' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.shift := 'JOUR';
  else
    new.shift := old.shift;
  end if;
  return new;
end;
$$;

drop trigger if exists jobs_set_shift on public.jobs;
create trigger jobs_set_shift before insert or update of shift on public.jobs
  for each row execute function public.jobs_set_shift();

revoke all on function public.jobs_set_shift() from public, anon, authenticated;
