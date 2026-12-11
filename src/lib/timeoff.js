// Time-off (congés) helpers shared by the per-employee panel, the dedicated Congés
// section, and LiveCrew. One source of truth for formatting and "is this person off on
// date X?" so every surface agrees.
import dayjs from "dayjs";
import { isNonWorkday } from "./workdays";

// dayjs().day(): 0 = Sunday … 6 = Saturday. Keep this order for weekdays[] storage.
export const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

// Weekday order for pickers: Monday-first (Québec work week), mapped back to 0..6 values.
export const WEEKDAY_PICKER = [1, 2, 3, 4, 5, 6, 0];

const hm = (t) => (t ? String(t).slice(0, 5) : "");

// Human label for one time-off row, in the active language.
export function formatTimeOff(row, t) {
  if (row.kind === "recurring_weekly") {
    const days = (row.weekdays || [])
      .slice()
      .sort((a, b) => a - b)
      .map((d) => t(`timeOff.weekdaysShort.${WEEKDAY_KEYS[d]}`))
      .join(", ");
    const until = row.end_date ? ` (${t("timeOff.untilLabel")} ${dayjs(row.end_date).format("DD MMM YYYY")})` : "";
    const exceptions = (row.exception_dates || []).slice().sort();
    const exceptionsLabel = exceptions.length
      ? ` — ${t("timeOff.exceptionsLabel")} ${exceptions.map((e) => dayjs(e).format("DD MMM YYYY")).join(", ")}`
      : "";
    return `${t("timeOff.recurringLabel", { days })}${until}${exceptionsLabel}`;
  }
  const sameDay = row.start_date === row.end_date;
  const base = sameDay
    ? dayjs(row.start_date).format("DD MMM YYYY")
    : `${dayjs(row.start_date).format("DD MMM")} – ${dayjs(row.end_date).format("DD MMM YYYY")}`;
  if (row.start_time && row.end_time) return `${base} · ${hm(row.start_time)}–${hm(row.end_time)}`;
  return base;
}

// Would a recurring_weekly row's weekday + date bounds apply to this date, ignoring any
// exceptions? Shared by isOffOn (to know the rule fires) and by the UI (to validate that a
// candidate exception date actually falls on one of the recurring days).
export function matchesRecurrence(row, dateStr) {
  const d = dayjs(dateStr);
  if (row.start_date && d.isBefore(dayjs(row.start_date), "day")) return false;
  if (row.end_date && d.isAfter(dayjs(row.end_date), "day")) return false;
  return (row.weekdays || []).includes(d.day());
}

// Is this date carved out as an exception to a recurring rule that would otherwise apply —
// i.e. the employee is normally off this weekday, but not on this particular occurrence?
export function isExceptionOn(row, dateStr) {
  if (row.kind !== "recurring_weekly") return false;
  if (!(row.exception_dates || []).includes(dateStr)) return false;
  return matchesRecurrence(row, dateStr);
}

// Is the employee off on a given YYYY-MM-DD, per this row?
export function isOffOn(row, dateStr) {
  if (row.kind === "recurring_weekly") {
    if (isExceptionOn(row, dateStr)) return false;
    return matchesRecurrence(row, dateStr);
  }
  const d = dayjs(dateStr);
  const start = dayjs(row.start_date);
  const end = dayjs(row.end_date || row.start_date);
  return !d.isBefore(start, "day") && !d.isAfter(end, "day");
}

// Time-off categories (informational — no pay effect). Value stored in employee_time_off.category
// (check constraint, migration 0106 added « maladie »).
export const TIME_OFF_CATEGORIES = ["conge", "vacances", "absence", "maladie", "temps_partiel"];
export const DEFAULT_CATEGORY = "conge";

// Label for a category in the active language.
export function categoryLabel(category, t) {
  return t(`timeOff.categories.${TIME_OFF_CATEGORIES.includes(category) ? category : DEFAULT_CATEGORY}`);
}

// Columns to select wherever a row is read, so the helpers above have what they need.
export const TIME_OFF_COLUMNS = "id, user_id, category, kind, start_date, end_date, start_time, end_time, weekdays, exception_dates, note";

const minutesOf = (time) => {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(time || ""));
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

// Absence register for one calendar year (it began as the sick-leave register of 0106): one line per employee
// with every entry of the year (`categories` = the types kept, null = all of them), the work days they cover
// (Monday to Friday, statutory holidays and CCQ vacation weeks excluded) and the hours of partial-day entries.
// A range crossing the new year counts only its days in `year`. Recurring rules are not absences and are left out.
export function absenceRegister(rows, { year, holidays = [], categories = null } = {}) {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const byUser = new Map();
  for (const row of rows || []) {
    if (row.kind === "recurring_weekly" || (categories ? !categories.includes(row?.category) : !TIME_OFF_CATEGORIES.includes(row?.category))) continue;
    const start = String(row.start_date || "").slice(0, 10);
    const end = String(row.end_date || row.start_date || "").slice(0, 10);
    if (!start || end < from || start > to) continue;
    let days = 0;
    let hours = 0;
    const startMin = minutesOf(row.start_time);
    const endMin = minutesOf(row.end_time);
    if (startMin !== null && endMin !== null && start === end) {
      hours = Math.max(0, endMin - startMin) / 60;
    } else {
      for (let d = dayjs(start < from ? from : start); !d.isAfter(dayjs(end > to ? to : end), "day"); d = d.add(1, "day")) {
        if (!isNonWorkday(d.format("YYYY-MM-DD"), holidays)) days += 1;
      }
    }
    const line = byUser.get(row.user_id) || { userId: row.user_id, occurrences: 0, days: 0, hours: 0, entries: [] };
    line.occurrences += 1;
    line.days += days;
    line.hours = Math.round((line.hours + hours) * 100) / 100;
    line.entries.push({ id: row.id, category: row.category, start, end, days, hours, startTime: row.start_time || null, endTime: row.end_time || null, note: row.note || "" });
    byUser.set(row.user_id, line);
  }
  for (const line of byUser.values()) line.entries.sort((a, b) => a.start.localeCompare(b.start));
  return [...byUser.values()];
}

// Years offered by the register: every year with an entry of those types, plus the current one, newest first.
export function absenceYears(rows, currentYear, categories = null) {
  const years = new Set([Number(currentYear)]);
  for (const row of rows || []) {
    if (categories ? !categories.includes(row?.category) : !TIME_OFF_CATEGORIES.includes(row?.category)) continue;
    for (const date of [row.start_date, row.end_date]) {
      const y = Number(String(date || "").slice(0, 4));
      if (y) years.add(y);
    }
  }
  return [...years].sort((a, b) => b - a);
}

// The sick-leave register is the same register restricted to the « maladie » category.
export const sickLeaveRegister = (rows, options = {}) => absenceRegister(rows, { ...options, categories: ["maladie"] });
export const sickLeaveYears = (rows, currentYear) => absenceYears(rows, currentYear, ["maladie"]);
