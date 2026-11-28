-- 0168: the contremaître role starts on a date (V2.4.346, engine 2.11.0).
--
-- Why: the pay engine read the CURRENT role of a profile for every week, so an employee made foreman on 2 November had his earlier
-- weeks (already posted or still to post) computed with the foreman rules (8 h minimum, return time = work). profiles.foreman_from
-- is the first day of the role: the CCQ weeks (Sunday → Saturday) before the one that contains it are paid like an ordinary employee.
-- Empty = a foreman since always (nothing changes for anyone until a date is entered). Like ten_hour_days (0135): managers write it
-- through the existing profile policy; the employee whitelist trigger keeps employees out of it. Replayable.
alter table public.profiles add column if not exists foreman_from date;
