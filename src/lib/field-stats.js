// « Statistiques » (Gestion › Équipe): the Google Sheet's Stats tab, computed in the app from the jobs themselves.
// Same model as apps-script-feuille3.js (F3_buildModel_): total = Départ → Fin, route = Départ → Arrivée when the
// Arrivée falls inside [Départ, Fin], terrain = the rest; « % chez le client » (« Efficacité terrain » in the Sheet) = 1 − route ÷ total over those jobs;
// « H > 8 h / jour » = the minutes past 8 h of each person-day (an estimate, the pay is the engine's); the same
// quality alerts (missing hours, arrival outside, long job, speed, route without km, km without route, route share,
// overlap, long day, possible duplicate). KM = the outbound km (km_aller), as the Sheet's « KM » column.
import dayjs from "dayjs";
import { ccqWeekInfo, weekStartSundayD } from "@/lib/ccq-week";
import { locationOn } from "@/lib/location-history";
import { fetchAllRows } from "@/lib/fetch-all";
import { displayName } from "@/lib/display-name";
import { addCalendarDays } from "@/lib/company-time";

export const STATS_LIMITS = Object.freeze({
  dailyRegularMinutes: 480,
  longJobMinutes: 600,
  longDayMinutes: 720,
  maxSpeedKmh: 110,
  minSpeedRouteMinutes: 5,
  maxAlerts: 150,
});

// Approved jobs only, as the Sheet (it holds the approved, exported jobs); « with submitted » adds the jobs waiting for approval.
export const STATS_STATUSES = Object.freeze({ approved: ["approved"], withSubmitted: ["approved", "submitted", "updated"] });

export const NO_ZONE = "__none__";

function clock(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value ?? ""));
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

// A client work order has a number of at least 3 digits (Entrepôt, Formation, Meeting… are internal).
export function isClientOt(ot) {
  return /\d{3,}/.test(String(ot || ""));
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

// One job → the Sheet's job row (minutes from midnight; a Fin at or before Départ ends the next day).
export function statsJob(job) {
  const dep = clock(job.depart);
  let fin = clock(job.fin);
  let arr = clock(job.arrivee);
  if (dep !== null && fin !== null && fin <= dep) fin += 1440;
  if (dep !== null && arr !== null && arr < dep) arr += 1440;
  const valid = dep !== null && fin !== null;
  const total = valid ? fin - dep : 0;
  const arrOk = valid && arr !== null && arr >= dep && arr <= fin;
  const route = arrOk ? arr - dep : 0;
  return {
    id: job.id, userId: job.user_id, date: String(job.job_date || "").slice(0, 10), ot: String(job.ot || "").trim(),
    status: job.status, dep, arr, fin, valid, arrOk, total, route, onsite: arrOk ? fin - arr : total,
    km: num(job.km_aller), kmRet: num(job.km_retour), retMin: num(job.return_time_minutes),
    zoneId: job.zoneId ?? null, warehouseId: job.warehouseId ?? null,
    alerts: [], sev: 0,
  };
}

const ALERT_ORDER = ["red", "orange", "yellow"];
const SEVERITY = { red: 3, orange: 2, yellow: 1 };

// jobs: rows already filtered (period, status, zone, person); names: Map user_id → shown name.
export function buildStatsModel(rawJobs, names = new Map(), limits = STATS_LIMITS) {
  const emps = new Map();
  const days = new Map();
  const weeks = new Map();
  const dupes = new Map();
  const jobs = (rawJobs || []).filter((job) => job?.user_id && job?.job_date).map(statsJob);

  for (const job of jobs) {
    if (!emps.has(job.userId)) {
      emps.set(job.userId, { key: job.userId, name: names.get(job.userId) || "—", jobs: 0, days: new Set(),
        total: 0, route: 0, routeBase: 0, km: 0, otMin: 0, alerts: 0 });
    }
    const e = emps.get(job.userId);
    e.jobs += 1; e.days.add(job.date); e.total += job.total; e.km += job.km;
    if (job.arrOk) { e.route += job.route; e.routeBase += job.total; }

    const dk = `${job.userId}|${job.date}`;
    if (!days.has(dk)) days.set(dk, { userId: job.userId, date: job.date, total: 0, jobs: [] });
    days.get(dk).total += job.total;
    days.get(dk).jobs.push(job);

    const start = weekStartSundayD(job.date).format("YYYY-MM-DD");
    if (!weeks.has(start)) {
      const info = ccqWeekInfo(job.date);
      weeks.set(start, { start, weekNo: info.weekNo, year: info.ccqYear, total: 0, route: 0, routeBase: 0, jobs: 0, byEmp: new Map() });
    }
    const w = weeks.get(start);
    w.total += job.total; w.jobs += 1;
    if (job.arrOk) { w.route += job.route; w.routeBase += job.total; }
    w.byEmp.set(job.userId, (w.byEmp.get(job.userId) || 0) + job.total);

    const dupKey = [job.userId, job.date, job.ot, job.dep, job.fin].join("|");
    if (!dupes.has(dupKey)) dupes.set(dupKey, []);
    dupes.get(dupKey).push(job);
  }

  const flag = (job, level, code, value) => {
    if (job.alerts.some((a) => a.code === code && a.value === value)) return;
    job.alerts.push({ level, code, value });
    job.sev = Math.max(job.sev, SEVERITY[level]);
  };

  for (const j of jobs) {
    if (!j.valid) { flag(j, "red", "missingHours"); continue; }
    if (j.arr !== null && !j.arrOk) flag(j, "red", "arrivalOutside");
    if (j.total > limits.longJobMinutes) flag(j, "orange", "longJob", j.total);
    const speed = j.route >= limits.minSpeedRouteMinutes && isClientOt(j.ot) ? j.km / (j.route / 60) : 0;
    if (speed > limits.maxSpeedKmh) flag(j, "orange", "speed", Math.round(speed));
    if (j.route >= 30 && j.km === 0) flag(j, "yellow", "routeNoKm");
    if (j.km >= 20 && j.arrOk && j.route === 0) flag(j, "yellow", "kmNoRoute");
    if (j.arrOk && j.total >= 30 && j.route / j.total > 0.5) flag(j, "yellow", "routeShare", Math.round((100 * j.route) / j.total));
  }

  for (const day of days.values()) {
    const list = day.jobs.filter((j) => j.valid).sort((a, b) => a.dep - b.dep);
    for (let i = 0; i < list.length; i += 1) {
      for (let k = i + 1; k < list.length && list[k].dep < list[i].fin; k += 1) {
        flag(list[i], "red", "overlap", list[k].ot || "?");
        flag(list[k], "red", "overlap", list[i].ot || "?");
      }
    }
    if (day.total > limits.longDayMinutes) day.jobs.forEach((j) => flag(j, "orange", "longDay", day.total));
    emps.get(day.userId).otMin += Math.max(0, day.total - limits.dailyRegularMinutes);
  }

  for (const list of dupes.values()) {
    if (list.length > 1) list.forEach((j) => flag(j, "red", "duplicate"));
  }

  for (const j of jobs) {
    j.alerts.sort((a, b) => ALERT_ORDER.indexOf(a.level) - ALERT_ORDER.indexOf(b.level));
    if (j.alerts.length) emps.get(j.userId).alerts += 1;
  }

  const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
  const empList = [...emps.values()].map((e) => ({
    ...e,
    dayCount: e.days.size,
    routePct: e.routeBase ? e.route / e.routeBase : null,
    efficiency: e.routeBase ? 1 - e.route / e.routeBase : null,
  })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  const totalMin = sum(jobs, (j) => j.total);
  const counted = jobs.filter((j) => j.arrOk);
  const routeMin = sum(counted, (j) => j.route);
  const routeBase = sum(counted, (j) => j.total);
  const dates = jobs.map((j) => j.date).sort();
  const km = sum(jobs, (j) => j.km);

  const weekList = [...weeks.values()].sort((a, b) => a.start.localeCompare(b.start));
  weekList.forEach((w, i) => {
    const prev = weekList[i - 1];
    w.delta = prev && prev.total ? (w.total - prev.total) / prev.total : null;
  });

  // Hours by weekday (Sunday = 0), route and terrain, and the days worked.
  const weekdays = Array.from({ length: 7 }, (_, dow) => ({ dow, total: 0, route: 0, dates: new Set() }));
  for (const j of jobs) {
    const b = weekdays[dayjs(j.date).day()];
    b.total += j.total; b.route += j.arrOk ? j.route : 0; b.dates.add(j.date);
  }

  const alertJobs = jobs.filter((j) => j.alerts.length)
    .sort((a, b) => b.sev - a.sev || b.date.localeCompare(a.date) || (a.dep || 0) - (b.dep || 0));

  return {
    jobs,
    emps: empList,
    weeks: weekList,
    weekdays: weekdays.map((b) => ({ dow: b.dow, total: b.total, route: b.route, days: b.dates.size })),
    alertJobs,
    kpi: {
      totalMin,
      jobs: jobs.length,
      emps: empList.length,
      personDays: days.size,
      km,
      kmPerJob: jobs.length ? km / jobs.length : 0,
      firstDate: dates[0] || null,
      lastDate: dates[dates.length - 1] || null,
      avgJob: jobs.length ? totalMin / jobs.length : 0,
      avgDay: days.size ? totalMin / days.size : 0,
      jobsPerDay: days.size ? jobs.length / days.size : 0,
      routePct: routeBase ? routeMin / routeBase : null,
      efficiency: routeBase ? 1 - routeMin / routeBase : null,
      otMin: sum(empList, (e) => e.otMin),
      alerts: alertJobs.length,
      critical: alertJobs.filter((j) => j.sev === 3).length,
      quality: jobs.length ? 1 - alertJobs.length / jobs.length : null,
    },
  };
}

// The zone and warehouse IN FORCE on each job's day (employee_location_history, migration 0176), as the Sheet's columns.
export function withLocations(jobs, history) {
  return (jobs || []).map((job) => {
    const loc = locationOn(history, job.user_id, job.job_date);
    return { ...job, zoneId: loc?.zone_id || null, warehouseId: loc?.warehouse_group_id || null };
  });
}

// zone: "" = all, NO_ZONE = jobs without a zone, else a zone id. userId: "" = everybody.
export function filterStatsJobs(jobs, { zone = "", userId = "" } = {}) {
  return (jobs || []).filter((job) => {
    if (zone === NO_ZONE && job.zoneId) return false;
    if (zone && zone !== NO_ZONE && job.zoneId !== zone) return false;
    if (userId && job.user_id !== userId) return false;
    return true;
  });
}

// « 04B Statistiques par zone »: always over every zone (the zone filter does not apply), « Sans zone » last.
export function zoneStats(jobs, zones, warehouses) {
  const zoneName = new Map((zones || []).map((z) => [z.id, z.name]));
  const whName = new Map((warehouses || []).map((w) => [w.id, w.name]));
  const groups = new Map();
  let all = 0;
  for (const raw of jobs || []) {
    const j = statsJob(raw);
    const key = raw.zoneId || NO_ZONE;
    if (!groups.has(key)) groups.set(key, { key, emps: new Set(), whs: new Set(), jobs: 0, total: 0, km: 0, route: 0, routeBase: 0 });
    const g = groups.get(key);
    g.emps.add(j.userId); if (raw.warehouseId) g.whs.add(whName.get(raw.warehouseId) || "—");
    g.jobs += 1; g.total += j.total; g.km += j.km;
    if (j.arrOk) { g.route += j.route; g.routeBase += j.total; }
    all += j.total;
  }
  return [...groups.values()].map((g) => ({
    key: g.key,
    name: g.key === NO_ZONE ? null : (zoneName.get(g.key) || "—"),
    warehouses: [...g.whs].sort((a, b) => a.localeCompare(b)),
    emps: g.emps.size, jobs: g.jobs, total: g.total, km: g.km,
    perJob: g.jobs ? g.total / g.jobs : 0, kmPerJob: g.jobs ? g.km / g.jobs : 0,
    routePct: g.routeBase ? g.route / g.routeBase : null,
    share: all ? g.total / all : 0,
  })).sort((a, b) => (a.key === NO_ZONE) - (b.key === NO_ZONE) || b.total - a.total);
}

// Ranking (« 03 Classement »): the Sheet's sort keys.
export const RANK_SORTS = Object.freeze({
  total: (e) => e.total,
  jobs: (e) => e.jobs,
  days: (e) => e.dayCount,
  perDay: (e) => (e.dayCount ? e.total / e.dayCount : 0),
  perJob: (e) => (e.jobs ? e.total / e.jobs : 0),
  km: (e) => e.km,
  kmPerJob: (e) => (e.jobs ? e.km / e.jobs : 0),
  routePct: (e) => e.routePct ?? -1,
  efficiency: (e) => e.efficiency ?? -1,
  otMin: (e) => e.otMin,
  alerts: (e) => e.alerts,
  name: (e) => e.name,
});

export function rankEmployees(emps, by = "total", asc = false) {
  const f = RANK_SORTS[by] || RANK_SORTS.total;
  return [...(emps || [])].sort((a, b) => {
    const va = f(a);
    const vb = f(b);
    const cmp = typeof va === "string" ? va.localeCompare(vb) : va - vb;
    return (asc ? cmp : -cmp) || b.total - a.total || a.name.localeCompare(b.name);
  });
}

// "8h05" from minutes.
export function formatMinutes(minutes) {
  const m = Math.round(minutes || 0);
  const sign = m < 0 ? "−" : "";
  const abs = Math.abs(m);
  return `${sign}${Math.floor(abs / 60)}h${String(abs % 60).padStart(2, "0")}`;
}

export function formatPercent(ratio, digits = 1) {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return "—";
  return `${(ratio * 100).toFixed(digits).replace(".", ",")} %`;
}

// "HH:MM" of a minutes-from-midnight value (past midnight wraps).
export function formatClock(minutes) {
  if (minutes === null || minutes === undefined) return "—";
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

// The longest period read at once: about six months of jobs (≈ 1000 a week), page by page.
export const STATS_MAX_DAYS = 186;
const JOB_COLUMNS = "id, user_id, job_date, status, ot, depart, arrivee, fin, km_aller, km_retour, return_time_minutes";

// Jobs of [from, to] with the chosen statuses, the names (shown name), the location history, the zones and the warehouses.
export async function loadStatsData(client, { from, to, statuses }) {
  const [jobs, people, history, zones, warehouses] = await Promise.all([
    fetchAllRows(() => client.from("jobs").select(JOB_COLUMNS).gte("job_date", from).lte("job_date", to).in("status", statuses).order("id")),
    client.from("profiles").select("id, full_name, display_name, email"),
    fetchAllRows(() => client.from("employee_location_history").select("id, user_id, zone_id, warehouse_group_id, effective_from").order("id")),
    client.from("work_zones").select("id, name"),
    client.from("employee_groups").select("id, name").eq("is_warehouse", true),
  ]);
  if (jobs.error) throw jobs.error;
  if (people.error) throw people.error;
  // A missing history / zone table (before 0175 / 0176) only leaves the zones empty.
  const names = new Map((people.data || []).map((p) => [p.id, displayName(p)]));
  return {
    jobs: withLocations(jobs.data || [], history.error ? [] : history.data || []),
    names,
    zones: zones.error ? [] : zones.data || [],
    warehouses: warehouses.error ? [] : warehouses.data || [],
    truncated: Boolean(jobs.truncated),
  };
}

// The period of a preset (Sunday → Saturday weeks, as the CCQ pay week), up to today.
export function presetRange(preset, today) {
  const weekStart = weekStartSundayD(today).format("YYYY-MM-DD");
  switch (preset) {
    case "thisWeek": return { from: weekStart, to: today };
    case "lastWeek": return { from: addCalendarDays(weekStart, -7), to: addCalendarDays(weekStart, -1) };
    case "weeks12": return { from: addCalendarDays(weekStart, -77), to: today };
    case "thisMonth": return { from: `${today.slice(0, 7)}-01`, to: today };
    default: return { from: addCalendarDays(weekStart, -21), to: today };
  }
}
