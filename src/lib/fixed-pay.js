// Fixed weekly pay (Paramètres › Paie, employee_tax_profiles.fixed_weekly_hours, migration 0091):
// the employee is paid the same hours every CCQ week at their hourly rate, whatever the jobs —
// the owner's « Régulier à taux horaire 40,00 × 51,0000 » (stub D0038-0002). No CCQ benefits.
// `taxProfile` is the engine shape from taxProfileFromRow (src/lib/payroll-settings.js).
import { isNonCcqRole } from "@/lib/roles";

export function fixedWeeklyHours(taxProfile) {
  const hours = Number(taxProfile?.fixedWeeklyHours) || 0;
  return hours > 0 ? hours : 0;
}

// Sunday of the CCQ week that ends on `weekEnd` (Saturday, YYYY-MM-DD).
function weekStartOf(weekEnd) {
  const d = new Date(`${String(weekEnd).slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 6);
  return d.toISOString().slice(0, 10);
}

// Saturday of the CCQ week (Sunday → Saturday) holding `date` (YYYY-MM-DD).
export function fixedPayWeekEndOf(date) {
  const d = new Date(`${String(date).slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + (6 - d.getUTCDay()));
  return d.toISOString().slice(0, 10);
}

// True when the CCQ week (Sunday → Saturday, YYYY-MM-DD) is paid at the fixed hours: fixed pay is
// set and the week ends on or after its start date (the week holding the start date is the first).
// fixedPayEnd (migration 0187, optional): last day of the fixed pay — the week holding it is the last;
// empty = no end (every week from the start, as before).
export function isFixedPayWeek(taxProfile, weekEnd) {
  if (!fixedWeeklyHours(taxProfile) || !taxProfile?.fixedPayStart) return false;
  if (String(weekEnd) < String(taxProfile.fixedPayStart)) return false;
  if (taxProfile.fixedPayEnd && weekStartOf(weekEnd) > String(taxProfile.fixedPayEnd)) return false;
  return true;
}

// The fixed hours shown on each day of a CCQ week (`days` = 7 dates, Sunday → Saturday): the week's
// fixed hours spread evenly on Monday → Friday, nothing on the weekend. Empty map outside the period.
// Display only (snapshot, Sommaire): the pay itself is per week (computeFixedPayWeek).
export function fixedPayDayHours(taxProfile, days) {
  const out = new Map();
  if (!days?.length || !isFixedPayWeek(taxProfile, days[days.length - 1])) return out;
  const weekdays = days.filter((date) => { const d = new Date(`${date}T12:00:00Z`).getUTCDay(); return d >= 1 && d <= 5; });
  const each = fixedWeeklyHours(taxProfile) / (weekdays.length || 1);
  weekdays.forEach((date) => out.set(date, each));
  return out;
}

// Employees in the payroll run (Talons, DAS, Paie de la semaine): CCQ trades, plus anyone with
// fixed pay (the owner is a non-CCQ role but gets a weekly stub).
export function isPayrollEmployee(profile, taxProfile) {
  return !isNonCcqRole(profile?.role) || fixedWeeklyHours(taxProfile) > 0;
}
