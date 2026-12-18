// Inventaire › Appareils installés (V2.4.398): the products read on the Field Service « Items » captures (0181),
// for one week (Sunday → Saturday), by employee, by day, by product and by job. Read-only; managers read
// job_installed_items through its RLS. Every job state counts (a draft is shown with its state).
import { fetchAllRows } from "@/lib/fetch-all";
import { displayName } from "@/lib/display-name";
import { countedDone, missingShortfall, withItemCode } from "@/lib/work-order-items";

const CHUNK = 200;

async function readByIds(client, table, columns, ids) {
  const rows = [];
  const list = [...new Set(ids)];
  for (let i = 0; i < list.length; i += CHUNK) {
    const { data, error } = await client.from(table).select(columns).in("id", list.slice(i, i + CHUNK));
    if (error) throw error;
    rows.push(...(data || []));
  }
  return rows;
}

// { items, jobs, people } of the week [from, to]. A missing table (before 0181) = nothing.
export async function loadInstalledWeek(client, { from, to }) {
  const read = (columns) => fetchAllRows(() => client.from("job_installed_items")
    .select(columns)
    .gte("job_date", from).lte("job_date", to)
    .order("id"));
  const columns = "id, job_id, user_id, job_date, position, code, name, done, planned";
  let { data, error } = await read(`${columns}, shortfall, missing`);
  // Before 0185 there is no shortfall column: read without it.
  if (error && missingShortfall(error)) ({ data, error } = await read(columns));
  if (error) {
    if (error.code === "42P01" || /job_installed_items/.test(error.message || "")) return { items: [], jobs: [], people: [] };
    throw error;
  }
  const items = (data || []).map(withItemCode);
  if (!items.length) return { items, jobs: [], people: [] };
  const [jobs, people] = await Promise.all([
    readByIds(client, "jobs", "id, user_id, job_date, ot, depart, status", items.map((row) => row.job_id)),
    readByIds(client, "profiles", "id, full_name, display_name, email", items.map((row) => row.user_id)),
  ]);
  return { items, jobs, people };
}

const productKey = (item) => item.code || String(item.name || "").trim().toLowerCase();

// Employees who have installed products this week, for the filter (sorted by shown name).
export function reportEmployees(items, people) {
  const byId = new Map((people || []).map((p) => [p.id, p]));
  const ids = [...new Set((items || []).map((row) => row.user_id))];
  return ids.map((id) => ({ id, name: displayName(byId.get(id)) || "—" }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

// The report of the rows kept by { userId, day } (empty = all). `days` = the 7 dates of the week.
export function buildInstalledReport({ items, jobs, people, days, userId = "", day = "" }) {
  const jobById = new Map((jobs || []).map((j) => [j.id, j]));
  const personById = new Map((people || []).map((p) => [p.id, p]));
  const nameOf = (id) => displayName(personById.get(id)) || "—";
  const kept = (items || []).filter((row) => (!userId || row.user_id === userId) && (!day || row.job_date === day));
  const dayIndex = new Map(days.map((d, i) => [d, i]));

  const employees = new Map();
  const products = new Map();
  const fiches = new Map();
  const totals = { byDay: days.map(() => 0), done: 0, planned: 0 };

  for (const row of kept) {
    const done = countedDone(row);
    const planned = Number(row.planned) || 0;
    const i = dayIndex.get(row.job_date);

    if (!employees.has(row.user_id)) employees.set(row.user_id, { userId: row.user_id, name: nameOf(row.user_id), byDay: days.map(() => 0), done: 0, planned: 0, jobs: new Set() });
    const emp = employees.get(row.user_id);
    if (i != null) emp.byDay[i] += done;
    emp.done += done;
    emp.planned += planned;
    emp.jobs.add(row.job_id);

    const key = productKey(row);
    if (!products.has(key)) products.set(key, { key, code: row.code || null, name: row.name, done: 0, planned: 0 });
    const product = products.get(key);
    product.done += done;
    product.planned += planned;

    if (!fiches.has(row.job_id)) {
      const job = jobById.get(row.job_id) || {};
      fiches.set(row.job_id, { jobId: row.job_id, date: row.job_date, userId: row.user_id, name: nameOf(row.user_id), ot: job.ot || "", depart: job.depart || "", status: job.status || "", items: [], done: 0, planned: 0 });
    }
    const fiche = fiches.get(row.job_id);
    fiche.items.push({ position: row.position, code: row.code || null, name: row.name, done, planned, shortfall: row.shortfall || null, missing: row.missing ?? null });
    fiche.done += done;
    fiche.planned += planned;

    if (i != null) totals.byDay[i] += done;
    totals.done += done;
    totals.planned += planned;
  }

  const byName = (a, b) => a.name.localeCompare(b.name, "fr");
  return {
    employees: [...employees.values()].map(({ jobs: set, ...rest }) => ({ ...rest, jobCount: set.size })).sort(byName),
    // Most installed first; known codes before unknown names on a tie.
    products: [...products.values()].sort((a, b) => b.done - a.done || (a.code ? 0 : 1) - (b.code ? 0 : 1) || a.name.localeCompare(b.name, "fr")),
    fiches: [...fiches.values()].map((f) => ({ ...f, items: f.items.sort((a, b) => a.position - b.position) }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "fr") || String(a.depart).localeCompare(String(b.depart))),
    totals,
  };
}
