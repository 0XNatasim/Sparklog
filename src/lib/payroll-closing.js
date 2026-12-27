// Pure helpers shared by the payroll tester (Comptabiliser, results card, talon comparison).
// `result` = calculatePayroll output, `ccq` = computeCcqBenefits output (or null), `reimb` =
// { km, phone, other } non-taxable reimbursements. All amounts are dollars.

import { fixedPremiumOf, printedLineAmount, printedPayLines, residentialPremium, sectorBaseLines } from "../payroll/earnings";

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

// The stub's « Vacances » line (record-only, not part of Gains): 4 % of each « Régulier à taux horaire » line,
// rounded per line — premium line + base-rate-only line (S39: 6,50 + 0,51 = 7,01; S40: 6,50), the return paid
// without benefits, which the employer prints as a « Régulier à taux horaire » line at the base rate (real stubs of
// 2026: 32 × 4,06 = 129,92 → 5,20 and 1,25 × 50,79 = 63,49 → 2,54, total 7,74), and the premium on fixed weekly
// hours (40 × 50,79 → 81,26 and 40 × 4,06 → 6,50, total 87,76).
const VACATION_RATE_ON_HOURLY_LINES = 0.04;
export function hourlyLinesVacation(pay) {
  const residential = residentialPremium(pay);
  const lines = printedPayLines({
    regularHours: residential.hours.regularHours, baseRate: Number(pay.baseRate) || 0,
    premium: Number(pay.premium) || 0, baseOnlyHours: Number(pay.baseOnlyHours) || 0,
    returnNbHours: Number(pay.returnNbHours) || 0, fixedPremium: fixedPremiumOf(pay),
  });
  const fourPercent = (amount) => round2(amount * VACATION_RATE_ON_HOURLY_LINES);
  // A week split by sector (pay.sectors) prints its return lines per sector, each at the rate of the sector.
  const returnLines = Array.isArray(pay.sectors) && pay.sectors.length
    ? sectorBaseLines(pay.sectors).map((l) => l.returnNoBenefit)
    : [lines.returnNoBenefit];
  return round2(fourPercent(lines.regularPremium) + fourPercent(lines.baseOnly) + fourPercent(lines.fixedPremiumLine)
    + residential.lines.filter((l) => !l.ccq).reduce((sum, l) => sum + fourPercent(l.amount), 0)
    + returnLines.reduce((sum, amount) => sum + fourPercent(amount), 0));
}

// Gross-up presentation matching the CCQ stub: non-cash benefits appear as gains and are
// reversed in the deductions; safety equipment is a paid, non-taxable allowance.
export function payTotals(result, ccq, reimb) {
  const { gross, employee } = result;
  const statutory = employee.federalTax + employee.quebecTax + employee.rrq.total + employee.ei + employee.rqap;
  const reversals = ccq ? ccq.vacation + ccq.taxableBenefit + ccq.employerSocialBenefit : 0;
  const grossUp = gross.total + (ccq ? reversals + ccq.safetyEquipment : 0);
  const withheld = statutory + (ccq ? ccq.netWithholdings : 0);
  const totalRetenues = reversals + withheld;
  const net = grossUp - totalRetenues; // includes the paid safety allowance
  const extraReimb = reimb ? (reimb.km || 0) + (reimb.phone || 0) + (reimb.storage || 0) + (reimb.meals || 0) + (reimb.other || 0) + (reimb.expense || 0) : 0;
  return { grossUp, totalRetenues, net, extraReimb, gains: grossUp + extraReimb, netPlusReimb: net + extraReimb };
}

// Closing cumulatives = the week's opening balance advanced by this calculation.
export function buildClosing({ opening, result, ccq, reimb, pay }) {
  const a = result.ytdAfter;
  const fromCents = (v) => (Number(v) || 0) / 100;
  const add = (k, v) => (Number(opening[k]) || 0) + (Number(v) || 0);
  const c = ccq;
  const medicPrem = c ? c.medicWithholding / 1.09 : 0;
  // Worked hours for the cumulative « Heures »: the base-rate-only hours count too (S39: 40 + 0,25 + 1,75 = 42).
  const hours = Number(pay.regularHours) + Number(pay.ot150Hours) + Number(pay.ot200Hours) + (Number(pay.baseOnlyHours) || 0);
  // The stubs list « Temps double » on its own line; « Salaire régulier » is the rest of the cash pay
  // (temps et demi included). Same cent rounding as the printed line: 2,75 h × 101,58 = 279,345 → 279,35
  // (S42, D0038-0009), where the float product rounded to 279,34.
  const bySector = sectorBaseLines(pay.sectors);
  const doubleTime = bySector.length
    ? round2(bySector.reduce((sum, l) => sum + l.ot200, 0)) // a week split by sector: each sector at its rate
    : printedLineAmount(Number(pay.ot200Hours) || 0, round2((Number(pay.baseRate) || 0) * 2));
  const closing = {
    ...opening, // untouched lines keep the opening baseline
    grossIncome: fromCents(a.grossIncome),
    rrqEmployee: fromCents(a.rrqEmployee),
    rrq2Employee: fromCents(a.rrq2Employee),
    eiEmployee: fromCents(a.eiEmployee),
    rqapEmployee: fromCents(a.rqapEmployee),
    federalTax: fromCents(a.federalTax),
    quebecTax: fromCents(a.quebecTax),
    pensionableIncomeRRQ: fromCents(a.pensionableIncomeRRQ),
    insurableIncomeEI: fromCents(a.insurableIncomeEI),
    insurableIncomeRQAP: fromCents(a.insurableIncomeRQAP),
    labourStandardsIncome: fromCents(a.labourStandardsIncome),
    regularEarnings: add("regularEarnings", round2(Number(result.gross?.cashTotal) || 0) - doubleTime),
    doubleTime: add("doubleTime", doubleTime),
    vacancesCcq: add("vacancesCcq", c?.vacation),
    ccqTaxableBenefit: add("ccqTaxableBenefit", c?.taxableBenefit),
    ccqBenefitsDeduction: add("ccqBenefitsDeduction", c?.pensionDeduction),
    ccqBenefitsAdvantage: add("ccqBenefitsAdvantage", c?.employerSocialBenefit),
    medicInsurance: add("medicInsurance", medicPrem),
    insuranceSalesTax: add("insuranceSalesTax", c ? c.medicWithholding - medicPrem : 0),
    unionDues: add("unionDues", c?.unionDues),
    ccqLevy: add("ccqLevy", c?.prelevementCcq),
    unionEducationFund: add("unionEducationFund", c?.caisseEducationSyndicale),
    safetyEquipment: add("safetyEquipment", c?.safetyEquipment),
    vacationPay: add("vacationPay", hourlyLinesVacation(pay)),
    kmIndemnity: add("kmIndemnity", reimb?.km),
    // The stub's « Autre Revenu 1 » line is the cellular reimbursement plus any other non-taxable income
    // (S40: 14,00 + 7,11 = 21,11), storage allowance included.
    // Approved suppers (reimb.meals) go there too, as on the employer's stubs (30 $ each in « Autres revenus »).
    otherIncome: add("otherIncome", (Number(reimb?.phone) || 0) + (Number(reimb?.storage) || 0) + (Number(reimb?.meals) || 0) + (Number(reimb?.other) || 0)),
    hoursYtd: add("hoursYtd", hours),
  };
  Object.keys(closing).forEach((k) => { if (typeof closing[k] === "number") closing[k] = round2(closing[k]); });
  return closing;
}
