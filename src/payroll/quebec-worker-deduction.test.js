import { describe, expect, it } from "vitest";
import { calculateQuebecTax } from "./statutory/quebec-tax";
import { QUEBEC_2026 } from "./rules/2026";

// Revenu Québec TP-1015.F p. 13: worker deduction H = 6 % of the annual gross, at most 1 450 $.
describe("Québec worker deduction (6 %, capped)", () => {
  const deduction = (weeklyCents) =>
    calculateQuebecTax({ taxableThisPeriod: weeklyCents, periodsPerYear: 52, rules: QUEBEC_2026, credits: {} })
      .explanation.workerDeduction;

  it("is 6 % of the annual gross for a small salary (invented: 300 $ a week = 15 600 $ a year)", () => {
    expect(deduction(30000)).toBeCloseTo(936, 2);
  });

  it("is capped at 1 450 $ for a normal salary (invented: 900 $ a week)", () => {
    expect(deduction(90000)).toBeCloseTo(1450, 2);
  });
});
