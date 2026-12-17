import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Migration 0184 is read, not run (the run was checked in a throwaway Postgres): lock the rules it must keep.
const sql = readFileSync(new URL("../../supabase/migrations/20261217060000_0184_close_reopened_days.sql", import.meta.url), "utf8");

describe("reopened days close by themselves at 00:01 (Montréal)", () => {
  it("only removes manual openings made before today, never holiday-entry or manager_entry rows", () => {
    expect(sql).toMatch(/delete from public\.job_entry_unlocks u\s+where u\.reason is null/);
    expect(sql).toContain("u.created_at < today_start");
    expect(sql).not.toMatch(/delete from public\.jobs/);
  });

  it("works in Montréal time and runs once a night in winter and summer", () => {
    expect(sql).toContain("'America/Toronto'");
    expect(sql).toContain("extract(hour from local_now) <> 0");
    expect(sql).toContain("cron.schedule('close-reopened-days', '1 4,5 * * *'");
  });

  it("is not callable from the browser", () => {
    expect(sql).toContain("revoke all on function public.close_reopened_days() from public, anon, authenticated;");
  });
});
