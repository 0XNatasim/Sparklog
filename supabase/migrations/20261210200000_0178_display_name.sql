-- 0178: nom affiché (V2.4.380).
--
-- Why: some names are long, written in capitals or hard to read. A manager can give a person a display name that only shows in the
-- manager screens; profiles.full_name (the real one) stays what pay stubs, the record of employment, the CCQ report, every download and
-- the Google Sheet use. Empty = the real name is shown. Managers write it through the existing profile policy; the employee whitelist
-- trigger keeps employees out of it (like ten_hour_days 0135). Replayable.
alter table public.profiles add column if not exists display_name text;
alter table public.profiles drop constraint if exists profiles_display_name_chk;
alter table public.profiles add constraint profiles_display_name_chk
  check (display_name is null or char_length(btrim(display_name)) between 1 and 80);
