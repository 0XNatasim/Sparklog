import { displayName } from "@/lib/display-name";
import { getKilometreBreakdown, minutesBetween } from "./payroll-calculations";
import { ccqWeekNumber, weekEndingSaturdayD, weekStartSundayD } from "./ccq-week";
import { isRegularCrew } from "./live-crew";
import { isOffOn } from "./timeoff";
import { isNonWorkday } from "./workdays";

// « À traiter » (Équipe en direct › V3): every submitted job grouped by employee and day,
// with what the manager decides on that day — overtime proof, supper claim, parking
// receipt — attached to it. Days touched by an anomaly are set apart so the bulk
// « Tout approuver sans anomalie » never approves them.

const dayKey = (userId, date) => `${userId}|${date}`;

function personName(profile, userId) {
  return displayName(profile, String(userId || "").slice(0, 8));
}

// submittedJobs: jobs with status 'submitted'. anomalies: detectJobAnomalies() output.
// evidenceRows: overtime_evidence rows of those jobs. meals / parking: PENDING claims.
export function buildInbox({ submittedJobs = [], profiles = new Map(), anomalies = [], evidenceRows = [], meals = [], parking = [] }) {
  const days = new Map();
  const jobDay = new Map();
  for (const job of submittedJobs) {
    if (job.status !== "submitted") continue;
    const key = dayKey(job.user_id, job.job_date);
    if (!days.has(key)) {
      days.set(key, {
        key, userId: job.user_id, date: job.job_date, jobs: [],
        minutes: 0, km: 0, evidence: [], meals: [], parking: [], anomalies: [],
      });
    }
    const day = days.get(key);
    day.jobs.push(job);
    day.minutes += job.depart && job.fin ? minutesBetween(job.depart, job.fin) : 0;
    day.km += getKilometreBreakdown(job).totalKm;
    jobDay.set(job.id, day);
  }
  for (const day of days.values()) {
    day.jobs.sort((a, b) => String(a.depart || "").localeCompare(String(b.depart || "")) || String(a.id).localeCompare(String(b.id)));
  }

  for (const row of evidenceRows) jobDay.get(row.job_id)?.evidence.push(row);

  // A claim waiting on a day that is not (or no longer) submitted is still listed, apart.
  const orphanClaims = [];
  for (const claim of meals) {
    const day = days.get(dayKey(claim.user_id, claim.job_date));
    if (day) day.meals.push(claim);
    else orphanClaims.push({ kind: "meal", ...claim });
  }
  for (const receipt of parking) {
    const day = jobDay.get(receipt.job_id) || days.get(dayKey(receipt.user_id, receipt.job_date));
    if (day) day.parking.push(receipt);
    else orphanClaims.push({ kind: "parking", ...receipt });
  }

  for (const anomaly of anomalies) {
    const touched = new Set();
    for (const id of anomaly.jobIds || []) {
      const day = jobDay.get(id);
      if (day && !touched.has(day.key)) {
        touched.add(day.key);
        day.anomalies.push(anomaly);
      }
    }
  }

  const byDate = (a, b) => a.date.localeCompare(b.date) || personName(profiles.get(a.userId), a.userId).localeCompare(personName(profiles.get(b.userId), b.userId), "fr");
  const all = [...days.values()].sort(byDate);
  const anomalyDays = all.filter((day) => day.anomalies.length > 0);
  const cleanDays = all.filter((day) => day.anomalies.length === 0);

  // One card per employee who has a submitted day. `days` = their days without anomaly (the days with an anomaly are in
  // « À regarder d'abord »); `weeks` = ALL their submitted days grouped by CCQ week (Sunday → Saturday), anomaly days
  // included, for « Approuver la semaine » (one employee, one whole week, V2.4.433).
  const employeesMap = new Map();
  for (const day of all) {
    if (!employeesMap.has(day.userId)) {
      employeesMap.set(day.userId, { id: day.userId, name: personName(profiles.get(day.userId), day.userId), profile: profiles.get(day.userId) || null, days: [], weeks: [] });
    }
    const emp = employeesMap.get(day.userId);
    if (day.anomalies.length === 0) emp.days.push(day);
    const start = weekStartSundayD(day.date).format("YYYY-MM-DD");
    let week = emp.weeks.find((w) => w.start === start);
    if (!week) {
      week = { key: `${day.userId}|${start}`, start, end: weekEndingSaturdayD(day.date).format("YYYY-MM-DD"), number: ccqWeekNumber(day.date), days: [], jobIds: [], anomalyDays: 0 };
      emp.weeks.push(week);
    }
    week.days.push(day);
    week.jobIds.push(...day.jobs.map((job) => job.id));
    if (day.anomalies.length) week.anomalyDays += 1;
  }
  for (const emp of employeesMap.values()) emp.weeks.sort((a, b) => a.start.localeCompare(b.start));
  const employees = [...employeesMap.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"));

  const pendingClaims = sumBy(all, (day) => day.meals.length + day.parking.length) + orphanClaims.length;
  return {
    anomalyDays,
    employees,
    orphanClaims: orphanClaims.sort((a, b) => String(a.job_date).localeCompare(String(b.job_date))),
    cleanJobIds: cleanDays.flatMap((day) => day.jobs.map((job) => job.id)),
    stats: {
      days: all.length,
      cleanDays: cleanDays.length,
      anomalyDays: anomalyDays.length,
      pendingClaims,
    },
  };
}

function sumBy(list, fn) {
  return list.reduce((sum, item) => sum + fn(item), 0);
}

// The last work day before `date` (YYYY-MM-DD): Monday looks back to Friday, and a CCQ
// holiday (company_holidays) is skipped like a weekend. Kept here for existing imports.
export { lookbackWorkdays, previousWorkday } from "./workdays";

// The CCQ week before the one of `today`: { start: Sunday, end: Saturday, number }.
export function previousWeekBounds(today) {
  const start = weekStartSundayD(today).subtract(7, "day");
  return { start: start.format("YYYY-MM-DD"), end: start.add(6, "day").format("YYYY-MM-DD"), number: ccqWeekNumber(start) };
}

// « Pas soumis · semaine précédente »: one row per employee and day of the previous CCQ week that still has a job not
// submitted (saved, or returned for correction) — paused people included, their draft blocks the payroll week — or a
// work day with no job at all for someone of the regular crew who was not off.
// → [{ key, id, name, date, hasJobs, count }] sorted by name then day.
export function previousWeekUnsubmitted({ people = [], jobs = [], timeOff = [], holidays = [], today }) {
  const { start } = previousWeekBounds(today);
  const byDay = new Map();
  for (const job of jobs) {
    const key = dayKey(job.user_id, job.job_date);
    const day = byDay.get(key) || { total: 0, pending: 0 };
    day.total += 1;
    if (job.status === "saved" || job.status === "updated") day.pending += 1;
    byDay.set(key, day);
  }
  const offRows = timeOff.filter((row) => !row.start_time);
  const rows = [];
  for (let i = 0; i < 7; i += 1) {
    const date = weekStartSundayD(start).add(i, "day").format("YYYY-MM-DD");
    const workday = !isNonWorkday(date, holidays);
    for (const person of people) {
      const key = dayKey(person.id, date);
      const day = byDay.get(key);
      const noJob = !day && workday && !person.is_paused && isRegularCrew(person, date)
        && !offRows.some((row) => row.user_id === person.id && isOffOn(row, date));
      if (!day?.pending && !noJob) continue;
      rows.push({ key, id: person.id, name: displayName(person, person.id), date, hasJobs: Boolean(day), count: day?.pending || 0 });
    }
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, "fr") || a.date.localeCompare(b.date));
}

// push_approved_batch's per-job results → how many were approved and which ones changed
// under the manager (edited since, already claimed…) and must be looked at again.
export function approvalOutcome(data, jobIds) {
  if (!Array.isArray(data?.results)) {
    // Older deployments return counts only: trust them only when they cover every job.
    return Number(data?.exported || 0) + Number(data?.skipped || 0) >= jobIds.length
      ? { approved: [...jobIds], stale: [] }
      : { approved: [], stale: [...jobIds] };
  }
  const byId = new Map(data.results.map((row) => [row.job_id, row.outcome]));
  const approved = [];
  const stale = [];
  for (const id of jobIds) {
    const outcome = byId.get(id);
    if (outcome === "exported" || outcome === "already_exported") approved.push(id);
    else stale.push(id);
  }
  return { approved, stale };
}

// « Approuver la sélection » (V2.4.435): the employee-weeks checked in À traiter (keys `${userId}|${start}`), in the order of the
// list. Keys that no longer exist (approved meanwhile, returned) are dropped. → { weeks, jobIds, people }
export function pickedWeeks(employees = [], keys = new Set()) {
  const weeks = [];
  const people = new Set();
  for (const emp of employees) {
    for (const week of emp.weeks || []) {
      if (!keys.has(week.key)) continue;
      weeks.push({ ...week, name: emp.name, userId: emp.id });
      people.add(emp.id);
    }
  }
  return { weeks, jobIds: weeks.flatMap((week) => week.jobIds), people: people.size };
}

// Quick filters of À traiter (V2.4.464). They keep WHOLE employee-weeks, never part of one: « Approuver la semaine » and the
// checked selection approve every submitted day of the week, so a filter must not hide any of them.
export const INBOX_FILTERS = Object.freeze(["all", "current", "previous", "older", "alerts", "claims"]);

const dayClaims = (day) => day.meals.length + day.parking.length;

function weekMatches(week, filter, bounds) {
  if (filter === "current") return week.start >= bounds.current;
  if (filter === "previous") return week.start === bounds.previous;
  if (filter === "older") return week.start < bounds.previous;
  if (filter === "alerts") return week.anomalyDays > 0;
  if (filter === "claims") return week.days.some((day) => dayClaims(day) > 0);
  return true;
}

// The same inbox limited to the employee-weeks `filter` keeps; `today` (YYYY-MM-DD) says which week is the current one.
export function filterInbox(inbox, filter, today) {
  if (!inbox || !filter || filter === "all") return inbox;
  const bounds = { current: weekStartSundayD(today).format("YYYY-MM-DD"), previous: previousWeekBounds(today).start };
  const employees = [];
  for (const emp of inbox.employees) {
    const weeks = emp.weeks.filter((week) => weekMatches(week, filter, bounds));
    if (!weeks.length) continue;
    const kept = new Set(weeks.flatMap((week) => week.days));
    employees.push({ ...emp, weeks, days: emp.days.filter((day) => kept.has(day)) });
  }
  const kept = new Set(employees.flatMap((emp) => emp.weeks.flatMap((week) => week.days)));
  const cleanDays = employees.flatMap((emp) => emp.days);
  // A claim waiting apart has no submitted day: it follows its own date, and never shows under « Avec alertes ».
  const orphanClaims = inbox.orphanClaims.filter((claim) => filter === "claims" || (filter !== "alerts"
    && weekMatches({ start: weekStartSundayD(claim.job_date).format("YYYY-MM-DD") }, filter, bounds)));
  return {
    ...inbox,
    employees,
    anomalyDays: inbox.anomalyDays.filter((day) => kept.has(day)),
    orphanClaims,
    cleanJobIds: cleanDays.flatMap((day) => day.jobs.map((job) => job.id)),
    stats: { ...inbox.stats, cleanDays: cleanDays.length },
  };
}

// Employee-weeks each filter keeps: { all, current, previous, older, alerts, claims }.
export function filterCounts(inbox, today) {
  return Object.fromEntries(INBOX_FILTERS.map((filter) => [filter, sumBy(filterInbox(inbox, filter, today)?.employees || [], (emp) => emp.weeks.length)]));
}

// Totals of one employee-week, for its line in the compact list.
export function weekSummary(week) {
  return {
    days: week.days.length,
    minutes: sumBy(week.days, (day) => day.minutes),
    km: sumBy(week.days, (day) => day.km),
    claims: sumBy(week.days, dayClaims),
    alerts: week.anomalyDays,
  };
}
