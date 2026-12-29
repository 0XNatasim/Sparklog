import { toCents, clampToRemaining, money } from "../money.js";

// Pay under Loi R-20 (CCQ construction) is not « rémunération assujettie » (Loi sur les normes du travail,
// art. 39.0.1, 1°; form LE-39.0.2, line 22 subtracts it). Returns the base adjustments with the week's
// CCQ wages taken out of the labour-standards base; every other base is left as is.
export function withoutR20LabourStandards(baseAdjustments, ccqWages) {
  return { ...baseAdjustments, labourStandards: -(Number(ccqWages) || 0) };
}

// Normes du travail (CNT / labour standards) — employer-only (spec step 13).
// Assessable pay per employee is capped annually; contribution stops at the cap.
export function calculateLabourStandards({ eligibleThisPeriod, ytd, rules }) {
  const r = rules.labourStandards;
  const maxCents = toCents(r.maxAssessablePerEmployee);
  const ytdEligible = ytd?.labourStandardsIncome || 0;
  const assessable = clampToRemaining(eligibleThisPeriod, ytdEligible, maxCents);
  const contributionCents = Math.round(assessable * r.rate);
  return {
    employerCents: contributionCents,
    assessableAfter: ytdEligible + assessable,
    explanation: {
      module: "labourStandards",
      rate: r.rate,
      maxAssessablePerEmployee: r.maxAssessablePerEmployee,
      ytdEligibleBefore: money(ytdEligible),
      assessableThisPeriod: money(assessable),
      contribution: money(contributionCents),
    },
  };
}
