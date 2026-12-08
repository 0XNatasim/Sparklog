import { describe, expect, it } from "vitest";
import { calculateFederalTax } from "./statutory/federal-tax";
import { QUEBEC_2026 } from "./rules/2026";

// CRA T4127 (factor K2, note): once the employee has paid the annual maximum QPP / EI contribution, the federal
// credit uses the annual maximum, not the (zero) contribution of the period × P.
describe("federal tax: credits once the yearly maximums are reached (T4127 K2)", () => {
  const base = { taxableThisPeriod: 290000, periodsPerYear: 52, rules: QUEBEC_2026 }; // invented: 2 900 $ a week
  const noContribution = { rrqBaseCents: 0, eiCents: 0, rqapCents: 1291 };

  it("keeps the QPP base + EI credits at their annual maximums after the ceilings", () => {
    const zeroCredit = calculateFederalTax({ ...base, credits: noContribution });
    const atMax = calculateFederalTax({ ...base, credits: { ...noContribution, rrqMaxReached: true, eiMaxReached: true } });
    // 0,14 × (3 768,30 + 895,70) ÷ 52 × (1 − 16,5 % Québec abatement) = 10,49 $ less tax per week.
    expect((zeroCredit.taxCents - atMax.taxCents) / 100).toBeCloseTo(10.49, 2);
  });

  it("uses the maximum in the week the maximum is reached, and the plain period × P before that", () => {
    const week = { rrqBaseCents: 3000, eiCents: 1000, rqapCents: 1291 };
    const before = calculateFederalTax({ ...base, credits: week });
    const reaching = calculateFederalTax({ ...base, credits: { ...week, rrqMaxReached: true, eiMaxReached: true } });
    expect(reaching.taxCents).toBeLessThan(before.taxCents); // 52 × 30 $ = 1 560 $ < 3 768,30 $ maximum
    const same = calculateFederalTax({ ...base, credits: { ...week, rrqMaxReached: false, eiMaxReached: false } });
    expect(same.taxCents).toBe(before.taxCents);
  });

  it("the RQAP credit follows the same rule", () => {
    const a = calculateFederalTax({ ...base, credits: { rrqBaseCents: 0, eiCents: 0, rqapCents: 0, rqapMaxReached: true } });
    const b = calculateFederalTax({ ...base, credits: { rrqBaseCents: 0, eiCents: 0, rqapCents: 0 } });
    expect(b.taxCents).toBeGreaterThan(a.taxCents);
  });
});
