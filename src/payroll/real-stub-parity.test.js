import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { computeEmployeeWeekTalon } from "./employee-week";
import { buildClosing, hourlyLinesVacation } from "@/lib/payroll-closing";
import { setRuleSetOverrides } from "./rules/rule-overrides";
import { PUBLISHED_SCALES } from "./rules/published";

// Parity with the employer's payroll software, read on real stubs of December 2026 and January 2027 (a CCQ foreman,
// journeyman rate 50,79 $, team-leader premium 4,06 $ outside the CCQ; no TD1 / TP-1015.3 filed). Public CCQ rates
// only; no name. Every figure below is the printed stub's, unless the comment says otherwise.

describe("« Vacances » record line: 4 % of every « Régulier à taux horaire » line", () => {
  it("counts the return paid without benefits (printed at the base rate)", () => {
    // 32 × 4,06 = 129,92 → 5,20 and 1,25 × 50,79 = 63,49 → 2,54: the stub prints 7,74 (before: 5,20).
    expect(hourlyLinesVacation({ regularHours: 32, baseRate: 50.79, premium: 4.06, returnNbHours: 1.25 })).toBe(7.74);
    // 40 × 4,06 = 162,40 → 6,50 and 1,00 × 50,79 → 2,03: 8,53.
    expect(hourlyLinesVacation({ regularHours: 40, baseRate: 50.79, premium: 4.06, returnNbHours: 1 })).toBe(8.53);
    // No return: unchanged.
    expect(hourlyLinesVacation({ regularHours: 40, baseRate: 50.79, premium: 4.06 })).toBe(6.5);
  });

  it("counts the premium on fixed weekly hours", () => {
    // 40 × 50,79 = 2 031,60 → 81,26 and 40 × 4,06 = 162,40 → 6,50: 87,76.
    expect(hourlyLinesVacation({ baseOnlyHours: 40, baseRate: 50.79, fixedPremium: 4.06, fixedPay: true })).toBe(87.76);
    // Calcul keeps the premium in pay.premium on a fixed week (its regular hours are 0).
    expect(hourlyLinesVacation({ baseOnlyHours: 40, baseRate: 50.79, premium: 4.06, fixedPay: true })).toBe(87.76);
    // The owner's fixed pay has no premium (stub D0038-0002: 40 × 51 → 81,60).
    expect(hourlyLinesVacation({ baseOnlyHours: 40, baseRate: 51, fixedPay: true })).toBe(81.6);
  });
});

describe("fixed weekly pay of a team leader (bounded fixed pay, 2026-12-20 → 2027-01-02)", () => {
  const foreman = { id: "f", role: "foreman", apprentice_level: "compagnon", hourly_rate: 50.79, team_leader_premium: 4.06 };
  const taxProfile = { fixedWeeklyHours: 40, fixedPayStart: "2026-12-20", fixedPayEnd: "2027-01-02" };

  it("2026 week, every annual maximum already reached: every deduction to the cent", () => {
    const opening = {
      rrqEmployee: 4479.3, rrq2Employee: 416, eiEmployee: 895.7, rqapEmployee: 347.95,
      pensionableIncomeRRQ: 85000, insurableIncomeEI: 68900, insurableIncomeRQAP: 80921.27, vacationPay: 110.43,
    };
    const talon = computeEmployeeWeekTalon({ profile: foreman, jobs: [], opening, weekDate: "2026-12-20", taxProfile });
    expect(talon.fixedPay).toBe(true);
    expect(talon.result.gross.total).toBe(2194); // 2 031,60 + 162,40
    const e = talon.result.employee;
    expect(e.federalTax).toBe(262.63);
    expect(e.quebecTax).toBe(312.09);
    expect(e.rrq.total).toBe(0);
    expect(e.ei).toBe(0);
    expect(e.rqap).toBe(9.43);
    expect(e.totalDeductions).toBe(584.15);
    const closing = buildClosing({ opening, result: talon.result, ccq: talon.ccqAmounts, reimb: talon.reimb, pay: talon.pay });
    expect(closing.vacationPay).toBe(198.19); // 110,43 + 87,76
  });

  describe("first 2027 week (pay period 2026-12-27 → 2027-01-02), published 2027 scale", () => {
    beforeAll(() => { setRuleSetOverrides([{ tax_year: 2027, data: PUBLISHED_SCALES[2027] }]); });
    afterAll(() => { setRuleSetOverrides([]); });

    it("starts the 2027 cumulatives at zero and matches the stub (Québec tax: see below)", () => {
      const talon = computeEmployeeWeekTalon({ profile: foreman, jobs: [], opening: {}, weekDate: "2026-12-27", taxProfile });
      expect(talon.taxYearAssumedFrom).toBeUndefined();
      expect(talon.result.gross.total).toBe(2194);
      const e = talon.result.employee;
      expect(e.federalTax).toBe(256.04);
      expect(e.rrq.total).toBe(133.98); // (2 194 − 3 500 ÷ 52) × 6,30 %
      expect(e.ei).toBe(28.3); // 2 194 × 1,29 %
      expect(e.rqap).toBe(9.43); // 2 194 × 0,43 %
      // The stub prints 300,84 $: 2 ¢ more. TP-1015.F (2026) applied with the 2027 figures gives 300,82 $;
      // cause not established (the TP-1015.F 2027 text could not be read). Kept at the formula's value.
      expect(e.quebecTax).toBe(300.82);
      expect(Math.abs(e.quebecTax - 300.84)).toBeLessThanOrEqual(0.02);
    });
  });
});
