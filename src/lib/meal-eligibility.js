import { dailyRegularMinutesFor, dayWorkMinutesWithoutReturn, getKilometreBreakdown, isMealEligible, isResidentialSector, MEAL_AMOUNT, minutesBetween, RESIDENTIAL_MEAL_AMOUNT } from "./payroll-calculations";

// Supper (30 $): 2 h 15 of overtime in the day (1.5× or 2×, both count) = at least 10 h 15
// of paid work, any day of the week (never for « 4 jours de 10 h »), return time never counted. Decided from the day's jobs.
// A day whose last sheet is residential (RES / RESL) follows that convention instead: 17 $ on receipt from more than 10 h of
// work (18.05 3) b)). Database twin: reconcile_overtime_meal (0198).
export function isResidentialDay(dayJobs) {
  const last = (dayJobs || []).filter((job) => job?.depart && job?.fin)
    .sort((a, b) => `${a.depart}`.slice(0, 5).localeCompare(`${b.depart}`.slice(0, 5)) || String(a.id || "").localeCompare(String(b.id || "")))
    .pop();
  return isResidentialSector(last?.sector);
}

export function mealAmountFor(dayJobs) {
  return isResidentialDay(dayJobs) ? RESIDENTIAL_MEAL_AMOUNT : MEAL_AMOUNT;
}

// Translation key of the rule shown next to a supper to review.
export function mealThresholdKey(dayJobs) {
  return isResidentialDay(dayJobs) ? "meal.check.thresholdResidential" : "meal.check.threshold";
}

export function mealDecision(dayJobs, jobDate, profile) {
  const dailyWorkMinutes = dayWorkMinutesWithoutReturn(dayJobs, { firstTripUnpaid: Boolean(profile?.first_trip_unpaid) });
  return { dailyWorkMinutes, eligible: isMealEligible({ jobDate, dailyWorkMinutes, dailyRegularMinutes: dailyRegularMinutesFor(profile), residential: isResidentialDay(dayJobs) }) };
}

// What a manager needs to check a supper: the day's presence (Départ→Fin), the return time and
// its kilometres taken out, the unpaid first trip if any, and the work that decides — the same
// minutes as mealDecision and reconcile_overtime_meal.
export function mealDayBreakdown(dayJobs, jobDate, profile) {
  const jobs = (dayJobs || []).filter((job) => job?.depart && job?.fin);
  let presenceMinutes = 0;
  let returnMinutes = 0;
  let totalKm = 0;
  let returnKm = 0;
  for (const job of jobs) {
    const span = minutesBetween(job.depart, job.fin);
    presenceMinutes += span;
    returnMinutes += Math.min(Math.max(0, Number(job.return_time_minutes) || 0), span);
    const km = getKilometreBreakdown(job);
    totalKm += km.totalKm;
    returnKm += km.returnKm;
  }
  const { dailyWorkMinutes, eligible } = mealDecision(jobs, jobDate, profile);
  return {
    presenceMinutes,
    returnMinutes,
    unpaidTripMinutes: Math.max(0, presenceMinutes - returnMinutes - dailyWorkMinutes),
    workMinutes: dailyWorkMinutes,
    totalKm,
    returnKm,
    eligible,
  };
}

// "Travail 10h15 = présence 11h15 − retour 1h00 (104 km) · 151 km dans la journée"
export function mealBreakdownText(t, b, formatMinutes) {
  const hm = (minutes) => formatMinutes(minutes / 60);
  const parts = [t("meal.check.work", { work: hm(b.workMinutes) })];
  if (b.returnMinutes > 0 || b.unpaidTripMinutes > 0) {
    let detail = `= ${t("meal.check.presence", { presence: hm(b.presenceMinutes) })}`;
    if (b.returnMinutes > 0) detail += ` − ${t("meal.check.return", { time: hm(b.returnMinutes), km: Math.round(b.returnKm) })}`;
    if (b.unpaidTripMinutes > 0) detail += ` − ${t("meal.check.firstTrip", { time: hm(b.unpaidTripMinutes) })}`;
    parts.push(detail);
  }
  return `${parts.join(" ")} · ${t("meal.check.dayKm", { km: Math.round(b.totalKm) })}`;
}
