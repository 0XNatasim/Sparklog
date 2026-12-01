// « Renvoyer au Google Sheet » (V2.4.357): sends jobs that are ALREADY approved and exported to the sheet again, without touching their
// approval. The Apps Script skips every JobID it has already written, so a resend never duplicates a row; it only fills what is missing.
// Owner only (the Edge function checks it too). Pure helpers + the three calls the screen makes.
import { fetchAllRows } from "@/lib/fetch-all";
import { withTimeout } from "@/lib/utils";

export const RESEND_CHUNK = 100; // jobs per call (the function accepts 500; a smaller call stays well inside its 30 s)

// The approved + exported jobs of a period, oldest first: [{ id, job_date }].
export async function fetchResendCandidates(client, { from, to }) {
  const { data, error } = await fetchAllRows(() => client.from("jobs").select("id, job_date")
    .eq("status", "approved").eq("exported_to_sheet", true)
    .gte("job_date", from).lte("job_date", to).order("id"));
  if (error) throw error;
  return (data || []).sort((a, b) => String(a.job_date).localeCompare(String(b.job_date)) || String(a.id).localeCompare(String(b.id)));
}

export function chunkIds(ids, size = RESEND_CHUNK) {
  const out = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

async function functionError(error) {
  try {
    const payload = await error?.context?.json();
    return payload?.error || payload?.message || error?.message || "resend_failed";
  } catch {
    return error?.message || "resend_failed";
  }
}

// One call: { sent, written, skipped } — `written` = rows the sheet added, `skipped` = rows it already had.
export async function resendChunk(client, ids) {
  const { data: session } = await client.auth.getSession();
  const token = session?.session?.access_token;
  if (!token) throw new Error("no_session");
  const { data, error } = await withTimeout(client.functions.invoke("push_approved_batch", {
    body: { job_ids: ids, resend: true },
    headers: { Authorization: `Bearer ${token}` },
  }), 45000);
  if (error) throw new Error(await functionError(error));
  if (data?.ok !== true) throw new Error(data?.error || "resend_failed");
  return { sent: Number(data.exported) || 0, written: Number(data.sheet_written) || 0, skipped: Number(data.sheet_skipped) || 0 };
}

// All the jobs, chunk after chunk; stops at the first refusal (what was written stays written, a second resend skips it).
export async function resendAll(client, ids, { onProgress } = {}) {
  const total = { sent: 0, written: 0, skipped: 0 };
  let done = 0;
  for (const part of chunkIds(ids)) {
    const result = await resendChunk(client, part);
    total.sent += result.sent;
    total.written += result.written;
    total.skipped += result.skipped;
    done += part.length;
    if (onProgress) onProgress(done, ids.length);
  }
  return total;
}
