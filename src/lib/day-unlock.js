// Reopen one employee's day (job_entry_unlocks): the same rows as Temps › Débloquer journée, À traiter and Équipe en
// direct. A row with unlocked_until null lets the employee enter or edit that day until a manager removes it, or until
// 00:01 Montréal the next night (close_reopened_days, migration 0184)
// (enforce_job_entry_window skips the deadline and the holiday block). Jobs already submitted that day stay
// submitted: return_job_for_correction sends them back (submitted + locked → updated), never without a question.

// True when the row still opens the day (no end, or an end still to come).
export function unlockIsActive(row, now = new Date()) {
  return Boolean(row) && (!row.unlocked_until || new Date(row.unlocked_until) > now);
}

// Active rows of a week, keyed « user_id|job_date » (the snapshot marks those squares).
export async function fetchWeekUnlocks(client, { from, to }) {
  const { data, error } = await client
    .from("job_entry_unlocks")
    .select("id, user_id, job_date, unlocked_until")
    .gte("job_date", from)
    .lte("job_date", to);
  if (error) return new Map();
  return new Map((data || []).filter((row) => unlockIsActive(row)).map((row) => [`${row.user_id}|${row.job_date}`, row]));
}

// Opens the day; a second call for the same employee and day changes nothing (upsert on the unique pair).
export async function unlockEmployeeDay(client, userId, jobDate) {
  const { error } = await client
    .from("job_entry_unlocks")
    .upsert({ user_id: userId, job_date: jobDate, unlocked_until: null }, { onConflict: "user_id,job_date" });
  if (error) throw error;
}

// Closes it again (the employee is back under the entry deadline for that day).
export async function removeEmployeeDayUnlock(client, userId, jobDate) {
  const { error } = await client.from("job_entry_unlocks").delete().eq("user_id", userId).eq("job_date", jobDate);
  if (error) throw error;
}

// Jobs already submitted that day (they need « retourner pour correction » to be editable again).
export async function submittedJobsOn(client, userIds, jobDate) {
  const ids = Array.isArray(userIds) ? userIds : [userIds];
  const { data, error } = await client
    .from("jobs")
    .select("id, updated_at")
    .in("user_id", ids)
    .eq("job_date", jobDate)
    .eq("status", "submitted");
  return error ? [] : data || [];
}

// Sends the jobs back to the employee; a job changed meanwhile is refused by the RPC (stale updated_at).
export async function returnJobsForCorrection(client, jobs) {
  const results = await Promise.all((jobs || []).map((job) => client.rpc("return_job_for_correction", {
    p_job_id: job.id,
    p_expected_updated_at: job.updated_at,
  })));
  const failed = results.filter((result) => result.error).length;
  return { done: results.length - failed, failed };
}
