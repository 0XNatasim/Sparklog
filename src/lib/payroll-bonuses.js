// Boni ajouté à la paie d'une semaine (migration 0190, V2.4.454). One row per employee and week (keyed by its Saturday):
// a dollar amount + a reason, written only by the owner through set_payroll_bonus, refused once the week is posted.
// The bonus is taxable (gross, taxes, RRQ, EI, RQAP) and outside the CCQ layer (no 13 %, no levy, no pension).
import { fetchAllRows } from "@/lib/fetch-all";

export const MAX_BONUS = 50000; // same bound as the database

// « 250 », « 250,50 », « 1 250.5 $ » → amount in dollars (2 decimals); empty = 0; unreadable / out of bounds = null.
export function parseBonusAmount(text) {
  const raw = String(text ?? "").replace(/[\s\u00a0$]/g, "").replace(",", ".");
  if (!raw) return 0;
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value > MAX_BONUS) return null;
  return Math.round(value * 100) / 100;
}

// The bonuses of one week: Map user_id → { amount, reason }. A missing table (migration not applied) = none.
export async function fetchWeekBonuses(client, weekEnd) {
  try {
    const res = await fetchAllRows(() => client.from("payroll_bonuses").select("user_id, amount, reason").eq("week_end", weekEnd).order("user_id"));
    if (res.error) return new Map();
    return new Map((res.data || []).map((row) => [row.user_id, { amount: Number(row.amount) || 0, reason: row.reason || "" }]));
  } catch {
    return new Map();
  }
}

// amount 0 = the bonus is removed.
export async function saveBonus(client, { userId, weekEnd, amount = 0, reason = "" }) {
  const { error } = await client.rpc("set_payroll_bonus", { p_user_id: userId, p_week_end: weekEnd, p_amount: amount, p_reason: reason });
  if (error) throw error;
}
