// Statistiques › 03 « Temps chez le client par appareil » (V2.4.416, section 03 depuis V2.4.417): the client time of each job (Fin − Arrivée −
// billable return, as section 05) against the devices installed on it (job_installed_items, read on the Field Service
// « Items » capture). Read-only. Reference minutes per device are typed by the manager and kept in this browser.
import { fetchAllRows } from "@/lib/fetch-all";
import { countedDone, missingShortfall, withItemCode } from "@/lib/work-order-items";
import { canonicalEquipmentName } from "@/lib/equipment-names";

// Thermostats of the inventory list: Hilo 4000 W (EQ000016), Hilo floor (EQ000040), Sinopé 3000 W / 4000 W.
export const THERMOSTAT_CODES = Object.freeze(["EQ000016", "EQ000040", "EQ000046", "EQ000047"]);
// The owner's figure (2026-12-15): a CCE (Hilo water-heater controller) takes about 15 min. Every other reference is
// typed in the page (none is guessed).
export const DEFAULT_DEVICE_MINUTES = Object.freeze({ EQ000026: 15 });
export const DEVICE_MINUTES_KEY = "sparklog.deviceMinutes";
export const DEVICE_JOBS_SHOWN = 150;

const isThermostat = (code) => THERMOSTAT_CODES.includes(code);

// Minutes at the client of a statsJob row, or null when the arrival is not inside the job (unknown).
export function clientMinutes(job) {
  if (!job?.arrOk) return null;
  return Math.max(0, job.onsite - (Number(job.retMin) || 0));
}

// A reference value as typed: a positive number of minutes (comma accepted), otherwise null (no reference).
export function parseDeviceMinutes(value) {
  const n = Number(String(value ?? "").trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 && n <= 600 ? n : null;
}

export function readDeviceMinutes(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage?.getItem(DEVICE_MINUTES_KEY) || "null");
    if (saved && typeof saved === "object") {
      return Object.fromEntries(Object.entries(saved).map(([code, v]) => [code, parseDeviceMinutes(v)]).filter(([, v]) => v !== null));
    }
  } catch { /* unreadable = defaults */ }
  return { ...DEFAULT_DEVICE_MINUTES };
}

export function saveDeviceMinutes(refs, storage = globalThis.localStorage) {
  try { storage?.setItem(DEVICE_MINUTES_KEY, JSON.stringify(refs)); } catch { /* private mode: kept for this visit only */ }
}

// Installed items of [from, to] (every job state). A missing table (before 0181) = none.
export async function loadDeviceItems(client, { from, to }) {
  const read = (columns) => fetchAllRows(() => client.from("job_installed_items")
    .select(columns)
    .gte("job_date", from).lte("job_date", to)
    .order("id"));
  const base = "id, job_id, user_id, job_date, code, name, done";
  let { data, error } = await read(`${base}, shortfall, missing`);
  // Before 0185 there is no shortfall column: read without it.
  if (error && missingShortfall(error)) ({ data, error } = await read(base));
  if (error) {
    if (error.code === "42P01" || /job_installed_items/.test(error.message || "")) return [];
    throw error;
  }
  return (data || []).map(withItemCode);
}

const deviceKey = (item) => item.code || `?${String(item.name || "").trim().toLowerCase()}`;

// jobs: statsJob rows already filtered (period, status, zone, person); items: rows of job_installed_items;
// refs: { code: minutes }. Only jobs that have an Items list count.
export function buildDeviceTime({ jobs, items, names = new Map(), refs = {} }) {
  const byJob = new Map();
  for (const item of items || []) {
    if (!byJob.has(item.job_id)) byJob.set(item.job_id, []);
    byJob.get(item.job_id).push(item);
  }

  const rows = [];
  const devices = new Map();
  for (const job of jobs || []) {
    const list = byJob.get(job.id);
    if (!list) continue;
    const merged = new Map();
    for (const item of list) {
      const key = deviceKey(item);
      if (!merged.has(key)) merged.set(key, { key, code: item.code || null, name: item.code ? canonicalEquipmentName(item.code, item.name) : item.name, done: 0 });
      merged.get(key).done += countedDone(item);
    }
    const installed = [...merged.values()].filter((d) => d.done > 0);
    const client = clientMinutes(job);
    const thermostats = installed.filter((d) => isThermostat(d.code)).reduce((s, d) => s + d.done, 0);
    const deviceCount = installed.reduce((s, d) => s + d.done, 0);
    const onlyThermostats = thermostats > 0 && thermostats === deviceCount;
    const missingRef = installed.some((d) => !d.code || !refs[d.code]);
    const expected = installed.length && !missingRef ? installed.reduce((s, d) => s + d.done * refs[d.code], 0) : null;
    for (const d of installed) {
      if (!devices.has(d.key)) devices.set(d.key, { key: d.key, code: d.code, name: d.name, done: 0, jobs: 0, aloneJobs: 0, aloneClient: 0, aloneDone: 0 });
      const dev = devices.get(d.key);
      dev.done += d.done;
      dev.jobs += 1;
      // A job with this device alone (a CCE comes with its probe: EQ000031 does not count as another device).
      const others = installed.filter((o) => o.key !== d.key && !(d.code === "EQ000026" && o.code === "EQ000031"));
      if (!others.length && client !== null) { dev.aloneJobs += 1; dev.aloneClient += client; dev.aloneDone += d.done; }
    }
    rows.push({
      id: job.id, userId: job.userId, name: names.get(job.userId) || "—", date: job.date, ot: job.ot,
      client, installed, thermostats, deviceCount, onlyThermostats,
      perThermostat: onlyThermostats && client !== null ? client / thermostats : null,
      expected, gap: expected !== null && client !== null ? client - expected : null,
    });
  }
  rows.sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, "fr"));

  const emps = new Map();
  for (const r of rows) {
    if (!emps.has(r.userId)) emps.set(r.userId, { userId: r.userId, name: r.name, jobs: 0, client: 0, devices: 0, thermostats: 0, thClient: 0, thCount: 0, expClient: 0, expected: 0 });
    const e = emps.get(r.userId);
    e.jobs += 1;
    e.devices += r.deviceCount;
    e.thermostats += r.thermostats;
    if (r.client !== null) e.client += r.client;
    if (r.perThermostat !== null) { e.thClient += r.client; e.thCount += r.thermostats; }
    if (r.gap !== null) { e.expClient += r.client; e.expected += r.expected; }
  }
  const employees = [...emps.values()].map((e) => ({
    ...e,
    perThermostat: e.thCount ? e.thClient / e.thCount : null,
    pace: e.expected ? e.expClient / e.expected : null,
  })).sort((a, b) => a.name.localeCompare(b.name, "fr"));

  const thAll = employees.reduce((acc, e) => ({ client: acc.client + e.thClient, count: acc.count + e.thCount }), { client: 0, count: 0 });
  const deviceList = [...devices.values()].map((d) => ({ ...d, perDevice: d.aloneDone ? d.aloneClient / d.aloneDone : null }))
    .sort((a, b) => b.done - a.done);
  return { rows, employees, devices: deviceList, perThermostat: thAll.count ? thAll.client / thAll.count : null };
}
