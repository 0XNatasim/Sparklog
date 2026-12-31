-- 0198: the supper is also due on Saturdays and Sundays (V2.4.484, payroll engine 2.15.0).
--
-- Why: owner decision of 2026-12-31: same rule as on weekdays, 30 $ from 10 h 15 of paid work without return, once a day.
-- The convention (IC, 20.07 3) b)) also gives a meal on Saturdays, Sundays and holidays after more than 10 consecutive hours;
-- the amount on those days (17 $ or 30 $) is still to be confirmed by the payroll specialist.
--
-- What:
--   * reconcile_overtime_meal: body of 0194 without the « not a Saturday or a Sunday » test. Twin of isMealEligible
--     (supabase/functions/_shared/payroll_engine.js). Holidays on a weekday were already accepted. « 4 jours de 10 h » and
--     the residential rule do not change.
--   * payroll_rules: SUPPER v3 ends, v4 starts on 2026-12-27 (first day of the current CCQ week).
-- No claim is created or changed by this migration. Replayable. Apply BEFORE publishing the app.

create or replace function public.reconcile_overtime_meal(p_user uuid, p_date date)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  daily_work_minutes integer := 0;
  unpaid_trip_minutes integer := 0;
  meal_eligible boolean;
  last_job_id uuid;
  last_sector text;
  residential boolean;
  new_claim_id uuid;
begin
  if p_user is null or p_date is null then return; end if;

  -- Paid span of each job minus its return time (return is never overtime).
  select coalesce(sum(greatest(0, s.span - least(greatest(coalesce(s.return_time_minutes, 0), 0), s.span))), 0)
    into daily_work_minutes
    from (
      select j.return_time_minutes,
             case when j.depart is not null and j.fin is not null then
               (extract(epoch from (j.fin - j.depart)) / 60)::int
                 + case when j.fin < j.depart then 1440 else 0 end
             else 0 end as span
        from public.jobs j
       where j.user_id = p_user and j.job_date = p_date
    ) s;

  -- "First trip unpaid": the day's first job (earliest Départ, then id) loses its
  -- Départ→Arrivée trip, clamped to that job's Départ→Fin span; nothing when it has no
  -- Arrivée, and nothing either when that first job is 65 km or more from 2026-10-11 (owner
  -- decision 2026-10-30, engine 2.7.0). Twin of dayFirstTripUnpaidMinutes in
  -- supabase/functions/_shared/payroll_engine.js.
  if exists (select 1 from public.profiles p where p.id = p_user and p.first_trip_unpaid) then
    select case
             when d.depart is null or d.arrivee is null or d.fin is null then 0
             when p_date >= date '2026-10-11' and d.km >= 65 then 0
             else least(
               ((extract(epoch from (d.arrivee - d.depart))::integer / 60) + 1440) % 1440,
               ((extract(epoch from (d.fin - d.depart))::integer / 60) + 1440) % 1440
             )
           end
      into unpaid_trip_minutes
      from (
        select j.depart, j.arrivee, j.fin,
               greatest(coalesce(j.km_total, 0), coalesce(j.km_aller, 0) + coalesce(j.km_retour, 0)) as km
          from public.jobs j
         where j.user_id = p_user and j.job_date = p_date
         order by coalesce(left(j.depart::text, 5), '') collate "C", j.id::text collate "C"
         limit 1
      ) d;
  end if;
  daily_work_minutes := daily_work_minutes - coalesce(unpaid_trip_minutes, 0);

  -- The sector of the day's last sheet decides (twin of isResidentialDay, src/lib/meal-eligibility.js).
  select j.id, j.sector into last_job_id, last_sector
    from public.jobs j
   where j.user_id = p_user and j.job_date = p_date and j.depart is not null and j.fin is not null
   order by left(j.depart::text, 5) collate "C" desc, j.id::text collate "C" desc
   limit 1;
  residential := coalesce(last_sector in ('RES', 'RESL'), false);

  if residential then
    -- Convention résidentielle 18.05 3) b): any day of more than 10 h of work.
    meal_eligible := daily_work_minutes > 600;
  else
    -- Regular day + 2 h 15 of overtime = 615 minutes of paid work (8 h day); return excluded. An employee on 4 days of 10 h
    -- (profiles.ten_hour_days, engine 2.10.0, owner decision 2026-11-13) has no supper at all. Any day of the week since 0198 (owner decision 2026-12-31).
    meal_eligible := not exists (select 1 from public.profiles p
                                  where p.id = p_user and p.ten_hour_days
                                    and p.role not in ('foreman', 'subcontractor_1'))
                     and daily_work_minutes >= 615;
  end if;

  if not meal_eligible then
    delete from public.manager_notifications n
      where n.type = 'meal_claim'
        and n.job_id in (select id from public.jobs where user_id = p_user and job_date = p_date);
    delete from public.meal_claims m
      where m.user_id = p_user and m.job_date = p_date and m.reviewed_by is null;
    update public.jobs
      set meal_claim_captured = false
      where user_id = p_user and job_date = p_date and meal_claim_captured is true;
    return;
  end if;

  update public.meal_claims m
     set amount = case when residential then 17 else 30 end
   where m.user_id = p_user and m.job_date = p_date and m.reviewed_by is null
     and m.amount is distinct from (case when residential then 17 else 30 end);

  if residential then
    insert into public.meal_claims (id, user_id, job_id, job_date, amount, status, daily_work_minutes)
    values (gen_random_uuid(), p_user, last_job_id, p_date, 17, 'pending', daily_work_minutes)
    on conflict (user_id, job_date) do nothing
    returning id into new_claim_id;
    if new_claim_id is not null then
      update public.jobs set meal_claim_captured = true where id = last_job_id;
      insert into public.manager_notifications (type, employee_id, job_id, meal_claim_id, daily_minutes)
      values ('meal_claim', p_user, last_job_id, new_claim_id, daily_work_minutes);
    end if;
  end if;
end;
$$;

revoke all on function public.reconcile_overtime_meal(uuid, date) from public, anon, authenticated;

update public.payroll_rules set effective_to = date '2026-12-27'
 where rule_code = 'SUPPER' and version = 3 and effective_to is null;

insert into public.payroll_rules
  (rule_code, title, sector, trade, schedule_type, effective_from, effective_to,
   source_document, parameters, examples, exceptions, version, status, approved_by, approved_at)
select
  'SUPPER', 'Supper / meal eligibility', 'C', '220', 'standard_8h',
  date '2026-12-27', null,
  'Interim authority decision (propriétaire du produit), 2026-12-31; convention collective ICI 2025-2029, art. 20.07 3) b) and c) i.',
  '{"min_overtime_minutes":135,"min_daily_work_minutes":615,"overtime_rates_counted":["1.5x","2x"],"return_time_counts":false,"weekdays_only":false,"weekend_worked":true}'::jsonb,
  '[{"input":"any day of the week, 10 h 15 of work without return","expected":"supper eligible"},{"input":"Saturday, 10 h 14 of work without return","expected":"not eligible"}]'::jsonb,
  '[]'::jsonb, 4, 'approved', 'propriétaire du produit (interim authority)', now()
where not exists (select 1 from public.payroll_rules where rule_code = 'SUPPER' and version = 4);
