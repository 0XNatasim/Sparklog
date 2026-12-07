import { describe, expect, it } from "vitest";
import { printedBaseGains } from "./base-gains";
import { QUEBEC_2026 } from "./rules/2026";

// Invented figures: only the 2026 public ceilings matter (AE 68 900, MGA 74 600, MSGA 85 000).
describe("printedBaseGains", () => {
  it("stops Gains AE and Gains RRQ at their ceilings and moves the rest to the RRQ2 base", () => {
    const g = printedBaseGains(
      { insurableIncomeEI: 66000, pensionableIncomeRRQ: 73000 },
      { insurableIncomeEI: 69000, pensionableIncomeRRQ: 76000 },
      QUEBEC_2026,
    );
    expect(g.ei).toEqual({ periode: 2900, cumulatif: 68900 });
    expect(g.rrq).toEqual({ periode: 1600, cumulatif: 74600 });
    expect(g.rrq2).toEqual({ periode: 1400, cumulatif: 1400 });
  });

  it("prints nothing new for a week past the ceilings, and the RRQ2 base keeps growing up to the second ceiling", () => {
    const g = printedBaseGains(
      { insurableIncomeEI: 72000, pensionableIncomeRRQ: 79000 },
      { insurableIncomeEI: 75000, pensionableIncomeRRQ: 82000 },
      QUEBEC_2026,
    );
    expect(g.ei).toEqual({ periode: 0, cumulatif: 68900 });
    expect(g.rrq).toEqual({ periode: 0, cumulatif: 74600 });
    expect(g.rrq2).toEqual({ periode: 3000, cumulatif: 7400 });
    const past = printedBaseGains({ pensionableIncomeRRQ: 84000 }, { pensionableIncomeRRQ: 90000 }, QUEBEC_2026);
    expect(past.rrq2).toEqual({ periode: 1000, cumulatif: 10400 }); // second ceiling 85 000
  });

  it("is the plain running total below the ceilings", () => {
    const g = printedBaseGains({ insurableIncomeEI: 1000, pensionableIncomeRRQ: 1000 }, { insurableIncomeEI: 3000.5, pensionableIncomeRRQ: 3100 }, QUEBEC_2026);
    expect(g.ei).toEqual({ periode: 2000.5, cumulatif: 3000.5 });
    expect(g.rrq).toEqual({ periode: 2100, cumulatif: 3100 });
    expect(g.rrq2).toEqual({ periode: 0, cumulatif: 0 });
  });
});
