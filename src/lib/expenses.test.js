import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/supabaseClient", () => ({ supabase: {} }));
import {
  addPickedExpenseFiles, classifyExpenseFile, expenseReceiptPath, expenseState, expenseTotal, filterExpenses, parseExpenseAmount,
  submitExpense, validateExpense, weekExpenseMap, withdrawExpense,
} from "@/lib/expenses";

const file = (name, type, size = 1000) => ({ name, type, size });

describe("parseExpenseAmount", () => {
  it("reads French and English amounts", () => {
    expect(parseExpenseAmount("35")).toBe(35);
    expect(parseExpenseAmount("35,50")).toBe(35.5);
    expect(parseExpenseAmount("35.5 $")).toBe(35.5);
    expect(parseExpenseAmount("1 234,56")).toBe(1234.56);
  });
  it("refuses zero, too many decimals, letters and too large", () => {
    for (const bad of ["", "0", "-5", "3,456", "abc", "10000,01"]) expect(parseExpenseAmount(bad)).toBeNull();
  });
});

describe("validateExpense", () => {
  const ok = { date: "2026-12-10", amount: "35", description: "Clés faites", files: [file("r.jpg", "image/jpeg")] };
  it("accepts a complete claim", () => expect(validateExpense(ok, "2026-12-11")).toEqual([]));
  it("refuses a future or too old date, no receipt, a short description", () => {
    expect(validateExpense({ ...ok, date: "2026-12-12" }, "2026-12-11")).toContain("expenses.errors.date");
    expect(validateExpense({ ...ok, date: "2025-12-10" }, "2026-12-11")).toContain("expenses.errors.date");
    expect(validateExpense({ ...ok, files: [] }, "2026-12-11")).toContain("expenses.errors.receipt");
    expect(validateExpense({ ...ok, description: "ab" }, "2026-12-11")).toContain("expenses.errors.description");
  });
});

describe("files", () => {
  it("accepts photos and PDF, refuses SVG and others", () => {
    expect(classifyExpenseFile(file("a.heic", "image/heic")).kind).toBe("image");
    expect(classifyExpenseFile(file("facture.PDF", "")).kind).toBe("pdf");
    expect(classifyExpenseFile(file("x.svg", "image/svg+xml"))).toBeNull();
    expect(classifyExpenseFile(file("x.docx", "application/msword"))).toBeNull();
  });
  it("keeps 5 files at most and refuses a too large PDF", () => {
    const picked = Array.from({ length: 6 }, (_, i) => file(`${i}.jpg`, "image/jpeg"));
    expect(addPickedExpenseFiles([], picked)).toMatchObject({ skipped: 1 });
    expect(addPickedExpenseFiles([], [file("big.pdf", "application/pdf", 11 * 1024 * 1024)]).skipped).toBe(1);
  });
  it("puts a receipt in the author's folder, under the claim", () => {
    expect(expenseReceiptPath("u1", "c1", "o1", "pdf")).toBe("u1/c1/o1.pdf");
  });
});

describe("lists", () => {
  const rows = [
    { id: 1, status: "pending", amount: 35 },
    { id: 2, status: "approved", amount: 10.1, paid_period_end: null },
    { id: 3, status: "approved", amount: 20.2, paid_period_end: "2026-12-12" },
    { id: 4, status: "refused", amount: 5 },
  ];
  it("filters by state", () => {
    expect(filterExpenses(rows, "pending").map((r) => r.id)).toEqual([1]);
    expect(filterExpenses(rows, "toPay").map((r) => r.id)).toEqual([2]);
    expect(filterExpenses(rows, "paid").map((r) => r.id)).toEqual([3]);
    expect(filterExpenses(rows, "refused").map((r) => r.id)).toEqual([4]);
    expect(filterExpenses(rows, "all")).toHaveLength(4);
  });
  it("adds in cents and tells paid apart", () => {
    expect(expenseTotal(rows.slice(1, 3))).toEqual({ count: 2, amount: 30.3 });
    expect(expenseState(rows[2])).toBe("paid");
    expect(expenseState(rows[0])).toBe("pending");
  });
});

describe("weekExpenseMap", () => {
  const claim = (id, user, amount, reviewedAt, paid = null, status = "approved") => ({ id, user_id: user, amount, reviewed_at: reviewedAt, paid_period_end: paid, status });
  it("pays an unpaid claim approved by the week's Saturday (Montréal date), or one already paid on that week", () => {
    const map = weekExpenseMap([
      claim("a", "u1", 35, "2026-12-10T15:00:00Z"),
      claim("b", "u1", 10.1, "2026-12-13T04:00:00Z"), // Saturday 23:00 in Montréal: still this week
      claim("c", "u1", 5, "2026-12-13T06:00:00Z"), // Sunday in Montréal: next week
      claim("d", "u2", 20, "2026-11-30T15:00:00Z", "2026-12-12"),
      claim("e", "u2", 8, "2026-11-30T15:00:00Z", "2026-12-05"), // paid on an earlier week
      claim("f", "u3", 9, "2026-12-10T15:00:00Z", null, "refused"),
    ], "2026-12-12");
    expect(map.get("u1")).toEqual({ ids: ["a", "b"], total: 45.1 });
    expect(map.get("u2")).toEqual({ ids: ["d"], total: 20 });
    expect(map.has("u3")).toBe(false);
  });
});

function fakeClient({ rpcError = null, rpcData = null } = {}) {
  const uploaded = [];
  const removed = [];
  const rpc = vi.fn(async () => ({ data: rpcData, error: rpcError }));
  return {
    uploaded, removed, rpc,
    storage: { from: () => ({
      upload: async (path) => { uploaded.push(path); return { error: null }; },
      remove: async (paths) => { removed.push(...paths); return { error: null }; },
    }) },
  };
}

describe("submitExpense / withdrawExpense", () => {
  const prepare = async () => new Blob(["x"], { type: "image/jpeg" });
  it("sends the receipts then the claim", async () => {
    const client = fakeClient();
    await submitExpense(client, { userId: "u1", date: "2026-12-10", amount: "35,00", description: " Clés ", files: [file("r.jpg", "image/jpeg"), file("f.pdf", "application/pdf")], prepare });
    expect(client.uploaded).toHaveLength(2);
    const [name, args] = client.rpc.mock.calls[0];
    expect(name).toBe("submit_expense_claim");
    expect(args).toMatchObject({ p_amount: 35, p_description: "Clés", p_date: "2026-12-10", p_paths: client.uploaded });
    expect(client.uploaded.every((path) => path.startsWith(`u1/${args.p_id}/`))).toBe(true);
    expect(client.removed).toEqual([]);
  });
  it("removes the receipts sent when the claim is refused", async () => {
    const client = fakeClient({ rpcError: { message: "expenses_not_allowed" } });
    await expect(submitExpense(client, { userId: "u1", date: "2026-12-10", amount: "35", description: "Clés", files: [file("r.jpg", "image/jpeg")], prepare })).rejects.toMatchObject({ message: "expenses_not_allowed" });
    expect(client.removed).toEqual(client.uploaded);
  });
  it("removes the receipts of a withdrawn claim", async () => {
    const client = fakeClient({ rpcData: ["u1/c1/a.jpg"] });
    await withdrawExpense(client, "c1");
    expect(client.removed).toEqual(["u1/c1/a.jpg"]);
  });
});

describe("migration 0181", () => {
  const dir = "supabase/migrations";
  const sql = readFileSync(`${dir}/${readdirSync(dir).find((name) => name.includes("_0181_"))}`, "utf8");
  it("gives the browser only select on the table", () => {
    expect(sql).toMatch(/revoke all on public\.expense_claims from anon, public, authenticated;/);
    expect(sql).toMatch(/grant select on public\.expense_claims to authenticated;/);
    expect(sql).not.toMatch(/grant (insert|update|delete)[^;]*expense_claims/);
  });
  it("checks the receipt is in the caller's folder and that the caller is allowed", () => {
    expect(sql).toMatch(/path not like caller::text \|\| '\/' \|\| p_id::text \|\| '\/%'/);
    expect(sql).toMatch(/if not public\.expenses_allowed\(\)/);
  });
  it("lets only managers review, never once paid on a posted talon", () => {
    expect(sql.match(/if public\.get_my_role\(\) is distinct from 'manager' then/g)).toHaveLength(1);
    expect(sql).toMatch(/message = 'expense_already_paid'/);
  });
  it("stamps the claims a posted talon pays, and un-stamps them when the week is re-posted or deleted", () => {
    expect(sql).toMatch(/add column if not exists expense_claim_ids uuid\[\] not null default '\{\}'/);
    expect(sql).toMatch(/after insert or update of expense_claim_ids or delete on public\.payroll_period_ledger/);
    expect(sql).toMatch(/c\.status = 'approved' and \(c\.paid_period_end is null or c\.paid_period_end = new\.period_end\)/);
  });
  it("keeps the bucket private and never lets a manager delete a receipt", () => {
    expect(sql).toMatch(/'expense-receipts', 'expense-receipts', false/);
    expect(sql).not.toMatch(/delete[^;]*get_my_role\(\) = 'manager'/);
  });
});
