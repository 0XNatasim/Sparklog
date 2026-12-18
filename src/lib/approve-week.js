// « Approuver la semaine (tous les employés) » (V2.4.370): approves, in one go, every SUBMITTED job of a selected week, for all employees.
// It goes through the same function as every other approval (`push_approved_batch`: manager check, atomic claim, export to the Google
// Sheet, typed per-job result), a hundred jobs per call. A job edited meanwhile comes back as "stale" and is left to be reviewed again.
import { fetchAllRows } from "@/lib/fetch-all";
import { withTimeout } from "@/lib/utils";
import { approvalOutcome } from "@/lib/todo-inbox";

export const APPROVE_WEEK_CHUNK = 100;

// The submitted jobs of the week (Sunday → Saturday), oldest first: [{ id, user_id, job_date }].
export async function fetchSubmittedWeek(client, { from, to }) {
  const { data, error } = await fetchAllRows(() => client.from("jobs").select("id, user_id, job_date")
    .eq("status", "submitted").gte("job_date", from).lte("job_date", to).order("id"));
  if (error) throw error;
  return (data || []).sort((a, b) => String(a.job_date).localeCompare(String(b.job_date)) || String(a.id).localeCompare(String(b.id)));
}

async function functionError(error) {
  try {
    const payload = await error?.context?.json();
    return payload?.error || payload?.message || error?.message || "approve_failed";
  } catch {
    return error?.message || "approve_failed";
  }
}

export function chunkJobIds(ids, size = APPROVE_WEEK_CHUNK) {
  const out = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

// All the chunks in turn; stops at the first refusal (what was approved stays approved). → { approved, stale, approvedIds }
export async function approveJobs(client, ids, { onProgress } = {}) {
  const { data: session } = await client.auth.getSession();
  const token = session?.session?.access_token;
  if (!token) throw new Error("no_session");
  let approved = 0;
  let stale = 0;
  const approvedIds = [];
  let done = 0;
  for (const part of chunkJobIds(ids)) {
    const { data, error } = await withTimeout(client.functions.invoke("push_approved_batch", {
      body: { job_ids: part },
      headers: { Authorization: `Bearer ${token}` },
    }), 60000);
    if (error) throw new Error(await functionError(error));
    if (data?.ok !== true) throw new Error(data?.error || "approve_failed");
    const outcome = approvalOutcome(data, part);
    approved += outcome.approved.length;
    approvedIds.push(...outcome.approved);
    stale += outcome.stale.length;
    done += part.length;
    if (onProgress) onProgress(done, ids.length);
  }
  return { approved, stale, approvedIds };
}
