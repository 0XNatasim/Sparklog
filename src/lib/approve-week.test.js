import { describe, expect, it, vi } from "vitest";
vi.mock("@/supabaseClient", () => ({ supabase: {} }));
const { APPROVE_WEEK_CHUNK, approveJobs, chunkJobIds, fetchSubmittedWeek } = await import("./approve-week");

describe("chunkJobIds", () => {
  it("cuts a list into calls of at most APPROVE_WEEK_CHUNK jobs", () => {
    const ids = Array.from({ length: APPROVE_WEEK_CHUNK * 2 + 3 }, (_, i) => `j${i}`);
    expect(chunkJobIds(ids).map((part) => part.length)).toEqual([APPROVE_WEEK_CHUNK, APPROVE_WEEK_CHUNK, 3]);
    expect(chunkJobIds([])).toEqual([]);
  });
});

describe("fetchSubmittedWeek", () => {
  it("reads only the submitted jobs of the week, oldest first", async () => {
    const calls = [];
    const rows = [{ id: "b", user_id: "u", job_date: "2026-12-02" }, { id: "a", user_id: "u", job_date: "2026-12-01" }];
    const builder = { select() { return builder; }, range() { return Promise.resolve({ data: rows, error: null }); } };
    for (const name of ["eq", "gte", "lte", "order"]) builder[name] = (...args) => { calls.push([name, ...args]); return builder; };
    const list = await fetchSubmittedWeek({ from: () => builder }, { from: "2026-11-29", to: "2026-12-05" });
    expect(calls).toEqual(expect.arrayContaining([["eq", "status", "submitted"], ["gte", "job_date", "2026-11-29"], ["lte", "job_date", "2026-12-05"]]));
    expect(list.map((job) => job.id)).toEqual(["a", "b"]);
  });
});

describe("approveJobs", () => {
  const client = (answer) => {
    const calls = [];
    return {
      calls,
      auth: { getSession: async () => ({ data: { session: { access_token: "tok" } } }) },
      functions: { invoke: async (name, options) => { calls.push({ name, ids: options.body.job_ids }); return answer(options.body.job_ids); } },
    };
  };
  const results = (ids, stale = []) => ({ data: { ok: true, results: ids.map((id) => ({ job_id: id, outcome: stale.includes(id) ? "stale" : "exported" })) }, error: null });

  it("approves chunk after chunk through push_approved_batch and counts the jobs changed meanwhile", async () => {
    const ids = Array.from({ length: APPROVE_WEEK_CHUNK + 2 }, (_, i) => `j${i}`);
    const c = client((part) => results(part, ["j1"]));
    const seen = [];
    const out = await approveJobs(c, ids, { onProgress: (done, total) => seen.push([done, total]) });
    expect(out).toEqual({ approved: ids.length - 1, stale: 1, approvedIds: ids.filter((id) => id !== "j1") });
    expect(c.calls.map((call) => call.name)).toEqual(["push_approved_batch", "push_approved_batch"]);
    expect(seen.at(-1)).toEqual([ids.length, ids.length]);
  });

  it("stops at the first refusal", async () => {
    const c = client(() => ({ data: { ok: false, error: "Forbidden" }, error: null }));
    await expect(approveJobs(c, ["a", "b"])).rejects.toThrow("Forbidden");
    expect(c.calls).toHaveLength(1);
  });

  it("needs a session", async () => {
    const c = client(() => results([]));
    c.auth.getSession = async () => ({ data: { session: null } });
    await expect(approveJobs(c, ["a"])).rejects.toThrow("no_session");
  });
});
