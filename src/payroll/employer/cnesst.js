import { money, roundCents } from "../money.js";

// CNESST — employer-only, kept separate from the tax engine (spec step 15).
// The rate is employer-file specific (classification-based) with no statutory
// default. Without a rate we do NOT guess: return requires_review (ADR 0001).
//
// Weekly base (construction, sources/cnesst-base-hebdomadaire.md): each week of each worker is insured up to
// the weekly maximum of the year (rules.cnesst.weeklyMaximumInsurable); the rest is the « excédent », not
// assessed. A year without a published maximum, or a pay that is not weekly, is not capped and needs review.
export function calculateCnesst({ assessableThisPeriod, employer, rules, taxYear, frequency = "weekly" }) {
  const grossCents = Math.max(0, assessableThisPeriod || 0);
  const weeklyMax = rules?.cnesst?.weeklyMaximumInsurable?.[taxYear];
  let insurableCents = grossCents;
  let capNote = null;
  if (frequency !== "weekly") capNote = `CNESST weekly maximum applies per week; pay frequency "${frequency}" not capped.`;
  else if (weeklyMax == null) capNote = `No CNESST weekly maximum for ${taxYear}.`;
  else insurableCents = Math.min(grossCents, roundCents(weeklyMax));
  const excessCents = grossCents - insurableCents;

  const rate = employer?.cnesstRate;
  if (rate == null) {
    return {
      employerCents: 0,
      insurableCents,
      excessCents,
      requiresReview: true,
      explanation: {
        module: "cnesst",
        note: "No CNESST rate provided (classification-based, employer-specific). requires_review.",
      },
    };
  }
  const contributionCents = Math.round(insurableCents * rate);
  return {
    employerCents: contributionCents,
    insurableCents,
    excessCents,
    estimated: true,
    requiresReview: Boolean(capNote),
    explanation: {
      module: "cnesst",
      rate,
      gross: money(grossCents),
      weeklyMaximum: weeklyMax ?? null,
      base: money(insurableCents),
      excess: money(excessCents),
      contribution: money(contributionCents),
      note: capNote || "Insurable salary capped at the CNESST weekly maximum (construction weekly base); estimate based on the employer's provisional rate.",
    },
  };
}
