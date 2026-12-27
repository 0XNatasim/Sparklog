-- 0194: résidentiel léger / lourd and the residential supper (V2.4.463, payroll engine 2.13.0).
--
-- Why: owner decision of 2026-12-27 (step 5 of the sectors plan): code the residential rules, except the optional reserve of
-- hours (19.04). Source: convention collective du secteur résidentiel 2025-2029 (CCQ PD5147), 1.01 9) 10), 18.02, 18.05 3), 19.02.
--
-- What:
--   * jobs.sector accepts 'RESL' (résidentiel lourd). 'RES' is now the léger. No sheet is changed (none is residential).
--   * meal_claims: amount 30 $ (as before) or 17 $ (résidentiel, on receipt); work of the day above 600 minutes instead of
--     at least 615, because a residential supper is due for any day of MORE than 10 h (18.05 3) b)).
--   * reconcile_overtime_meal: a day whose LAST sheet is residential follows that rule (any day of the week, « 4 jours de 10 h »
--     included); every other day keeps the rule of 0139. The amount of a claim not reviewed yet follows the sector, and a missing
--     residential claim is created, since the manager marks the sector after the employee has sent the sheet.
--   * Trigger on a change of jobs.sector. A claim already reviewed is never touched. Replayable.

alter table public.jobs drop constraint if exists jobs_sector_check;
alter table public.jobs add constraint jobs_sector_check check (sector in ('IC', 'IND', 'RES', 'RESL', 'GCV'));

alter table public.meal_claims drop constraint if exists meal_claims_amount_check;
alter table public.meal_claims add constraint meal_claims_amount_check check (amount in (30, 17));
alter table public.meal_claims drop constraint if exists meal_claims_daily_work_minutes_check;
alter table public.meal_claims add constraint meal_claims_daily_work_minutes_check check (daily_work_minutes > 600);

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
    -- (profiles.ten_hour_days, engine 2.10.0, owner decision 2026-11-13) has no supper at all.
    meal_eligible := extract(dow from p_date) not in (0, 6)
                     and not exists (select 1 from public.profiles p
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

drop trigger if exists reconcile_overtime_meal_after_sector on public.jobs;
create trigger reconcile_overtime_meal_after_sector after update of sector on public.jobs
  for each row when (old.sector is distinct from new.sector)
  execute function public.trg_reconcile_overtime_meal();
