import { mealDecision } from "./meal-eligibility";
import { TEN_HOUR_DAY_MINUTES, DAILY_REGULAR_MINUTES, dayFirstTripUnpaidMinutes, getKilometreBreakdown, minutesBetween } from "./payroll-calculations";
import { hoursConfirmed } from "./hours-confirm";
import { isOtherShift } from "./work-shifts";

// « 4 jours de 10 h »: overtime, hence its proof, starts 2 h later.
const TEN_HOUR_EXTRA_MINUTES = TEN_HOUR_DAY_MINUTES - DAILY_REGULAR_MINUTES;

// Default thresholds for the manager's "À vérifier" box. These only flag a job for a
// second look before approval; the database contract still decides what is accepted.
// Managers can change the long-day and kilometre limits in Réglage.
export const ANOMALY_LIMITS = Object.freeze({
  longDayMinutes: 12 * 60,
  highKm: 300,
  overtimeMinutes: 8 * 60,
  // Same checks as the « Contrôle qualité » of the Google Sheet (Stats tab): speed over the route
  // (Départ → Arrivée, outbound km) and a job longer than 10 h.
  maxSpeedKmh: 110,
  // Speed is not checked under 5 min of route (rounded clock times) nor on an internal OT.
  minSpeedRouteMinutes: 5,
  longJobMinutes: 10 * 60,
  // Request of 2026-12-18: a client job under 15 min at the client is flagged (15 min is the minimum).
  minOnSiteMinutes: 15,
  // « KM sans route » from 5 km (was 20 km: Départ = Arrivée with a few km was not flagged).
  kmNoRouteKm: 5,
  // Day schedule of the IC convention, art. 20.02 3): between 6:00 and 18:00.
  dayStartMinutes: 6 * 60,
  dayEndMinutes: 18 * 60,
});

// Anomalies shown in red (not orange) in « À regarder d'abord ».
export const RED_ANOMALIES = Object.freeze(new Set(["zero_on_site"]));

export function isRedAnomaly(anomaly) {
  return RED_ANOMALIES.has(anomaly?.type);
}

// A client work order carries a number of 3+ digits; « Entrepôt », « Formation », « Meeting »… do not.
export function isClientOt(ot) {
  return /\d{3,}/.test(String(ot ?? ""));
}

// « H:MM » → minutes since midnight, or null.
function clock(value) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(value ?? "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// Route-time checks of one job (Départ → Arrivée = travel to the client, « KM » = outbound km only; the
// billable return has its own km). Returns [{ type, ...extra }]. Mirrors the Stats tab of the Google Sheet.
export function routeChecks(job, limits = ANOMALY_LIMITS) {
  const dep = clock(job.depart);
  let fin = clock(job.fin);
  if (dep === null || fin === null) return [];
  if (fin <= dep) fin += 1440; // night job
  const out = [];
  if (fin - dep > limits.longJobMinutes) out.push({ type: "long_job", minutes: fin - dep });
  // Billable return (request of 2026-12-18): return km without return minutes, minutes without km, impossible speed.
  const retMin = Number(job.return_time_minutes) || 0;
  const retKm = Number(job.km_retour) || 0;
  if (retKm > 0 && retMin === 0) out.push({ type: "return_km_no_time", km: retKm });
  if (retMin > 0 && retKm === 0) out.push({ type: "return_time_no_km", minutes: retMin });
  if (retKm > 0 && retMin > 0) {
    const retSpeed = retKm / (retMin / 60);
    if (retSpeed > limits.maxSpeedKmh) out.push({ type: "return_speed", speed: Math.round(retSpeed), km: retKm, minutes: retMin });
  }
  let arr = clock(job.arrivee);
  if (arr === null) return out;
  if (arr < dep) arr += 1440;
  if (arr > fin) {
    out.push({ type: "arrival_outside", arrivee: String(job.arrivee).slice(0, 5) });
    return out;
  }
  // Arrivée = Fin: 0 minute at the client (request of 2026-12-18: a service call where a thermostat was changed
  // cannot take 0 minute). Shown in red.
  if (arr === fin) out.push({ type: "zero_on_site", ot: job.ot || "", arrivee: String(job.arrivee).slice(0, 5) });
  const onSite = fin - arr;
  if (onSite > 0 && onSite < limits.minOnSiteMinutes && isClientOt(job.ot)) {
    out.push({ type: "short_on_site", ot: job.ot || "", minutes: onSite });
  }
  const route = arr - dep;
  const km = Number(job.km_aller) || 0;
  if (route > 0 && route >= limits.minSpeedRouteMinutes && isClientOt(job.ot)) {
    const speed = km / (route / 60);
    if (speed > limits.maxSpeedKmh) out.push({ type: "speed", speed: Math.round(speed), km });
  }
  if (route >= 30 && km === 0) out.push({ type: "route_no_km", minutes: route });
  if (km >= limits.kmNoRouteKm && route === 0) out.push({ type: "km_no_route", km });
  return out;
}

// « Heures en dehors du jour » (request of 2026-12-27: probably entry errors, not to be paid extra). A sheet still marked
// « Jour » that starts before 6:00 or ends after 18:00 on a day with no overtime proof, or that crosses midnight (proof or
// not). A sheet the manager gave another schedule is a confirmed evening / night job: never flagged,
// nor is a sheet whose hours a manager confirmed (« Heures correctes, payer normalement », 0196).
function outOfHoursJobs(dayJobs, limits) {
  const proven = dayJobs.some((job) => job.overtime_evidence_captured);
  return dayJobs.filter((job) => {
    if (isOtherShift(job.shift) || hoursConfirmed(job)) return false;
    const dep = clock(job.depart);
    const fin = clock(job.fin);
    if (dep === null || fin === null) return false;
    if (fin <= dep) return true;
    return !proven && (dep < limits.dayStartMinutes || fin > limits.dayEndMinutes);
  });
}

const REVIEWABLE = new Set(["submitted", "approved"]);

function naiveMinutes(job, time) {
  return Date.parse(`${String(job.job_date).slice(0, 10)}T${String(time).slice(0, 5)}:00Z`) / 60000;
}

// Resolved instants when both jobs have them; otherwise the civil times of the work
// date, wrapping past midnight like the payroll engine.
function interval(job, useInstants) {
  if (useInstants) return [Date.parse(job.started_at) / 60000, Date.parse(job.ended_at) / 60000];
  const start = naiveMinutes(job, job.depart);
  return [start, start + minutesBetween(job.depart, job.fin)];
}

function hasInstants(job) {
  return Boolean(job.started_at && job.ended_at);
}

function sameEntry(a, b) {
  const code = (job) => String(job.ot || "").trim().toLowerCase();
  const time = (value) => String(value || "").slice(0, 5);
  return code(a) === code(b) && time(a.depart) === time(b.depart) && time(a.fin) === time(b.fin);
}

// Submitted jobs first, so the line opens the job the manager can still act on.
function orderedIds(...jobs) {
  return jobs
    .slice()
    .sort((a, b) => (a.status === "submitted" ? 0 : 1) - (b.status === "submitted" ? 0 : 1))
    .map((job) => job.id);
}

// Limits from company_time_settings, falling back to the defaults for missing or
// out-of-range values (e.g. before the columns exist).
export function anomalyLimitsFromSettings(settings) {
  const minutes = Number(settings?.anomaly_long_day_minutes);
  const km = Number(settings?.anomaly_high_km);
  return {
    ...ANOMALY_LIMITS,
    longDayMinutes: minutes >= 60 && minutes <= 1440 ? minutes : ANOMALY_LIMITS.longDayMinutes,
    highKm: km >= 1 && km <= 5000 ? km : ANOMALY_LIMITS.highKm,
  };
}

// Pure detection over submitted/approved jobs. Only anomalies that touch at least one
// submitted job are returned: approved days are already settled.
// `firstTripUnpaidUsers` (Set of user ids with the "first trip unpaid" option) makes the
// overtime-proof threshold count paid time, like the employee screens and the database. `tenHourUsers` (« 4 jours de
// 10 h ») have a threshold 2 h higher: overtime starts after 10 h of work.
export function detectJobAnomalies(jobs, limits = ANOMALY_LIMITS, { firstTripUnpaidUsers = new Set(), tenHourUsers = new Set() } = {}) {
  const days = new Map();
  for (const job of jobs || []) {
    if (!REVIEWABLE.has(job.status) || !job.user_id || !job.job_date || !job.depart || !job.fin) continue;
    const key = `${job.user_id}|${job.job_date}`;
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(job);
  }

  const anomalies = [];
  const add = (type, dayJobs, extra = {}) => {
    if (!dayJobs.some((job) => job.status === "submitted")) return;
    const [first] = dayJobs;
    const jobIds = orderedIds(...dayJobs);
    anomalies.push({ key: `${type}:${jobIds.join(",")}`, type, userId: first.user_id, jobDate: first.job_date, jobIds, ...extra });
  };

  for (const dayJobs of days.values()) {
    dayJobs.sort((a, b) => String(a.depart).localeCompare(String(b.depart)));

    for (let i = 0; i < dayJobs.length; i += 1) {
      for (let j = i + 1; j < dayJobs.length; j += 1) {
        const a = dayJobs[i];
        const b = dayJobs[j];
        if (sameEntry(a, b)) {
          add("duplicate", [a, b], { ot: a.ot || "", depart: a.depart, fin: a.fin });
          continue;
        }
        const useInstants = hasInstants(a) && hasInstants(b);
        const [aStart, aEnd] = interval(a, useInstants);
        const [bStart, bEnd] = interval(b, useInstants);
        const overlap = Math.min(aEnd, bEnd) - Math.max(aStart, bStart);
        if (overlap > 0) add("overlap", [a, b], { minutes: Math.round(overlap) });
      }
    }

    const worked = dayJobs.reduce((sum, job) => sum + minutesBetween(job.depart, job.fin), 0);
    if (worked > limits.longDayMinutes) add("long_day", dayJobs, { minutes: worked });
    const paidWorked = worked - (firstTripUnpaidUsers.has(dayJobs[0].user_id) ? dayFirstTripUnpaidMinutes(dayJobs) : 0);
    if (paidWorked > limits.overtimeMinutes + (tenHourUsers.has(dayJobs[0].user_id) ? TEN_HOUR_EXTRA_MINUTES : 0) && !dayJobs.some((job) => job.overtime_evidence_captured)) {
      add("overtime_no_evidence", dayJobs, { minutes: paidWorked });
    }

    const outside = outOfHoursJobs(dayJobs, limits);
    if (outside.length) {
      add("out_of_hours", outside, {
        times: outside.map((job) => `${String(job.depart).slice(0, 5)}–${String(job.fin).slice(0, 5)}`).join(", "),
        confirmJobs: outside.filter((job) => job.status === "submitted").map(({ id, depart, fin }) => ({ id, depart, fin })),
      });
    }

    for (const job of dayJobs) {
      const { totalKm } = getKilometreBreakdown(job);
      if (totalKm > limits.highKm) add("high_km", [job], { km: totalKm });
      for (const { type, ...extra } of routeChecks(job, limits)) add(type, [job], extra);
    }
  }

  return sortAnomalies(anomalies);
}

export function sortAnomalies(anomalies) {
  return anomalies.sort((a, b) => b.jobDate.localeCompare(a.jobDate) || String(a.userId).localeCompare(String(b.userId)));
}

// « OT déjà utilisé » (migration 0108): `rows` come from the ot_reuse_for_jobs RPC — for each submitted
// job, the other jobs carrying the same OT number (any employee, date or status). One anomaly per
// submitted job. The exact same entry (same employee, day and times) is left to « duplicate » above.
export function otReuseAnomalies(rows, jobs) {
  const byId = new Map((jobs || []).map((job) => [job.id, job]));
  const byJob = new Map();
  for (const row of rows || []) {
    const job = byId.get(row.job_id);
    if (!job || job.status !== "submitted") continue;
    const other = { id: row.other_job_id, user_id: row.other_user_id, job_date: row.other_date, ot: job.ot, depart: row.other_depart, fin: row.other_fin };
    if (other.user_id === job.user_id && String(other.job_date) === String(job.job_date) && sameEntry(job, other)) continue;
    if (!byJob.has(job.id)) byJob.set(job.id, { job, others: [] });
    byJob.get(job.id).others.push({ jobId: row.other_job_id, userId: row.other_user_id, name: row.other_name || "", date: String(row.other_date).slice(0, 10), status: row.other_status });
  }
  return [...byJob.values()].map(({ job, others }) => ({
    key: `ot_reused:${job.id}`,
    type: "ot_reused",
    userId: job.user_id,
    jobDate: job.job_date,
    jobIds: [job.id],
    ot: String(job.ot || "").trim(),
    others,
  }));
}

// « Personne E. · 19 oct. (soumis) ; … » for the anomaly line; at most `max` other jobs, then « +N ».
export function otReuseOthersText(others, { t, formatDate, max = 3 }) {
  const list = (others || []).slice(0, max).map((o) => `${o.name || "?"} · ${formatDate(o.date)} (${t(`status.${o.status}`)})`);
  if ((others || []).length > max) list.push(`+${others.length - max}`);
  return list.join(" ; ");
}

// Anomalies that touch any of the given job ids (a batch about to be approved).
export function anomaliesForJobs(anomalies, jobIds) {
  const ids = new Set(jobIds);
  return anomalies.filter((anomaly) => anomaly.jobIds.some((id) => ids.has(id)));
}

// « Souper manquant »: a submitted day long enough for the 30 $ supper (mealDecision, the rule of the database) with no
// meal_claims row. `claims` = rows with user_id / job_date; `profiles` = Map of id -> { first_trip_unpaid, ten_hour_days, role }.
export function mealMissingAnomalies(jobs, claims, profiles) {
  const have = new Set((claims || []).map((c) => `${c.user_id}|${String(c.job_date).slice(0, 10)}`));
  const days = new Map();
  for (const job of jobs || []) {
    if (!job.user_id || !job.job_date || !job.depart || !job.fin || !REVIEWABLE.has(job.status)) continue;
    const key = `${job.user_id}|${String(job.job_date).slice(0, 10)}`;
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(job);
  }
  const out = [];
  for (const [key, dayJobs] of days) {
    if (have.has(key) || !dayJobs.some((job) => job.status === "submitted")) continue;
    const [first] = dayJobs;
    if (!mealDecision(dayJobs, first.job_date, profiles?.get?.(first.user_id)).eligible) continue;
    const jobIds = dayJobs.map((job) => job.id).sort();
    out.push({ key: `meal_missing:${jobIds.join(",")}`, type: "meal_missing", userId: first.user_id, jobDate: first.job_date, jobIds });
  }
  return out;
}
