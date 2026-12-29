import { withTimeout } from "@/lib/utils";

// « Envoyer les talons par courriel » (Paie › Talons, migration 0197, Edge Function send_pay_stubs).
// The server builds each PDF from the kept talon and refuses to send one twice; this file only sorts the week's rows
// and calls the function a few people at a time.
export const SEND_CHUNK = 5; // each call stays well under the browser's 75 s limit

// One row of stub_email_week → its state on screen.
export function stubEmailState(row) {
  if (row.status === "sending") return "sending";
  if (row.status === "unknown") return "unknown";
  if (row.changed) return "changed";
  if (row.last_sent_at) return "sent";
  if (!row.deliverable) return "noEmail";
  return row.status === "failed" ? "failed" : "ready";
}

// Goes with the big button (never emailed, or refused last time). The rest needs its own « Renvoyer ».
export const isToSend = (row) => ["ready", "failed"].includes(stubEmailState(row));
export const canResend = (row) => row.deliverable && ["sent", "changed", "unknown"].includes(stubEmailState(row));

// The error code of a call: { ok: false, error } comes with a non-2xx status, so functions-js hides it in `context`.
export async function sendErrorCode(error) {
  try {
    const body = await error?.context?.json?.();
    if (body?.error) return String(body.error);
  } catch { /* not JSON */ }
  return "network";
}

async function call(client, body) {
  const { data, error } = await withTimeout(client.functions.invoke("send_pay_stubs", { body }), 70_000);
  if (error) throw new Error(await sendErrorCode(error));
  if (!data?.ok) throw new Error(data?.error || "server");
  return data;
}

export const sendTestStub = (client) => call(client, { action: "test" });

// Sends in small groups; stops at the first group that reports a problem touching everyone (sign-in, Gmail's daily
// limit, lost connection). Returns { results, stopped } where `stopped` is that code, or "".
export async function sendStubEmails(client, { periodEnd, userIds, resend = false, onProgress }) {
  const results = [];
  for (let i = 0; i < userIds.length; i += SEND_CHUNK) {
    let data;
    try {
      data = await call(client, { action: "send", period_end: periodEnd, user_ids: userIds.slice(i, i + SEND_CHUNK), resend });
    } catch (e) {
      return { results, stopped: e?.message || "network" };
    }
    results.push(...data.results);
    onProgress?.(results.length);
    const halted = data.results.find((r) => r.status === "not_tried") || data.results.find((r) => ["auth", "quota", "connection"].includes(r.code));
    if (halted) return { results, stopped: halted.code };
  }
  return { results, stopped: "" };
}
