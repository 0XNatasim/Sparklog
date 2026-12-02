import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import { cleanFollowUp, fetchFollowUps, saveFollowUp, FOLLOW_UP_MAX } from "./time-off-notes";
vi.mock("../supabaseClient", () => ({ supabase: {} }));

const chain = (result) => {
  const calls = {};
  const q = {
    select: () => q, limit: () => Promise.resolve(result),
    delete: () => ({ eq: (c, v) => { calls.del = [c, v]; return Promise.resolve(result); } }),
    upsert: (row, opts) => { calls.up = [row, opts]; return Promise.resolve(result); },
  };
  return { client: { from: vi.fn(() => q) }, calls };
};

describe("time-off follow-up notes", () => {
  it("trims and caps the text", () => {
    expect(cleanFollowUp("  a  ")).toBe("a");
    expect(cleanFollowUp("x".repeat(FOLLOW_UP_MAX + 5))).toHaveLength(FOLLOW_UP_MAX);
  });
  it("reads a map, and an error means no notes", async () => {
    expect((await fetchFollowUps(chain({ data: [{ time_off_id: "a", note: "n" }] }).client)).get("a")).toBe("n");
    expect((await fetchFollowUps(chain({ error: { message: "x" } }).client)).size).toBe(0);
  });
  it("upserts a note and deletes on empty text", async () => {
    const a = chain({ error: null });
    await saveFollowUp("id1", " vu ", a.client);
    expect(a.calls.up[0]).toEqual({ time_off_id: "id1", note: "vu" });
    const b = chain({ error: null });
    await saveFollowUp("id1", "  ", b.client);
    expect(b.calls.del).toEqual(["time_off_id", "id1"]);
  });
  it("migration keeps the note away from the employee", () => {
    const sql = fs.readFileSync("supabase/migrations/20261202120000_0170_time_off_follow_up.sql", "utf8").replace(/^--.*$/gm, "");
    expect(sql).toMatch(/get_my_role\(\) = 'manager'/);
    expect(sql).not.toMatch(/auth\.uid\(\)\s*=\s*user_id|read own/);
    expect(sql).toMatch(/revoke all on public\.time_off_follow_up/);
  });
});
