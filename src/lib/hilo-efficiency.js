// Statistiques « Efficacité » (V2.4.425, owner's request of 2026-12-16): only the jobs whose installed devices are ALL
// Hilo 4000 W thermostats (EQ000016, read on the Items capture), thermostats installed against the time at the client.
// Efficiency = expected time (thermostats × base minutes) ÷ time at the client. Base = the reference typed for the
// Hilo 4000 W in section 03; without one, the average of the jobs shown (100 % = average pace). Never a guessed figure.
import { weekStartSundayD } from "@/lib/ccq-week";
import { clientMinutes } from "@/lib/device-time";
import { countedDone } from "@/lib/work-order-items";

export const HILO_4000_CODE = "EQ000016";

// One entry per Hilo-4000-only job with a known client time: { id, userId, date, count, client }.
export function hiloOnlyJobs(jobs, items) {
  const byJob = new Map();
  for (const item of items || []) {
    if (!byJob.has(item.job_id)) byJob.set(item.job_id, []);
    byJob.get(item.job_id).push(item);
  }
  const out = [];
  for (const job of jobs || []) {
    const installed = (byJob.get(job.id) || []).filter((i) => countedDone(i) > 0);
    if (!installed.length || installed.some((i) => i.code !== HILO_4000_CODE)) continue;
    const client = clientMinutes(job);
    if (client === null || client <= 0) continue;
    out.push({ id: job.id, userId: job.userId, date: job.date, count: installed.reduce((s, i) => s + countedDone(i), 0), client });
  }
  return out;
}

function summarize(rows, base) {
  const count = rows.reduce((s, r) => s + r.count, 0);
  const client = rows.reduce((s, r) => s + r.client, 0);
  return {
    jobs: rows.length, count, client,
    perThermostat: count ? client / count : null,
    efficiency: base && client ? (count * base) / client : null,
  };
}

// jobs: statsJob rows of the view; items: job_installed_items rows; refMinutes: reference of EQ000016 or null.
export function buildHiloEfficiency({ jobs, items, refMinutes = null }) {
  const rows = hiloOnlyJobs(jobs, items);
  const avg = summarize(rows, null).perThermostat;
  const base = refMinutes || avg;
  const group = (keyOf) => {
    const map = new Map();
    for (const r of rows) {
      const key = keyOf(r);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    }
    return new Map([...map].map(([key, list]) => [key, summarize(list, base)]));
  };
  return {
    base,
    baseSource: refMinutes ? "ref" : (avg ? "average" : null),
    overall: summarize(rows, base),
    byUser: group((r) => r.userId),
    byWeek: group((r) => weekStartSundayD(r.date).format("YYYY-MM-DD")),
  };
}
