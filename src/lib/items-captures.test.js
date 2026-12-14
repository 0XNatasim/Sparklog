import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/supabaseClient", () => ({ supabase: {} }));
vi.mock("@/lib/ocr", () => ({ compressImage: vi.fn() }));

import { compressImage } from "@/lib/ocr";
import {
  downloadItemsCapturesZip, fetchItemsCaptures, itemsCapturePath, itemsCaptureZipNames, uploadItemsCapture,
} from "@/lib/items-captures";

const USER = "11111111-1111-4111-8111-111111111111";
const JOB = "22222222-2222-4222-8222-222222222222";

function fakeClient({ rpcError = null, rows = [], readError = null } = {}) {
  const bucket = {
    upload: vi.fn(async () => ({ error: null })),
    remove: vi.fn(async () => ({ error: null })),
    download: vi.fn(async (path) => (path.includes("bad") ? { data: null, error: new Error("gone") } : { data: new Blob([new Uint8Array([1, 2, 3])]), error: null })),
  };
  const query = {
    select: () => query, in: () => query, is: () => query,
    order: async () => ({ data: rows, error: readError }),
  };
  return {
    bucket,
    storage: { from: vi.fn(() => bucket) },
    rpc: vi.fn(async () => ({ data: rpcError ? null : "row-id", error: rpcError })),
    from: vi.fn(() => query),
  };
}

describe("items captures (0182)", () => {
  beforeEach(() => { compressImage.mockResolvedValue(new Blob([new Uint8Array(10)], { type: "image/jpeg" })); });

  it("builds the path in the employee's own folder, under the job", () => {
    expect(itemsCapturePath(USER, JOB, "abc")).toBe(`${USER}/${JOB}/abc.jpg`);
    expect(() => itemsCapturePath("x", JOB)).toThrow();
  });

  it("uploads then records the capture", async () => {
    const client = fakeClient();
    const out = await uploadItemsCapture(client, { userId: USER, jobId: JOB }, new Blob(["x"]));
    expect(out.id).toBe("row-id");
    expect(client.storage.from).toHaveBeenCalledWith("items-captures");
    expect(client.rpc).toHaveBeenCalledWith("save_job_items_capture", expect.objectContaining({ p_job_id: JOB, p_size: 10 }));
    expect(client.bucket.remove).not.toHaveBeenCalled();
  });

  it("removes the object when the database refuses the record", async () => {
    const client = fakeClient({ rpcError: { message: "job_not_editable" } });
    await expect(uploadItemsCapture(client, { userId: USER, jobId: JOB }, new Blob(["x"]))).rejects.toBeTruthy();
    expect(client.bucket.remove).toHaveBeenCalledTimes(1);
  });

  it("keeps the newest capture of each job and none before the migration", async () => {
    const rows = [
      { job_id: JOB, storage_path: "new.jpg", created_at: "2026-12-14T15:00:00Z" },
      { job_id: JOB, storage_path: "old.jpg", created_at: "2026-12-14T14:00:00Z" },
    ];
    const byJob = await fetchItemsCaptures(fakeClient({ rows }), [JOB]);
    expect(byJob.get(JOB).path).toBe("new.jpg");
    const none = await fetchItemsCaptures(fakeClient({ readError: { code: "42P01", message: "relation job_items_captures does not exist" } }), [JOB]);
    expect(none.size).toBe(0);
  });

  it("names the ZIP entries by day, person and OT", () => {
    expect(itemsCaptureZipNames([
      { date: "2026-12-14", person: "Personne Exemple", ot: "276135" },
      { date: "2026-12-14", person: "Personne Exemple", ot: "276135" },
      { date: "2026-12-15", person: "Élise Été", ot: "" },
    ])).toEqual([
      "2026-12-14/Personne-Exemple_OT-276135.jpg",
      "2026-12-14/Personne-Exemple_OT-276135_2.jpg",
      "2026-12-15/Elise-Ete.jpg",
    ]);
  });

  it("downloads the readable captures into one ZIP and counts the others", async () => {
    const save = vi.fn();
    const out = await downloadItemsCapturesZip(fakeClient(), [
      { path: "ok.jpg", date: "2026-12-14", person: "A", ot: "1" },
      { path: "bad.jpg", date: "2026-12-14", person: "B", ot: "2" },
    ], { save });
    expect(out).toEqual({ saved: 1, skipped: 1 });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("locks the migration and the cleanup", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/20261214120000_0182_job_items_captures.sql", import.meta.url), "utf8");
    expect(sql).toMatch(/'items-captures', 'items-captures', false/);
    expect(sql).toMatch(/revoke all on public\.job_items_captures from anon, public, authenticated/);
    expect(sql).toMatch(/grant select on public\.job_items_captures to authenticated/);
    expect(sql).toMatch(/interval '30 days'/);
    expect(sql).toMatch(/security definer/);
    expect(sql).toMatch(/job_not_editable/);
    expect(sql).toMatch(/caller_id::text \|\| '\/' \|\| j\.id::text \|\| '\/%'/);
    const cleanup = readFileSync(new URL("../../supabase/functions/cleanup_overtime_evidence/index.ts", import.meta.url), "utf8");
    expect(cleanup).toMatch(/from\("job_items_captures"\)/);
    expect(cleanup).toMatch(/storage\.from\("items-captures"\)\.remove/);
  });
});
