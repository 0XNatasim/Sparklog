// Approved supper claims (meal_claims) of a period, added up per employee: paid on the talon (« Autre revenu »,
// non-taxable), like the employer's payroll software (owner request 2026-12-18). Pending or refused claims are never paid.
import { fetchAllRows } from "@/lib/fetch-all";

export const PAID_MEAL_STATUSES = ["approved"];

// rows → Map(user_id → total $, whole cents). Rows of another status are ignored.
export function mealsByUser(rows) {
  const out = new Map();
  for (const row of rows || []) {
    if (!row?.user_id || !PAID_MEAL_STATUSES.includes(row.status)) continue;
    const amount = Number(row.amount) || 0;
    if (amount <= 0) continue;
    out.set(row.user_id, Math.round(((out.get(row.user_id) || 0) + amount) * 100) / 100);
  }
  return out;
}

// Approved claims dated from..to (inclusive). A failed read throws (a talon must not silently drop a supper).
export async function loadWeekMeals(client, { from, to }) {
  const { data, error } = await fetchAllRows(() => client.from("meal_claims")
    .select("id, user_id, job_date, amount, status")
    .in("status", PAID_MEAL_STATUSES).gte("job_date", from).lte("job_date", to).order("id"));
  if (error) throw error;
  return mealsByUser(data);
}

// Map(user_id → total) of a range, split by CCQ week (Sunday → Saturday, key = the Saturday).
export function mealsByUserAndWeek(rows) {
  const out = new Map();
  for (const row of rows || []) {
    if (!row?.job_date) continue;
    const d = new Date(`${row.job_date}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7));
    const key = `${row.user_id}|${d.toISOString().slice(0, 10)}`;
    const amount = mealsByUser([row]).get(row.user_id) || 0;
    if (amount) out.set(key, Math.round(((out.get(key) || 0) + amount) * 100) / 100);
  }
  return out;
}
