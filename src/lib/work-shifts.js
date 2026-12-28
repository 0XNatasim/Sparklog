// Work schedule of a time sheet (migration 0195, engine 2.14.0): day by default; a manager marks the rare evening, night,
// moved-schedule or out-of-hours sheet. The pay rules are in the engine (jobShift, shiftPlan) and SHIFT_PREMIUM_RATES.
import { DEFAULT_SHIFT, SHIFT_CODES } from "./payroll-calculations";

export { SHIFT_CODES };

// A stored value, or the day schedule when it is empty / unknown.
export function shiftOf(value) {
  return SHIFT_CODES.includes(value) ? value : DEFAULT_SHIFT;
}

export function isOtherShift(value) {
  return shiftOf(value) !== DEFAULT_SHIFT;
}

// A manager marks the schedule of one sheet (only a manager can change jobs.shift). Returns the saved row.
export async function saveJobShift(client, jobId, shift) {
  if (!SHIFT_CODES.includes(shift)) throw new Error("invalid_shift");
  const { data, error } = await client.from("jobs").update({ shift }).eq("id", jobId).select("id, shift, updated_at").single();
  if (error) throw error;
  return data;
}
