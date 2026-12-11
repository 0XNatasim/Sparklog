-- 0179: a foreman can no longer forge « Retournée par … » on his own new note (V2.4.382).
--
-- Why: the insert policy of foreman_reports (0134 / 0136) lets a foreman write any column of his own new note, so a request
-- made by hand could set returned_at, returned_by, returned_by_name and return_reason (0140) and show a fake « Retournée par »
-- label. No effect on sheets, hours, pay or audit; only return_foreman_note_sheet makes a real return (the update grant stays
-- body / audited_name). A note is never returned when it is created: this trigger empties the four columns on insert, like
-- foreman_reports_guard already sets the time and trims the text. Replayable.
create or replace function public.foreman_reports_clear_return_on_insert()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  new.returned_at := null;
  new.returned_by := null;
  new.returned_by_name := null;
  new.return_reason := null;
  return new;
end;
$$;

drop trigger if exists foreman_reports_clear_return_on_insert on public.foreman_reports;
create trigger foreman_reports_clear_return_on_insert before insert on public.foreman_reports
  for each row execute function public.foreman_reports_clear_return_on_insert();

revoke all on function public.foreman_reports_clear_return_on_insert() from public, anon, authenticated;
