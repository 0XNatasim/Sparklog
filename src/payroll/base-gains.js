// How the employer's stub prints the pensionable / insurable bases once the yearly ceilings are reached
// (checked against a real stub of a week past both ceilings): « Gains AE » stops at the maximum insurable
// earnings, « Gains RRQ » at the maximum pensionable earnings (MGA), and what lies above the MGA is printed on
// « Gains supplémentaires RRQ2 » (up to the second ceiling, MSGA), the base of the 2e contribution.
// The ledger keeps the raw running totals; this only describes how they are PRINTED. Pure, dollars.

const n = (v) => Number(v) || 0;
const round2 = (v) => Math.round(n(v) * 100) / 100;

function band(opening, closing, shape) {
  const o = shape(n(opening));
  const c = shape(n(closing));
  return { periode: round2(c - o), cumulatif: round2(c) };
}

// opening / closing: ledger snapshots { insurableIncomeEI, pensionableIncomeRRQ }; rules: the pay year's rule set.
export function printedBaseGains(opening = {}, closing = {}, rules) {
  const eiMax = n(rules?.ei?.maxInsurableEarnings);
  const mga = n(rules?.rrq?.ympe);
  const msga = n(rules?.rrq?.tier2?.upperLimit);
  const capped = (max) => (x) => (max > 0 ? Math.min(Math.max(x, 0), max) : Math.max(x, 0));
  return {
    ei: band(opening.insurableIncomeEI, closing.insurableIncomeEI, capped(eiMax)),
    rrq: band(opening.pensionableIncomeRRQ, closing.pensionableIncomeRRQ, capped(mga)),
    rrq2: band(opening.pensionableIncomeRRQ, closing.pensionableIncomeRRQ, (x) => (msga > mga ? Math.max(0, Math.min(x, msga) - mga) : 0)),
  };
}
