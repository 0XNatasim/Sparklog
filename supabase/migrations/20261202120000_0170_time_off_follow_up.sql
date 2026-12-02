-- 0170: private follow-up note on an absence (V2.4.359).
-- The manager writes why / what was said when marking someone absent, to keep a trail (e.g. toward written sanctions).
-- Separate table on purpose: employee_time_off is readable by the employee for their own rows ("time_off: read own"),
-- this note must never be. Managers only (aal2 through get_my_role()). Replayable.

create table if not exists public.time_off_follow_up (
  time_off_id uuid primary key references public.employee_time_off(id) on delete cascade,
  note        text not null check (char_length(btrim(note)) between 1 and 2000),
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now()
);

alter table public.time_off_follow_up enable row level security;

drop policy if exists "time_off_follow_up: managers all" on public.time_off_follow_up;
create policy "time_off_follow_up: managers all" on public.time_off_follow_up
  for all to authenticated
  using (public.get_my_role() = 'manager')
  with check (public.get_my_role() = 'manager');

revoke all on public.time_off_follow_up from public, anon, authenticated;
grant select, insert, update, delete on public.time_off_follow_up to authenticated;

create or replace function public.time_off_follow_up_stamp()
returns trigger language plpgsql as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  new.note := btrim(new.note);
  return new;
end $$;

drop trigger if exists time_off_follow_up_stamp on public.time_off_follow_up;
create trigger time_off_follow_up_stamp before insert or update on public.time_off_follow_up
  for each row execute function public.time_off_follow_up_stamp();
