import { describe, expect, it } from "vitest";
import { mealsByUser, mealsByUserAndWeek } from "./week-meals";
import { computeEmployeeWeekTalon } from "@/payroll/employee-week";
import { buildClosing, payTotals } from "@/lib/payroll-closing";
import { buildCalculTalon } from "@/lib/calcul-talon";

describe("approved suppers on the talon", () => {
  it("adds up approved claims per employee, never pending or refused ones", () => {
    const map = mealsByUser([
      { user_id: "a", amount: 30, status: "approved" },
      { user_id: "a", amount: "30.00", status: "approved" },
      { user_id: "a", amount: 30, status: "pending" },
      { user_id: "b", amount: 30, status: "rejected" },
    ]);
    expect(map.get("a")).toBe(60);
    expect(map.has("b")).toBe(false);
  });

  it("splits by CCQ week (Sunday → Saturday)", () => {
    const map = mealsByUserAndWeek([
      { user_id: "a", job_date: "2026-12-06", amount: 30, status: "approved" }, // Sunday → week ending 12-12
      { user_id: "a", job_date: "2026-12-12", amount: 30, status: "approved" },
      { user_id: "a", job_date: "2026-12-13", amount: 30, status: "approved" },
    ]);
    expect(map.get("a|2026-12-12")).toBe(60);
    expect(map.get("a|2026-12-19")).toBe(30);
  });

  const profile = { id: "p", role: "employee", apprentice_level: "compagnon", hourly_rate: 50, km_rate: 0.5 };
  const jobs = [{ id: 1, job_date: "2026-12-07", depart: "07:00", arrivee: "07:30", fin: "17:30", km_total: 40, status: "approved" }];

  it("pays the suppers as non-taxable « Autre revenu »: gross, insurable earnings and taxes unchanged", () => {
    const without = computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-12-06" });
    const withMeals = computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-12-06", mealsAmount: 30 });
    expect(withMeals.reimb.meals).toBe(30);
    expect(withMeals.result.gross.total).toBe(without.result.gross.total);
    expect(withMeals.result.employee.federalTax).toBe(without.result.employee.federalTax);
    expect(withMeals.result.employee.quebecTax).toBe(without.result.employee.quebecTax);
    const a = payTotals(without.result, without.ccqAmounts, without.reimb);
    const b = payTotals(withMeals.result, withMeals.ccqAmounts, withMeals.reimb);
    expect(Math.round((b.netPlusReimb - a.netPlusReimb) * 100) / 100).toBe(30);

    const closeA = buildClosing({ opening: { otherIncome: 100 }, result: without.result, ccq: without.ccqAmounts, reimb: without.reimb, pay: without.pay });
    const closeB = buildClosing({ opening: { otherIncome: 100 }, result: withMeals.result, ccq: withMeals.ccqAmounts, reimb: withMeals.reimb, pay: withMeals.pay });
    expect(Math.round((closeB.otherIncome - closeA.otherIncome) * 100) / 100).toBe(30);
    expect(closeB.insurableIncomeEI).toBeGreaterThan(0);
    expect(closeB.insurableIncomeEI).toBe(closeA.insurableIncomeEI);
    expect(closeB.insurableIncomeRQAP).toBe(closeA.insurableIncomeRQAP);
  });

  it("prints a « Repas (souper) » line on the Calcul talon", () => {
    const talon = computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-12-06", mealsAmount: 60 });
    const closing = buildClosing({ opening: {}, result: talon.result, ccq: talon.ccqAmounts, reimb: talon.reimb, pay: talon.pay });
    const out = JSON.stringify(buildCalculTalon({ ...talon, ccq: talon.ccqAmounts, opening: {}, closing }));
    expect(out).toContain("Repas (souper)");
  });

  it("a bad amount is 0", () => {
    expect(computeEmployeeWeekTalon({ profile, jobs, weekDate: "2026-12-06", mealsAmount: "x" }).reimb.meals).toBe(0);
  });
});
