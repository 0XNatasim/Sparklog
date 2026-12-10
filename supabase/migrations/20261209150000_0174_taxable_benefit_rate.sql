-- « Taux et barèmes »: the MÉDIC taxable benefit ($/h, 3,377 $ in the code) becomes an owner-editable dated rate, for the CCQ change
-- announced for 2026-12-27. The coded value stays the fallback (no row = nothing changes).
alter table public.payroll_rates drop constraint if exists payroll_rates_key;
alter table public.payroll_rates add constraint payroll_rates_key check (rate_key in (
  'medic_employee_per_hour', 'medic_employer_per_hour', 'medic_tax_rate',
  'ccq_prelevement_rate', 'caisse_education_per_hour',
  'pension_rate_journeyman', 'pension_rate_apprentice',
  'social_benefit_journeyman', 'social_benefit_apprentice',
  'taxable_benefit_per_hour'));

create or replace function public.payroll_rate_max(p_key text)
returns numeric language sql immutable set search_path to 'public' as $$
  select case p_key
    when 'medic_employee_per_hour' then 10
    when 'medic_employer_per_hour' then 20
    when 'medic_tax_rate' then 0.3
    when 'ccq_prelevement_rate' then 0.05
    when 'caisse_education_per_hour' then 1
    when 'pension_rate_journeyman' then 0.3
    when 'pension_rate_apprentice' then 0.3
    when 'social_benefit_journeyman' then 50
    when 'social_benefit_apprentice' then 50
    when 'taxable_benefit_per_hour' then 20
  end;
$$;
