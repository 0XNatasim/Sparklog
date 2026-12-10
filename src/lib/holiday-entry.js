// Who may enter jobs on a holiday or construction-vacation block (e.g. emergency calls).
// Holidays (company_holidays) refuse every employee entry in the database (enforce_job_entry_window) unless that
// employee has a job_entry_unlocks row for the day. This screen writes / removes those rows for a whole block at once;
// the rows it writes carry HOLIDAY_ENTRY_REASON so removing a person never touches a day unlocked by hand.
import { supabase } from "@/supabaseClient";
import { withTimeout } from "@/lib/utils";
import { calendarBlocks } from "@/lib/ccq-calendar";

export const HOLIDAY_ENTRY_REASON = "holiday-entry";
const MS_DAY = 86400000;

// Every date of the block, start to end included.
export function blockDates(block) {
  const out = [];
  for (let n = Date.parse(`${block.start}T00:00:00Z`); n <= Date.parse(`${block.end}T00:00:00Z`); n += MS_DAY) out.push(new Date(n).toISOString().slice(0, 10));
  return out;
}

// Periods not over yet: consecutive days are ONE period whatever their label (the winter vacation, Christmas and
// New Year's Day make a single stretch where nobody can enter jobs), labels joined.
export function holidayBlocks(rows, today) {
  const periods = [];
  for (const block of calendarBlocks(rows)) {
    const last = periods[periods.length - 1];
    if (last && Date.parse(`${block.start}T00:00:00Z`) - Date.parse(`${last.end}T00:00:00Z`) === MS_DAY) {
      last.end = block.end;
      last.days += block.days;
      if (!last.labels.includes(block.label)) last.labels.push(block.label);
    } else periods.push({ ...block, labels: [block.label] });
  }
  return periods.map(({ labels, ...period }) => ({ ...period, label: labels.join(" · ") })).filter((period) => period.end >= today);
}

// Ids of the people unlocked for every day of the block (an unlock with no end, or ending later than `now`).
export function allowedIds(block, unlocks, now = new Date()) {
  const days = blockDates(block);
  const byUser = new Map();
  for (const row of unlocks || []) {
    if (row.unlocked_until && new Date(row.unlocked_until) <= now) continue;
    if (!byUser.has(row.user_id)) byUser.set(row.user_id, new Set());
    byUser.get(row.user_id).add(String(row.job_date).slice(0, 10));
  }
  return new Set([...byUser].filter(([, set]) => days.every((day) => set.has(day))).map(([id]) => id));
}

// What to write to go from `before` to `after` (ids): rows to upsert and people whose rows to delete.
export function holidayEntryChanges(block, before, after) {
  const was = new Set(before);
  const now = new Set(after);
  const days = blockDates(block);
  const add = [...now].filter((id) => !was.has(id));
  return {
    upserts: add.flatMap((id) => days.map((job_date) => ({ user_id: id, job_date, unlocked_until: null, reason: HOLIDAY_ENTRY_REASON }))),
    removeIds: [...was].filter((id) => !now.has(id)),
    days,
  };
}

export async function fetchHolidayRows(today, client = supabase) {
  const { data, error } = await withTimeout(client.from("company_holidays").select("holiday_date, label").gte("holiday_date", today).order("holiday_date").limit(400), 12000);
  if (error) throw error;
  return data || [];
}

export async function fetchBlockUnlocks(block, client = supabase) {
  const { data, error } = await withTimeout(client.from("job_entry_unlocks").select("user_id, job_date, unlocked_until").gte("job_date", block.start).lte("job_date", block.end).limit(5000), 12000);
  if (error) throw error;
  return data || [];
}

export async function saveHolidayEntry(block, before, after, client = supabase) {
  const { upserts, removeIds, days } = holidayEntryChanges(block, before, after);
  for (let i = 0; i < upserts.length; i += 500) {
    const { error } = await withTimeout(client.from("job_entry_unlocks").upsert(upserts.slice(i, i + 500), { onConflict: "user_id,job_date" }), 12000);
    if (error) throw error;
  }
  if (removeIds.length) {
    const { error } = await withTimeout(client.from("job_entry_unlocks").delete().in("user_id", removeIds).in("job_date", days).eq("reason", HOLIDAY_ENTRY_REASON), 12000);
    if (error) throw error;
  }
  return { added: upserts.length / Math.max(1, days.length), removed: removeIds.length };
}
