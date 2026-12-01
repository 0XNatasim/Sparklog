import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/supabaseClient", () => ({ supabase: {} }));
const { RESEND_CHUNK, chunkIds, fetchResendCandidates, resendAll, resendChunk } = await import("./sheet-resend");

const source = readFileSync(new URL("../../supabase/functions/push_approved_batch/index.ts", import.meta.url), "utf8");

describe("chunkIds", () => {
  it("cuts a list into calls of at most RESEND_CHUNK jobs", () => {
    const ids = Array.from({ length: RESEND_CHUNK * 2 + 5 }, (_, i) => `j${i}`);
    expect(chunkIds(ids).map((part) => part.length)).toEqual([RESEND_CHUNK, RESEND_CHUNK, 5]);
    expect(chunkIds([])).toEqual([]);
  });
});

describe("fetchResendCandidates", () => {
  const rows = [{ id: "b", job_date: "2026-10-20" }, { id: "a", job_date: "2026-10-19" }, { id: "c", job_date: "2026-10-19" }];
  const client = () => {
    const calls = [];
    const builder = {
      select() { return builder; },
      range() { return Promise.resolve({ data: rows, error: null }); },
    };
    for (const name of ["eq", "gte", "lte", "order"]) builder[name] = (...args) => { calls.push([name, ...args]); return builder; };
    return { calls, from: () => builder };
  };

  it("reads only the approved, already exported jobs of the period, oldest first", async () => {
    const c = client();
    const list = await fetchResendCandidates(c, { from: "2026-10-17", to: "2026-11-30" });
    expect(c.calls).toEqual(expect.arrayContaining([["eq", "status", "approved"], ["eq", "exported_to_sheet", true], ["gte", "job_date", "2026-10-17"], ["lte", "job_date", "2026-11-30"]]));
    expect(list.map((job) => job.id)).toEqual(["a", "c", "b"]);
  });
});

describe("resendChunk / resendAll", () => {
  const make = (answer) => {
    const calls = [];
    return {
      calls,
      auth: { getSession: async () => ({ data: { session: { access_token: "tok" } } }) },
      functions: { invoke: async (name, options) => { calls.push([name, options]); return answer(options); } },
    };
  };

  it("asks the function to RESEND (never a normal approval) and reads its counts", async () => {
    const client = make(() => ({ data: { ok: true, exported: 2, sheet_written: 1, sheet_skipped: 1 }, error: null }));
    expect(await resendChunk(client, ["a", "b"])).toEqual({ sent: 2, written: 1, skipped: 1 });
    expect(client.calls[0][0]).toBe("push_approved_batch");
    expect(client.calls[0][1].body).toEqual({ job_ids: ["a", "b"], resend: true });
    expect(client.calls[0][1].headers.Authorization).toBe("Bearer tok");
  });

  it("adds up the chunks and reports the progress", async () => {
    const client = make((options) => ({ data: { ok: true, exported: options.body.job_ids.length, sheet_written: options.body.job_ids.length, sheet_skipped: 0 }, error: null }));
    const progress = vi.fn();
    const ids = Array.from({ length: RESEND_CHUNK + 3 }, (_, i) => `j${i}`);
    expect(await resendAll(client, ids, { onProgress: progress })).toEqual({ sent: RESEND_CHUNK + 3, written: RESEND_CHUNK + 3, skipped: 0 });
    expect(progress.mock.calls).toEqual([[RESEND_CHUNK, RESEND_CHUNK + 3], [RESEND_CHUNK + 3, RESEND_CHUNK + 3]]);
  });

  it("stops at the first refusal and says why", async () => {
    const client = make(() => ({ data: null, error: { message: "boom", context: { json: async () => ({ error: "Forbidden: owner role required" }) } } }));
    await expect(resendAll(client, ["a"])).rejects.toThrow("Forbidden: owner role required");
    expect(client.calls).toHaveLength(1);
  });

  it("refuses a function answer that is not ok", async () => {
    const client = make(() => ({ data: { ok: false, error: "AppsScript failed" }, error: null }));
    await expect(resendChunk(client, ["a"])).rejects.toThrow("AppsScript failed");
  });
});

describe("push_approved_batch: the resend mode", () => {
  it("is owner only", () => {
    expect(source).toMatch(/const resend = body\?\.resend === true;/);
    expect(source).toMatch(/if \(resend && approverProfile\.role !== "owner"\) return json\(\{ ok: false, error: "Forbidden: owner role required" \}, 403\);/);
  });
  it("only takes jobs that are already approved AND exported, and writes nothing in the database", () => {
    expect(source).toMatch(/resend \? \(j\.status === "approved" && j\.exported_to_sheet\)/);
    // the claim UPDATE sits in the non-resend branch only, and a resend never gives anything back
    const claim = source.indexOf(".update({\n          status: \"approved\"");
    expect(claim).toBeGreaterThan(source.indexOf("if (resend) {\n      claimedRows"));
    expect(source).toMatch(/if \(resend\) return; \/\/ a resend claimed nothing/);
  });
  it("shows who approved each job and when, not the owner who resends it", () => {
    expect(source).toMatch(/approved_by: resend \? \(approverNames\.get\(j\.exported_by\) \|\| approved_by_value\)/);
    expect(source).toMatch(/approved_at: resend && j\.exported_at \? formatMontrealShort\(new Date\(j\.exported_at\)\)/);
  });
});
