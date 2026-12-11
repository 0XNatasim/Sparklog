// Comptes de dépenses (migration 0181, V2.4.394). A person the manager allowed (profiles.expenses_enabled; managers and the
// owner always) enters an expense with 1 to 5 receipts (photo or PDF) in the private « expense-receipts » bucket
// (<user id>/<claim id>/<uuid>.<ext>). A manager approves or refuses it; an approved claim is paid back on the employee's next
// talon posted in « Paie de la semaine » (non-taxable line), which stamps it paid_period_end. Keep the limits in step with 0181.
import { prepareEvidenceImage } from "@/lib/evidence-file";
import { companyDate, addCalendarDays } from "@/lib/company-time";
import { QUERY_BUDGETS } from "@/lib/query-budgets";
import { withTimeout } from "@/lib/utils";

export const EXPENSE_BUCKET = "expense-receipts";
export const MAX_EXPENSE_RECEIPTS = 5;
export const MAX_EXPENSE_AMOUNT = 10000;
export const MAX_EXPENSE_DAYS_BACK = 365;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
// A phone photo is shrunk before it is sent, so it may be larger as picked.
export const MAX_PICKED_BYTES = 30 * 1024 * 1024;
export const EXPENSE_FILE_ACCEPT = "image/*,.pdf,application/pdf";
export const EXPENSE_STATUSES = Object.freeze(["pending", "approved", "refused"]);
const CLAIM_COLUMNS = "id, user_id, expense_date, amount, description, receipt_paths, status, review_note, reviewed_by_name, reviewed_at, paid_period_end, created_at";

// « 35 », « 35,50 », « 35.5 $ », « 1 234,56 » → a number with at most 2 decimals; null when it is not a valid amount.
export function parseExpenseAmount(text) {
  const cleaned = String(text ?? "").replace(/\$/g, "").replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!(value > 0) || value > MAX_EXPENSE_AMOUNT) return null;
  return Math.round(value * 100) / 100;
}

// Problems of a claim before it is sent, as i18n keys (empty = OK). `today` = AAAA-MM-JJ of Montréal.
export function validateExpense({ date, amount, description, files }, today = companyDate()) {
  const problems = [];
  if (!date || date > today || date < addCalendarDays(today, -MAX_EXPENSE_DAYS_BACK)) problems.push("expenses.errors.date");
  if (parseExpenseAmount(amount) === null) problems.push("expenses.errors.amount");
  const text = String(description || "").trim();
  if (text.length < 3 || text.length > 500) problems.push("expenses.errors.description");
  if (!files?.length) problems.push("expenses.errors.receipt");
  return problems;
}

// { kind: "image" | "pdf", mime, ext } for an accepted file, else null. A picture is re-encoded to JPEG (EXIF / GPS removed;
// SVG refused: it can carry a script). A PDF is sent as is.
export function classifyExpenseFile(file) {
  const name = String(file?.name || "").toLowerCase();
  const type = String(file?.type || "").toLowerCase();
  if (type === "application/pdf" || name.endsWith(".pdf")) return { kind: "pdf", mime: "application/pdf", ext: "pdf" };
  if (type.startsWith("image/") && !type.includes("svg") && !name.endsWith(".svg")) return { kind: "image", mime: "image/jpeg", ext: "jpg" };
  return null;
}

// Files picked, added to those already chosen; refuses what is not accepted, empty, too large or beyond the limit.
export function addPickedExpenseFiles(current, picked) {
  const kept = [...(current || [])];
  let skipped = 0;
  for (const file of picked || []) {
    const info = classifyExpenseFile(file);
    const limit = info?.kind === "image" ? MAX_PICKED_BYTES : MAX_DOCUMENT_BYTES;
    if (!info || !(Number(file.size) > 0) || Number(file.size) > limit || kept.length >= MAX_EXPENSE_RECEIPTS) { skipped += 1; continue; }
    kept.push(file);
  }
  return { files: kept, skipped };
}

export const expenseReceiptPath = (userId, claimId, objectId, ext) => `${userId}/${claimId}/${objectId}.${ext}`;

// May the signed-in account enter expenses? (0181 expenses_allowed). A failure = no.
export async function fetchExpensesAllowed(client) {
  const { data, error } = await withTimeout(client.rpc("expenses_allowed"), 12000).catch((failure) => ({ data: null, error: failure }));
  if (error) return false;
  return data === true;
}

// Sends the receipts then records the claim in one call; if anything fails, the objects just sent are removed.
export async function submitExpense(client, { userId, date, amount, description, files, prepare = prepareEvidenceImage }) {
  const claimId = crypto.randomUUID();
  const sent = [];
  try {
    for (const file of files) {
      const info = classifyExpenseFile(file);
      if (!info) throw new Error("expense_receipt_type");
      const blob = info.kind === "image" ? await prepare(file, { maxEdge: 2400, quality: 0.8 }) : file;
      const path = expenseReceiptPath(userId, claimId, crypto.randomUUID(), info.ext);
      const { error } = await withTimeout(client.storage.from(EXPENSE_BUCKET).upload(path, blob, { contentType: info.mime, upsert: false }), 60000);
      if (error) throw error;
      sent.push(path);
    }
    const { error } = await withTimeout(client.rpc("submit_expense_claim", {
      p_id: claimId, p_date: date, p_amount: parseExpenseAmount(amount), p_description: String(description).trim(), p_paths: sent,
    }), 15000);
    if (error) throw error;
    return claimId;
  } catch (error) {
    if (sent.length) await client.storage.from(EXPENSE_BUCKET).remove(sent).catch(() => undefined);
    throw error;
  }
}

export async function fetchMyExpenses(client, userId) {
  const { data, error } = await withTimeout(
    client.from("expense_claims").select(CLAIM_COLUMNS).eq("user_id", userId).order("expense_date", { ascending: false }).order("created_at", { ascending: false }).limit(QUERY_BUDGETS.expenseClaims),
    12000,
  );
  if (error) throw error;
  return data || [];
}

// The author withdraws a claim not yet reviewed (the row first, then its receipts).
export async function withdrawExpense(client, id) {
  const { data, error } = await withTimeout(client.rpc("delete_own_expense_claim", { p_id: id }), 12000);
  if (error) throw error;
  if (Array.isArray(data) && data.length) await client.storage.from(EXPENSE_BUCKET).remove(data).catch(() => undefined);
}

// Managers: the claims with the author's name (display name first: managers' screens).
export async function fetchExpenseClaims(client) {
  const { data, error } = await withTimeout(
    client.from("expense_claims").select(CLAIM_COLUMNS).order("created_at", { ascending: false }).limit(QUERY_BUDGETS.expenseClaims),
    12000,
  );
  if (error) throw error;
  const rows = data || [];
  const ids = [...new Set(rows.map((row) => row.user_id))];
  const names = new Map();
  for (let i = 0; i < ids.length; i += QUERY_BUDGETS.inListChunk) {
    const { data: people, error: peopleError } = await withTimeout(
      client.from("profiles").select("id, full_name, display_name, email").in("id", ids.slice(i, i + QUERY_BUDGETS.inListChunk)),
      12000,
    );
    if (peopleError) throw peopleError;
    for (const person of people || []) names.set(person.id, person);
  }
  return rows.map((row) => ({ ...row, person: names.get(row.user_id) || null }));
}

export async function reviewExpense(client, id, status, note = "") {
  const { error } = await withTimeout(client.rpc("review_expense_claim", { p_id: id, p_status: status, p_note: note || null }), 12000);
  if (error) throw error;
}

// Signed links (valid 1 h): Map of path → url.
export async function signedReceiptUrls(client, paths) {
  const list = [...new Set(paths || [])];
  if (!list.length) return new Map();
  const { data, error } = await withTimeout(client.storage.from(EXPENSE_BUCKET).createSignedUrls(list, 3600), 12000);
  if (error) throw error;
  return new Map((data || []).filter((row) => row?.path && row.signedUrl).map((row) => [row.path, row.signedUrl]));
}

// The state shown: « pending » / « approved » (on the next talon) / « refused » / « paid » (on a posted talon).
export const expenseState = (claim) => (claim?.paid_period_end ? "paid" : claim?.status || "pending");

export const EXPENSE_FILTERS = Object.freeze(["pending", "toPay", "paid", "refused", "all"]);

export function filterExpenses(rows, filter) {
  const list = rows || [];
  switch (filter) {
    case "pending": return list.filter((row) => row.status === "pending");
    case "toPay": return list.filter((row) => row.status === "approved" && !row.paid_period_end);
    case "paid": return list.filter((row) => Boolean(row.paid_period_end));
    case "refused": return list.filter((row) => row.status === "refused");
    default: return list;
  }
}

// The claims a week's talon pays back (Paie de la semaine): approved, and either already paid on that very week or not paid
// yet and approved on or before its Saturday (Montréal date). `rows` = approved claims. Map user → { ids, total }.
export function weekExpenseMap(rows, weekEnd) {
  const byUser = new Map();
  for (const row of rows || []) {
    if (row.status !== "approved") continue;
    const approvedOn = row.reviewed_at ? companyDate(new Date(row.reviewed_at)) : "";
    const due = row.paid_period_end ? row.paid_period_end === weekEnd : Boolean(approvedOn) && approvedOn <= weekEnd;
    if (!due) continue;
    if (!byUser.has(row.user_id)) byUser.set(row.user_id, { ids: [], cents: 0 });
    const entry = byUser.get(row.user_id);
    entry.ids.push(row.id);
    entry.cents += Math.round(Number(row.amount || 0) * 100);
  }
  return new Map([...byUser].map(([user, { ids, cents }]) => [user, { ids: ids.sort(), total: cents / 100 }]));
}

// Approved claims not paid yet, or paid on this week (a table missing before 0181 = none).
export async function fetchWeekExpenses(client, weekEnd) {
  const { data, error } = await withTimeout(
    client.from("expense_claims").select("id, user_id, amount, status, reviewed_at, paid_period_end").eq("status", "approved")
      .or(`paid_period_end.is.null,paid_period_end.eq.${weekEnd}`).limit(QUERY_BUDGETS.expenseClaims),
    12000,
  ).catch((failure) => ({ data: null, error: failure }));
  if (error) {
    if (/expense_claims|42P01|PGRST205/i.test(`${error.code || ""} ${error.message || ""}`)) return new Map();
    throw error;
  }
  return weekExpenseMap(data, weekEnd);
}

// Totals in cents to avoid floating sums: { count, amount }.
export function expenseTotal(rows) {
  const cents = (rows || []).reduce((sum, row) => sum + Math.round(Number(row.amount || 0) * 100), 0);
  return { count: (rows || []).length, amount: cents / 100 };
}

export const formatMoney = (value, locale = "fr-CA") =>
  new Intl.NumberFormat(locale, { style: "currency", currency: "CAD" }).format(Number(value) || 0);

export const isPdfPath = (path) => /\.pdf$/i.test(String(path || ""));
