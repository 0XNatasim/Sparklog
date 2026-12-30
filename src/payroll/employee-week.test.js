import { describe, expect, it } from "vitest";
import { computeCcqBenefits } from "./ccq-benefits.js";
import { computeEmployeeWeekTalon } from "./employee-week.js";
import { buildClosing, payTotals } from "@/lib/payroll-closing";
import { buildStubModel } from "@/lib/paystub";

const profile = { hourly_rate: 50.79, km_rate: 0.65, phone_data_reimbursement: 7, apprentice_level: "compagnon", union_association: "FTQ" };
const jobs = [{ id: "j1", user_id: "u1", job_date: "2026-09-28", depart: "07:00", arrivee: "07:00", fin: "15:00", km_total: 10, status: "approved" }];

describe("computeEmployeeWeekTalon phone reimbursement", () => {
  it("adds the employee's weekly phone-data amount when included", () => {
    const talon = computeEmployeeWeekTalon({ profile, jobs, includePhone: true, weekDate: "2026-09-27" });
    expect(talon.reimb.phone).toBe(7);
    expect(talon.reimb.total).toBeCloseTo(talon.reimb.km + 7 + talon.reimb.safety, 6);
  });

  it("uses the per-employee amount, and none when it is zero", () => {
    expect(computeEmployeeWeekTalon({ profile: { ...profile, phone_data_reimbursement: 12.5 }, jobs, includePhone: true, weekDate: "2026-09-27" }).reimb.phone).toBe(12.5);
    expect(computeEmployeeWeekTalon({ profile: { ...profile, phone_data_reimbursement: 0 }, jobs, includePhone: true, weekDate: "2026-09-27" }).reimb.phone).toBe(0);
  });
});

describe("computeEmployeeWeekTalon storage allowance", () => {
  const stored = { ...profile, storage_compensation: true, storage_compensation_amount: 60 };
  const week = (p) => computeEmployeeWeekTalon({ profile: p, jobs, includePhone: true, includeStorage: true, weekDate: "2026-09-27" });

  it("pays the employee's storage amount only when checked", () => {
    expect(week(stored).reimb.storage).toBe(60);
    expect(week({ ...stored, storage_compensation: false }).reimb.storage).toBe(0);
  });

  it("adds storage to the amount paid, the stub and « Autre revenu », not to taxable pay", () => {
    const withStorage = week(stored);
    const without = week({ ...stored, storage_compensation: false });
    expect(withStorage.result.employee.quebecTax).toBe(without.result.employee.quebecTax);
    const paid = (talon) => payTotals(talon.result, talon.ccqAmounts, talon.reimb).netPlusReimb;
    expect(paid(withStorage) - paid(without)).toBeCloseTo(60, 6);
    const model = buildStubModel({ result: withStorage.result, ytd: {}, pay: withStorage.pay, reimb: withStorage.reimb, ccq: withStorage.ccqAmounts });
    expect(model.storageReimb).toBe(60);
    expect(model.gains.some((g) => g.label === "Entreposage" && g.montant === 60)).toBe(true);
    const closing = buildClosing({ opening: {}, result: withStorage.result, ccq: withStorage.ccqAmounts, reimb: withStorage.reimb, pay: withStorage.pay });
    expect(closing.otherIncome).toBe(67);
  });
});

describe("computeEmployeeWeekTalon premiums (owner decisions 2026-10-13)", () => {
  const week = (p, extra = {}) => computeEmployeeWeekTalon({ profile: p, jobs, weekDate: "2026-09-27", ...extra });

  it("the non-CCQ premium stays outside the 13 % and the prélèvement", () => {
    const base = week(profile);
    const withPremium = week({ ...profile, team_leader_premium: 4.06 });
    expect(withPremium.ccqAmounts.vacation).toBe(base.ccqAmounts.vacation);
    expect(withPremium.ccqAmounts.prelevementCcq).toBe(base.ccqAmounts.prelevementCcq);
    expect(withPremium.result.gross.total - base.result.gross.total).toBeCloseTo(8 * 4.06, 2);
  });

  it("the CCQ team-leader premium enters the 13 % and the prélèvement", () => {
    const base = week(profile);
    const ccq = week({ ...profile, team_leader_premium_ccq: 4.06 }); // 8 h × 4,06 = 32,48
    expect(ccq.pay.ccqPremium).toBe(4.06);
    expect(ccq.ccqAmounts.vacation).toBeCloseTo(Math.round((8 * 50.79 + 32.48) * 0.13 * 100) / 100, 2);
    expect(ccq.ccqAmounts.prelevementCcq).toBeGreaterThan(base.ccqAmounts.prelevementCcq);
    expect(ccq.result.gross.total - base.result.gross.total).toBeCloseTo(32.48, 2);
  });
});

describe("computeEmployeeWeekTalon employer settings and tax forms", () => {
  it("uses the TD1 / TP-1015.3 amounts and extra tax from Paramètres", () => {
    const basic = computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-09-27" });
    const higherCredits = computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-09-27", taxProfile: { td1ClaimAmount: 30000, personalTaxCredits: 30000 } });
    expect(higherCredits.result.employee.federalTax).toBeLessThan(basic.result.employee.federalTax);
    expect(higherCredits.result.employee.quebecTax).toBeLessThan(basic.result.employee.quebecTax);
    const extra = computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-09-27", taxProfile: { federalAdditionalTax: 25, quebecAdditionalTax: 10 } });
    expect(extra.result.employee.federalTax - basic.result.employee.federalTax).toBeCloseTo(25, 2);
    expect(extra.result.employee.quebecTax - basic.result.employee.quebecTax).toBeCloseTo(10, 2);
  });

  it("without a CNESST rate the result requires review instead of guessing one", () => {
    const talon = computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-09-27" });
    expect(talon.result.requiresReview).toBe(true);
  });
});

// Stub REF-B (fixed pay, week of 2026-10-04 → 2026-10-10): fixed pay
// « Régulier à taux horaire 40,00 × 51,0000 », no AE (owner > 40 % of the shares), no CCQ lines.
describe("fixed weekly pay (stub REF-B)", () => {
  const owner = { id: "k", full_name: "Personne Alpha", role: "owner", hourly_rate: 51 };
  const taxProfile = { fixedWeeklyHours: 40, fixedPayStart: "2026-01-04", eiExempt: true };
  // Opening = cumulative − period, as printed on the stub.
  const opening = {
    grossIncome: 55080, regularEarnings: 55080, hoursYtd: 1080, vacationPay: 2203.2,
    federalTax: 6342.57, quebecTax: 7432.56, rrqEmployee: 3355.56, rqapEmployee: 236.79,
    pensionableIncomeRRQ: 55080, insurableIncomeRQAP: 55080, labourStandardsIncome: 55080,
  };
  const employer = { annualPayrollEstimate: 0, fssCategory: "general", cnesstRate: 0.0317, workforceSkillsFundApplicable: false };
  const talon = computeEmployeeWeekTalon({ profile: owner, jobs: [], opening, weekDate: "2026-10-04", taxProfile, employer, includePhone: true, includeStorage: true });

  it("pays the fixed hours with no job, and every deduction to the cent", () => {
    expect(talon.fixedPay).toBe(true);
    expect(talon.ccqAmounts).toBeNull();
    expect(talon.result.gross.total).toBe(2040);
    const e = talon.result.employee;
    expect(e.federalTax).toBe(234.91);
    expect(e.quebecTax).toBe(275.28);
    expect(e.rrq.total).toBe(124.28);
    expect(e.ei).toBe(0);
    expect(e.rqap).toBe(8.77);
    expect(e.totalDeductions).toBe(643.24);
    expect(payTotals(talon.result, talon.ccqAmounts, talon.reimb).netPlusReimb).toBeCloseTo(1396.76, 2);
    expect(talon.result.employer.ei).toBe(0);
  });

  it("advances the stub's cumulatives (Salaire régulier, Heures, Vacances, RRQ, RQAP)", () => {
    const closing = buildClosing({ opening, result: talon.result, ccq: talon.ccqAmounts, reimb: talon.reimb, pay: talon.pay });
    expect(closing).toMatchObject({
      grossIncome: 57120, regularEarnings: 57120, hoursYtd: 1120, vacationPay: 2284.8,
      federalTax: 6577.48, quebecTax: 7707.84, rrqEmployee: 3479.84, rqapEmployee: 245.56, vacancesCcq: 0,
    });
  });

  it("ignores the hours of any job entered that week but still reimburses its km", () => {
    const withJob = computeEmployeeWeekTalon({ profile: { ...owner, km_rate: 0.65 }, jobs: [{ ...jobs[0], job_date: "2026-10-05" }], opening, weekDate: "2026-10-04", taxProfile, employer });
    expect(withJob.result.gross.total).toBe(2040);
    expect(withJob.reimb.km).toBeCloseTo(6.5, 6);
  });

  it("EI exemption alone: a job-paid employee pays no EI premium", () => {
    const paid = computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-09-27", taxProfile: { eiExempt: true } });
    expect(paid.result.employee.ei).toBe(0);
    expect(paid.result.employer.ei).toBe(0);
    expect(computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-09-27" }).result.employee.ei).toBeGreaterThan(0);
  });

  it("RRQ exemption: no RRQ, employee or employer; EI, RQAP and the taxable base are unchanged", () => {
    const regular = computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-09-27" });
    const exempt = computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-09-27", taxProfile: { rrqExempt: true } });
    expect(regular.result.employee.rrq.total).toBeGreaterThan(0);
    expect(exempt.result.employee.rrq.total).toBe(0);
    expect(exempt.result.employer.rrq).toBe(0);
    expect(exempt.result.employee.ei).toBe(regular.result.employee.ei);
    expect(exempt.result.employee.rqap).toBe(regular.result.employee.rqap);
    expect(exempt.pay.rrqExempt).toBe(true);
  });
});

describe("fixed weekly pay — printed stub", () => {
  const owner = { id: "k", full_name: "Personne Alpha", role: "owner", hourly_rate: 51, employee_number: "01" };
  const taxProfile = { fixedWeeklyHours: 40, fixedPayStart: "2026-01-04", eiExempt: true };
  const opening = { grossIncome: 55080, regularEarnings: 55080, hoursYtd: 1080, vacationPay: 2203.2, federalTax: 6342.57, quebecTax: 7432.56, rrqEmployee: 3355.56, rqapEmployee: 236.79, pensionableIncomeRRQ: 55080, insurableIncomeRQAP: 55080, labourStandardsIncome: 55080 };
  const talon = computeEmployeeWeekTalon({ profile: owner, jobs: [], opening, weekDate: "2026-10-04", taxProfile });

  it("aperçu: one « Régulier à taux horaire » line, Vacances 81,60, no CCQ or AE line", () => {
    const model = buildStubModel({ result: talon.result, ytd: opening, pay: talon.pay, reimb: talon.reimb, ccq: talon.ccqAmounts });
    expect(model.gains.map((g) => [g.label, g.unit, g.montant])).toEqual([["Régulier à taux horaire (taux de base)", 40, 2040]]);
    const byLabel = Object.fromEntries(model.sommaire.map((l) => [l.label, l]));
    expect(byLabel.Vacances.per).toBeCloseTo(81.6, 2);
    expect(byLabel.Vacances.cum).toBeCloseTo(2284.8, 2);
    expect(byLabel["Heures travaillées"]).toMatchObject({ per: 40, cum: 1120 });
    expect(Object.keys(byLabel).some((l) => /CCQ|MÉDIC|syndical|AE/.test(l))).toBe(false);
    expect(model.netPlusReimb).toBeCloseTo(1396.76, 2);
  });
});

describe("computeEmployeeWeekTalon safety equipment (V2.4.481)", () => {
  const withReturn = [{ id: "r1", user_id: "u1", job_date: "2026-10-13", depart: "07:00", arrivee: "07:00", fin: "15:00", km_total: 10, return_time_minutes: 75, status: "approved" }];

  it("is paid on every paid hour, return time without social benefits included (25.05 3))", () => {
    const talon = computeEmployeeWeekTalon({ profile, jobs: withReturn, weekDate: "2026-10-11" });
    expect(talon.hours.returnNbHours).toBeGreaterThan(0);
    expect(talon.reimb.safety).toBe(Math.round((talon.hours.totalHours + talon.hours.returnNbHours) * 0.8 * 100) / 100);
    const model = buildStubModel({ result: talon.result, ytd: {}, pay: talon.pay, reimb: talon.reimb, ccq: talon.ccqAmounts });
    const line = model.gains.find((g) => g.label === "Équipement de sécurité");
    expect(line.unit).toBe(talon.hours.totalHours + talon.hours.returnNbHours);
    expect(line.taux).toBeCloseTo(0.8, 2);
  });

  it("does not change the taxes, the 13 % or any CCQ withholding", () => {
    const { ccqAmounts, hours } = computeEmployeeWeekTalon({ profile, jobs: withReturn, weekDate: "2026-10-11" });
    const worked = computeCcqBenefits({ hours: 40, hourlyWage: 50.79 });
    const withReturnHours = computeCcqBenefits({ hours: 40, hourlyWage: 50.79, safetyEquipmentHours: 42 });
    expect(withReturnHours).toEqual({ ...worked, safetyEquipment: 33.6 });
    expect(ccqAmounts.safetyEquipment).toBeGreaterThan(hours.totalHours * 0.8);
  });

  it("takes the amount of the sector for that sector's return time", () => {
    const part = { hours: 10, returnHours: 1, pensionPerHour: 4, employerPerHour: 8, taxablePerHour: 3, safetyPerHour: 0.65 };
    const amounts = computeCcqBenefits({ hours: 40, hourlyWage: 50.79, safetyEquipmentHours: 43, sectorParts: [part] });
    expect(amounts.safetyEquipment).toBe(32.75); // (30 + 2) × 0,80 + (10 + 1) × 0,65
  });
});

describe("computeEmployeeWeekTalon FSS and FDRCMO base (V2.4.481)", () => {
  it("is the wage + the 13 % + the MÉDIC taxable benefit (TP-1015.G 9.8), boni included", () => {
    const employer = { annualPayrollEstimate: 3000000, fssCategory: "general", cnesstRate: 0.02 };
    const { result, ccqAmounts } = computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-09-27", employer, bonus: 100 });
    const base = result.gross.total + ccqAmounts.vacation + ccqAmounts.taxableBenefit;
    expect(ccqAmounts.vacation).toBeGreaterThan(0);
    expect(result.explanation.fss.base).toBeCloseTo(base, 2);
    expect(result.explanation.workforceFund.base).toBeCloseTo(base, 2);
    expect(result.employer.workforceFund).toBeCloseTo(base * 0.01, 2);
  });

  it("stays the wage alone on fixed pay outside the CCQ", () => {
    const { result } = computeEmployeeWeekTalon({ profile, jobs: [], weekDate: "2026-09-27", taxProfile: { fixedWeeklyHours: 40, fixedPayStart: "2026-01-04" } });
    expect(result.explanation.fss.base).toBe(result.gross.total);
  });
});

describe("computeEmployeeWeekTalon expense claims (0189)", () => {
  const week = (expenses) => computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-09-27", expenses });

  it("pays approved expenses back on the talon, untaxed, and lists the claims it pays", () => {
    const withExpense = week({ ids: ["c1", "c2"], total: 45.1 });
    const without = week(null);
    expect(withExpense.reimb.expense).toBe(45.1);
    expect(withExpense.expenseIds).toEqual(["c1", "c2"]);
    expect(without.expenseIds).toEqual([]);
    expect(withExpense.result.employee.federalTax).toBe(without.result.employee.federalTax);
    expect(withExpense.result.gross.total).toBe(without.result.gross.total);
    const paid = (talon) => payTotals(talon.result, talon.ccqAmounts, talon.reimb).netPlusReimb;
    expect(paid(withExpense) - paid(without)).toBeCloseTo(45.1, 6);
    const model = buildStubModel({ result: withExpense.result, ytd: {}, pay: withExpense.pay, reimb: withExpense.reimb, ccq: withExpense.ccqAmounts });
    expect(model.gains.some((g) => g.label === "Remboursement de dépenses" && g.montant === 45.1)).toBe(true);
    const closing = buildClosing({ opening: {}, result: withExpense.result, ccq: withExpense.ccqAmounts, reimb: withExpense.reimb, pay: withExpense.pay });
    expect(closing.otherIncome).toBe(0); // a reimbursement is not income
  });
});

describe("computeEmployeeWeekTalon bonus (0190)", () => {
  const week = (bonus) => computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-09-27", bonus });

  it("adds a taxable bonus to the gross, without the CCQ 13 % or levies, and prints a « Boni » line", () => {
    const withBonus = week(250);
    const without = week(0);
    expect(withBonus.pay.bonus).toBe(250);
    expect(withBonus.result.gross.bonus).toBe(250);
    expect(withBonus.result.gross.total).toBeCloseTo(without.result.gross.total + 250, 6);
    expect(withBonus.result.employee.federalTax).toBeGreaterThan(without.result.employee.federalTax);
    expect(withBonus.result.employee.quebecTax).toBeGreaterThan(without.result.employee.quebecTax);
    expect(withBonus.result.employee.rrq.total).toBeGreaterThan(without.result.employee.rrq.total);
    expect(withBonus.ccqAmounts.vacation).toBe(without.ccqAmounts.vacation);
    expect(withBonus.ccqAmounts.prelevementCcq).toBe(without.ccqAmounts.prelevementCcq);
    const model = buildStubModel({ result: withBonus.result, ytd: {}, pay: withBonus.pay, reimb: withBonus.reimb, ccq: withBonus.ccqAmounts });
    expect(model.gains.some((g) => g.label === "Boni" && g.montant === 250)).toBe(true);
    const closing = buildClosing({ opening: {}, result: withBonus.result, ccq: withBonus.ccqAmounts, reimb: withBonus.reimb, pay: withBonus.pay });
    expect(closing.grossIncome).toBeCloseTo(withBonus.result.gross.total, 2);
  });

  it("ignores a negative or missing bonus", () => {
    expect(week(-10).pay.bonus).toBe(0);
    expect(week(undefined).result.gross.bonus).toBe(0);
  });
});
