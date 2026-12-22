// Hours added to / removed from a payroll week before « Comptabiliser » (migration 0167, V2.4.345).
// One row per employee and week (keyed by its Saturday): signed minutes at the simple (1x), 1.5x and double (2x) rate and of return time
// paid without benefits (0172), signed kilometres (0193) + a reason.
import { fetchAllRows } from "@/lib/fetch-all";

export const ADJUSTMENT_RATES = [
  { key: "regular", column: "regular_minutes", field: "regularMinutes", labelKey: "payAdjust.rate.regular" },
  { key: "ot15", column: "ot15_minutes", field: "ot15Minutes", labelKey: "payAdjust.rate.ot15" },
  { key: "ot20", column: "ot20_minutes", field: "ot20Minutes", labelKey: "payAdjust.rate.ot20" },
  { key: "return", column: "return_minutes", field: "returnMinutes", labelKey: "payAdjust.rate.return" },
];
export const MAX_ADJUST_MINUTES = 2400; // 40 h per rate (same bound as the database)

export const MAX_ADJUST_KM = 5000; // same bound as the database

// « 107 », « 107,5 », « -20 km » → signed kilometres, one decimal at most (null = unreadable). Empty = 0.
export function parseAdjustKm(text) {
  const raw = String(text ?? "").trim().toLowerCase().replace(/\s+/g, "").replace(/km$/, "").replace(",", ".");
  if (!raw) return 0;
  if (!/^[+-]?\d{1,4}(\.\d)?$/.test(raw)) return null;
  const value = Number(raw);
  return Math.abs(value) > MAX_ADJUST_KM ? null : value;
}

// Signed kilometres → « +107 km » / « −20,5 km » / « 0 km ».
export function formatAdjustKm(km) {
  const value = Math.round((Number(km) || 0) * 10) / 10;
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${String(Math.abs(value)).replace(".", ",")} km`;
}

// « 1:15 », « -1:15 », « 1h15 », « 1,25 », « 1.25 », « 75m » → signed minutes (null = unreadable). Empty = 0.
export function parseAdjustHours(text) {
  const raw = String(text ?? "").trim().toLowerCase().replace(/\s+/g, "");
  if (!raw) return 0;
  const sign = raw.startsWith("-") ? -1 : 1;
  const body = raw.replace(/^[+-]/, "");
  let minutes = null;
  let m;
  if ((m = /^(\d{1,3})[:h](\d{1,2})$/.exec(body))) {
    if (Number(m[2]) > 59) return null;
    minutes = Number(m[1]) * 60 + Number(m[2]);
  } else if ((m = /^(\d{1,4})m(?:in)?$/.exec(body))) {
    minutes = Number(m[1]);
  } else if ((m = /^(\d{1,3})(?:[.,](\d{1,2}))?h?$/.exec(body))) {
    minutes = Math.round(Number(`${m[1]}.${m[2] || "0"}`) * 60);
  }
  if (minutes === null || minutes > MAX_ADJUST_MINUTES) return null;
  return sign * minutes;
}

// Signed minutes → « +1 h 15 » / « −0 h 30 » / « 0 h 00 ».
export function formatAdjustMinutes(minutes) {
  const value = Math.round(Number(minutes) || 0);
  const abs = Math.abs(value);
  const text = `${Math.floor(abs / 60)} h ${String(abs % 60).padStart(2, "0")}`;
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
}

export const hasHourAdjustment = (row) => Boolean(row) && ADJUSTMENT_RATES.some((rate) => (Number(row[rate.field]) || 0) !== 0);
export const hasAdjustment = (row) => hasHourAdjustment(row) || (Number(row?.km) || 0) !== 0;

// DB row → { regularMinutes, ot15Minutes, ot20Minutes, returnMinutes, km, reason }.
export function adjustmentFromRow(row) {
  return {
    regularMinutes: Number(row.regular_minutes) || 0,
    ot15Minutes: Number(row.ot15_minutes) || 0,
    ot20Minutes: Number(row.ot20_minutes) || 0,
    returnMinutes: Number(row.return_minutes) || 0,
    km: Number(row.km) || 0,
    reason: row.reason || "",
  };
}

// The adjustments of one week: Map user_id → adjustment. A missing table (migration not applied) = none.
export async function fetchWeekAdjustments(client, weekEnd) {
  try {
    const read = (columns) => fetchAllRows(() => client.from("payroll_hour_adjustments").select(columns).eq("week_end", weekEnd).order("user_id"));
    let res = await read("user_id, regular_minutes, ot15_minutes, ot20_minutes, return_minutes, km, reason");
    // Migration 0193 not applied yet: no km column.
    if (res.error) res = await read("user_id, regular_minutes, ot15_minutes, ot20_minutes, return_minutes, reason");
    // Migration 0172 not applied yet: the column is missing, read the three rates only.
    if (res.error) res = await read("user_id, regular_minutes, ot15_minutes, ot20_minutes, reason");
    if (res.error) return new Map();
    return new Map((res.data || []).map((row) => [row.user_id, adjustmentFromRow(row)]));
  } catch {
    return new Map();
  }
}

export async function saveAdjustment(client, { userId, weekEnd, regularMinutes = 0, ot15Minutes = 0, ot20Minutes = 0, returnMinutes = 0, km = 0, reason = "" }) {
  const args = { p_user_id: userId, p_week_end: weekEnd, p_regular: regularMinutes, p_ot15: ot15Minutes, p_ot20: ot20Minutes, p_reason: reason };
  // Sent only when used, so the three rates keep working while migration 0172 is not applied.
  if (returnMinutes) args.p_return = returnMinutes;
  if (km) args.p_km = km; // same for migration 0193
  const { error } = await client.rpc("set_payroll_hour_adjustment", args);
  if (error) throw error;
}
