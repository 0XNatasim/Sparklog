-- 0191: coordonnées de l'employeur imprimées sur le talon (V2.4.457).
--
-- Why: the owner wants Sparklog's talons to look exactly like the employer's previous payroll software (Dynacom
-- « chèque avec deux talons »): the deposit advice in the middle prints the employer's address and phone, and the
-- header prints the RBQ licence number. Kept in the database (Paramètres › Paie), never in the public repository.
-- Same policies as the rest of the row (manager read / write, 0083). Replayable.

alter table public.payroll_employer_settings
  add column if not exists stub_address text,
  add column if not exists stub_phone text,
  add column if not exists rbq_number text;

comment on column public.payroll_employer_settings.stub_address is
  'Employer address printed on the talon deposit advice, one line per line (newline-separated).';
comment on column public.payroll_employer_settings.stub_phone is 'Employer phone printed on the talon (« Tél.: … »).';
comment on column public.payroll_employer_settings.rbq_number is 'RBQ licence number printed in the talon header (« RBQ # »).';
