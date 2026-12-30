// Calcul (PayrollEngineTester) week split by CCQ sector (V2.4.441): same arithmetic as the talon
// (computeEmployeeWeekTalon, src/payroll/employee-week.js) so a test in Calcul gives the talon's amounts.
// A row = { sector, rate, regularHours, ot150Hours, ot200Hours, returnNbHours, benefits }; the IC row always
// takes the typed « Taux de base ». No row outside the IC = the usual single-rate Calcul, unchanged.
import { fixedPremiumOf, printedPayLines, residentialPremium, sectorBaseLines, shiftPremium } from "../payroll/earnings.js";
import { vacationableWage } from "../payroll/ccq-benefits.js";
import { payrollBaseRate } from "../payroll/ccq-wages.js";
import { SECTOR_ORDER, sectorBenefitsOn, sectorRateOn } from "../payroll/multi-sector.js";

const n = (v) => Number(v) || 0;
const c2 = (x) => Math.round(x * 100) / 100;
const HOUR_KEYS = ["regularHours", "ot150Hours", "ot200Hours", "returnNbHours"];

export function hasOtherSector(rows) {
  return Array.isArray(rows) && rows.some((r) => r && r.sector && r.sector !== "IC");
}

// Rows with the IC row's rate = the typed base rate (empty when every row is IC).
export function calculSectorRows(pay) {
  const rows = Array.isArray(pay?.sectors) ? pay.sectors : [];
  if (!hasOtherSector(rows)) return [];
  const base = n(pay.baseRate);
  return rows.map((r) => {
    const row = { ...r, rate: r.sector === "IC" ? base : n(r.rate) };
    for (const k of HOUR_KEYS) row[k] = n(r[k]);
    return row;
  });
}

// Week totals of the rows (the hours fields of Calcul when the week is split).
export function sectorHourTotals(rows) {
  const out = { regularHours: 0, ot150Hours: 0, ot200Hours: 0, returnNbHours: 0 };
  for (const r of rows || []) for (const k of HOUR_KEYS) out[k] += n(r[k]);
  for (const k of HOUR_KEYS) out[k] = Math.round(out[k] * 100) / 100;
  return out;
}

// A new row for `sector`: its CCQ rate and benefits on `date` (null = not found, typed by hand; never guessed).
export function newSectorRow(profile, sector, date) {
  const found = sector === "IC" ? { rate: null } : sectorRateOn(profile || {}, sector, date);
  return {
    sector, rate: found.rate ?? "", regularHours: 0, ot150Hours: 0, ot200Hours: 0, returnNbHours: 0,
    benefits: sector === "IC" ? null : sectorBenefitsOn(profile || {}, sector, date),
  };
}

// Rows in the usual order (IC, IND, RES, RESL, GCV), one per sector.
export function sortSectorRows(rows) {
  return [...(rows || [])].sort((a, b) => SECTOR_ORDER.indexOf(a.sector) - SECTOR_ORDER.indexOf(b.sector));
}

// Earnings of the Calcul week. Split week: base-rate lines per sector at the sector's rate, team-leader premiums on
// the week's hours, 13 % / prélèvement on the average wage actually earned (levyWage), benefits of each non-IC
// sector from the CCQ (sectorParts). Single-rate week: exactly printedPayLines as before.
export function calculWeekEarnings(pay) {
  const base = n(pay?.baseRate);
  const rows = calculSectorRows(pay);
  const common = {
    regularHours: n(pay?.regularHours), ot150Hours: n(pay?.ot150Hours), ot200Hours: n(pay?.ot200Hours), returnNbHours: n(pay?.returnNbHours),
    premium: n(pay?.premium), ccqPremium: n(pay?.ccqPremium), premiumOnOvertime: Boolean(pay?.premiumOnOvertime),
  };
  if (!rows.length) {
    const lines = printedPayLines({ ...pay, ...common, baseOnlyHours: n(pay?.baseOnlyHours), baseRate: base, fixedPremium: fixedPremiumOf(pay) });
    const shift = shiftPremium({ shifts: pay?.shifts, baseRate: base }).pay;
    const printed = { ...lines, regular: c2(lines.regular + shift), ccqPremiumPay: c2(lines.ccqPremiumPay + shift) };
    // A fixed-pay week also pays the team leader's premium on the fixed hours (computeFixedPayWeek).
    return { printed, regular: printed.regular, overtime: printed.overtime, returnNoBenefit: printed.returnNoBenefit, baseOnly: c2(printed.baseOnly + printed.fixedPremiumLine), levyWage: base, sectorParts: [], split: false };
  }
  const totals = sectorHourTotals(rows);
  const shift = shiftPremium({ shifts: pay?.shifts, baseRate: base, sectors: rows }).pay;
  const residential = residentialPremium({ ...common, ...totals, sectors: rows });
  const premiums = printedPayLines({ ...common, ...residential.hours, returnNbHours: 0, baseRate: 0 }); // premiums only
  const printed = { ...premiums, ccqPremiumPay: c2(premiums.ccqPremiumPay + residential.ccqPay + shift) };
  let regular = printed.regular + residential.pay + shift, overtime = printed.overtime, returnNoBenefit = printed.returnNoBenefit;
  let vacWage = 0, weighted = 0;
  for (const l of sectorBaseLines(rows)) {
    regular += l.regularBase; overtime += l.ot150 + l.ot200; returnNoBenefit += l.returnNoBenefit;
    vacWage += vacationableWage({ hours: l.regularHours + l.ot150Hours + l.ot200Hours, hourlyWage: l.rate, overtime150Hours: l.ot150Hours, overtime200Hours: l.ot200Hours });
    weighted += l.regularHours + 1.5 * l.ot150Hours + 2 * l.ot200Hours;
  }
  const sectorParts = rows
    .filter((r) => r.sector !== "IC" && r.benefits)
    .map((r) => ({ hours: r.regularHours + r.ot150Hours + r.ot200Hours, returnHours: r.returnNbHours, ...r.benefits }));
  return {
    printed, regular: c2(regular), overtime: c2(overtime), returnNoBenefit: c2(returnNoBenefit),
    baseOnly: printedPayLines({ baseOnlyHours: n(pay?.baseOnlyHours), baseRate: base }).baseOnly, // base-rate-only hours stay at the IC rate
    levyWage: weighted > 0 ? vacWage / weighted : base, sectorParts, split: true,
  };
}

// Calcul level (ccq.status) → profile apprentice_level.
const STATUS_TO_LEVEL = Object.freeze({ journeyman: "compagnon", apprentice1: "apprenti_1", apprentice2: "apprenti_2", apprentice3: "apprenti_3", apprentice4: "apprenti_4" });

// IC employee pension per hour published by the CCQ (« part du salarié (retraite) », already capped by
// art. 27.05 3)), exactly as the talon takes it (employee-week.js, V2.4.423): only when the IC base rate
// comes from the CCQ snapshots and the rate typed in Calcul is that rate. Otherwise null: the 9 % / 4,5 %
// formula stays (a rate typed by hand, a non-CCQ role, no snapshot at that date).
export function calculIcPensionPerHour({ profile, status, date, baseRate }) {
  if (!profile) return null;
  const level = STATUS_TO_LEVEL[status] || profile.apprentice_level;
  const p = { ...profile, apprentice_level: level };
  const info = payrollBaseRate(p, date);
  if (info.source !== "snapshot" || Math.abs(Number(info.rate) - Number(baseRate)) > 0.005) return null;
  const published = sectorBenefitsOn(p, "IC", date)?.pensionPerHour;
  return Number.isFinite(published) ? published : null;
}
