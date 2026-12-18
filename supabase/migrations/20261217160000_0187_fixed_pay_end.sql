-- 0187: optional end date for the fixed weekly pay (Paramètres › Paie / fiche › Impôts).
--
-- Request of 2026-12-17: pay a CCQ employee a fixed number of hours, outside the CCQ layer, for a
-- bounded period (two weeks of the construction winter holiday) and go back to the pay from the
-- timesheets afterwards. Until now fixed pay (0091) had a start date only and ran every week after it.
--
--   fixed_pay_end  last day of the fixed pay: the CCQ week (Sunday → Saturday) holding it is the last
--                  week paid at fixed_weekly_hours. Null = no end (every week from fixed_pay_start, as
--                  before: existing rows do not change).
--
-- Rights and policies of employee_tax_profiles (manager tier, 0083) are unchanged.

alter table public.employee_tax_profiles
  add column if not exists fixed_pay_end date;

alter table public.employee_tax_profiles
  drop constraint if exists employee_tax_profiles_fixed_pay_end_after_start;
alter table public.employee_tax_profiles
  add constraint employee_tax_profiles_fixed_pay_end_after_start
    check (fixed_pay_end is null or (fixed_pay_start is not null and fixed_pay_end >= fixed_pay_start));

comment on column public.employee_tax_profiles.fixed_pay_end is
  'Last day of the fixed pay; the CCQ week holding it is the last paid at fixed_weekly_hours. Null = no end.';
