import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { jobStatusKey, statusBadgeVariant } from "./status";
import { dictionaries } from "./i18n";

const sql = readFileSync(new URL("../../supabase/migrations/20261215120000_0183_job_correction_requested.sql", import.meta.url), "utf8");

describe("jobStatusKey: « Mis à jour » vs « À mettre à jour »", () => {
  it("an employee's edit is « Mis à jour »", () => {
    expect(jobStatusKey({ status: "updated", correction_requested_at: null })).toBe("updated");
    expect(jobStatusKey({ status: "updated" })).toBe("updated");
    expect(dictionaries.fr["status.updated"]).toBe("mis à jour");
  });

  it("a sheet sent back for correction is « À mettre à jour » until corrected", () => {
    expect(jobStatusKey({ status: "updated", correction_requested_at: "2026-12-15T10:00:00Z" })).toBe("returned");
    expect(dictionaries.fr["status.returned"]).toBe("à mettre à jour");
    expect(dictionaries.en["status.returned"]).toBeTruthy();
    expect(statusBadgeVariant("returned")).toBe("warning");
    expect(statusBadgeVariant("updated")).toBe("info");
  });

  it("other statuses are unchanged", () => {
    for (const status of ["saved", "submitted", "approved"]) {
      expect(jobStatusKey({ status, correction_requested_at: "2026-12-15T10:00:00Z" })).toBe(status);
    }
    expect(jobStatusKey(null)).toBe("saved");
  });
});

describe("migration 0183: the server alone sets correction_requested_at", () => {
  const fn = sql.slice(sql.indexOf("create or replace function public.jobs_track_correction_request"), sql.indexOf("revoke all on function"));

  it("sets it when a submitted sheet is sent back, clears it when the employee corrects or the status moves", () => {
    expect(fn).toMatch(/old\.status = 'submitted' and new\.status = 'updated'[\s\S]*correction_requested_at := now\(\)/);
    expect(fn).toMatch(/new\.status is distinct from 'updated'/);
    expect(fn).toMatch(/auth\.uid\(\) is not distinct from new\.user_id/);
    expect(fn).toMatch(/new\.correction_requested_at := old\.correction_requested_at/);
  });

  it("never keeps a browser value on insert", () => {
    expect(fn).toMatch(/tg_op = 'INSERT'[\s\S]*new\.correction_requested_at := null/);
    expect(sql).toMatch(/create trigger jobs_track_correction_request before insert or update on public\.jobs/);
  });
});
