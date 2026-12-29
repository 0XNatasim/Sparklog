import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));
const { canResend, isToSend, sendStubEmails, stubEmailState } = await import("./stub-email");

const read = (path) => readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), "utf8");
const row = (over) => ({ deliverable: true, status: null, last_sent_at: null, changed: false, ...over });

describe("a person's row", () => {
  it.each([
    [{}, "ready", true, false],
    [{ deliverable: false }, "noEmail", false, false],
    [{ status: "failed" }, "failed", true, false],
    [{ status: "sending" }, "sending", false, false],
    [{ status: "unknown" }, "unknown", false, true],
    [{ status: "sent", last_sent_at: "x" }, "sent", false, true],
    [{ status: "failed", last_sent_at: "x" }, "sent", false, true], // a « Renvoyer » that failed: the first one still counts
    [{ status: "sent", last_sent_at: "x", changed: true }, "changed", false, true],
  ])("%j → %s", (over, state, toSend, resend) => {
    expect(stubEmailState(row(over))).toBe(state);
    expect(isToSend(row(over))).toBe(toSend);
    expect(canResend(row(over))).toBe(resend);
  });
});

describe("sendStubEmails", () => {
  const ids = ["1", "2", "3", "4", "5", "6", "7"];
  const client = (invoke) => ({ functions: { invoke: vi.fn(invoke) } });

  it("goes by groups of 5", async () => {
    const c = client(async (_n, { body }) => ({ data: { ok: true, results: body.user_ids.map((user_id) => ({ user_id, status: "sent", code: null })) } }));
    const out = await sendStubEmails(c, { periodEnd: "2026-12-19", userIds: ids });
    expect(out.results).toHaveLength(7);
    expect(out.stopped).toBe("");
    expect(c.functions.invoke).toHaveBeenCalledTimes(2);
  });

  it("stops at a lost answer or a refused sign-in instead of going on", async () => {
    const lost = client(async () => ({ error: new Error("Failed to fetch") }));
    expect(await sendStubEmails(lost, { periodEnd: "x", userIds: ids })).toEqual({ results: [], stopped: "network" });
    expect(lost.functions.invoke).toHaveBeenCalledTimes(1);
    const auth = client(async () => ({ error: { context: { json: async () => ({ ok: false, error: "auth" }) } } }));
    expect((await sendStubEmails(auth, { periodEnd: "x", userIds: ids })).stopped).toBe("auth");
  });
});

describe("migration 0197", () => {
  const m = read("supabase/migrations/20261229010000_0197_stub_emails.sql");
  const body = (fn) => { const s = m.slice(m.indexOf(`function public.${fn}(`)); return s.slice(0, s.indexOf("$function$;")); };

  it("keeps the tables and the Gmail password away from the browser", () => {
    expect(m).not.toMatch(/create policy/i);
    for (const table of ["stub_email_settings", "payroll_stub_emails"]) expect(m).toContain(`revoke all on table public.${table} from public, anon, authenticated;`);
    for (const fn of ["set_stub_email_account", "stub_email_account", "stub_email_week"]) expect(body(fn), fn).toContain("if not public.is_privileged() then");
    for (const fn of ["stub_email_credentials", "stub_email_tested", "claim_stub_email", "finish_stub_email"]) {
      expect(m, fn).toMatch(new RegExp(`revoke all on function public\\.${fn}\\([^)]*\\) from public, anon, authenticated;`));
      expect(m, fn).toMatch(new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to service_role;`));
    }
  });

  it("the function asks the database who is the owner before anything else", () => {
    const f = read("supabase/functions/send_pay_stubs/index.ts");
    expect(f.indexOf('caller.rpc("is_privileged")')).toBeGreaterThan(0);
    expect(f.indexOf('caller.rpc("is_privileged")')).toBeLessThan(f.indexOf("createClient(supabaseUrl, serviceRole)"));
  });
});
