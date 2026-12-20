import dayjs from "dayjs";

// ─────────────────────────────────────────────────────────────────────────────
// CCQ pay-week helpers — one source of truth for the app.
//
// The CCQ pay week runs SUNDAY → SATURDAY, keyed by the Saturday that ends it
// (the same grouping used by the manager dashboard, the payroll engine and the CCQ
// export). Week NUMBERS count the pay dates of the year (see ccqWeekInfo).
// ─────────────────────────────────────────────────────────────────────────────

// The Saturday that ends the CCQ week containing `date` (returns a dayjs).
export function weekEndingSaturdayD(date) {
  const d = dayjs(date);
  return d.add((6 - d.day() + 7) % 7, "day");
}

// The Sunday that starts the CCQ week containing `date` (returns a dayjs).
export function weekStartSundayD(date) {
  return weekEndingSaturdayD(date).subtract(6, "day");
}

// Week NUMBER of a pay week = the rank of its pay date in the pay year, like the federal pay periods (owner's
// decision 2026-12-20): the week is paid the Thursday after its Saturday (+5 days, payDateFor) and week 1 is the
// one paid on the FIRST THURSDAY of the year. Work week 2026-12-27 → 2027-01-02 is paid 2027-01-07: week 1 of 2027;
// work week 2026-12-20 → 12-26 is paid 2026-12-31: week 53 of 2026 (2026 has 53 Thursdays).
// Same numbers as before for every week of 2026 (D0033-0007: 2026-08-30 → 09-05 is week 37).
function firstThursdayOf(year) {
  const jan1 = dayjs(new Date(year, 0, 1));
  return jan1.add((4 - jan1.day() + 7) % 7, "day");
}

// Week number + pay year (`ccqYear`, the year of the pay date) of the week containing `date`.
export function ccqWeekInfo(date) {
  const payDate = weekEndingSaturdayD(date).add(5, "day");
  const year = payDate.year();
  const weekNo = Math.round(payDate.diff(firstThursdayOf(year), "day") / 7) + 1;
  return { weekNo, ccqYear: year };
}

// Convenience: just the CCQ week number for a date.
export function ccqWeekNumber(date) {
  return ccqWeekInfo(date).weekNo;
}
