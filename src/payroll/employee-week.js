// Shared "one employee, one week" talon computation — the same math the Testing bench
// runs, packaged so the Talon and DAS sub-tabs (and, later, real pay runs) reuse it
// instead of duplicating the wiring.
//
// ⚠️ DRAFT / preview: uses the BASIC personal tax credits (no per-employee TD1) and
// default employer settings. The DAS figures come from the unvalidated rule set — never
// a substitute for the official pay stub. Freezing happens at "Comptabiliser".
// Import the engine modules directly, not through ./index.js: index.js re-exports this
// file, and the cycle breaks chunk ordering once pages are code-split.
import { calculatePayroll } from "./engine/calculatePayroll.js";
import { payrollBaseRate } from "./ccq-wages.js";
import { computeCcqBenefits, computeCcqLevies, vacationableWage, unionDuesWageOf, employeePensionRateFor, CCQ_ELECTRICIAN_IC_C3 } from "./ccq-benefits.js";
import { PAY_PERIODS_PER_YEAR } from "./rules/2026.js";
import { getRules } from "./rules/index.js";
import { payYearForWeek, resolveTaxYear } from "./rules/rule-overrides.js";
import { printedPayLines, residentialPremium, sectorBaseLines, shiftHoursOf, shiftPremium } from "./earnings.js";
import { talonSectorSplit, sectorBenefitsOn, industrialJourneymanRateOn } from "./multi-sector.js";
import { engineYtdFromOpening } from "./ytd.js";
import { withoutR20LabourStandards } from "./employer/labour-standards.js";
import { calculatePayrollEntriesFor, CONGES_INDEMNITY_RATES } from "@/lib/payroll-calculations";
import { weeklyPhoneAmount, weeklyStorageAmount } from "@/lib/weekly-allowances";
import { isNonCcqRole } from "@/lib/roles";
import { fixedWeeklyHours, fixedPayWeekEndOf, isFixedPayWeek } from "@/lib/fixed-pay";

// Talon reference « Dxxxx-nnnn », like the employer's previous software (owner's decision 2026-12-20):
//   Dxxxx = the pay run: 1 for week 1 of 2027 (work week ending TALON_RUN_START), +1 every week, no yearly reset;
//   nnnn  = the talon's rank in that week (talon_seq, assigned at comptabilisation).
// Weeks before TALON_RUN_START keep their old reference: one global counter behind the fixed prefix D0034.
// Empty for an unassigned (aperçu) talon.
export const TALON_REF_PREFIX = "D0034";
export const TALON_RUN_START = "2027-01-02";
export function talonRun(periodEnd) {
  const end = String(periodEnd || "").slice(0, 10);
  if (!end || end < TALON_RUN_START) return 0;
  const days = Math.round((Date.parse(`${end}T12:00:00Z`) - Date.parse(`${TALON_RUN_START}T12:00:00Z`)) / 86400000);
  return Math.floor(days / 7) + 1;
}
export function formatTalonRef(seq, periodEnd) {
  const nseq = Number(seq);
  if (!(nseq > 0)) return "";
  const run = talonRun(periodEnd);
  const pad = (v) => String(v).padStart(4, "0");
  return run ? `D${pad(run)}-${pad(nseq)}` : `${TALON_REF_PREFIX}-${pad(nseq)}`;
}

// profiles.union_association code → CCQ_UNIONS key.
const UNION_CODE_TO_KEY = { FTQ: "ftq_fipoe", CPQMCI: "international_568", CSD: "csd", CSN: "csn", SQC: "sqc" };

// profiles.apprentice_level ("compagnon" / "apprenti_1..4") → CCQ level key.
export function levelToStatus(apprenticeLevel) {
  const m = /^apprenti_([1-4])$/.exec(String(apprenticeLevel || ""));
  return m ? `apprentice${m[1]}` : "journeyman";
}

// Employer settings affect only the employer contributions / DAS remittance side, not
// the employee net. Defaults for the preview; refine per-company later.
// Fallback when Paramètres › Paie (payroll_employer_settings) is not filled in: no CNESST rate
// (the engine returns requires_review instead of guessing), FSS at the general low-payroll rate.
// Callers pass the saved settings through employerFromSettings() (src/lib/payroll-settings.js).
export const DEFAULT_EMPLOYER = { annualPayrollEstimate: 0, fssCategory: "general", cnesstRate: undefined, workforceSkillsFundApplicable: false };

// The YTD opening keys the engine consumes, and how they map from a payroll_ytd /
// payroll_period_ledger row (dollars).
export const YTD_COLUMN_TO_KEY = [
  ["grossIncome", "gross_income"], ["rrqEmployee", "rrq_employee"], ["rrq2Employee", "rrq2_employee"],
  ["eiEmployee", "ei_employee"], ["rqapEmployee", "rqap_employee"], ["federalTax", "federal_tax"],
  ["quebecTax", "quebec_tax"], ["pensionableIncomeRRQ", "pensionable_income_rrq"],
  ["insurableIncomeEI", "insurable_income_ei"], ["insurableIncomeRQAP", "insurable_income_rqap"],
  ["labourStandardsIncome", "labour_standards_income"],
];

export function openingFromRow(row) {
  const snap = {};
  for (const [key, col] of YTD_COLUMN_TO_KEY) snap[key] = Number(row?.[col]) || 0;
  return snap;
}

// The CCQ record-only cumulative columns (Sommaire lines on the stub). They don't feed
// the DAS calc — they only complete the YTD picture PayStubPrint shows in "Cumulatif".
export const YTD_CCQ_COLUMN_TO_KEY = [
  ["vacancesCcq", "vacances_ccq"], ["regularEarnings", "regular_earnings"], ["doubleTime", "double_time"],
  ["vacationPay", "vacation_pay"], ["ccqLevy", "ccq_levy"], ["ccqBenefitsDeduction", "ccq_benefits_deduction"],
  ["ccqBenefitsAdvantage", "ccq_benefits_advantage"], ["ccqTaxableBenefit", "ccq_taxable_benefit"],
  ["medicInsurance", "medic_insurance"], ["unionDues", "union_dues"], ["unionEducationFund", "union_education_fund"],
  ["insuranceSalesTax", "insurance_sales_tax"], ["safetyEquipment", "safety_equipment"],
  ["kmIndemnity", "km_indemnity"], ["otherIncome", "other_income"], ["hoursYtd", "hours_ytd"],
];

// A full YTD snapshot (statutory + CCQ record-only) from a payroll_ytd / payroll_period_ledger
// row (dollars). Use this for the opening balance fed to both the compute and PayStubPrint.
export function snapshotFromRow(row) {
  const snap = {};
  for (const [key, col] of [...YTD_COLUMN_TO_KEY, ...YTD_CCQ_COLUMN_TO_KEY]) snap[key] = Number(row?.[col]) || 0;
  return snap;
}

// Hours with an evening / night premium (jobs.shift): CCQ employees only.
const weekShifts = (profile, entries) => (isNonCcqRole(profile?.role) ? [] : shiftHoursOf(entries));

export const SHIFT_REVIEW = "Horaire de soir ou de nuit (équipe, horaire déplacé ou hors horaire) : règles à faire valider par un spécialiste (ADR 0001). À vérifier : avis à la CCQ, et pour une équipe, au moins 2 électriciens et 5 jours ouvrables de suite (4 si la semaine normale est de 4 jours).";

const SHIFT_ADJUSTMENT_REVIEW = "Heures ajustées dans une semaine de soir ou de nuit : la prime reste calculée sur les heures des fiches, pas sur l'ajustement.";

// Indemnité de congés annuels obligatoires, de jours fériés chômés et de congés de maladie
// (convention ICI 19.05 1) : 13 % = 6 % + 5,5 % + 1,5 %) for ONE CCQ week of one employee,
// computed exactly like the talon (computeEmployeeWeekTalon → computeCcqBenefits): base = the
// CCQ wage earned at the base rate (regular hours, overtime at 1,5× / 2×) + the CCQ team-leader
// premium paid; never the non-CCQ premium, return time without benefits, km or allowances.
// Coûts, Semaine/mois and the printed summary use it so their 13 % equals the talons' to the
// cent. Fixed weekly pay and non-CCQ roles have no indemnity (the callers skip them).
export function weekCongesIndemnity({ profile, jobs, messierMethod = false, holidayDates = [], rounding = null }) {
  const weekDate = (jobs || []).reduce((min, j) => (j?.job_date && (!min || j.job_date < min) ? j.job_date : min), null);
  const base = payrollBaseRate(profile, weekDate).rate;
  const entries = calculatePayrollEntriesFor(jobs || [], profile, { messierMethod, holidayDates, rounding });
  let regMin = 0, ot50 = 0, ot100 = 0;
  for (const e of entries.values()) {
    regMin += e.regularWorkMinutes; ot50 += e.overtime50Minutes; ot100 += e.overtime100Minutes;
  }
  const regularHours = regMin / 60, ot150Hours = ot50 / 60, ot200Hours = ot100 / 60;
  // A week with a sheet outside the IC: each sector's hours at the rate of its sector (same as the talon).
  const split = talonSectorSplit({ entries, profile, date: weekDate, icRate: base, jobs: jobs || [] });
  const premium = Number(profile?.team_leader_premium) || 0;
  const ccqPremium = Number(profile?.team_leader_premium_ccq) || 0;
  const residential = residentialPremium({ sectors: split?.sectors, premium, ccqPremium, regularHours, ot150Hours, ot200Hours });
  const printed = printedPayLines({
    ...residential.hours, baseRate: base, premium, ccqPremium,
    premiumOnOvertime: Boolean(profile?.team_leader_premium_overtime),
  });
  const wageBase = (split
    ? split.sectors.reduce((sum, l) => sum + vacationableWage({ hours: l.regularHours + l.ot150Hours + l.ot200Hours, hourlyWage: l.rate, overtime150Hours: l.ot150Hours, overtime200Hours: l.ot200Hours }), 0)
    : vacationableWage({ hours: regularHours + ot150Hours + ot200Hours, hourlyWage: base, overtime150Hours: ot150Hours, overtime200Hours: ot200Hours }))
    + printed.ccqPremiumPay + residential.ccqPay
    + shiftPremium({ shifts: weekShifts(profile, entries), sectors: split?.sectors, baseRate: base }).pay;
  const r2 = (x) => Math.round(x * 100) / 100;
  const total = r2(wageBase * CCQ_ELECTRICIAN_IC_C3.vacationHolidaySickRate);
  const vacation = r2(wageBase * CONGES_INDEMNITY_RATES.vacation);
  const statutoryHolidays = r2(wageBase * CONGES_INDEMNITY_RATES.statutoryHolidays);
  // The three parts always add up to the talon's 13 % (the cent of rounding goes to sick leave).
  return { base: r2(wageBase), total, vacation, statutoryHolidays, sick: r2(total - vacation - statutoryHolidays) };
}

// The 13 % of any set of jobs (Coûts, Semaine/mois): one talon-identical amount per CCQ week
// (Sunday → Saturday; the overtime split and the rounding are weekly), added up. Messier method,
// the payroll default, like the talons.
export function congesOverWeeks({ profile, jobs, holidayDates = [], rounding = null, messierMethod = true }) {
  const byWeek = new Map();
  for (const job of jobs || []) {
    const d = new Date(`${job.job_date}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7));
    const key = d.toISOString().slice(0, 10);
    if (!byWeek.has(key)) byWeek.set(key, []);
    byWeek.get(key).push(job);
  }
  let total = 0;
  for (const weekJobs of byWeek.values()) {
    total += weekCongesIndemnity({ profile, jobs: weekJobs, messierMethod, holidayDates, rounding }).total;
  }
  return Math.round(total * 100) / 100;
}

// Compute one employee's talon for a set of jobs (normally one CCQ week) on top of the
// opening YTD balance. Returns everything PayStubPrint + the DAS tab need.
// `rounding` = the employee's day-rounding counter (src/lib/day-rounding.js): each day paid to the
// nearest 15 minutes. Omitted, minutes are paid as entered.
// Fixed weekly pay (taxProfile.fixedWeeklyHours, src/lib/fixed-pay.js): the week pays those hours at
// the base rate, whatever the jobs (their km are still reimbursed), with no CCQ benefits or levies —
// `ccqAmounts` is null. taxProfile.eiExempt: no EI premium.
// `mealsAmount` = the employee's approved supper claims of the week ($), added to `reimb.meals` (non-taxable).
// Non-negative amount in whole cents (a bad value = 0).
const roundCents = (v) => Math.max(0, Math.round((Number(v) || 0) * 100) / 100);

export function computeEmployeeWeekTalon({ profile, jobs, opening = {}, frequency = "weekly", includePhone = false, includeStorage = false, employer = DEFAULT_EMPLOYER, weekDate, messierMethod = false, holidayDates = [], taxProfile = null, rounding = null, hourAdjustment = null, mealsAmount = 0, expenses = null, bonus = 0 }) {
  // Pay-week date used to pick the dated union-dues rule. Explicit wins; else the
  // earliest job_date in the set (any day of a CCQ week resolves the same rule window).
  const payWeekDate = weekDate || (jobs || []).reduce((min, j) => (j?.job_date && (!min || j.job_date < min) ? j.job_date : min), null) || undefined;
  // CCQ employee: the CCQ rate of the week (level, annex, date), never the profile's (ccq-wages.js).
  const rateInfo = payrollBaseRate(profile, payWeekDate);
  const base = rateInfo.rate;
  const prem = Number(profile?.team_leader_premium) || 0;
  const ccqPremium = Number(profile?.team_leader_premium_ccq) || 0;
  const premiumOnOvertime = Boolean(profile?.team_leader_premium_overtime);
  const status = levelToStatus(profile?.apprentice_level);
  const union = UNION_CODE_TO_KEY[profile?.union_association] || "ftq_fipoe";

  // Hours split — honours the employee's OT policies (first-hour-double, return-no-benefit).
  const entries = calculatePayrollEntriesFor(jobs || [], profile, { messierMethod, holidayDates, rounding });
  let regMin = 0, ot50 = 0, ot100 = 0, retNb = 0, totalKm = 0;
  for (const e of entries.values()) {
    regMin += e.regularWorkMinutes; ot50 += e.overtime50Minutes; ot100 += e.overtime100Minutes;
    retNb += e.returnNoBenefitMinutes; totalKm += e.totalKm;
  }
  // Kilometres of the owner adjustment (0193): paid with the week's, at the employee's rate; never below 0.
  if (hourAdjustment) totalKm = Math.max(0, totalKm + (Number(hourAdjustment.km) || 0));
  // A week with a sheet outside the IC (jobs.sector, V2.4.421): each sector's hours at its own CCQ rate. All-IC week = null,
  // and the talon below is exactly the single-rate one.
  const split = talonSectorSplit({ entries, profile, date: payWeekDate, icRate: base, adjustment: hourAdjustment, jobs: jobs || [] });
  if (split) {
    regMin = split.minutes.regular; ot50 = split.minutes.ot50; ot100 = split.minutes.ot100; retNb = split.minutes.returnNoBenefit;
  }
  // Owner adjustment of the week (payroll_hour_adjustments): signed minutes added to / removed from each rate (and from the return paid
  // without benefits), never below 0.
  if (hourAdjustment && !split) {
    regMin = Math.max(0, regMin + (Number(hourAdjustment.regularMinutes) || 0));
    ot50 = Math.max(0, ot50 + (Number(hourAdjustment.ot15Minutes) || 0));
    ot100 = Math.max(0, ot100 + (Number(hourAdjustment.ot20Minutes) || 0));
    retNb = Math.max(0, retNb + (Number(hourAdjustment.returnMinutes) || 0)); // return paid at the plain rate, no social benefits
  }
  // A bounded fixed pay (fixedPayEnd) only replaces the weeks of its period; the other weeks are paid from the jobs.
  const fixedHours = !payWeekDate || isFixedPayWeek(taxProfile, fixedPayWeekEndOf(payWeekDate)) ? fixedWeeklyHours(taxProfile) : 0;
  // Approved expense claims paid back on this talon (comptes de dépenses): non-taxable, added to what is deposited.
  const expense = roundCents(expenses?.total);
  const expenseIds = expense > 0 ? [...(expenses?.ids || [])] : [];
  // Boni of the week (payroll_bonuses, 0190): a taxable « bonus » earning, outside the CCQ layer (no 13 %, no levy, no pension).
  const bonusAmount = roundCents(bonus);
  if (fixedHours) return { ...computeFixedPayWeek({ profile, fixedHours, totalKm, frequency, includePhone, includeStorage, employer, taxProfile, opening, payWeekDate, mealsAmount, expense, bonusAmount }), expenseIds };
  const regularHours = regMin / 60, ot150Hours = ot50 / 60, ot200Hours = ot100 / 60, returnNbHours = retNb / 60;

  const pay = {
    regularHours, baseRate: base, rateSource: rateInfo.source, rateAsOf: rateInfo.asOf, premium: prem, ccqPremium, premiumOnOvertime, ot150Hours, ot200Hours, returnNbHours,
    km: totalKm, kmRate: Number(profile?.km_rate) || 0, taxableBenefit: 0, eiExempt: Boolean(taxProfile?.eiExempt),
    rrqExempt: Boolean(taxProfile?.rrqExempt), bonus: bonusAmount,
    ...(split ? { sectors: split.sectors } : {}),
  };
  const shifts = weekShifts(profile, entries);
  if (shifts.length) pay.shifts = shifts;
  const shift = shiftPremium(pay);

  const earnings = [];
  // Team leader on residential hours: 5 % / 7 % of the sector's rate instead of the $/h premium (22.08).
  const residential = residentialPremium(pay);
  const printed = printedPayLines({ ...residential.hours, returnNbHours, baseRate: split ? 0 : base, premium: prem, ccqPremium, premiumOnOvertime });
  const ccqPremiumPay = roundCents(printed.ccqPremiumPay + residential.ccqPay + shift.pay);
  let regular = roundCents(printed.regular + residential.pay + shift.pay);
  let overtime = printed.overtime;
  let returnNoBenefit = printed.returnNoBenefit; // base rate, no premium, no social benefits
  // Wage the 13 % and the prélèvement are computed on, as an hourly rate: the base rate, or for a split week the
  // average that gives Σ (hours × multiplier × rate of the sector) exactly.
  let levyWage = base;
  if (split) {
    const c2 = (x) => Math.round(x * 100) / 100;
    const lines = sectorBaseLines(split.sectors);
    let vacWage = 0, weighted = 0;
    for (const l of lines) {
      regular += l.regularBase; overtime += l.ot150 + l.ot200; returnNoBenefit += l.returnNoBenefit;
      vacWage += vacationableWage({ hours: l.regularHours + l.ot150Hours + l.ot200Hours, hourlyWage: l.rate, overtime150Hours: l.ot150Hours, overtime200Hours: l.ot200Hours });
      weighted += l.regularHours + 1.5 * l.ot150Hours + 2 * l.ot200Hours;
    }
    regular = c2(regular); overtime = c2(overtime); returnNoBenefit = c2(returnNoBenefit);
    if (weighted > 0) levyWage = vacWage / weighted;
  }
  if (regular) earnings.push({ type: "regular", amount: regular });
  if (overtime) earnings.push({ type: "overtime", amount: overtime });
  if (returnNoBenefit) earnings.push({ type: "regular", amount: returnNoBenefit });
  if (bonusAmount) earnings.push({ type: "bonus", amount: bonusAmount });

  const totalHours = regularHours + ot150Hours + ot200Hours;
  const levies = computeCcqLevies({
    hours: totalHours, hourlyWage: levyWage, overtime150Hours: ot150Hours, overtime200Hours: ot200Hours,
    vacationHolidaySickRate: CCQ_ELECTRICIAN_IC_C3.vacationHolidaySickRate,
    ccqPremiumPay,
    date: payWeekDate,
  });
  const pensionRate = employeePensionRateFor(status, payWeekDate);
  // Employee pension of the IC hours = the « part du salarié (retraite) » the CCQ publishes for the employee's level and annex
  // (V2.4.423). It already applies convention IC 27.05 3) (pension capped at 18 % of wage + 13 %: an apprenti 1 pays 0,947 $/h,
  // not 4,5 %). Used only when the base rate itself comes from the CCQ snapshots (same wage); otherwise the 9 % / 4,5 % formula.
  const icPublished = rateInfo.source === "snapshot" ? sectorBenefitsOn(profile, "IC", payWeekDate) : null;
  // Hours of another sector take the benefits the CCQ publishes for it (V2.4.422); unknown benefits = the IC ones (review reason).
  const sectorParts = split
    ? split.sectors.filter((l) => l.sector !== "IC" && l.benefits).map((l) => ({ hours: l.regularHours + l.ot150Hours + l.ot200Hours, returnHours: l.returnNbHours, ...l.benefits }))
    : [];
  const ccqAmounts = computeCcqBenefits({
    hours: totalHours,
    safetyEquipmentHours: totalHours + returnNbHours, // every paid hour, return time without social benefits included (25.05 3), owner decision 2026-12-30)
    hourlyWage: levyWage,
    overtime150Hours: ot150Hours, overtime200Hours: ot200Hours,
    employeePensionRate: pensionRate,
    union, level: status,
    date: payWeekDate,
    prelevementCcq: levies.prelevementCcq,
    caisseEducationSyndicale: levies.caisseEducationSyndicale,
    ccqPremiumPay,
    sectorParts,
    journeymanHourlyWage: industrialJourneymanRateOn(payWeekDate),
    ...(split ? { pensionHourlyWage: base, unionHourlyWage: unionDuesWageOf({ union, date: payWeekDate, icRate: base, sectors: split.sectors }) } : {}),
    ...(icPublished ? { pensionDeductionPerHour: icPublished.pensionPerHour } : {}),
  });
  const unionDuesFederalAnnual = (ccqAmounts.federalDeduction || 0) * (PAY_PERIODS_PER_YEAR[frequency] || 52);

  const kmReimb = pay.km * pay.kmRate;
  // Weekly phone-data and storage allowances (set per employee in Règles de temps). Paid once per
  // worked week; non-taxable, so they only add to the paid amount.
  const phoneReimb = includePhone ? weeklyPhoneAmount(profile) : 0;
  const storageReimb = includeStorage ? weeklyStorageAmount(profile) : 0;
  const safety = ccqAmounts.safetyEquipment || 0;
  // Approved supper claims of the week (meal_claims, convention 20.07): non-taxable, paid on the talon's « Autre revenu »
  // like the employer's payroll software (owner request 2026-12-18). Never in the gross, the insurable earnings or the taxes.
  const meals = roundCents(mealsAmount);
  const reimb = { km: kmReimb, phone: phoneReimb, storage: storageReimb, meals, expense, safety, total: kmReimb + phoneReimb + storageReimb + meals + expense + safety };

  // No CNT on the CCQ wages (return time included). A boni stays in the base: whether it is paid « en vertu de » R-20 is
  // not settled. Office staff and the owner are not under R-20 and stay fully assessable.
  const baseAdjustments = isNonCcqRole(profile?.role)
    ? ccqAmounts.baseAdjustments
    : withoutR20LabourStandards(ccqAmounts.baseAdjustments, regular + overtime + returnNoBenefit);
  const result = withSectorReview(withRateReview(runEngine({ frequency, employer, taxProfile, earnings, opening, unionDuesFederalAnnual, baseAdjustments, payWeekDate }), rateInfo), split);
  if ([...entries.values()].some((e) => e.shift !== "JOUR")) {
    result.requiresReview = true;
    result.reviewReasons = [...(result.reviewReasons || []), SHIFT_REVIEW, ...(hourAdjustment && shifts.length ? [SHIFT_ADJUSTMENT_REVIEW] : [])];
  }

  return { result, ccqAmounts, reimb, pay, expenseIds, hours: { regularHours, ot150Hours, ot200Hours, returnNbHours, totalKm, totalHours } };
}

// A week split by sector is always « à réviser » (draft rules, ADR 0001), with the open points of the spec.
function withSectorReview(result, split) {
  if (!split) return result;
  return { ...result, requiresReview: true, reviewReasons: [...(result.reviewReasons || []), ...split.reviewReasons] };
}

// A CCQ employee whose CCQ rate is unknown for the week is paid at the profile's rate, and the talon says so.
function withRateReview(result, rateInfo) {
  if (!rateInfo?.reviewReason) return result;
  return { ...result, requiresReview: true, reviewReasons: [...(result.reviewReasons || []), rateInfo.reviewReason] };
}

function runEngine({ frequency, employer, taxProfile, earnings, opening, unionDuesFederalAnnual = 0, baseAdjustments, payWeekDate }) {
  // Scale of the year the week is paid in (« Barèmes annuels »); a year without a scale yet uses the latest
  // earlier one and says so in the result (`taxYearAssumedFrom`).
  const payYear = payYearForWeek(payWeekDate);
  const { taxYear, assumedFrom } = resolveTaxYear(payYear);
  const result = calculatePayroll({
    taxYear,
    payYear,
    provinceOfEmployment: "QC",
    payPeriod: { frequency },
    employee: {
      // TD1 / TP-1015.3 amounts from Paramètres (employee_tax_profiles); none on file →
      // basic personal amount (engine default).
      federalTaxProfile: { td1ClaimAmount: taxProfile?.td1ClaimAmount ?? undefined, additionalTax: Number(taxProfile?.federalAdditionalTax) || 0, annualDeductions: unionDuesFederalAnnual },
      quebecTaxProfile: { personalTaxCredits: taxProfile?.personalTaxCredits ?? undefined, additionalTax: Number(taxProfile?.quebecAdditionalTax) || 0 },
      eiExempt: Boolean(taxProfile?.eiExempt),
      rrqExempt: Boolean(taxProfile?.rrqExempt),
    },
    employer: {
      annualPayrollEstimate: Number(employer.annualPayrollEstimate) || 0,
      fssCategory: employer.fssCategory,
      cnesstRate: employer.cnesstRate,
      workforceSkillsFundApplicable: employer.workforceSkillsFundApplicable,
    },
    earnings,
    baseAdjustments,
    ytd: engineYtdFromOpening(opening, getRules(taxYear, "QC").rules),
  });
  if (!assumedFrom) return result;
  // Shown with the other review reasons: the stub is estimated with last year's scale until the owner enters it.
  return { ...result, taxYearAssumedFrom: assumedFrom, requiresReview: true, reviewReasons: [...(result.reviewReasons || []), `Barème ${assumedFrom} non saisi : le barème ${taxYear} est utilisé (Configuration › Barèmes annuels).`] };
}

// Fixed weekly pay: one « Régulier à taux horaire » line (the hours at the base rate, `baseOnlyHours`,
// so the stub's 4 % « Vacances » record line follows it), statutory deductions only (no CCQ layer).
// Fixed pay is an arrangement outside the CCQ layer: it keeps the rate of the profile (not the CCQ rate).
// A team leader's premium (profile.team_leader_premium, the one outside the CCQ) is paid on the fixed hours too,
// on a second « Régulier à taux horaire » line: the real stubs of the fixed weeks of December 2026 and January 2027
// print 40,00 × 50,79 = 2 031,60 and 40,00 × 4,06 = 162,40, taxable 2 194,00.
function computeFixedPayWeek({ profile, fixedHours, totalKm, frequency, includePhone, includeStorage, employer, taxProfile, opening, payWeekDate, mealsAmount = 0, expense = 0, bonusAmount = 0 }) {
  const base = Number(profile?.hourly_rate) || 0;
  const fixedPremium = Number(profile?.team_leader_premium) || 0;
  const pay = {
    regularHours: 0, baseOnlyHours: fixedHours, baseRate: base, rateSource: "profile", rateAsOf: null, premium: 0, ccqPremium: 0, premiumOnOvertime: false,
    ot150Hours: 0, ot200Hours: 0, returnNbHours: 0, km: totalKm, kmRate: Number(profile?.km_rate) || 0, taxableBenefit: 0,
    fixedPay: true, fixedPremium, bonus: bonusAmount, eiExempt: Boolean(taxProfile?.eiExempt), rrqExempt: Boolean(taxProfile?.rrqExempt),
  };
  const lines = printedPayLines({ baseOnlyHours: fixedHours, baseRate: base, fixedPremium });
  const amount = Math.round((lines.baseOnly + lines.fixedPremiumLine) * 100) / 100;
  const earnings = amount ? [{ type: "regular", amount }] : [];
  if (bonusAmount) earnings.push({ type: "bonus", amount: bonusAmount });
  const kmReimb = pay.km * pay.kmRate;
  const phoneReimb = includePhone ? weeklyPhoneAmount(profile) : 0;
  const storageReimb = includeStorage ? weeklyStorageAmount(profile) : 0;
  const meals = roundCents(mealsAmount);
  const reimb = { km: kmReimb, phone: phoneReimb, storage: storageReimb, meals, expense, safety: 0, total: kmReimb + phoneReimb + storageReimb + meals + expense };
  const result = runEngine({ frequency, employer, taxProfile, earnings, opening, payWeekDate });
  return {
    result, ccqAmounts: null, reimb, pay, fixedPay: true,
    hours: { regularHours: fixedHours, ot150Hours: 0, ot200Hours: 0, returnNbHours: 0, totalKm, totalHours: fixedHours },
  };
}
