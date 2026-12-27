import { describe, expect, it } from "vitest";
import { computeEmployeeWeekTalon } from "./employee-week.js";
import { calculatePayroll } from "./engine/calculatePayroll.js";
import { withoutR20LabourStandards } from "./employer/labour-standards.js";

// Loi sur les normes du travail, art. 39.0.1 « rémunération assujettie », 1°: pay under Loi R-20 (CCQ) is excluded.
const profile = { full_name: "Personne Exemple", role: "employee", hourly_rate: 50.79, km_rate: 0.65, apprentice_level: "compagnon", union_association: "FTQ" };
const day = (date, fin) => ({ id: date, user_id: "u1", job_date: date, depart: "07:00", arrivee: "07:00", fin, km_total: 0, status: "approved" });
const jobs = [day("2026-09-28", "15:00"), day("2026-09-29", "18:00")]; // 8 h, then 11 h with overtime
const week = (extra = {}) => computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-09-27", ...extra });

describe("labour standards contribution (CNT)", () => {
  it("is zero on a CCQ week, overtime included, and the cumulative does not move", () => {
    const { result } = week({ opening: { labourStandardsIncome: 5000 } });
    expect(result.gross.total).toBeGreaterThan(19 * 50.79); // some hours were majorées
    expect(result.employer.labourStandards).toBe(0);
    expect(result.ytdAfter.labourStandardsIncome).toBe(500000); // cents
  });

  it("is zero on return time paid without benefits", () => {
    const { result, pay } = week({ hourAdjustment: { returnMinutes: 90 } });
    expect(pay.returnNbHours).toBe(1.5);
    expect(result.employer.labourStandards).toBe(0);
  });

  it("is zero on a week with a sheet of another sector", () => {
    const { result, pay } = week({ jobs: [jobs[0], { ...jobs[1], sector: "RES" }] });
    expect(pay.sectors.length).toBe(2);
    expect(result.employer.labourStandards).toBe(0);
  });

  it("changes no other base: same deductions and same other employer contributions", () => {
    const input = {
      taxYear: 2026, provinceOfEmployment: "QC", payPeriod: { frequency: "weekly" }, employee: {}, ytd: {},
      employer: { annualPayrollEstimate: 0, fssCategory: "general", cnesstRate: 0.03 }, earnings: [{ type: "regular", amount: 1500 }],
    };
    const adjustments = { insurableEI: 195, insurableRQAP: 195, pensionable: 300, taxableQuebec: 100, taxableFederal: 50 };
    const before = calculatePayroll({ ...input, baseAdjustments: adjustments });
    const after = calculatePayroll({ ...input, baseAdjustments: withoutR20LabourStandards(adjustments, 1500) });
    expect(before.employer.labourStandards).toBe(0.9);
    expect(after.employer.labourStandards).toBe(0);
    expect(after.employee).toEqual(before.employee);
    for (const key of ["rrq", "ei", "rqap", "fss", "cnesst", "workforceFund"]) expect(after.employer[key], key).toEqual(before.employer[key]);
  });

  it("stays due on a boni, on fixed pay outside the CCQ and for office staff", () => {
    expect(week({ bonus: 1000 }).result.employer.labourStandards).toBe(0.6); // 1 000 × 0,06 %
    const fixed = week({ jobs: [], taxProfile: { fixedWeeklyHours: 40, fixedPayStart: "2026-01-04" } });
    expect(fixed.fixedPay).toBe(true);
    expect(fixed.result.employer.labourStandards).toBe(1.22); // 40 × 50,79 × 0,06 %
    expect(week({ profile: { ...profile, role: "admin" } }).result.employer.labourStandards).toBeGreaterThan(0);
  });
});
