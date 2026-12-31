// @ts-check
// Authoritative payroll classification engine — single source for browser and Edge.
//
// This module is intentionally DEPENDENCY-FREE (no dayjs) so the exact same code runs
// in the browser (as a preview) and in the Supabase Edge Function (as the authority) —
// one implementation, no client/server drift. Bump ENGINE_VERSION on any change that can
// alter a classified value; approval snapshots record the version they were computed with.
/**
 * Types (JSDoc, checked by `npm run typecheck`; nothing here runs).
 *
 * @typedef {string | number} JobId
 *
 * @typedef {{
 *   id?: JobId,
 *   job_date: string,
 *   depart?: string | null,
 *   arrivee?: string | null,
 *   fin?: string | null,
 *   km_aller?: number | string | null,
 *   km_retour?: number | string | null,
 *   km_total?: number | string | null,
 *   return_time_minutes?: number | string | null,
 *   sector?: string | null,
 *   shift?: string | null,
 * } & Record<string, any>} PayrollJob  A row of `jobs` (only the columns the engine reads are listed).
 *
 * @typedef {{
 *   role?: string | null,
 *   foreman_from?: string | null,
 *   ten_hour_days?: boolean | null,
 *   first_trip_unpaid?: boolean | null,
 *   overtime_first_hour_double?: boolean | null,
 *   return_with_benefits_to_8h?: boolean | null,
 * } & Record<string, any>} PayrollProfile  A row of `profiles` (only the columns the engine reads are listed).
 *
 * @typedef {Object} PayrollOptions
 * @property {boolean} [firstOtHourDouble]
 * @property {boolean} [returnWithBenefitsTo8h]
 * @property {string} [returnWithBenefitsFrom]
 * @property {boolean} [messierMethod]
 * @property {boolean} [firstTripUnpaid]
 * @property {Iterable<string>} [holidayDates]  YYYY-MM-DD (company_holidays).
 * @property {DayRounding | null} [rounding]
 * @property {number} [minDayMinutes]
 * @property {boolean} [noReturn]
 * @property {number} [dailyRegularMinutes]
 * @property {boolean} [ignoreShift]  The work schedule of the sheets (jobs.shift) has no effect.
 *
 * @typedef {{ totalKm: number, returnKm: number, clientKm: number }} KilometreBreakdown
 *
 * @typedef {KilometreBreakdown & {
 *   job: PayrollJob,
 *   sector: string,
 *   shift: string,
 *   shiftPremiumMinutes: number,
 *   regularWorkMinutes: number,
 *   overtime50Minutes: number,
 *   overtime100Minutes: number,
 *   overtimeWorkMinutes: number,
 *   returnRegularMinutes: number,
 *   returnNoBenefitMinutes: number,
 *   regularPaidMinutes: number,
 *   totalPaidMinutes: number,
 *   roundingMinutes: number,
 * }} PayrollEntry
 *
 * @typedef {{ date: string, worked: number, paid: number, delta: number, balanceBefore: number, balanceAfter: number }} RoundingDay
 *
 * @typedef {Readonly<{
 *   startDate: string,
 *   stepMinutes: number,
 *   days: RoundingDay[],
 *   balanceBefore: (date: string) => number,
 *   balanceAfter: (date: string) => number,
 * }>} DayRounding
 */

export const ENGINE_VERSION = "2.15.0";

/**
 * @param {string | null | undefined} depart
 * @param {string | null | undefined} fin
 * @returns {number}
 */
export function minutesBetween(depart, fin) {
  if (!depart || !fin) return 0;
  const [startHour, startMinute] = String(depart).slice(0, 5).split(":").map(Number);
  const [endHour, endMinute] = String(fin).slice(0, 5).split(":").map(Number);
  if ([startHour, startMinute, endHour, endMinute].some(Number.isNaN)) return 0;
  let minutes = endHour * 60 + endMinute - (startHour * 60 + startMinute);
  if (minutes < 0) minutes += 24 * 60;
  return Math.max(0, minutes);
}

/**
 * @param {PayrollJob} job
 * @returns {KilometreBreakdown}
 */
export function getKilometreBreakdown(job) {
  const legacyClient = Math.max(0, Number(job.km_aller) || 0);
  const returnKm = Math.max(0, Number(job.km_retour) || 0);
  const totalKm = Math.max(0, Number(job.km_total) || legacyClient + returnKm);
  return {
    totalKm,
    returnKm: Math.min(returnKm, totalKm),
    clientKm: Math.max(0, totalKm - returnKm),
  };
}

// Parse a YYYY-MM-DD work date at UTC midnight. Using UTC keeps the day-of-week stable
// regardless of the runtime's timezone (browser vs Deno).
/** @param {string | null | undefined} jobDate */
function parseWorkDate(jobDate) {
  if (!jobDate) return null;
  const d = new Date(`${String(jobDate).slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Day of week for a work date: 0 = Sunday … 6 = Saturday.
/** @param {string | null | undefined} jobDate */
function dayOfWeek(jobDate) {
  const d = parseWorkDate(jobDate);
  return d ? d.getUTCDay() : null;
}

// Payroll week runs to the Saturday that ends it (matches the CCQ weekly grouping in
// ccq-export). Used to scope the 1.5x overtime allowance to the week, not the day.
/**
 * @param {string | null | undefined} jobDate
 * @returns {string}
 */
export function payrollWeekKey(jobDate) {
  const d = parseWorkDate(jobDate);
  if (!d) return String(jobDate || "");
  d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7));
  return d.toISOString().slice(0, 10);
}

// A foreman's role starts on a date (profiles.foreman_from, engine 2.11.0): the weeks before the CCQ week (Sunday → Saturday)
// that contains it are paid like an ordinary employee. No date = a foreman since always. Returns the profile to use for a
// work date: the same object, or a copy whose role is « employee ».
/**
 * @template {PayrollProfile | null | undefined} P
 * @param {P} profile
 * @param {string} jobDate
 * @returns {P}
 */
export function profileOn(profile, jobDate) {
  if (profile?.role !== "foreman" || !profile?.foreman_from) return profile;
  return payrollWeekKey(jobDate) < payrollWeekKey(profile.foreman_from) ? { ...profile, role: "employee" } : profile;
}

// Minimum paid minutes of a foreman's weekday worked (8 h).
export const FOREMAN_DAY_MINUTES = 480;

// Regular minutes of a weekday: overtime starts after them. 8 h by default; 10 h for an employee with the
// « 4 jours de 10 h » option (profiles.ten_hour_days, engine 2.9.0). The option does not apply to subcontractors
// (simple rate up to 8 h) nor foremen (8 h minimum), whatever the stored box says.
export const DAILY_REGULAR_MINUTES = 480;
export const TEN_HOUR_DAY_MINUTES = 600;
/** @param {PayrollProfile | null | undefined} profile */
export function dailyRegularMinutesFor(profile) {
  const ownRules = profile?.role === "subcontractor_1" || profile?.role === "foreman";
  return !ownRules && profile?.ten_hour_days ? TEN_HOUR_DAY_MINUTES : DAILY_REGULAR_MINUTES;
}

// Map an employee profile row to the per-employee overtime options used by the
// calculation. Keeps every caller in sync as policies are added.
/**
 * @param {PayrollProfile | null | undefined} profile
 * @returns {PayrollOptions}
 */
export function overtimeOptionsFromProfile(profile) {
  // Subcontractors bill simple up to 8h/day and double beyond (no 1.5x tier), and their
  // return-to-warehouse time is always at the simple rate. Enforce this regardless of the
  // stored toggles so the subcontractor rule always holds.
  if (profile?.role === "subcontractor_1") {
    return { ignoreShift: true, firstOtHourDouble: true, returnWithBenefitsTo8h: false, firstTripUnpaid: Boolean(profile?.first_trip_unpaid) };
  }
  // A foreman (contremaître, engine 2.8.0): at least FOREMAN_DAY_MINUTES paid for every weekday worked; overtime
  // beyond 8 h works as for anyone (same proof); no return-time treatment and no unpaid first trip.
  if (profile?.role === "foreman") {
    return { minDayMinutes: FOREMAN_DAY_MINUTES, noReturn: true, firstOtHourDouble: Boolean(profile?.overtime_first_hour_double) };
  }
  return {
    firstOtHourDouble: Boolean(profile?.overtime_first_hour_double),
    returnWithBenefitsTo8h: Boolean(profile?.return_with_benefits_to_8h),
    firstTripUnpaid: Boolean(profile?.first_trip_unpaid),
    dailyRegularMinutes: dailyRegularMinutesFor(profile),
  };
}

// A long first trip is paid anyway (owner decision 2026-10-30, engine 2.7.0): when the FIRST job of
// the day is `km` kilometres or more, the first trip counts even for an employee with the unpaid
// first trip option. Applies to the days paid by Sparklog (from `startDate`, the first week it pays).
export const FIRST_TRIP_PAID_FROM_KM = Object.freeze({ km: 65, startDate: "2026-10-11" });

// Kilometres of a job: the total entered, or the legs when only those are known (the Edge Functions
// do not always select km_total).
/** @param {PayrollJob | null | undefined} job */
export function jobKilometres(job) {
  const total = Number(job?.km_total) || 0;
  const legs = (Number(job?.km_aller) || 0) + (Number(job?.km_retour) || 0);
  return Math.max(total, legs);
}

// Unpaid first trip: for employees flagged `firstTripUnpaid`, the time between Départ and
// Arrivée of the FIRST job of each day (chronologically) is travel to the first client and
// is not paid — unless that first job is FIRST_TRIP_PAID_FROM_KM or more (see above).
// Returns a Map job.id -> unpaid minutes (clamped to the Départ→Fin span).
/**
 * @param {PayrollJob[]} sortedJobs
 * @returns {Map<JobId | undefined, number>}
 */
function firstTripUnpaidMinutes(sortedJobs) {
  const unpaid = new Map();
  const seenDays = new Set();
  for (const job of sortedJobs) {
    if (seenDays.has(job.job_date)) continue;
    seenDays.add(job.job_date);
    if (!job.arrivee) continue;
    if (String(job.job_date) >= FIRST_TRIP_PAID_FROM_KM.startDate && jobKilometres(job) >= FIRST_TRIP_PAID_FROM_KM.km) continue;
    unpaid.set(job.id, Math.min(minutesBetween(job.depart, job.arrivee), minutesBetween(job.depart, job.fin)));
  }
  return unpaid;
}

// Unpaid first-trip minutes of ONE day's jobs (0 when the first job has no Arrivée). Same
// ordering (earliest Départ, then id) and Départ→Fin clamp as the payroll above. Used by the
// "more than 8 h needs the overtime screenshot" rule so it counts PAID time for employees
// who have the option (a day of 8 h 29 with a 30-minute unpaid trip pays 7 h 59: no overtime).
// Keep the SQL twin in validate_job_submission_contract (migration 0076) in step.
/**
 * @param {Array<Partial<PayrollJob>> | null | undefined} dayJobs
 * @returns {number}
 */
export function dayFirstTripUnpaidMinutes(dayJobs) {
  // All the jobs are of one day: they share its date (the km rule starts on a date).
  const date = (dayJobs || []).map((job) => job?.job_date).find(Boolean) || "day";
  const jobs = (dayJobs || []).map((job, index) => ({
    ...job,
    id: job.id ?? `#${index}`,
    depart: job.depart ? String(job.depart).slice(0, 5) : job.depart,
    job_date: date,
  }));
  jobs.sort((a, b) => `${a.depart || ""}${a.id}`.localeCompare(`${b.depart || ""}${b.id}`));
  return [...firstTripUnpaidMinutes(jobs).values()][0] || 0;
}

// Return minutes already logged inside a job's paid span, clamped so it can never
// exceed that span.
/**
 * @param {PayrollJob} job
 * @param {number} [span]
 */
function jobReturnMinutes(job, span = minutesBetween(job.depart, job.fin)) {
  return Math.min(Math.max(0, Number(job.return_time_minutes) || 0), span);
}

// Options (per-employee policies):
//  - firstTripUnpaid: Départ→Arrivée of the first job of each day is not paid (removed from
//    the paid span before the 8h/overtime split).
//  - firstOtHourDouble: no 1.5x tier — all overtime is 2x.
//  Return-to-warehouse time (return_time_minutes, logged inside the Départ→Fin span) is
//  never overtime and never counts toward the 8h/overtime split, which is computed on the
//  work only (Messier rule, owner decision 2026-10-13; convention ICI 23.04 2) a), 23.15):
//  - default: all return time is paid at the base rate with NO social benefits
//    (returnNoBenefitMinutes).
//  - returnWithBenefitsTo8h: return time is paid as regular time WITH benefits while the
//    WEEK's regular CCQ time (regular work + that return) stays within the week's cap — 40 h,
//    minus 8 h for each statutory holiday falling Monday–Friday (Thanksgiving week: 32 h; owner
//    decision 2026-10-17, engine 2.6.0, replaces « 8 h in the day »). The week's regular work
//    takes the cap first; the return fills what is left, in date order; the rest is paid
//    without benefits. Only for weekday returns on or after `returnWithBenefitsFrom`
//    (RETURN_WITH_BENEFITS.startDate). The column keeps its historical name (…_to_8h).
//  Day of the week (convention ICI 21.01, 21.02 b); owner decision 2026-10-13):
//  - Saturday: every worked minute is overtime (no regular hours); the week's first
//    overtime hour still goes at 1.5× if it is unused, the rest at 2×.
//  - Sunday and statutory holidays (`holidayDates`, YYYY-MM-DD from company_holidays):
//    every worked minute at 2× from the first hour; it does not use the 1.5× hour.
//  On those days return time keeps no benefits (there are no regular hours to fill).
// `messierMethod` reproduces how Messier Connexion classified hours historically: the return
// time paid without CCQ benefits ("hors CCQ") is counted as REGULAR CCQ time, up to the WEEK's
// cap — 40 h minus 8 h per weekday holiday (owner, 2026-10-17: « c'est pour la semaine, cette
// semaine avec un congé donc 32 h max »; engine 2.6.0 — 2.5.1 capped at 8 h per day). The cap is
// shared with the return that already keeps its benefits. Overtime (1.5× / 2×) is left as-is.
// Used only by the parallel "Façon Messier" views — never by the authoritative export path.
// ── Day rounding (engine 2.4.0, owner decision 2026-10-14) ─────────────────────────────────
// Each day's paid time (work + return, first unpaid trip removed) is paid to the nearest 15
// minutes, and what rounding gave or took is carried to the next day in a running counter per
// employee (never reset): paid = round15(worked − counter); counter += paid − worked.
//   Mon 8h07 → 8h00, counter −7 (the employer owes 7 min) · Tue 7h53 → 7h53 + 7 = 8h00, counter 0
//   8h08 → 8h15, counter +7 (the employer paid 7 min more).
// Up to 7 minutes rounds down, 8 and more rounds up, so the counter stays within ±7 minutes.
// The minutes added or removed go to the day's RETURN time when it has some (taken from it, then
// from the end of the work if the return is shorter); without return, to the END of the day's
// work: overtime when the day is over 8 h, regular time otherwise. Applies from CCQ week 43
// (2026-10-11, owner decision 2026-10-17, engine 2.6.1: the counter starts at 0 with the first week
// Sparklog pays, so week 42 — paid by Dynacom — cannot carry minutes into it; first set to week 41,
// then week 42): earlier days are paid to the minute.
export const DAY_ROUNDING = Object.freeze({ stepMinutes: 15, startDate: "2026-10-11" });

// "Return with benefits up to 8 h" (returnWithBenefitsTo8h) applies to days from CCQ week 42
// (2026-10-04, owner decision 2026-10-14). Earlier days keep the default: return without benefits.
export const RETURN_WITH_BENEFITS = Object.freeze({ startDate: "2026-10-04" });

// Regular CCQ time of a full week (convention ICI 20.02 1): 40 h Monday–Friday). Return time
// counts as CCQ regular only up to this cap, less 8 h per weekday holiday (engine 2.6.0).
export const WEEK_REGULAR_CAP_MINUTES = 2400;

/**
 * @param {number} minutes
 * @param {number} [stepMinutes]
 */
export function roundToStep(minutes, stepMinutes = DAY_ROUNDING.stepMinutes) {
  const half = Math.floor((stepMinutes - 1) / 2);
  return Math.floor((minutes + half) / stepMinutes) * stepMinutes;
}

// Paid minutes of each day before rounding: Départ→Fin spans (return included) minus the
// unpaid first trip for employees with that option. Map job_date → minutes.
/**
 * @param {PayrollJob[] | null | undefined} jobs
 * @param {{ firstTripUnpaid?: boolean }} [options]
 * @returns {Map<string, number>}
 */
export function dayPaidMinutes(jobs, { firstTripUnpaid = false } = {}) {
  const sorted = [...(jobs || [])].filter((job) => job?.depart && job?.fin)
    .sort((a, b) => `${a.job_date}${a.depart || ""}${a.id || ""}`.localeCompare(`${b.job_date}${b.depart || ""}${b.id || ""}`));
  const unpaidTrip = firstTripUnpaid ? firstTripUnpaidMinutes(sorted) : new Map();
  const days = new Map();
  for (const job of sorted) {
    days.set(job.job_date, (days.get(job.job_date) || 0) + minutesBetween(job.depart, job.fin) - (unpaidTrip.get(job.id) || 0));
  }
  return days;
}

// The employee's rounding counter, day by day, from the start date. `jobs` = every job that
// counts (one employee). Returns { days: [{ date, worked, paid, delta, balanceBefore,
// balanceAfter }], balanceBefore(date), balanceAfter(date) }.
/**
 * @param {PayrollJob[] | null | undefined} jobs
 * @param {{ firstTripUnpaid?: boolean, startDate?: string, stepMinutes?: number, openingBalance?: number }} [options]
 * @returns {DayRounding}
 */
export function buildDayRounding(jobs, { firstTripUnpaid = false, startDate = DAY_ROUNDING.startDate, stepMinutes = DAY_ROUNDING.stepMinutes, openingBalance = 0 } = {}) {
  const worked = dayPaidMinutes((jobs || []).filter((job) => String(job?.job_date || "") >= startDate), { firstTripUnpaid });
  /** @type {RoundingDay[]} */
  const days = [];
  let balance = openingBalance;
  for (const [date, minutes] of [...worked.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (minutes <= 0) continue;
    const paid = Math.max(0, roundToStep(minutes - balance, stepMinutes));
    const delta = paid - minutes;
    days.push({ date, worked: minutes, paid, delta, balanceBefore: balance, balanceAfter: balance + delta });
    balance += delta;
  }
  /** @param {string} date */
  const lastBefore = (date) => {
    let found = null;
    for (const day of days) {
      if (day.date < date) found = day; else break;
    }
    return found;
  };
  return Object.freeze({
    startDate,
    stepMinutes,
    days,
    balanceBefore: (/** @type {string} */ date) => lastBefore(date)?.balanceAfter ?? openingBalance,
    balanceAfter: (/** @type {string} */ date) => days.find((day) => day.date === date)?.balanceAfter ?? lastBefore(date)?.balanceAfter ?? openingBalance,
  });
}

// Rounding minutes per job for the days in `sortedJobs`: the day's delta goes to its return time
// first (latest job first), then to the end of its work. Returns { work, ret }: Maps job.id → +/−.
/**
 * @param {PayrollJob[]} sortedJobs
 * @param {(job: PayrollJob) => number} paidSpan
 * @param {DayRounding | null | undefined} rounding
 */
function roundingAdjustments(sortedJobs, paidSpan, rounding) {
  const adjust = { work: new Map(), ret: new Map() };
  if (!rounding) return adjust;
  /** @type {(map: Map<JobId | undefined, number>, id: JobId | undefined, minutes: number) => unknown} */
  const add = (map, id, minutes) => map.set(id, (map.get(id) || 0) + minutes);
  const byDay = new Map();
  for (const job of sortedJobs) {
    if (String(job.job_date) < rounding.startDate || !job.depart || !job.fin) continue;
    if (!byDay.has(job.job_date)) byDay.set(job.job_date, []);
    byDay.get(job.job_date).push(job);
  }
  for (const [date, dayJobs] of byDay) {
    const worked = dayJobs.reduce((/** @type {number} */ sum, /** @type {PayrollJob} */ job) => sum + paidSpan(job), 0);
    if (worked <= 0) continue;
    const paid = Math.max(0, roundToStep(worked - rounding.balanceBefore(date), rounding.stepMinutes));
    let delta = paid - worked;
    const latestFirst = [...dayJobs].reverse();
    const withReturn = latestFirst.find((job) => jobReturnMinutes(job, paidSpan(job)) > 0);
    if (delta > 0) {
      add(withReturn ? adjust.ret : adjust.work, (withReturn || latestFirst[0]).id, delta);
      continue;
    }
    for (const job of latestFirst) { // removing: the return time first…
      if (delta >= 0) break;
      const take = Math.min(jobReturnMinutes(job, paidSpan(job)), -delta);
      if (take > 0) add(adjust.ret, job.id, -take);
      delta += take;
    }
    for (const job of latestFirst) { // …then the end of the work
      if (delta >= 0) break;
      const span = paidSpan(job);
      const take = Math.min(Math.max(0, span - jobReturnMinutes(job, span)), -delta);
      if (take > 0) add(adjust.work, job.id, -take);
      delta += take;
    }
  }
  return adjust;
}

// Overtime rate of each CCQ sector for the electrician (conventions 2025-2029; spec docs/rules/ccq-electricien-4-secteurs.md,
// PR #520). jobs.sector (migrations 0180, 0194) picks the rule of each sheet; empty / unknown = IC. The day / week counters are
// CUMULATIVE across sectors (GCV def. 1.01 17.1; IC / IND not written: to confirm with the CCQ). The daily limit and the rate
// of an overtime hour are the ones of the sector where it is worked.
//   IC  (21.02)    : 1st overtime hour of the week at 1.5×, then 2× ; Saturday all overtime ; Sunday / holiday 2× from the 1st hour.
//   IND (21.02)    : same as IC (Saturday to confirm).
//   RES (18.02 2, 19.02 2a)  : résidentiel léger, normal day up to 10 h, every overtime hour at 1.5× (Saturday, Sunday, holiday too).
//   RESL (18.02 1, 19.02 1)  : résidentiel lourd, 8 h day for the electrician (not in the 10 h list of 18.02 1d), overtime at 2×.
//   A week with a RES or RESL sheet is also limited to 40 h of regular work (18.02): five 10 h days would pass it.
//   The reserve of hours (19.04, optional for the employer) is not coded (owner decision 2026-12-27).
//   GCV (22.02 1)  : every overtime hour at 2×.
/** @type {Readonly<Record<string, Readonly<{ allOvertimeAt: number | null, dailyRegularMinutes?: number, weekCap?: boolean }>>>} */
export const SECTOR_OVERTIME = Object.freeze({
  IC: Object.freeze({ allOvertimeAt: null }),
  IND: Object.freeze({ allOvertimeAt: null }),
  RES: Object.freeze({ allOvertimeAt: 1.5, dailyRegularMinutes: 600, weekCap: true }),
  RESL: Object.freeze({ allOvertimeAt: 2, weekCap: true }),
  GCV: Object.freeze({ allOvertimeAt: 2 }),
});
/**
 * @param {PayrollJob | null | undefined} job
 * @returns {string}
 */
export function jobSector(job) {
  const code = String(job?.sector || "").toUpperCase();
  return SECTOR_OVERTIME[code] ? code : "IC";
}

// The two residential sectors: résidentiel léger (RES) and lourd (RESL).
/**
 * @param {string | null | undefined} sector
 * @returns {boolean}
 */
export function isResidentialSector(sector) {
  return sector === "RES" || sector === "RESL";
}

// ── Evening / night work (engine 2.14.0, owner request 2026-12-27) ─────────────────────────────────
// jobs.shift (migration 0195), marked by a manager; empty / unknown = JOUR. The hours alone cannot tell these cases apart (the
// same 16:00–24:00 is overtime, a second shift or a moved schedule), so nothing is ever deduced from Départ / Fin.
// Convention ICI 2025-2029 (same structure in the three other sectors):
//   JOUR : day schedule, every rule as before.
//   EQ2  : second shift (20.06 2), 3); regular hours, premium of 22.02 on every hour worked.
//   EQ3  : third shift (20.06 3) a): 0:01–8:00 Tuesday to Saturday, so its Saturday morning is regular time.
//   DEPL : moved schedule (22.04): regular hours, premium of 22.04 on every hour worked.
//   HORS : work outside the time limits with no shift nor moved schedule (21.01 1): the whole sheet is overtime, no premium.
// The premium is never majorée (22.01) and return time earns none. Its rate is in src/payroll/earnings.js (SHIFT_PREMIUM_RATES).
export const DEFAULT_SHIFT = "JOUR";
export const SHIFT_CODES = Object.freeze(["JOUR", "EQ2", "EQ3", "DEPL", "HORS"]);
export const DAILY_REST_MINUTES = 480; // 20.07 2) a): 8 consecutive hours of rest in any 24 h
const THIRD_SHIFT_STARTS_BEFORE = 480; // 20.06 3) a): the third shift is over at 8:00
/**
 * @param {PayrollJob | null | undefined} job
 * @returns {string}
 */
export function jobShift(job) {
  const code = String(job?.shift || "").toUpperCase();
  return SHIFT_CODES.includes(code) ? code : DEFAULT_SHIFT;
}

/** @param {string} shift */
const hasShiftPremium = (shift) => shift !== DEFAULT_SHIFT && shift !== "HORS";

// Minutes since 1970 of a time of a work date (civil time: a night of clock change counts clock time, like the rest of the engine).
/** @param {string} jobDate @param {string | null | undefined} time */
function civilMinutes(jobDate, time) {
  const [h, m] = String(time || "0:0").slice(0, 5).split(":").map(Number);
  return (parseWorkDate(jobDate)?.getTime() || 0) / 60000 + (h || 0) * 60 + (m || 0);
}
/** @param {number} minutes */
const civilDate = (minutes) => new Date(minutes * 60000).toISOString().slice(0, 10);

/**
 * The work of each sheet cut into pieces of one kind ("regular" | "overtime" | "double"), and the day whose regular hours it uses.
 * A sheet with the day schedule is one piece of its date's kind, exactly as before 2.14.0, except the rest rule below.
 * For a marked sheet:
 *  - the pieces are cut at midnight: the hours of a Sunday or holiday are double, whatever the date of the sheet;
 *  - a Saturday is regular when it completes a shift begun on a Friday (20.06 2) a), 22.04 2)) or for a third shift begun before 8:00;
 *  - marked sheets with less than 8 h between them are one work period: they share the day of the first one.
 * Rest (20.07 2) b): after overtime, the overtime rate goes on until 8 h of rest in a row. Applied only when one of the sheets of
 * the 24 h before is marked: the pay of day schedules does not change.
 * @param {PayrollJob[]} sorted
 * @param {(jobDate: string) => string} dayKind
 * @param {(job: PayrollJob) => { offset: number, work: number }} workOf
 * @param {(job: PayrollJob) => number} dayLimit
 * @returns {Map<JobId | undefined, { period: string, pieces: Array<{ kind: string, minutes: number }>, returnEligible: boolean }>}
 */
function shiftPlan(sorted, dayKind, workOf, dayLimit) {
  /** @type {Map<JobId | undefined, { period: string, pieces: Array<{ kind: string, minutes: number }>, returnEligible: boolean }>} */
  const plan = new Map();
  /** @type {(date: string) => string} */
  const kindOf = (date) => { const kind = dayKind(date); return kind === "saturday" ? "overtime" : kind; };
  /** @type {Array<{ start: number, end: number, marked: boolean, period: string, premium: boolean, overtime: boolean }>} */
  const done = [];
  const periodWork = new Map();
  for (const job of sorted) {
    const date = job.job_date;
    const shift = jobShift(job);
    const marked = shift !== DEFAULT_SHIFT;
    const { offset, work } = workOf(job);
    if (!job.depart || !job.fin) {
      plan.set(job.id, { period: date, pieces: [{ kind: kindOf(date), minutes: work }], returnEligible: kindOf(date) === "regular" });
      continue;
    }
    const start = civilMinutes(date, job.depart);
    const end = start + minutesBetween(job.depart, job.fin);
    const prev = done[done.length - 1];
    const premium = hasShiftPremium(shift);
    const period = prev && premium && prev.premium && start - prev.end < DAILY_REST_MINUTES ? prev.period : date;

    // Overtime still running: the last sheet ended in overtime and the 24 h before this one hold no 8 h of rest.
    let mustRest = false;
    if (prev?.overtime && start - prev.end < DAILY_REST_MINUTES) {
      let from = start, rested = false, anyMarked = marked;
      for (let i = done.length - 1; i >= 0 && done[i].end > start - 1440; i -= 1) {
        anyMarked = anyMarked || done[i].marked;
        rested = rested || from - done[i].end >= DAILY_REST_MINUTES;
        from = Math.min(from, done[i].start);
      }
      rested = rested || from - (start - 1440) >= DAILY_REST_MINUTES;
      mustRest = anyMarked && !rested;
    }

    /** @type {(day: string) => string} */
    const pieceKind = (day) => {
      const kind = dayKind(day);
      if (kind === "double") return "double";
      if (mustRest || shift === "HORS") return "overtime";
      if (kind !== "saturday") return "regular";
      const completesFriday = day !== period && dayKind(period) === "regular";
      const thirdShift = shift === "EQ3" && day === date && start - civilMinutes(date, "00:00") < THIRD_SHIFT_STARTS_BEFORE;
      return completesFriday || thirdShift ? "regular" : "overtime";
    };
    const pieces = [];
    if (!marked) {
      pieces.push({ kind: mustRest && kindOf(date) === "regular" ? "overtime" : kindOf(date), minutes: work });
    } else {
      let at = start + offset;
      const stop = at + work;
      while (at < stop) {
        const day = civilDate(at);
        const next = Math.min(stop, civilMinutes(day, "00:00") + 1440);
        pieces.push({ kind: pieceKind(day), minutes: next - at });
        at = next;
      }
      if (!pieces.length) pieces.push({ kind: pieceKind(civilDate(at)), minutes: 0 });
    }
    plan.set(job.id, { period, pieces, returnEligible: marked ? pieces[pieces.length - 1].kind === "regular" : kindOf(date) === "regular" });
    const total = (periodWork.get(period) || 0) + (shift === "HORS" ? 0 : work);
    periodWork.set(period, total);
    done.push({ start, end, marked, period, premium, overtime: pieces[pieces.length - 1].kind !== "regular" || total > dayLimit(job) });
  }
  return plan;
}

/**
 * @param {PayrollJob[]} jobs
 * @param {PayrollOptions} [options]
 * @returns {Map<JobId | undefined, PayrollEntry>}
 */
export function calculatePayrollEntries(jobs, { firstOtHourDouble = false, returnWithBenefitsTo8h = false, returnWithBenefitsFrom = RETURN_WITH_BENEFITS.startDate, messierMethod = false, firstTripUnpaid = false, holidayDates = [], rounding = null, minDayMinutes = 0, noReturn = false, dailyRegularMinutes = DAILY_REGULAR_MINUTES, ignoreShift = false } = {}) {
  if (ignoreShift) jobs = jobs.map((job) => (jobShift(job) === DEFAULT_SHIFT ? job : { ...job, shift: DEFAULT_SHIFT }));
  if (noReturn) {
    jobs = jobs.map((job) => ({ ...job, return_time_minutes: 0 }));
    firstTripUnpaid = false;
    returnWithBenefitsTo8h = false;
  }
  const holidays = new Set([...(holidayDates || [])].map((d) => String(d).slice(0, 10)));
  // "regular" Monday–Friday; "saturday" all overtime; "double" Sunday / holiday at 2×.
  /** @param {string} jobDate */
  const dayKind = (jobDate) => {
    const day = dayOfWeek(jobDate);
    if (day === 0 || holidays.has(String(jobDate).slice(0, 10))) return "double";
    return day === 6 ? "saturday" : "regular";
  };
  const sorted = [...jobs].sort((a, b) => `${a.job_date}${a.depart || ""}${a.id || ""}`.localeCompare(`${b.job_date}${b.depart || ""}${b.id || ""}`));
  // Pre-pass: the day's WORK minutes (paid span minus return). With returnWithBenefitsTo8h,
  // the return time that fits under the week's cap once all of the week's regular work is
  // counted keeps its benefits; work always takes the cap first, whatever the job order.
  const unpaidTrip = firstTripUnpaid ? firstTripUnpaidMinutes(sorted) : new Map();
  /** @param {PayrollJob} job */
  const paidSpan = (job) => minutesBetween(job.depart, job.fin) - (unpaidTrip.get(job.id) || 0);
  // `rounding` (buildDayRounding result): each day paid to the nearest 15 minutes, see above.
  const roundingAdjust = roundingAdjustments(sorted, paidSpan, rounding);
  const dayWorkTotal = new Map();
  for (const job of sorted) {
    const span = paidSpan(job);
    dayWorkTotal.set(job.job_date, (dayWorkTotal.get(job.job_date) || 0) + span - jobReturnMinutes(job, span) + (roundingAdjust.work.get(job.id) || 0));
  }
  // Room left under the WEEK's regular cap once all of its regular work is counted: 40 h minus
  // 8 h per Monday–Friday holiday, minus the week's regular work (≤ 8 h per weekday). The return
  // with benefits fills it first, then (Façon Messier) the return without benefits.
  // Regular minutes a sheet can still take in its day: the daily limit of its sector minus the day's work so far.
  /** @param {PayrollJob} job @param {number} priorDayWork */
  const dayRoom = (job, priorDayWork) => Math.max(0, dayLimit(job) - priorDayWork);
  /** @param {PayrollJob} job */
  const dayLimit = (job) => Math.max(dailyRegularMinutes, SECTOR_OVERTIME[jobSector(job)].dailyRegularMinutes || 0);
  // Pieces of each sheet (regular / overtime / double) and the day whose regular hours it uses: see shiftPlan.
  const plan = shiftPlan(sorted, dayKind, (job) => {
    const span = paidSpan(job);
    return { offset: unpaidTrip.get(job.id) || 0, work: span - jobReturnMinutes(job, span) + (roundingAdjust.work.get(job.id) || 0) };
  }, dayLimit);
  /** @param {PayrollJob} job */
  const planOf = (job) => /** @type {NonNullable<ReturnType<typeof plan.get>>} */ (plan.get(job.id));
  // Weeks limited to 40 h of regular work: a residential sheet, or a sheet with another schedule than the day one (20.02 1)).
  const cappedWeeks = new Set(sorted.filter((job) => SECTOR_OVERTIME[jobSector(job)].weekCap || jobShift(job) !== DEFAULT_SHIFT).map((job) => payrollWeekKey(job.job_date)));
  const weekRegularWork = new Map(); // week key -> regular work minutes of the week
  for (const [date, work] of dayWorkTotal) {
    if (dayKind(date) !== "regular") continue;
    const wk = payrollWeekKey(date);
    if (cappedWeeks.has(wk)) continue;
    weekRegularWork.set(wk, (weekRegularWork.get(wk) || 0) + Math.min(dailyRegularMinutes, Math.max(0, work)));
  }
  // Such a week: sheet by sheet (the daily limit depends on the sector), at most 40 h.
  const cappedDayWork = new Map();
  for (const job of sorted) {
    const wk = payrollWeekKey(job.job_date);
    if (!cappedWeeks.has(wk)) continue;
    const { period, pieces } = planOf(job);
    for (const { kind, minutes } of pieces) {
      const prior = cappedDayWork.get(period) || 0;
      if (kind === "regular") weekRegularWork.set(wk, Math.min(WEEK_REGULAR_CAP_MINUTES, (weekRegularWork.get(wk) || 0) + Math.max(0, Math.min(minutes, dayRoom(job, prior)))));
      if (jobShift(job) !== "HORS") cappedDayWork.set(period, prior + minutes);
    }
  }
  /** @param {string} wk */
  const weekCapMinutes = (wk) => {
    let holidaysInWeek = 0;
    const end = parseWorkDate(wk);
    for (let back = 1; back <= 5 && end; back += 1) {
      const d = new Date(end.getTime());
      d.setUTCDate(d.getUTCDate() - back);
      if (holidays.has(d.toISOString().slice(0, 10))) holidaysInWeek += 1;
    }
    return Math.max(0, WEEK_REGULAR_CAP_MINUTES - 480 * holidaysInWeek);
  };
  const weekRoom = new Map(); // week key -> regular minutes still free for return time
  for (const wk of weekRegularWork.keys()) weekRoom.set(wk, Math.max(0, weekCapMinutes(wk) - weekRegularWork.get(wk)));

  // Regular hours are capped per DAY (8h); the first hour of overtime is allowed once
  // per WEEK at 1.5x, everything beyond that is 2x. Jobs are processed chronologically
  // so the earliest overtime of the week consumes the 1.5x allowance first. When the
  // employee's policy is "first hour at double time", the 1.5x allowance is 0.
  const dayWorkMinutes = new Map();      // work day -> WORK minutes so far that day (return carved out)
  const weekOvertimeMinutes = new Map(); // week key -> overtime minutes so far that week
  const weekWorkRegular = new Map();     // week key -> regular WORK minutes so far (weeks limited to 40 h)
  const entries = new Map();

  for (const job of sorted) {
    const wk = payrollWeekKey(job.job_date);
    const workRounding = roundingAdjust.work.get(job.id) || 0;
    const returnRounding = roundingAdjust.ret.get(job.id) || 0;
    const roundingMinutes = workRounding + returnRounding;
    const spanMinutes = paidSpan(job);
    const declaredReturn = jobReturnMinutes(job, spanMinutes);
    const workMinutes = spanMinutes - declaredReturn + workRounding;
    const returnMinutes = declaredReturn + returnRounding;
    const { period, pieces, returnEligible } = planOf(job);
    const shift = jobShift(job);
    const benefitRoom = returnWithBenefitsTo8h && returnEligible && String(job.job_date) >= String(returnWithBenefitsFrom || "")
      ? (weekRoom.get(wk) || 0) : 0;
    const returnWithBenefitMinutes = Math.min(returnMinutes, benefitRoom);
    if (returnWithBenefitMinutes) weekRoom.set(wk, (weekRoom.get(wk) || 0) - returnWithBenefitMinutes);
    let returnNoBenefitMinutes = returnMinutes - returnWithBenefitMinutes;

    const sector = jobSector(job);
    const allOvertimeAt = SECTOR_OVERTIME[sector].allOvertimeAt;
    let workRegularMinutes = 0, overtime50Minutes = 0, overtime100Minutes = 0;
    for (const { kind, minutes } of pieces) {
      const priorDayWork = dayWorkMinutes.get(period) || 0;
      const priorWeekRegular = weekWorkRegular.get(wk) || 0;
      const priorWeekOvertime = weekOvertimeMinutes.get(wk) || 0;
      let regularRoom = kind === "regular" ? dayRoom(job, priorDayWork) : 0;
      if (cappedWeeks.has(wk)) regularRoom = Math.min(regularRoom, Math.max(0, WEEK_REGULAR_CAP_MINUTES - priorWeekRegular));
      const regular = Math.min(minutes, regularRoom);
      const overtime = minutes - regular;
      const overtime50Room = allOvertimeAt === 1.5 ? overtime
        : allOvertimeAt === 2 || firstOtHourDouble || kind === "double" ? 0 : Math.max(0, 60 - priorWeekOvertime);
      const overtime50 = Math.min(overtime, overtime50Room);
      workRegularMinutes += regular;
      overtime50Minutes += overtime50;
      overtime100Minutes += overtime - overtime50;
      weekWorkRegular.set(wk, priorWeekRegular + regular);
      // Work outside the time limits is overtime already: it does not use the regular hours of the day.
      if (shift !== "HORS") dayWorkMinutes.set(period, priorDayWork + minutes);
      // Sunday/holiday double time does not use the week's 1.5× hour.
      weekOvertimeMinutes.set(wk, priorWeekOvertime + (kind === "double" ? 0 : overtime));
    }
    const overtimeWorkMinutes = overtime50Minutes + overtime100Minutes;
    // Return time with benefits is paid as regular time; the pre-pass keeps it within the week's cap.
    let regularWorkMinutes = workRegularMinutes + returnWithBenefitMinutes;
    // Façon Messier: the return time with no CCQ benefits becomes regular CCQ time, up to the
    // week's cap (regular work first, then the return that already keeps its benefits). What does
    // not fit stays non-CCQ. Overtime (1.5× / double) is not touched.
    if (messierMethod && returnEligible) {
      const room = weekRoom.get(wk) || 0;
      const converted = Math.min(returnNoBenefitMinutes, room);
      weekRoom.set(wk, room - converted);
      returnNoBenefitMinutes -= converted;
      regularWorkMinutes += converted;
    }
    // Legacy field: return travel was never paid as separate minutes on top of the span.
    // It is kept at 0; the split above re-categorises minutes that are already in the
    // span, so no minute is added or lost.
    const returnRegularMinutes = 0;
    const kilometres = getKilometreBreakdown(job);

    entries.set(job.id, {
      job,
      sector,
      shift,
      shiftPremiumMinutes: hasShiftPremium(shift) ? workMinutes : 0,
      regularWorkMinutes,
      overtime50Minutes,
      overtime100Minutes,
      overtimeWorkMinutes,
      returnRegularMinutes,
      returnNoBenefitMinutes,
      regularPaidMinutes: regularWorkMinutes + returnRegularMinutes,
      totalPaidMinutes: spanMinutes + returnRegularMinutes + roundingMinutes,
      roundingMinutes,
      ...kilometres,
    });
  }
  // Minimum day (foreman): a weekday worked is paid at least `minDayMinutes` as regular time; the shortfall goes
  // to the day's first job. Saturday, Sunday and holidays keep their overtime rules (no top-up).
  if (minDayMinutes > 0) {
    const paidByDay = new Map();
    const firstOfDay = new Map();
    for (const job of sorted) {
      const entry = entries.get(job.id);
      paidByDay.set(job.job_date, (paidByDay.get(job.job_date) || 0) + entry.totalPaidMinutes);
      if (!firstOfDay.has(job.job_date)) firstOfDay.set(job.job_date, entry);
    }
    for (const [date, paid] of paidByDay) {
      if (dayKind(date) !== "regular" || paid >= minDayMinutes) continue;
      const entry = firstOfDay.get(date);
      const extra = minDayMinutes - paid;
      entry.regularWorkMinutes += extra;
      entry.regularPaidMinutes += extra;
      entry.totalPaidMinutes += extra;
    }
  }
  return entries;
}

// calculatePayrollEntries for ONE employee's jobs with the options of their profile (overtimeOptionsFromProfile) — and, for a
// foreman with a start date, the employee options for the weeks before it, so a week keeps the rules it was worked under.
// `extra` (holidayDates, rounding, messierMethod…) is added to both; it wins over the profile options.
/**
 * @param {PayrollJob[] | null | undefined} jobs
 * @param {PayrollProfile | null | undefined} profile
 * @param {PayrollOptions} [extra]
 * @returns {Map<JobId | undefined, PayrollEntry>}
 */
export function calculatePayrollEntriesFor(jobs, profile, extra = {}) {
  const list = Array.isArray(jobs) ? jobs.filter(Boolean) : [];
  /** @type {PayrollJob[]} */
  const before = [];
  /** @type {PayrollJob[]} */
  const after = [];
  for (const job of list) (profileOn(profile, job.job_date)?.role === profile?.role ? after : before).push(job);
  if (!before.length) return calculatePayrollEntries(after, { ...overtimeOptionsFromProfile(profile), ...extra });
  const entries = calculatePayrollEntries(before, { ...overtimeOptionsFromProfile({ ...profile, role: "employee" }), ...extra });
  if (after.length) for (const [id, entry] of calculatePayrollEntries(after, { ...overtimeOptionsFromProfile(profile), ...extra })) entries.set(id, entry);
  return entries;
}

/**
 * @param {PayrollJob[]} jobs
 * @param {PayrollOptions} [options]
 */
export function calculateDailyTotals(jobs, options) {
  return dailyTotalsFromEntries(calculatePayrollEntries(jobs, options));
}

// Day totals (Map date → totals) of already computed entries.
/** @param {Map<JobId | undefined, PayrollEntry>} entries */
export function dailyTotalsFromEntries(entries) {
  const days = new Map();
  for (const entry of entries.values()) {
    const date = entry.job.job_date;
    const day = days.get(date) || {
      jobDate: date,
      regularWorkMinutes: 0,
      overtime50Minutes: 0,
      overtime100Minutes: 0,
      overtimeWorkMinutes: 0,
      returnRegularMinutes: 0,
      returnNoBenefitMinutes: 0,
      totalPaidMinutes: 0,
      roundingMinutes: 0,
      clientKm: 0,
      returnKm: 0,
      totalKm: 0,
      jobCount: 0,
    };
    for (const key of /** @type {const} */ (["regularWorkMinutes", "overtime50Minutes", "overtime100Minutes", "overtimeWorkMinutes", "returnRegularMinutes", "returnNoBenefitMinutes", "totalPaidMinutes", "roundingMinutes", "clientKm", "returnKm", "totalKm"])) {
      day[key] += entry[key];
    }
    day.jobCount += 1;
    days.set(date, day);
  }
  return days;
}

// Supper (30 $), owner decision 2026-10-13 (revised the same day): due once
// the day has 2 h 15 of overtime (at 1.5× or 2×, both count), i.e. at least 10 h 15 of paid
// WORK. Return-to-warehouse time never counts (it is never overtime). `dailyWorkMinutes` is
// the day's paid work WITHOUT return (see dayWorkMinutesWithoutReturn); the database twin is
// reconcile_overtime_meal (migration 0198). Saturdays and Sundays follow the same rule (owner decision 2026-12-31, engine 2.15.0).
export const MEAL_OVERTIME_MINUTES = 135;
export const MEAL_AFTER_DAILY_WORK_MINUTES = 480 + MEAL_OVERTIME_MINUTES;
// « 4 jours de 10 h » (regular day above 8 h, engine 2.10.0, owner decision 2026-11-13): no supper at all.
// Residential (18.05 3) b)): 17 $ on receipt for any day of more than 10 h of work, léger or lourd, weekend included.
export const MEAL_AMOUNT = 30;
export const RESIDENTIAL_MEAL_AMOUNT = 17;
export const RESIDENTIAL_MEAL_OVER_MINUTES = 600;
/** @param {{ jobDate: string | null | undefined, dailyWorkMinutes: number | string | null | undefined, dailyRegularMinutes?: number, residential?: boolean }} input */
export function isMealEligible({ jobDate, dailyWorkMinutes, dailyRegularMinutes = DAILY_REGULAR_MINUTES, residential = false }) {
  const weekday = dayOfWeek(jobDate);
  if (residential) return weekday !== null && (Number(dailyWorkMinutes) || 0) > RESIDENTIAL_MEAL_OVER_MINUTES;
  if (dailyRegularMinutes > DAILY_REGULAR_MINUTES) return false;
  return weekday !== null && (Number(dailyWorkMinutes) || 0) >= dailyRegularMinutes + MEAL_OVERTIME_MINUTES;
}

// The day's paid work without return time: each job's Départ→Fin span minus its return
// minutes, minus the unpaid first trip for an employee with that option.
/**
 * @param {PayrollJob[] | null | undefined} dayJobs
 * @param {{ firstTripUnpaid?: boolean }} [options]
 */
export function dayWorkMinutesWithoutReturn(dayJobs, { firstTripUnpaid = false } = {}) {
  const jobs = dayJobs || [];
  const work = jobs.reduce((total, job) => {
    const span = minutesBetween(job.depart, job.fin);
    return total + span - jobReturnMinutes(job, span);
  }, 0);
  return Math.max(0, work - (firstTripUnpaid ? dayFirstTripUnpaidMinutes(jobs) : 0));
}

/** @param {number} minutes */
export function roundHours(minutes) {
  return Math.round((minutes / 60) * 100) / 100;
}

// Indemnité de congés (CCQ): 13% of weekly wages earned — 6% annual vacation,
// 5.5% paid statutory holidays, 1.5% sick leave. The rate is the same for every level;
// the dollar amount differs only because wages differ. Base is the gross salary earned
// in the week. Source: CCQ chèque-vacances page; see docs/rules/compensation-rules.md.
export const CONGES_INDEMNITY_RATES = { vacation: 0.06, statutoryHolidays: 0.055, sick: 0.015 };

// Map a conges_indemnity_rate DB row to the rates shape, falling back to the code
// constant for any missing field. Lets the estimate views read the DB value while
// staying safe if the row is absent. (The authoritative export path does not use
// this — it keeps the versioned constant.)
/** @param {{ vacation?: number | string | null, statutory_holidays?: number | string | null, sick?: number | string | null } | null | undefined} row */
export function congesRatesFromRow(row) {
  if (!row) return CONGES_INDEMNITY_RATES;
  /** @type {(v: number | string | null | undefined, d: number) => number} */
  const num = (v, d) => (v == null || Number.isNaN(Number(v)) ? d : Number(v));
  return {
    vacation: num(row.vacation, CONGES_INDEMNITY_RATES.vacation),
    statutoryHolidays: num(row.statutory_holidays, CONGES_INDEMNITY_RATES.statutoryHolidays),
    sick: num(row.sick, CONGES_INDEMNITY_RATES.sick),
  };
}

/**
 * @param {number | string | null | undefined} weeklyWageDollars
 * @param {{ vacation?: number, statutoryHolidays?: number, sick?: number } | null} [rates]
 */
export function calculateCongesIndemnity(weeklyWageDollars, rates = CONGES_INDEMNITY_RATES) {
  const wages = Math.max(0, Number(weeklyWageDollars) || 0);
  const r = rates || CONGES_INDEMNITY_RATES;
  const vacation = wages * (r.vacation ?? 0);
  const statutoryHolidays = wages * (r.statutoryHolidays ?? 0);
  const sick = wages * (r.sick ?? 0);
  return { vacation, statutoryHolidays, sick, total: vacation + statutoryHolidays + sick };
}

// Authoritative entry point. Given a set of jobs (normally one employee), returns a
// versioned, self-describing classification: a per-job trace, per-week totals, and
// warnings for inputs that need review. Every worked minute is accounted for exactly
// once (regular + ot50 + ot100). This is the contract the Edge Function returns and the
// approval snapshot records.
/**
 * @param {PayrollJob[] | null | undefined} jobs
 * @param {PayrollOptions & { profile?: PayrollProfile | null }} [options]
 */
export function computeWeek(jobs, options) {
  const list = Array.isArray(jobs) ? jobs.filter(Boolean) : [];
  const entriesMap = options?.profile ? calculatePayrollEntriesFor(list, options.profile, options) : calculatePayrollEntries(list, options);
  const perJob = [];
  const warnings = [];
  const weeks = new Map();

  for (const job of list) {
    const e = entriesMap.get(job.id);
    if (!e) continue;
    if (!job.depart || !job.fin) {
      warnings.push({ code: "missing_time", jobId: job.id, jobDate: job.job_date });
    } else if (minutesBetween(job.depart, job.fin) === 0) {
      warnings.push({ code: "zero_duration", jobId: job.id, jobDate: job.job_date });
    }
    const weekEnding = payrollWeekKey(job.job_date);
    perJob.push({
      jobId: job.id,
      jobDate: job.job_date,
      weekEnding,
      workMinutes: e.regularWorkMinutes + e.overtimeWorkMinutes,
      regularWorkMinutes: e.regularWorkMinutes,
      overtime50Minutes: e.overtime50Minutes,
      overtime100Minutes: e.overtime100Minutes,
      returnRegularMinutes: e.returnRegularMinutes,
      returnNoBenefitMinutes: e.returnNoBenefitMinutes,
    });
    const w = weeks.get(weekEnding) || {
      weekEnding, regularMinutes: 0, overtime50Minutes: 0, overtime100Minutes: 0,
      returnRegularMinutes: 0, returnNoBenefitMinutes: 0, workedMinutes: 0,
    };
    w.regularMinutes += e.regularWorkMinutes;
    w.overtime50Minutes += e.overtime50Minutes;
    w.overtime100Minutes += e.overtime100Minutes;
    w.returnRegularMinutes += e.returnRegularMinutes;
    w.returnNoBenefitMinutes += e.returnNoBenefitMinutes;
    w.workedMinutes += e.regularWorkMinutes + e.overtimeWorkMinutes;
    weeks.set(weekEnding, w);
  }

  return {
    engineVersion: ENGINE_VERSION,
    generatedAt: new Date().toISOString(),
    jobCount: perJob.length,
    perJob,
    weeks: [...weeks.values()].sort((a, b) => a.weekEnding.localeCompare(b.weekEnding)),
    warnings,
  };
}
